import { ApiError } from "../api/errors";
import type { Message, SendMessageInput } from "../api/types";
import { makeMessage, me } from "../test/fixtures";
import { Outbox } from "./Outbox";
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

function saved(id: number, content: string, senderId = me.id): Message {
  return makeMessage({
    id,
    chat_id: "chat-1",
    sender_id: senderId,
    content,
    created_at: "2026-12-01T10:00:01Z",
  });
}

test("queues messages while offline and sends them in order once open", () => {
  const { outbox, calls, setOpen } = setup();
  outbox.enqueue({ chatId: "chat-1", content: "one", afterId: 5 });
  outbox.enqueue({ chatId: "chat-1", content: "two", afterId: 5 });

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

test("an ack removes the entry and reports the saved message", async () => {
  const { outbox, calls, delivered, setOpen } = setup();
  setOpen(true);
  const localId = outbox.enqueue({
    chatId: "chat-1",
    content: "hi",
    replyToMessageId: 3,
    afterId: 5,
  });
  expect(calls[0]?.input).toEqual({ chat_id: "chat-1", content: "hi", reply_to_message_id: 3 });

  calls[0]?.resolve(saved(6, "hi"));
  await settle();

  expect(outbox.getSnapshot()).toEqual([]);
  expect(delivered).toEqual([{ localId, message: saved(6, "hi") }]);
});

test("a server error marks the entry failed and retry sends it again", async () => {
  const { outbox, calls, delivered, setOpen } = setup();
  setOpen(true);
  const localId = outbox.enqueue({ chatId: "chat-1", content: "hi", afterId: 5 });
  calls[0]?.reject(new ApiError(0, "rate_limited", "too many messages"));
  await settle();

  const [entry] = outbox.getSnapshot();
  expect(entry?.status).toBe("failed");
  expect(entry?.error?.code).toBe("rate_limited");

  outbox.retry(localId);
  expect(outbox.getSnapshot()[0]?.status).toBe("sending");
  expect(calls).toHaveLength(2);
  calls[1]?.resolve(saved(6, "hi"));
  await settle();
  expect(delivered).toHaveLength(1);
});

test("retry ignores entries that have not failed", () => {
  const { outbox, calls, setOpen } = setup();
  setOpen(true);
  const localId = outbox.enqueue({ chatId: "chat-1", content: "hi", afterId: 5 });
  outbox.retry(localId);

  expect(calls).toHaveLength(1);
});

test("a send rejected as not connected goes back to the queue", async () => {
  const { outbox, calls, setOpen } = setup();
  setOpen(true);
  outbox.enqueue({ chatId: "chat-1", content: "hi", afterId: 5 });
  calls[0]?.reject(new ApiError(0, NOT_CONNECTED, "Not connected"));
  await settle();

  expect(outbox.getSnapshot()[0]?.status).toBe("sending");
  outbox.flush();
  expect(calls).toHaveLength(2);
});

test("after a lost connection a message found in history counts as delivered", async () => {
  const { outbox, calls, delivered, setOpen } = setup();
  setOpen(true);
  const localId = outbox.enqueue({ chatId: "chat-1", content: "hi", afterId: 5 });
  calls[0]?.reject(new ApiError(0, CONNECTION_LOST, "lost"));
  await settle();
  expect(outbox.getSnapshot()[0]?.status).toBe("sending");

  const history = [saved(9, "hi"), saved(8, "hi", "someone-else"), saved(4, "hi")];
  await outbox.reconcile(me.id, () => Promise.resolve(history));

  expect(calls).toHaveLength(1);
  expect(delivered).toEqual([{ localId, message: saved(9, "hi") }]);
  expect(outbox.getSnapshot()).toEqual([]);
});

test("after a lost connection a message missing from history is sent again", async () => {
  const { outbox, calls, setOpen } = setup();
  setOpen(true);
  outbox.enqueue({ chatId: "chat-1", content: "hi", afterId: 5 });
  outbox.enqueue({ chatId: "chat-1", content: "hi", afterId: 5 });
  calls[0]?.reject(new ApiError(0, CONNECTION_LOST, "lost"));
  calls[1]?.reject(new ApiError(0, CONNECTION_LOST, "lost"));
  await settle();

  const lookup = vi.fn(() => Promise.resolve([saved(6, "hi")]));
  await outbox.reconcile(me.id, lookup);

  expect(lookup).toHaveBeenCalledTimes(1);
  expect(lookup).toHaveBeenCalledWith("chat-1");
  expect(calls).toHaveLength(3);
  expect(outbox.getSnapshot()).toHaveLength(1);
});

test("a failed history lookup resends instead of losing the message", async () => {
  const { outbox, calls, setOpen } = setup();
  setOpen(true);
  outbox.enqueue({ chatId: "chat-1", content: "hi", afterId: 5 });
  calls[0]?.reject(new ApiError(0, CONNECTION_LOST, "lost"));
  await settle();

  await outbox.reconcile(me.id, () => Promise.reject(new Error("offline")));

  expect(calls).toHaveLength(2);
});

test("new messages wait until reconciliation has finished", async () => {
  const { outbox, calls, setOpen } = setup();
  setOpen(true);
  outbox.enqueue({ chatId: "chat-1", content: "first", afterId: 5 });
  calls[0]?.reject(new ApiError(0, CONNECTION_LOST, "lost"));
  await settle();

  let finishLookup: (messages: Message[]) => void = () => undefined;
  const reconciling = outbox.reconcile(
    me.id,
    () =>
      new Promise<Message[]>((resolve) => {
        finishLookup = resolve;
      }),
  );
  outbox.enqueue({ chatId: "chat-1", content: "second", afterId: 5 });
  expect(calls).toHaveLength(1);

  finishLookup([]);
  await reconciling;
  expect(calls.slice(1).map((call) => call.input.content)).toEqual(["first", "second"]);
});

test("subscribers are notified and clear empties the outbox", () => {
  const { outbox } = setup();
  const listener = vi.fn();
  const unsubscribe = outbox.subscribe(listener);
  outbox.enqueue({ chatId: "chat-1", content: "hi", afterId: 0 });
  outbox.clear();
  unsubscribe();
  outbox.enqueue({ chatId: "chat-1", content: "hi", afterId: 0 });

  expect(listener).toHaveBeenCalledTimes(2);
  expect(outbox.getSnapshot()).toHaveLength(1);
});

test("reconciliation only matches own messages with the same text sent after the entry", async () => {
  const { outbox, calls, delivered, setOpen } = setup();
  setOpen(true);
  outbox.enqueue({ chatId: "chat-1", content: "hi", afterId: 5 });
  calls[0]?.reject(new ApiError(0, CONNECTION_LOST, "lost"));
  await settle();

  await outbox.reconcile(me.id, () =>
    Promise.resolve([saved(7, "hello"), saved(6, "hi", "someone-else"), saved(5, "hi")]),
  );

  expect(delivered).toEqual([]);
  expect(calls).toHaveLength(2);
});
