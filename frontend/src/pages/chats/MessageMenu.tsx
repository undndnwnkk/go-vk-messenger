import { useEffect, useRef, type CSSProperties, type KeyboardEvent } from "react";

import type { ReactionType } from "../../api/types";
import { Icon, type IconName } from "../../components/Icon";
import { reactionEmoji, reactionOrder } from "../../lib/reactions";
import type { FeedMessage } from "./feed";

export interface MessageMenuTarget {
  item: FeedMessage;
  own: boolean;
  x: number;
  y: number;
}

interface MessageMenuProps {
  target: MessageMenuTarget;
  currentUserId: string;
  onReact: (reaction: ReactionType, add: boolean) => void;
  onReply: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onClose: (restoreFocus: boolean) => void;
}

const MENU_WIDTH = 232;
const ITEM_HEIGHT = 44;
const REACTIONS_HEIGHT = 58;

interface Action {
  id: "reply" | "react" | "edit" | "delete";
  label: string;
  icon: IconName;
  danger?: boolean;
}

export function MessageMenu({
  target,
  currentUserId,
  onReact,
  onReply,
  onEdit,
  onDelete,
  onClose,
}: MessageMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  const { item, own } = target;
  const mine = new Set(
    item.reactions
      .filter((reaction) => reaction.user_ids.includes(currentUserId))
      .map((reaction) => reaction.reaction),
  );

  const actions: Action[] = [
    { id: "reply", label: "Reply", icon: "reply" },
    { id: "react", label: "React…", icon: "react" },
  ];
  if (own) {
    actions.push(
      { id: "edit", label: "Edit", icon: "edit" },
      { id: "delete", label: "Delete", icon: "trash", danger: true },
    );
  }

  const run = (action: Action) => {
    switch (action.id) {
      case "react":
        menuRef.current?.querySelector<HTMLElement>("[data-reaction]")?.focus();
        return;
      case "reply":
        onClose(false);
        onReply();
        return;
      case "edit":
        onClose(false);
        onEdit();
        return;
      case "delete":
        onClose(true);
        onDelete();
        return;
    }
  };

  const height = REACTIONS_HEIGHT + 8 + actions.length * ITEM_HEIGHT + 8;
  const left = Math.max(8, Math.min(target.x, window.innerWidth - MENU_WIDTH - 8));
  const top = Math.max(8, Math.min(target.y, window.innerHeight - height - 8));
  const position = { "--menu-x": `${left}px`, "--menu-y": `${top}px` } as CSSProperties;

  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]:not([data-reaction])')?.focus();
    const onPointerDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) {
        closeRef.current(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, []);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const list = Array.from(
      menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [],
    );
    const index = list.indexOf(document.activeElement as HTMLElement);
    const focusAt = (next: number) => {
      list[(next + list.length) % list.length]?.focus();
    };
    switch (event.key) {
      case "ArrowDown":
      case "ArrowRight":
        event.preventDefault();
        focusAt(index + 1);
        break;
      case "ArrowUp":
      case "ArrowLeft":
        event.preventDefault();
        focusAt(index - 1);
        break;
      case "Home":
        event.preventDefault();
        focusAt(0);
        break;
      case "End":
        event.preventDefault();
        focusAt(list.length - 1);
        break;
      case "Escape":
        event.preventDefault();
        event.stopPropagation();
        onClose(true);
        break;
      case "Tab":
        event.preventDefault();
        onClose(true);
        break;
      default:
        break;
    }
  };

  return (
    <>
      <div
        aria-hidden="true"
        className="fixed inset-0 z-30 bg-overlay desk:hidden"
        onClick={() => {
          onClose(false);
        }}
      />
      <div
        ref={menuRef}
        role="menu"
        aria-label="Message actions"
        onKeyDown={onKeyDown}
        style={position}
        className="fixed inset-x-0 bottom-0 z-40 flex flex-col gap-3 rounded-t-[24px] bg-surface px-4 pt-2 pb-6 shadow-pop desk:inset-x-auto desk:top-(--menu-y) desk:bottom-auto desk:left-(--menu-x) desk:w-[232px] desk:gap-2 desk:rounded-none desk:bg-transparent desk:p-0 desk:shadow-none"
      >
        <div
          aria-hidden="true"
          className="my-1 h-1 w-10 self-center rounded-xs bg-border-input desk:hidden"
        />
        {!item.deleted && (
          <div
            aria-hidden="true"
            className={`truncate rounded-[14px] px-3.5 py-2.5 text-md desk:hidden ${own ? "bg-bubble-out text-bubble-out-text" : "border border-bubble-in-border bg-bubble-in"}`}
          >
            {item.content}
          </div>
        )}
        <div
          role="group"
          aria-label="Quick reactions"
          className="flex items-center justify-between rounded-[28px] border border-border bg-surface-2 px-1.5 py-1 desk:rounded-[26px] desk:bg-surface desk:p-1 desk:shadow-pop"
        >
          {reactionOrder.map((reaction) => {
            const active = mine.has(reaction);
            return (
              <button
                key={reaction}
                type="button"
                role="menuitem"
                tabIndex={-1}
                data-reaction={reaction}
                aria-label={`${active ? "Remove" : "React with"} ${reactionEmoji[reaction]}`}
                onClick={() => {
                  onClose(true);
                  onReact(reaction, !active);
                }}
                className={`flex size-[46px] items-center justify-center rounded-full text-[22px] leading-none outline-none hover:bg-row-hover focus-visible:bg-row-hover desk:size-10 ${active ? "bg-accent-soft" : ""}`}
              >
                {reactionEmoji[reaction]}
              </button>
            );
          })}
        </div>
        <div className="flex flex-col desk:rounded-[14px] desk:border desk:border-border desk:bg-surface desk:p-1 desk:shadow-pop">
          {actions.map((action) => (
            <button
              key={action.id}
              type="button"
              role="menuitem"
              tabIndex={-1}
              onClick={() => {
                run(action);
              }}
              className={`flex h-[52px] w-full items-center gap-4 rounded-[12px] px-4 text-left text-[16px] font-medium outline-none hover:bg-row-hover focus-visible:bg-row-hover desk:h-touch desk:gap-3 desk:rounded-[10px] desk:px-3 desk:text-md ${action.danger ? "text-danger" : "text-text"}`}
            >
              <Icon name={action.icon} />
              <span>{action.label}</span>
            </button>
          ))}
        </div>
      </div>
    </>
  );
}
