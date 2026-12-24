import { ApiError } from "../api/errors";
import type { WsServerEvent } from "../api/types";
import { makeMessage } from "../test/fixtures";
import {
  CONNECTION_LOST,
  NOT_CONNECTED,
  parseServerEvent,
  RealtimeClient,
  reconnectDelay,
  type ConnectionStatus,
  type RealtimeClientOptions,
  type SocketHandlers,
} from "./RealtimeClient";

class FakeSocket {
  readonly sent: unknown[] = [];
  closed = false;

  constructor(
    readonly url: string,
    readonly protocols: string[],
    private readonly handlers: SocketHandlers,
  ) {}

  send(data: string) {
    this.sent.push(JSON.parse(data));
  }

  close() {
    this.closed = true;
  }

  open() {
    this.handlers.onOpen();
  }

  receive(event: WsServerEvent | string) {
    this.handlers.onMessage(typeof event === "string" ? event : JSON.stringify(event));
  }

  serverClose() {
    this.handlers.onClose();
  }
}

function setup(overrides: Partial<RealtimeClientOptions> = {}) {
  const sockets: FakeSocket[] = [];
  let token: string | null = "jwt";
  const client = new RealtimeClient({
    url: "ws://api.test/api/v1/ws",
    getToken: () => token,
    createSocket: (url, protocols, handlers) => {
      const socket = new FakeSocket(url, protocols, handlers);
      sockets.push(socket);
      return socket;
    },
    random: () => 0.5,
    backoff: { baseMs: 1000, maxMs: 8000 },
    pingIntervalMs: 25_000,
    pongTimeoutMs: 10_000,
    ...overrides,
  });
  const statuses: ConnectionStatus[] = [];
  client.onStatus((status) => statuses.push(status));
  const last = () => {
    const socket = sockets.at(-1);
    if (socket === undefined) {
      throw new Error("no socket");
    }
    return socket;
  };
  return {
    client,
    sockets,
    statuses,
    last,
    setToken: (value: string | null) => {
      token = value;
    },
  };
}

const message = makeMessage({ id: 7, chat_id: "chat-1", content: "hi" });

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

test("connects with the app subprotocol and the bearer token", () => {
  const { client, last, statuses } = setup();
  client.start();

  expect(last().url).toBe("ws://api.test/api/v1/ws");
  expect(last().protocols).toEqual(["messenger.v1", "bearer.jwt"]);
  expect(statuses).toEqual(["connecting"]);

  last().open();
  expect(client.getStatus()).toBe("open");
});

test("reports a refused handshake but not a dropped connection", () => {
  const { client, last } = setup();
  const refused = vi.fn();
  client.onRefused(refused);
  client.start();
  client.dropConnection();
  vi.advanceTimersByTime(1000);
  expect(refused).not.toHaveBeenCalled();

  last().serverClose();
  expect(refused).toHaveBeenCalledTimes(1);

  vi.advanceTimersByTime(2000);
  last().open();
  last().serverClose();
  expect(refused).toHaveBeenCalledTimes(1);
});

test("reconnects with exponential backoff and jitter, capped at the maximum", () => {
  const random = vi.fn().mockReturnValue(0);
  const { client, sockets, last } = setup({ random });
  client.start();

  const delays: number[] = [];
  for (let attempt = 0; attempt < 6; attempt += 1) {
    random.mockReturnValueOnce(attempt % 2 === 0 ? 0 : 1);
    last().serverClose();
    const before = sockets.length;
    const ceiling = Math.min(8000, 1000 * 2 ** attempt);
    const expected = attempt % 2 === 0 ? ceiling / 2 : ceiling;
    vi.advanceTimersByTime(expected - 1);
    expect(sockets.length).toBe(before);
    vi.advanceTimersByTime(1);
    expect(sockets.length).toBe(before + 1);
    delays.push(expected);
  }

  expect(delays).toEqual([500, 2000, 2000, 8000, 4000, 8000]);
  expect(client.getStatus()).toBe("reconnecting");
});

test("reconnectDelay keeps at least half of the ceiling", () => {
  const backoff = { baseMs: 1000, maxMs: 30_000 };
  expect(reconnectDelay(0, backoff, 0)).toBe(500);
  expect(reconnectDelay(0, backoff, 1)).toBe(1000);
  expect(reconnectDelay(3, backoff, 0.5)).toBe(6000);
  expect(reconnectDelay(10, backoff, 1)).toBe(30_000);
});

test("a successful open resets the backoff", () => {
  const { client, sockets, last } = setup();
  client.start();
  last().serverClose();
  vi.advanceTimersByTime(750);
  last().serverClose();
  vi.advanceTimersByTime(1500);
  expect(sockets).toHaveLength(3);

  last().open();
  last().serverClose();
  vi.advanceTimersByTime(749);
  expect(sockets).toHaveLength(3);
  vi.advanceTimersByTime(1);
  expect(sockets).toHaveLength(4);
});

test("reports reconnecting after a drop and open again after reconnecting", () => {
  const { client, last, statuses } = setup();
  const opens: boolean[] = [];
  client.onOpen(({ reconnected }) => opens.push(reconnected));
  client.start();
  last().open();
  last().serverClose();
  vi.advanceTimersByTime(750);
  last().open();

  expect(statuses).toEqual(["connecting", "open", "reconnecting", "open"]);
  expect(opens).toEqual([false, true]);
});

test("a failed first attempt shows reconnecting", () => {
  const { client, last, statuses } = setup();
  client.start();
  last().serverClose();

  expect(statuses).toEqual(["connecting", "reconnecting"]);
});

test("sends pings and drops a connection that stops answering", () => {
  const { client, sockets, last } = setup();
  client.start();
  const first = last();
  first.open();

  vi.advanceTimersByTime(25_000);
  expect(first.sent).toEqual([{ type: "ping" }]);
  first.receive({ type: "pong" });
  vi.advanceTimersByTime(10_000);
  expect(client.getStatus()).toBe("open");

  vi.advanceTimersByTime(15_000);
  expect(first.sent).toHaveLength(2);
  vi.advanceTimersByTime(10_000);

  expect(first.closed).toBe(true);
  expect(client.getStatus()).toBe("reconnecting");
  vi.advanceTimersByTime(750);
  expect(sockets).toHaveLength(2);
});

test("any server frame counts as a sign of life", () => {
  const { client, last } = setup();
  client.start();
  last().open();
  vi.advanceTimersByTime(25_000);
  last().receive({ type: "message_created", data: message });
  vi.advanceTimersByTime(10_000);

  expect(client.getStatus()).toBe("open");
});

test("acks resolve sends in order and errors reject the matching send", async () => {
  const { client, last } = setup();
  client.start();
  last().open();

  const first = client.sendMessage({ chat_id: "chat-1", content: "one" });
  const second = client.sendMessage({ chat_id: "chat-1", content: "two" });
  expect(last().sent).toEqual([
    { type: "send_message", data: { chat_id: "chat-1", content: "one" } },
    { type: "send_message", data: { chat_id: "chat-1", content: "two" } },
  ]);

  last().receive({ type: "pong" });
  last().receive({ type: "message_ack", data: message });
  last().receive({ type: "error", error: { code: "rate_limited", message: "slow down" } });

  await expect(first).resolves.toEqual(message);
  await expect(second).rejects.toMatchObject({ code: "rate_limited", message: "slow down" });
});

test("replies carrying client_message_id settle the matching send in any order", async () => {
  const { client, last } = setup();
  client.start();
  last().open();

  const first = client.sendMessage({ chat_id: "chat-1", content: "one", client_message_id: "a" });
  const second = client.sendMessage({ chat_id: "chat-1", content: "two", client_message_id: "b" });

  last().receive({ type: "message_ack", data: { ...message, client_message_id: "b" } });
  last().receive({
    type: "error",
    client_message_id: "a",
    error: { code: "message_too_long", message: "too long" },
  });

  await expect(second).resolves.toEqual(message);
  await expect(first).rejects.toMatchObject({ code: "message_too_long" });
});

test("a send without a connection is rejected right away", async () => {
  const { client } = setup();
  await expect(client.sendMessage({ chat_id: "chat-1", content: "hi" })).rejects.toMatchObject({
    code: NOT_CONNECTED,
  });
});

test("sends waiting for an ack fail with connection_lost when the socket drops", async () => {
  const { client, last } = setup();
  client.start();
  last().open();
  const pending = client.sendMessage({ chat_id: "chat-1", content: "hi" });
  last().serverClose();

  await expect(pending).rejects.toBeInstanceOf(ApiError);
  await expect(pending).rejects.toMatchObject({ code: CONNECTION_LOST });
});

test("dispatches server events and ignores malformed or unknown frames", () => {
  const { client, last } = setup();
  const events: string[] = [];
  client.onEvent((event) => events.push(event.type));
  client.start();
  last().open();

  last().receive("not json");
  last().receive(JSON.stringify({ type: "surprise", data: {} }));
  last().receive(JSON.stringify({ data: {} }));
  last().receive({ type: "pong" });
  last().receive({ type: "message_created", data: message });
  last().receive({
    type: "chat_mute_updated",
    data: { chat_id: "chat-1", muted: true, mute_version: 1 },
  });

  expect(events).toEqual(["message_created", "chat_mute_updated"]);
});

test("stop closes the socket and never reconnects", () => {
  const { client, sockets, last } = setup();
  client.start();
  last().open();
  client.stop();
  last().serverClose();
  vi.advanceTimersByTime(60_000);

  expect(last().closed).toBe(true);
  expect(sockets).toHaveLength(1);
  expect(client.getStatus()).toBe("stopped");
});

test("events from a replaced socket are ignored", () => {
  const { client, sockets, last } = setup();
  const events: string[] = [];
  client.onEvent((event) => events.push(event.type));
  client.start();
  const stale = last();
  stale.open();
  stale.serverClose();
  vi.advanceTimersByTime(750);
  last().open();

  stale.receive({ type: "message_created", data: message });
  stale.serverClose();

  expect(events).toEqual([]);
  expect(sockets).toHaveLength(2);
  expect(client.getStatus()).toBe("open");
});

test("reconnectNow skips the remaining backoff", () => {
  const { client, sockets, last } = setup();
  client.start();
  last().open();
  last().serverClose();
  last().serverClose();
  client.reconnectNow();

  expect(sockets).toHaveLength(2);
  vi.advanceTimersByTime(60_000);
  expect(sockets).toHaveLength(2);
});

test("dropConnection closes a live socket at once and fails sends waiting for an ack", async () => {
  const { client, sockets, statuses, last } = setup();
  client.start();
  last().open();
  const pending = client.sendMessage({ chat_id: "chat-1", content: "hi" });

  client.dropConnection();

  expect(sockets[0]?.closed).toBe(true);
  expect(client.getStatus()).toBe("reconnecting");
  expect(statuses.at(-1)).toBe("reconnecting");
  await expect(pending).rejects.toMatchObject({ code: CONNECTION_LOST });
  await expect(client.sendMessage({ chat_id: "chat-1", content: "hi" })).rejects.toMatchObject({
    code: NOT_CONNECTED,
  });

  client.dropConnection();
  vi.advanceTimersByTime(750);
  expect(sockets).toHaveLength(2);
  last().open();
  expect(client.getStatus()).toBe("open");
});

test("dropConnection does nothing once the client is stopped", () => {
  const { client, sockets } = setup();
  client.start();
  client.stop();

  client.dropConnection();
  vi.advanceTimersByTime(60_000);

  expect(sockets).toHaveLength(1);
  expect(client.getStatus()).toBe("stopped");
});

test("stops when there is no token to connect with", () => {
  const { client, sockets, setToken, last } = setup();
  client.start();
  last().open();
  setToken(null);
  last().serverClose();
  vi.advanceTimersByTime(750);

  expect(sockets).toHaveLength(1);
  expect(client.getStatus()).toBe("stopped");
});

test("parseServerEvent accepts known frames only", () => {
  expect(parseServerEvent(JSON.stringify({ type: "pong" }))).toEqual({ type: "pong" });
  expect(parseServerEvent(JSON.stringify({ type: "message_created" }))).toBeNull();
  expect(parseServerEvent(42)).toBeNull();
  expect(parseServerEvent("null")).toBeNull();
});
