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
  afterId: number;
}

type Phase = "queued" | "inflight" | "unconfirmed" | "failed";

interface Item {
  entry: OutboxEntry;
  phase: Phase;
  afterId: number;
}

let sequence = 0;

function defaultId(): string {
  sequence += 1;
  return `local-${Date.now().toString(36)}-${sequence.toString()}`;
}

export class Outbox {
  private readonly transport: OutboxTransport;
  private readonly onDelivered: (localId: string, message: Message) => void;
  private readonly createId: () => string;
  private readonly now: () => Date;

  private items: Item[] = [];
  private snapshot: readonly OutboxEntry[] = [];
  private reconciling = false;
  private readonly listeners = new Set<() => void>();

  constructor(options: OutboxOptions) {
    this.transport = options.transport;
    this.onDelivered = options.onDelivered;
    this.createId = options.createId ?? defaultId;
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
      afterId: input.afterId,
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

  clear(): void {
    this.items = [];
    this.publish();
  }

  flush(): void {
    if (this.reconciling || !this.transport.isOpen()) {
      return;
    }
    for (const item of this.items) {
      if (item.phase === "queued") {
        this.send(item);
      }
    }
  }

  async reconcile(
    currentUserId: string,
    lookup: (chatId: string) => Promise<readonly Message[]>,
  ): Promise<void> {
    const unconfirmed = this.items.filter((item) => item.phase === "unconfirmed");
    if (unconfirmed.length === 0) {
      this.flush();
      return;
    }
    this.reconciling = true;
    try {
      const claimed = new Set<number>();
      const chatIds = [...new Set(unconfirmed.map((item) => item.entry.chatId))];
      const histories = new Map<string, readonly Message[]>();
      await Promise.all(
        chatIds.map(async (chatId) => {
          try {
            histories.set(chatId, await lookup(chatId));
          } catch {
            histories.set(chatId, []);
          }
        }),
      );
      for (const item of unconfirmed) {
        if (!this.items.includes(item) || item.phase !== "unconfirmed") {
          continue;
        }
        const history = histories.get(item.entry.chatId) ?? [];
        const delivered = history
          .filter(
            (message) =>
              message.sender_id === currentUserId &&
              message.id > item.afterId &&
              message.content === item.entry.content &&
              !claimed.has(message.id),
          )
          .reduce<Message | null>(
            (best, message) => (best === null || message.id < best.id ? message : best),
            null,
          );
        if (delivered === null) {
          this.update(item, "queued", null);
        } else {
          claimed.add(delivered.id);
          this.deliver(item, delivered);
        }
      }
    } finally {
      this.reconciling = false;
    }
    this.flush();
  }

  private send(item: Item): void {
    this.update(item, "inflight", null);
    this.transport
      .sendMessage({
        chat_id: item.entry.chatId,
        content: item.entry.content,
        reply_to_message_id: item.entry.replyToMessageId,
      })
      .then(
        (message) => {
          this.deliver(item, message);
        },
        (error: unknown) => {
          if (!this.items.includes(item)) {
            return;
          }
          if (isApiError(error) && error.code === CONNECTION_LOST) {
            this.update(item, "unconfirmed", null);
          } else if (isApiError(error) && error.code === NOT_CONNECTED) {
            this.update(item, "queued", null);
          } else {
            this.update(
              item,
              "failed",
              isApiError(error) ? error : new ApiError(0, UNKNOWN_ERROR, "Message was not sent"),
            );
          }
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
