import { Fragment, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

import type { ReactionType } from "../../api/types";
import { formatDayChip } from "../../lib/time";
import type { FeedRow } from "./feed";
import type { Highlight } from "./highlightText";
import { MessageBubble, type MenuPoint } from "./MessageBubble";

interface MessageListProps {
  rows: FeedRow[];
  isGroup: boolean;
  currentUserId: string;
  nameOf: (userId: string) => string;
  readersOf: (row: FeedRow) => readonly string[];
  highlightFor: (row: FeedRow) => Highlight | null;
  onOpenMenu: (row: FeedRow, point: MenuPoint) => void;
  onToggleReaction: (messageId: number, reaction: ReactionType, add: boolean) => void;
  onRetry: (localId: string) => void;
  onDiscard: (localId: string) => void;
  onLeaveFeed: () => void;
  hasOlder: boolean;
  loadingOlder: boolean;
  olderFailed: boolean;
  onLoadOlder: () => void;
}

function useLoadWhenVisible(enabled: boolean, onVisible: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const callback = useRef(onVisible);

  useEffect(() => {
    callback.current = onVisible;
  }, [onVisible]);

  useEffect(() => {
    const element = ref.current;
    if (!enabled || element === null || typeof IntersectionObserver === "undefined") {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          callback.current();
        }
      },
      { rootMargin: "400px 0px 0px 0px" },
    );
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [enabled]);

  return ref;
}

function menuPointFor(element: HTMLElement): MenuPoint {
  const rect = element.getBoundingClientRect();
  return { x: rect.left + 16, y: rect.bottom - 8 };
}

export function MessageList({
  rows,
  isGroup,
  currentUserId,
  nameOf,
  readersOf,
  highlightFor,
  onOpenMenu,
  onToggleReaction,
  onRetry,
  onDiscard,
  onLeaveFeed,
  hasOlder,
  loadingOlder,
  olderFailed,
  onLoadOlder,
}: MessageListProps) {
  const sentinel = useLoadWhenVisible(hasOlder && !loadingOlder && !olderFailed, onLoadOlder);
  const listRef = useRef<HTMLOListElement>(null);
  const helpId = useId();
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const focusableKey =
    activeKey !== null && rows.some((row) => row.item.key === activeKey)
      ? activeKey
      : rows.at(-1)?.item.key;

  const articles = () =>
    Array.from(listRef.current?.querySelectorAll<HTMLElement>("article[data-message-key]") ?? []);

  const onKeyDown = (event: KeyboardEvent<HTMLOListElement>) => {
    const target = event.target as HTMLElement;
    if (target.tagName !== "ARTICLE") {
      return;
    }
    const list = articles();
    const index = list.indexOf(target);
    const focusAt = (next: number) => {
      const element = list[Math.max(0, Math.min(list.length - 1, next))];
      element?.focus();
      element?.scrollIntoView({ block: "nearest" });
    };
    const openMenu = () => {
      const row = rows.find((candidate) => candidate.item.key === target.dataset.messageKey);
      if (row?.item.id != null && !row.item.deleted) {
        onOpenMenu(row, menuPointFor(target));
      }
    };
    switch (event.key) {
      case "ArrowUp":
        event.preventDefault();
        if (index === 0 && hasOlder && !loadingOlder) {
          onLoadOlder();
        }
        focusAt(index - 1);
        break;
      case "ArrowDown":
        event.preventDefault();
        focusAt(index + 1);
        break;
      case "Home":
        event.preventDefault();
        focusAt(0);
        break;
      case "End":
        event.preventDefault();
        focusAt(list.length - 1);
        break;
      case "Enter":
      case "ContextMenu":
        event.preventDefault();
        openMenu();
        break;
      case "F10":
        if (event.shiftKey) {
          event.preventDefault();
          openMenu();
        }
        break;
      case "Escape":
        event.preventDefault();
        onLeaveFeed();
        break;
      default:
        break;
    }
  };

  return (
    <>
      {hasOlder && (
        <div ref={sentinel} className="flex justify-center pt-3">
          <button
            type="button"
            disabled={loadingOlder}
            onClick={onLoadOlder}
            className="rounded-pill px-3 py-1 text-sm font-semibold text-accent hover:bg-accent-soft disabled:text-text-3"
          >
            {loadingOlder
              ? "Loading older messages…"
              : olderFailed
                ? "Couldn't load older messages. Try again"
                : "Load older messages"}
          </button>
        </div>
      )}
      <ol
        ref={listRef}
        aria-label="Messages"
        aria-describedby={helpId}
        onKeyDown={onKeyDown}
        className="m-0 list-none p-0"
      >
        {rows.map((row) => (
          <Fragment key={row.item.key}>
            {row.newDay && (
              <li className="mt-[22px] mb-2 flex justify-center">
                <span className="rounded-pill bg-sunken px-3 py-1 text-xs font-medium text-text-2">
                  {formatDayChip(new Date(row.item.createdAt))}
                </span>
              </li>
            )}
            <li>
              <MessageBubble
                row={row}
                isGroup={isGroup}
                currentUserId={currentUserId}
                nameOf={nameOf}
                readBy={readersOf(row)}
                highlight={highlightFor(row)}
                focusable={row.item.key === focusableKey}
                onFocus={setActiveKey}
                onOpenMenu={onOpenMenu}
                onToggleReaction={onToggleReaction}
                onRetry={onRetry}
                onDiscard={onDiscard}
              />
            </li>
          </Fragment>
        ))}
      </ol>
      <p id={helpId} className="sr-only">
        Use the up and down arrow keys to move between messages. Press Enter for message actions.
      </p>
    </>
  );
}
