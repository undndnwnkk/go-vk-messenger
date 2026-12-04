import { ApiError, isApiError, UNKNOWN_ERROR } from "../api/errors";
import type { Message, SendMessageInput } from "../api/types";
import { CONNECTION_LOST, NOT_CONNECTED } from "./RealtimeClient";

export type OutboxStatus = "sending" | "failed";

export interface OutboxEntry {
  localId: string;
  chatId: string;
  content: string;
  replyToMessageId: number | null;
  createdAt: string;
  status: OutboxStatus;
  error: ApiError | null;
}

export interface OutboxTransport {
  isOpen: () => boolean;
  sendMessage: (input: SendMessageInput) => Promise<Message>;
}

export interface OutboxOptions {
  transport: OutboxTransport;
  onDelivered: (localId: string, message: Message) => void;
  createId?: () => string;
  now?: () => Date;
}

export interface EnqueueInput {
  chatId: string;
  content: string;
  replyToMessageId?: number | null;
}

type Phase = "queued" | "inflight" | "failed";

interface Item {
  entry: OutboxEntry;
  phase: Phase;
}

export function createClientMessageId(): string {
  if (typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export class Outbox {
  private readonly transport: OutboxTransport;
  private readonly onDelivered: (localId: string, message: Message) => void;
  private readonly createId: () => string;
  private readonly now: () => Date;

  private items: Item[] = [];
  private snapshot: readonly OutboxEntry[] = [];
  private readonly listeners = new Set<() => void>();

  constructor(options: OutboxOptions) {
    this.transport = options.transport;
    this.onDelivered = options.onDelivered;
    this.createId = options.createId ?? createClientMessageId;
    this.now = options.now ?? (() => new Date());
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): readonly OutboxEntry[] => this.snapshot;

  enqueue(input: EnqueueInput): string {
    const localId = this.createId();
    this.items.push({
      entry: {
        localId,
        chatId: input.chatId,
        content: input.content,
        replyToMessageId: input.replyToMessageId ?? null,
        createdAt: this.now().toISOString(),
        status: "sending",
        error: null,
      },
      phase: "queued",
    });
    this.publish();
    this.flush();
    return localId;
  }

  retry(localId: string): void {
    const item = this.find(localId);
    if (item?.phase !== "failed") {
      return;
    }
    this.update(item, "queued", null);
    this.flush();
  }

  discard(localId: string): void {
    const item = this.find(localId);
    if (item?.phase !== "failed") {
      return;
    }
    this.items = this.items.filter((candidate) => candidate !== item);
    this.publish();
  }

  clear(): void {
    this.items = [];
    this.publish();
  }

  flush(): void {
    if (!this.transport.isOpen()) {
      return;
    }
    for (const item of this.items) {
      if (item.phase === "queued") {
        this.send(item);
      }
    }
  }

  private send(item: Item): void {
    this.update(item, "inflight", null);
    this.transport
      .sendMessage({
        chat_id: item.entry.chatId,
        content: item.entry.content,
        reply_to_message_id: item.entry.replyToMessageId,
        client_message_id: item.entry.localId,
      })
      .then(
        (message) => {
          this.deliver(item, message);
        },
        (error: unknown) => {
          if (!this.items.includes(item)) {
            return;
          }
          if (
            isApiError(error) &&
            (error.code === CONNECTION_LOST || error.code === NOT_CONNECTED)
          ) {
            this.update(item, "queued", null);
            this.flush();
            return;
          }
          this.update(
            item,
            "failed",
            isApiError(error) ? error : new ApiError(0, UNKNOWN_ERROR, "Message was not sent"),
          );
        },
      );
  }

  private deliver(item: Item, message: Message): void {
    if (!this.items.includes(item)) {
      return;
    }
    this.items = this.items.filter((candidate) => candidate !== item);
    this.onDelivered(item.entry.localId, message);
    this.publish();
  }

  private find(localId: string): Item | undefined {
    return this.items.find((item) => item.entry.localId === localId);
  }

  private update(item: Item, phase: Phase, error: ApiError | null): void {
    item.phase = phase;
    item.entry = { ...item.entry, status: phase === "failed" ? "failed" : "sending", error };
    this.publish();
  }

  private publish(): void {
    this.snapshot = this.items.map((item) => item.entry);
    for (const listener of this.listeners) {
      listener();
    }
  }
}
