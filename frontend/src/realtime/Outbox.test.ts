import { ApiError } from "../api/errors";
import type { Message, SendMessageInput } from "../api/types";
import { makeMessage, me } from "../test/fixtures";
import { createClientMessageId, Outbox } from "./Outbox";
import { CONNECTION_LOST, NOT_CONNECTED } from "./RealtimeClient";

interface Call {
  input: SendMessageInput;
  resolve: (message: Message) => void;
  reject: (error: unknown) => void;
}

function setup() {
  let open = false;
  const calls: Call[] = [];
  const delivered: { localId: string; message: Message }[] = [];
  let counter = 0;
  const outbox = new Outbox({
    transport: {
      isOpen: () => open,
      sendMessage: (input) =>
        new Promise<Message>((resolve, reject) => {
          calls.push({ input, resolve, reject });
        }),
    },
    onDelivered: (localId, message) => {
      delivered.push({ localId, message });
    },
    createId: () => {
      counter += 1;
      return `local-${counter.toString()}`;
    },
    now: () => new Date("2026-12-01T10:00:00Z"),
  });
  return {
    outbox,
    calls,
    delivered,
    setOpen: (value: boolean) => {
      open = value;
    },
  };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const saved = makeMessage({
  id: 6,
  chat_id: "chat-1",
  sender_id: me.id,
  content: "hi",
  created_at: "2026-12-01T10:00:01Z",
});

test("queues messages while offline and sends them in order once open", () => {
  const { outbox, calls, setOpen } = setup();
  outbox.enqueue({ chatId: "chat-1", content: "one" });
  outbox.enqueue({ chatId: "chat-1", content: "two" });

  expect(calls).toHaveLength(0);
  expect(outbox.getSnapshot().map((entry) => [entry.content, entry.status])).toEqual([
    ["one", "sending"],
    ["two", "sending"],
  ]);

  setOpen(true);
  outbox.flush();
  expect(calls.map((call) => call.input.content)).toEqual(["one", "two"]);
  outbox.flush();
  expect(calls).toHaveLength(2);
});

test("every send carries the entry id as its client_message_id", () => {
  const { outbox, calls, setOpen } = setup();
  setOpen(true);
  const localId = outbox.enqueue({ chatId: "chat-1", content: "hi", replyToMessageId: 3 });

  expect(calls[0]?.input).toEqual({
    chat_id: "chat-1",
    content: "hi",
    reply_to_message_id: 3,
    client_message_id: localId,
  });
});

test("an ack removes the entry and reports the saved message", async () => {
  const { outbox, calls, delivered, setOpen } = setup();
  setOpen(true);
  const localId = outbox.enqueue({ chatId: "chat-1", content: "hi" });
  calls[0]?.resolve(saved);
  await settle();

  expect(outbox.getSnapshot()).toEqual([]);
  expect(delivered).toEqual([{ localId, message: saved }]);
});

test("a server error marks the entry failed and retry sends it again with the same id", async () => {
  const { outbox, calls, delivered, setOpen } = setup();
  setOpen(true);
  const localId = outbox.enqueue({ chatId: "chat-1", content: "hi" });
  calls[0]?.reject(new ApiError(0, "rate_limited", "too many messages"));
  await settle();

  const [entry] = outbox.getSnapshot();
  expect(entry?.status).toBe("failed");
  expect(entry?.error?.code).toBe("rate_limited");

  outbox.retry(localId);
  expect(outbox.getSnapshot()[0]?.status).toBe("sending");
  expect(calls[1]?.input.client_message_id).toBe(localId);
  calls[1]?.resolve(saved);
  await settle();
  expect(delivered).toHaveLength(1);
});

test("retry and discard ignore entries that have not failed", () => {
  const { outbox, calls, setOpen } = setup();
  setOpen(true);
  const localId = outbox.enqueue({ chatId: "chat-1", content: "hi" });
  outbox.retry(localId);
  outbox.discard(localId);

  expect(calls).toHaveLength(1);
  expect(outbox.getSnapshot()).toHaveLength(1);
});

test("discard drops a failed entry", async () => {
  const { outbox, calls, setOpen } = setup();
  setOpen(true);
  const localId = outbox.enqueue({ chatId: "chat-1", content: "hi" });
  calls[0]?.reject(new ApiError(404, "chat_not_found", "chat not found"));
  await settle();
  outbox.discard(localId);

  expect(outbox.getSnapshot()).toEqual([]);
});

test("a lost connection resends the same message once the transport is back", async () => {
  const { outbox, calls, setOpen } = setup();
  setOpen(true);
  const localId = outbox.enqueue({ chatId: "chat-1", content: "hi" });
  setOpen(false);
  calls[0]?.reject(new ApiError(0, CONNECTION_LOST, "lost"));
  await settle();

  expect(outbox.getSnapshot()[0]?.status).toBe("sending");
  expect(calls).toHaveLength(1);

  setOpen(true);
  outbox.flush();
  expect(calls).toHaveLength(2);
  expect(calls[1]?.input.client_message_id).toBe(localId);
});

test("a send rejected as not connected goes back to the queue", async () => {
  const { outbox, calls, setOpen } = setup();
  setOpen(true);
  outbox.enqueue({ chatId: "chat-1", content: "hi" });
  setOpen(false);
  calls[0]?.reject(new ApiError(0, NOT_CONNECTED, "Not connected"));
  await settle();

  expect(outbox.getSnapshot()[0]?.status).toBe("sending");
  setOpen(true);
  outbox.flush();
  expect(calls).toHaveLength(2);
});

test("subscribers are notified and clear empties the outbox", () => {
  const { outbox } = setup();
  const listener = vi.fn();
  const unsubscribe = outbox.subscribe(listener);
  outbox.enqueue({ chatId: "chat-1", content: "hi" });
  outbox.clear();
  unsubscribe();
  outbox.enqueue({ chatId: "chat-1", content: "hi" });

  expect(listener).toHaveBeenCalledTimes(2);
  expect(outbox.getSnapshot()).toHaveLength(1);
});

test("client message ids are unique and accepted by the server pattern", () => {
  const ids = new Set(Array.from({ length: 50 }, () => createClientMessageId()));
  expect(ids.size).toBe(50);
  for (const id of ids) {
    expect(id).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
  }
});
