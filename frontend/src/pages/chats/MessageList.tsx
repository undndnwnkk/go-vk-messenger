import { Fragment, useEffect, useRef } from "react";

import { formatDayChip } from "../../lib/time";
import type { FeedRow } from "./feed";
import { MessageBubble } from "./MessageBubble";

interface MessageListProps {
  rows: FeedRow[];
  isGroup: boolean;
  currentUserId: string;
  nameOf: (userId: string) => string;
  onRetry: (localId: string) => void;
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

export function MessageList({
  rows,
  isGroup,
  currentUserId,
  nameOf,
  onRetry,
  hasOlder,
  loadingOlder,
  olderFailed,
  onLoadOlder,
}: MessageListProps) {
  const sentinel = useLoadWhenVisible(hasOlder && !loadingOlder && !olderFailed, onLoadOlder);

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
      <ol aria-label="Messages" className="m-0 list-none p-0">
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
                onRetry={onRetry}
              />
            </li>
          </Fragment>
        ))}
      </ol>
    </>
  );
}
