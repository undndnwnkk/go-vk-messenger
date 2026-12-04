import type { ReactionType } from "../../api/types";
import { Avatar } from "../../components/Avatar";
import { Icon } from "../../components/Icon";
import { nameColor } from "../../lib/avatarPalette";
import { formatClock } from "../../lib/time";
import type { FeedRow } from "./feed";

const reactionEmoji: Record<ReactionType, string> = {
  like: "👍",
  heart: "❤️",
  laugh: "😂",
  wow: "😮",
  sad: "😢",
  angry: "😠",
};

interface MessageBubbleProps {
  row: FeedRow;
  isGroup: boolean;
  currentUserId: string;
  nameOf: (userId: string) => string;
  onRetry: (localId: string) => void;
}

function bubbleRadius(own: boolean, first: boolean, last: boolean): string {
  if (first && last) {
    return "rounded-[18px]";
  }
  if (own) {
    if (first) return "rounded-[18px_18px_5px_18px]";
    if (last) return "rounded-[18px_5px_18px_18px]";
    return "rounded-[18px_5px_5px_18px]";
  }
  if (first) return "rounded-[18px_18px_18px_5px]";
  if (last) return "rounded-[5px_18px_18px_18px]";
  return "rounded-[5px_18px_18px_5px]";
}

function StatusMark({ status }: { status: FeedRow["item"]["status"] }) {
  if (status === "failed") {
    return (
      <>
        <span className="font-semibold text-danger">Not sent</span>
        <span className="text-danger">
          <Icon name="alert" size={14} strokeWidth={2} />
        </span>
      </>
    );
  }
  return (
    <>
      <Icon name={status === "sending" ? "clock" : "check"} size={14} strokeWidth={2} />
      <span className="sr-only">{status === "sending" ? "Sending" : "Sent"}</span>
    </>
  );
}

export function MessageBubble({
  row,
  isGroup,
  currentUserId,
  nameOf,
  onRetry,
}: MessageBubbleProps) {
  const { item, own, firstInCluster, lastInCluster } = row;
  const showPeerDetails = isGroup && !own;
  const senderName = own ? "You" : nameOf(item.senderId);
  const time = <time dateTime={item.createdAt}>{formatClock(new Date(item.createdAt))}</time>;
  const meta = own ? "text-bubble-out-meta" : "text-text-3";

  let bubble;
  if (item.deleted) {
    bubble = (
      <div
        className={`flex items-center gap-2 border border-dashed border-border-input px-3 py-2 text-md text-text-3 ${bubbleRadius(own, firstInCluster, lastInCluster)}`}
      >
        <Icon name="trash" size={15} />
        <span className="italic">This message was deleted</span>
        <span className="inline-flex flex-none items-center gap-1 text-xs leading-5 whitespace-nowrap">
          {time}
        </span>
      </div>
    );
  } else {
    const colors = own
      ? "border border-transparent bg-bubble-out text-bubble-out-text"
      : "border border-bubble-in-border bg-bubble-in text-text";
    const reply = item.replyTo;
    bubble = (
      <div
        className={`min-w-0 px-3 py-2 ${colors} ${bubbleRadius(own, firstInCluster, lastInCluster)}`}
      >
        {reply && (
          <div
            className={`mb-1.5 flex min-w-0 flex-col gap-px rounded-sm px-2.5 py-1.5 ${own ? "bg-quote-out" : "bg-quote-in"}`}
          >
            <div className="flex items-center gap-1.5 text-xs font-semibold text-accent">
              <Icon name="reply" size={13} strokeWidth={2} />
              <span>{reply.sender_id === currentUserId ? "You" : nameOf(reply.sender_id)}</span>
            </div>
            <div
              className={`truncate text-sm ${own ? "text-bubble-out-meta" : "text-text-2"} ${reply.deleted ? "italic" : ""}`}
            >
              {reply.deleted ? "Message deleted" : reply.content}
            </div>
          </div>
        )}
        <div className="flex flex-wrap items-end justify-end gap-x-3">
          <span className="min-w-0 flex-[0_1_auto] text-md [overflow-wrap:anywhere] whitespace-pre-wrap">
            {item.content}
          </span>
          <span
            className={`inline-flex flex-none items-center gap-1 text-xs leading-5 whitespace-nowrap ${meta}`}
          >
            {item.edited && <span>edited</span>}
            {time}
            {own && <StatusMark status={item.status} />}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className={firstInCluster ? "mt-3.5" : "mt-[3px]"}>
      <div className={`flex items-end gap-2 ${own ? "justify-end" : "justify-start"}`}>
        {showPeerDetails &&
          (lastInCluster ? (
            <Avatar seed={item.senderId} name={senderName} size="sm" />
          ) : (
            <div className="w-8 flex-none" />
          ))}
        <div
          className={`flex max-w-[min(520px,85%)] min-w-0 flex-col desk:max-w-[min(520px,72%)] ${own ? "items-end" : "items-start"}`}
        >
          {showPeerDetails && firstInCluster ? (
            <div className={`mb-[3px] ml-3 text-xs font-semibold ${nameColor(item.senderId)}`}>
              {senderName}
            </div>
          ) : (
            <span className="sr-only">{senderName}:</span>
          )}
          {bubble}
          {!item.deleted && item.reactions.length > 0 && (
            <ul
              aria-label="Reactions"
              className={`mt-1 flex list-none flex-wrap gap-1.5 p-0 ${own ? "justify-end" : "justify-start"}`}
            >
              {item.reactions.map((reaction) => {
                const mine = reaction.user_ids.includes(currentUserId);
                return (
                  <li
                    key={reaction.reaction}
                    className={`inline-flex h-7 items-center gap-1.5 rounded-[14px] border px-2.5 text-sm font-semibold ${mine ? "border-accent bg-accent-soft text-on-accent-soft" : "border-border bg-surface text-text-2"}`}
                  >
                    <span aria-hidden="true" className="text-[14px] leading-none">
                      {reactionEmoji[reaction.reaction]}
                    </span>
                    <span className="sr-only">{reaction.reaction}</span>
                    {reaction.count}
                    {mine && <span className="sr-only">, including you</span>}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
      {item.status === "failed" && item.localId !== null && (
        <div className="mt-1.5 flex justify-end">
          <button
            type="button"
            onClick={() => {
              if (item.localId !== null) {
                onRetry(item.localId);
              }
            }}
            className="inline-flex h-touch items-center gap-2 rounded-md px-[18px] text-md font-semibold text-accent hover:bg-accent-soft"
          >
            <Icon name="retry" size={18} />
            Retry
          </button>
        </div>
      )}
    </div>
  );
}
