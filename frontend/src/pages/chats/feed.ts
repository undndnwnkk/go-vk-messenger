import type { Message } from "../../api/types";
import { isSameDay } from "../../lib/time";
import type { OutboxEntry } from "../../realtime/Outbox";

export type DeliveryStatus = "sent" | "sending" | "failed";

export interface FeedMessage {
  key: string;
  id: number | null;
  localId: string | null;
  senderId: string;
  content: string;
  createdAt: string;
  edited: boolean;
  deleted: boolean;
  replyTo: Message["reply_to"];
  reactions: Message["reactions"];
  status: DeliveryStatus;
}

export interface FeedRow {
  item: FeedMessage;
  own: boolean;
  newDay: boolean;
  firstInCluster: boolean;
  lastInCluster: boolean;
}

function fromMessage(message: Message): FeedMessage {
  return {
    key: `m${message.id.toString()}`,
    id: message.id,
    localId: null,
    senderId: message.sender_id,
    content: message.content,
    createdAt: message.created_at,
    edited: message.edited,
    deleted: message.deleted,
    replyTo: message.reply_to,
    reactions: message.reactions,
    status: "sent",
  };
}

function fromEntry(
  entry: OutboxEntry,
  senderId: string,
  replyTo: Message["reply_to"],
): FeedMessage {
  return {
    key: entry.localId,
    id: null,
    localId: entry.localId,
    senderId,
    content: entry.content,
    createdAt: entry.createdAt,
    edited: false,
    deleted: false,
    replyTo,
    reactions: [],
    status: entry.status,
  };
}

function replySnapshot(message: Message | undefined): Message["reply_to"] {
  if (message === undefined) {
    return null;
  }
  return {
    id: message.id,
    sender_id: message.sender_id,
    content: message.content,
    edited: message.edited,
    edited_at: message.edited_at,
    deleted: message.deleted,
    deleted_at: message.deleted_at,
  };
}

export function buildFeed(
  newestFirst: readonly Message[],
  pending: readonly OutboxEntry[],
  currentUserId: string,
): FeedRow[] {
  const byId = new Map(newestFirst.map((message) => [message.id, message]));
  const items = [
    ...newestFirst.toReversed().map(fromMessage),
    ...pending.map((entry) =>
      fromEntry(
        entry,
        currentUserId,
        entry.replyToMessageId === null ? null : replySnapshot(byId.get(entry.replyToMessageId)),
      ),
    ),
  ];
  return items.map((item, index) => {
    const previous = items[index - 1];
    const next = items[index + 1];
    const created = new Date(item.createdAt);
    const newDay = previous === undefined || !isSameDay(new Date(previous.createdAt), created);
    const joinsPrevious = !newDay && previous.senderId === item.senderId;
    const joinsNext =
      next?.senderId === item.senderId && isSameDay(new Date(next.createdAt), created);
    return {
      item,
      own: item.senderId === currentUserId,
      newDay,
      firstInCluster: !joinsPrevious,
      lastInCluster: !joinsNext,
    };
  });
}
