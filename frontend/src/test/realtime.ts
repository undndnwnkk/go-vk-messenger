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
  private savedByClientId = new Map<string, Message>();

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

  sentFrames(): SendFrame[] {
    return this.received.filter((frame): frame is SendFrame => frame.type === "send_message");
  }

  sentMessages(): { chat_id: string; content: string; reply_to_message_id: number | null }[] {
    return this.sentFrames().map(({ data }) => ({
      chat_id: data.chat_id,
      content: data.content,
      reply_to_message_id: data.reply_to_message_id ?? null,
    }));
  }

  message(frame: SendFrame): Message {
    const clientId = frame.data.client_message_id;
    const existing = clientId === undefined ? undefined : this.savedByClientId.get(clientId);
    if (existing !== undefined) {
      return existing;
    }
    this.nextId += 1;
    const message = makeMessage({
      id: this.nextId,
      chat_id: frame.data.chat_id,
      sender_id: me.id,
      content: frame.data.content,
    });
    if (clientId !== undefined) {
      this.savedByClientId.set(clientId, message);
    }
    return message;
  }

  ackEvent(frame: SendFrame): WsServerEvent {
    const message = this.message(frame);
    return frame.data.client_message_id === undefined
      ? { type: "message_ack", data: message }
      : {
          type: "message_ack",
          data: { ...message, client_message_id: frame.data.client_message_id },
        };
  }

  errorEvent(frame: SendFrame, code: string, message = code): WsServerEvent {
    return frame.data.client_message_id === undefined
      ? { type: "error", error: { code, message } }
      : {
          type: "error",
          client_message_id: frame.data.client_message_id,
          error: { code, message },
        };
  }

  saveWithoutAck(frame: SendFrame): Message {
    return this.message(frame);
  }

  ack(client: Client, frame: SendFrame): void {
    client.send(JSON.stringify(this.ackEvent(frame)));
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
    this.savedByClientId = new Map();
  }
}

export const realtimeServer = new FakeRealtimeServer();
