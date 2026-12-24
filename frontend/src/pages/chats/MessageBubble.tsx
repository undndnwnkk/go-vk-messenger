import { useRef, type PointerEvent } from "react";

import type { ReactionType } from "../../api/types";
import { Avatar } from "../../components/Avatar";
import { Icon } from "../../components/Icon";
import { nameColor } from "../../lib/avatarPalette";
import { reactionEmoji } from "../../lib/reactions";
import { formatClock } from "../../lib/time";
import type { FeedRow } from "./feed";
import { highlightText, type Highlight } from "./highlightText";

const LONG_PRESS_MS = 500;

export interface MenuPoint {
  x: number;
  y: number;
}

interface MessageBubbleProps {
  row: FeedRow;
  isGroup: boolean;
  currentUserId: string;
  nameOf: (userId: string) => string;
  readBy: readonly string[];
  highlight: Highlight | null;
  focusable: boolean;
  onFocus: (key: string) => void;
  onOpenMenu: (row: FeedRow, point: MenuPoint) => void;
  onToggleReaction: (messageId: number, reaction: ReactionType, add: boolean) => void;
  onRetry: (localId: string) => void;
  onDiscard: (localId: string) => void;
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

function readLabel(readBy: readonly string[], isGroup: boolean): string {
  if (!isGroup) {
    return "Read";
  }
  return `Read by ${readBy.join(", ")}`;
}

function StatusMark({
  status,
  readBy,
  isGroup,
}: {
  status: FeedRow["item"]["status"];
  readBy: readonly string[];
  isGroup: boolean;
}) {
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
  if (status === "sending") {
    return (
      <>
        <Icon name="clock" size={14} strokeWidth={2} />
        <span className="sr-only">Sending</span>
      </>
    );
  }
  if (readBy.length > 0) {
    const label = readLabel(readBy, isGroup);
    return (
      <span title={label} className="inline-flex text-accent">
        <Icon name="checks" size={16} strokeWidth={2} />
        <span className="sr-only">{label}</span>
      </span>
    );
  }
  return (
    <>
      <Icon name="check" size={14} strokeWidth={2} />
      <span className="sr-only">Sent</span>
    </>
  );
}

export function MessageBubble({
  row,
  isGroup,
  currentUserId,
  nameOf,
  readBy,
  highlight,
  focusable,
  onFocus,
  onOpenMenu,
  onToggleReaction,
  onRetry,
  onDiscard,
}: MessageBubbleProps) {
  const { item, own, firstInCluster, lastInCluster } = row;
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showPeerDetails = isGroup && !own;
  const senderName = own ? "You" : nameOf(item.senderId);
  const clock = formatClock(new Date(item.createdAt));
  const time = <time dateTime={item.createdAt}>{clock}</time>;
  const meta = own ? "text-bubble-out-meta" : "text-text-3";
  const actionable = item.id !== null && !item.deleted;
  const messageId = item.id;

  const cancelPress = () => {
    if (pressTimer.current !== null) {
      clearTimeout(pressTimer.current);
      pressTimer.current = null;
    }
  };

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (!actionable || event.pointerType !== "touch") {
      return;
    }
    const point = { x: event.clientX, y: event.clientY };
    cancelPress();
    pressTimer.current = setTimeout(() => {
      pressTimer.current = null;
      onOpenMenu(row, point);
    }, LONG_PRESS_MS);
  };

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
        className={`max-w-full min-w-0 px-3 py-2 ${colors} ${bubbleRadius(own, firstInCluster, lastInCluster)}`}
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
        <div className="flex flex-wrap items-end gap-x-3">
          <span className="min-w-0 flex-[0_1_auto] text-md [overflow-wrap:anywhere] whitespace-pre-wrap">
            {highlightText(item.content, highlight)}
          </span>
          <span
            className={`ml-auto inline-flex flex-none items-center gap-1 text-xs leading-5 whitespace-nowrap ${meta}`}
          >
            {item.edited && <span>edited</span>}
            {time}
            {own && <StatusMark status={item.status} readBy={readBy} isGroup={isGroup} />}
          </span>
        </div>
      </div>
    );
  }

  return (
    <article
      data-message-key={item.key}
      data-message-id={item.id ?? undefined}
      tabIndex={focusable ? 0 : -1}
      aria-label={`${own ? "You" : senderName}, ${clock}`}
      onFocus={(event) => {
        if (event.target === event.currentTarget) {
          onFocus(item.key);
        }
      }}
      onContextMenu={(event) => {
        if (!actionable) {
          return;
        }
        event.preventDefault();
        cancelPress();
        onOpenMenu(row, { x: event.clientX, y: event.clientY });
      }}
      onPointerDown={onPointerDown}
      onPointerUp={cancelPress}
      onPointerCancel={cancelPress}
      onPointerLeave={cancelPress}
      className={`group/message rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-focus-ring ${firstInCluster ? "mt-3.5" : "mt-[3px]"}`}
    >
      <div className={`flex items-end gap-2 ${own ? "justify-end" : "justify-start"}`}>
        {showPeerDetails &&
          (lastInCluster ? (
            <Avatar seed={item.senderId} name={senderName} size="sm" />
          ) : (
            <div className="w-8 flex-none" />
          ))}
        {own && actionable && (
          <ActionsButton
            onOpen={(point) => {
              onOpenMenu(row, point);
            }}
          />
        )}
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
          {!item.deleted && item.reactions.length > 0 && messageId !== null && (
            <ul
              aria-label="Reactions"
              className={`mt-1 flex list-none flex-wrap gap-1.5 p-0 ${own ? "justify-end" : "justify-start"}`}
            >
              {item.reactions.map((reaction) => {
                const mine = reaction.user_ids.includes(currentUserId);
                const names = reaction.user_ids.map((id) =>
                  id === currentUserId ? "You" : nameOf(id),
                );
                return (
                  <li key={reaction.reaction}>
                    <button
                      type="button"
                      aria-pressed={mine}
                      aria-label={`${reactionEmoji[reaction.reaction]} ${reaction.count.toString()}`}
                      title={names.join(", ")}
                      onClick={() => {
                        onToggleReaction(messageId, reaction.reaction, !mine);
                      }}
                      className={`inline-flex h-7 items-center gap-1.5 rounded-[14px] border px-2.5 text-sm font-semibold ${mine ? "border-accent bg-accent-soft text-on-accent-soft" : "border-border bg-surface text-text-2 hover:bg-row-hover"}`}
                    >
                      <span aria-hidden="true" className="text-[14px] leading-none">
                        {reactionEmoji[reaction.reaction]}
                      </span>
                      {reaction.count}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        {!own && actionable && (
          <ActionsButton
            onOpen={(point) => {
              onOpenMenu(row, point);
            }}
          />
        )}
      </div>
      {item.status === "failed" && item.localId !== null && (
        <FailedActions localId={item.localId} onRetry={onRetry} onDiscard={onDiscard} />
      )}
    </article>
  );
}

function ActionsButton({ onOpen }: { onOpen: (point: MenuPoint) => void }) {
  return (
    <button
      type="button"
      aria-label="Message actions"
      tabIndex={-1}
      onClick={(event) => {
        const rect = event.currentTarget.getBoundingClientRect();
        onOpen({ x: rect.left, y: rect.bottom + 4 });
      }}
      className="mb-1 hidden size-8 flex-none items-center justify-center self-center rounded-md text-text-3 opacity-0 group-focus-within/message:opacity-100 group-hover/message:opacity-100 hover:bg-row-hover desk:flex"
    >
      <Icon name="more" size={18} />
    </button>
  );
}

function FailedActions({
  localId,
  onRetry,
  onDiscard,
}: {
  localId: string;
  onRetry: (localId: string) => void;
  onDiscard: (localId: string) => void;
}) {
  return (
    <div className="mt-1.5 flex justify-end gap-1">
      <button
        type="button"
        onClick={() => {
          onDiscard(localId);
        }}
        className="inline-flex h-touch items-center gap-2 rounded-md px-3 text-md font-semibold text-text-2 hover:bg-row-hover"
      >
        <Icon name="trash" size={18} />
        Discard
      </button>
      <button
        type="button"
        onClick={() => {
          onRetry(localId);
        }}
        className="inline-flex h-touch items-center gap-2 rounded-md px-[18px] text-md font-semibold text-accent hover:bg-accent-soft"
      >
        <Icon name="retry" size={18} />
        Retry
      </button>
    </div>
  );
}
