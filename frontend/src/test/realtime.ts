import { ws, type WebSocketHandlerConnection } from "msw";

import { API_URL } from "../api/client";
import type { Message, WsClientEvent, WsServerEvent } from "../api/types";
import { websocketUrl } from "../realtime/websocketUrl";
import { makeMessage, me } from "./fixtures";

type Client = WebSocketHandlerConnection["client"];
type SendFrame = Extract<WsClientEvent, { type: "send_message" }>;

export const realtimeLink = ws.link(websocketUrl(API_URL, "http://localhost"));

class FakeRealtimeServer {
  readonly clients = new Set<Client>();
  received: WsClientEvent[] = [];
  connections = 0;
  autoAck = true;
  private held: { client: Client; frame: SendFrame }[] = [];
  private nextId = 1000;

  readonly handler = realtimeLink.addEventListener("connection", ({ client }) => {
    this.connections += 1;
    this.clients.add(client);
    client.addEventListener("close", () => {
      this.clients.delete(client);
    });
    client.addEventListener("message", (event) => {
      if (typeof event.data !== "string") {
        return;
      }
      const frame = JSON.parse(event.data) as WsClientEvent;
      this.received.push(frame);
      if (frame.type === "ping") {
        client.send(JSON.stringify({ type: "pong" }));
      } else if (this.autoAck) {
        this.ack(client, frame);
      } else {
        this.held.push({ client, frame });
      }
    });
  });

  sentMessages(): SendFrame["data"][] {
    return this.received
      .filter((frame): frame is SendFrame => frame.type === "send_message")
      .map((frame) => frame.data);
  }

  message(frame: SendFrame): Message {
    this.nextId += 1;
    return makeMessage({
      id: this.nextId,
      chat_id: frame.data.chat_id,
      sender_id: me.id,
      content: frame.data.content,
    });
  }

  ack(client: Client, frame: SendFrame): Message {
    const message = this.message(frame);
    client.send(JSON.stringify({ type: "message_ack", data: message }));
    return message;
  }

  releaseHeld(reply: (frame: SendFrame) => WsServerEvent): void {
    const held = this.held;
    this.held = [];
    for (const { client, frame } of held) {
      client.send(JSON.stringify(reply(frame)));
    }
  }

  push(event: WsServerEvent): void {
    for (const client of this.clients) {
      client.send(JSON.stringify(event));
    }
  }

  dropAll(): void {
    for (const client of this.clients) {
      client.close();
    }
    this.clients.clear();
  }

  reset(): void {
    this.clients.clear();
    this.received = [];
    this.connections = 0;
    this.autoAck = true;
    this.held = [];
    this.nextId = 1000;
  }
}

export const realtimeServer = new FakeRealtimeServer();
