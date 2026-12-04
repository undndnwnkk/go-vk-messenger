import { Link } from "react-router";

import type { Chat } from "../../api/types";
import { Avatar } from "../../components/Avatar";
import { Icon } from "../../components/Icon";
import { IconButton } from "../../components/IconButton";
import { MenuButton } from "../../components/MenuButton";
import { chatAvatarSeed, chatSubtitle, chatTitle } from "../../lib/chat";

interface ChatHeaderProps {
  chat: Chat | undefined;
  memberCount: number | undefined;
  onMuteChange: (muted: boolean) => void;
  onSearch: () => void;
  focusSearch: boolean;
  membersOpen: boolean;
  onToggleMembers: () => void;
}

function subtitle(chat: Chat, memberCount: number | undefined): string {
  if (chat.type === "group" && memberCount !== undefined) {
    return `${memberCount.toString()} ${memberCount === 1 ? "member" : "members"}`;
  }
  return chatSubtitle(chat);
}

export function ChatHeader({
  chat,
  memberCount,
  onMuteChange,
  onSearch,
  focusSearch,
  membersOpen,
  onToggleMembers,
}: ChatHeaderProps) {
  const title = chat ? chatTitle(chat) : "";
  return (
    <header className="flex h-header-mobile flex-none items-center gap-3 border-b border-border bg-surface pr-3 pl-2 desk:h-header desk:pl-6">
      <Link
        to="/chats"
        aria-label="Back to chats"
        className="flex size-touch flex-none items-center justify-center rounded-md text-text-2 desk:hidden"
      >
        <Icon name="back" />
      </Link>
      {chat ? (
        <Avatar
          seed={chatAvatarSeed(chat)}
          name={title}
          size="md"
          shape={chat.type === "group" ? "square" : "round"}
        />
      ) : (
        <div className="size-avatar-md flex-none animate-pulse rounded-md bg-skeleton" />
      )}
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-1.5">
          <h1 className="m-0 truncate text-[16px] leading-[22px] font-semibold">{title}</h1>
          {chat?.muted && (
            <span className="flex-none text-text-3">
              <Icon name="muted" size={16} />
              <span className="sr-only">Muted</span>
            </span>
          )}
        </div>
        {chat && <div className="text-sm text-text-3">{subtitle(chat, memberCount)}</div>}
      </div>
      {chat && (
        <IconButton
          label="Search in conversation"
          icon="search"
          autoFocus={focusSearch}
          onClick={onSearch}
        />
      )}
      {chat?.type === "group" && (
        <IconButton
          label="Group members"
          icon="group"
          aria-expanded={membersOpen}
          onClick={onToggleMembers}
          className={membersOpen ? "bg-row-active" : ""}
        />
      )}
      {chat && (
        <MenuButton
          label="More options"
          icon="more"
          actions={[
            chat.muted
              ? {
                  id: "unmute",
                  label: "Unmute notifications",
                  icon: "bell",
                  onSelect: () => {
                    onMuteChange(false);
                  },
                }
              : {
                  id: "mute",
                  label: "Mute notifications",
                  icon: "muted",
                  onSelect: () => {
                    onMuteChange(true);
                  },
                },
          ]}
        />
      )}
    </header>
  );
}
