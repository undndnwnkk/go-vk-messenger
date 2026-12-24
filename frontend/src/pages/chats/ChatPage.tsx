import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router";

import { flattenMessages } from "../../api/cache";
import { errorMessage, isApiError } from "../../api/errors";
import {
  useDeleteMessage,
  useEditMessage,
  useMarkChatRead,
  useSetChatMute,
  useToggleReaction,
} from "../../api/mutations";
import { chatQuery, membersQuery, messagesQuery } from "../../api/queries";
import type { ReactionType } from "../../api/types";
import { useAuth } from "../../auth/useAuth";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { ErrorState } from "../../components/ErrorState";
import { Icon } from "../../components/Icon";
import { RefreshNotice } from "../../components/RefreshNotice";
import { StatePanel } from "../../components/StatePanel";
import { useDocumentVisible } from "../../lib/useDocumentVisible";
import { useOutboxEntries, useRealtime } from "../../realtime/useRealtime";
import { ChatHeader } from "./ChatHeader";
import { ChatSearchBar } from "./ChatSearchBar";
import { Composer, type ComposerContext } from "./Composer";
import { buildFeed, type FeedMessage, type FeedRow } from "./feed";
import { GroupInfoPanel } from "./GroupInfoPanel";
import type { Highlight } from "./highlightText";
import type { MenuPoint } from "./MessageBubble";
import { MessageList } from "./MessageList";
import { MessageMenu, type MessageMenuTarget } from "./MessageMenu";
import { useChatSearch } from "./useChatSearch";
import { useIncomingAnnouncement } from "./useIncomingAnnouncement";

type ComposerMode = { kind: "reply" | "edit"; message: FeedMessage } | null;

function isMissingChat(error: unknown): boolean {
  return isApiError(error) && (error.status === 404 || error.code === "invalid_id");
}

function MessageSkeleton() {
  const widths = ["w-2/5", "w-1/2", "w-1/3", "w-3/5", "w-1/4"];
  return (
    <div aria-hidden="true" className="flex flex-col gap-3 pt-6">
      {widths.map((width, index) => (
        <div key={width} className={`flex ${index % 2 === 0 ? "justify-start" : "justify-end"}`}>
          <div className={`h-10 animate-pulse rounded-lg bg-skeleton ${width}`} />
        </div>
      ))}
    </div>
  );
}

function ActionAlert({ message, onDismiss }: { message: string; onDismiss: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-none items-center gap-2 border-b border-border bg-danger-soft px-4 py-2 text-base text-danger desk:px-6"
    >
      <Icon name="alert" size={18} />
      <span className="min-w-0 flex-1">{message}</span>
      <button type="button" onClick={onDismiss} className="flex-none font-semibold underline">
        Dismiss
      </button>
    </div>
  );
}

function focusMessage(key: string) {
  document.querySelector<HTMLElement>(`article[data-message-key="${CSS.escape(key)}"]`)?.focus();
}

export function ChatRoute() {
  const { id = "" } = useParams();
  return <ChatPage key={id} id={id} />;
}

function ChatPage({ id }: { id: string }) {
  const { user } = useAuth();
  const currentUserId = user?.id ?? "";
  const chat = useQuery(chatQuery(id));
  const isGroup = chat.data?.type === "group";
  const members = useQuery({ ...membersQuery(id), enabled: chat.data !== undefined });
  const messages = useInfiniteQuery(messagesQuery(id));
  const pending = useOutboxEntries(id);
  const { send, retry, discard } = useRealtime();
  const { mutate: markRead } = useMarkChatRead();
  const setMute = useSetChatMute(id);
  const editMessage = useEditMessage(id);
  const deleteMessage = useDeleteMessage(id);
  const toggleReaction = useToggleReaction(id);
  const visible = useDocumentVisible();
  const search = useChatSearch(id);
  const scroller = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const [draft, setDraft] = useState("");
  const [editDraft, setEditDraft] = useState("");
  const [mode, setMode] = useState<ComposerMode>(null);
  const [menu, setMenu] = useState<MessageMenuTarget | null>(null);
  const [deleting, setDeleting] = useState<FeedMessage | null>(null);
  const [membersOpen, setMembersOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [searchClosed, setSearchClosed] = useState(false);

  const serverMessages = useMemo(() => flattenMessages(messages.data), [messages.data]);
  const newestMessageId = serverMessages[0]?.id;
  const lastReadId = chat.data?.last_read_message_id ?? 0;
  const unread = chat.data?.unread_count ?? 0;

  useEffect(() => {
    if (!visible || newestMessageId === undefined) {
      return;
    }
    if (unread === 0 && lastReadId >= newestMessageId) {
      return;
    }
    markRead({ chatId: id, messageId: newestMessageId });
  }, [id, visible, newestMessageId, unread, lastReadId, markRead]);

  const peer = chat.data?.peer;
  const names = useMemo(() => {
    const map = new Map<string, string>();
    if (peer) {
      map.set(peer.id, peer.username);
    }
    for (const member of members.data ?? []) {
      map.set(member.user_id, member.username);
    }
    return map;
  }, [peer, members.data]);
  const nameOf = useCallback((userId: string) => names.get(userId) ?? "Member", [names]);

  const announcement = useIncomingAnnouncement(id, currentUserId, nameOf);

  const rows = useMemo(
    () => buildFeed(serverMessages, pending, currentUserId),
    [serverMessages, pending, currentUserId],
  );

  const readers = useMemo(
    () => (members.data ?? []).filter((member) => member.user_id !== currentUserId),
    [members.data, currentUserId],
  );
  const readersOf = useCallback(
    (row: FeedRow): readonly string[] => {
      const messageId = row.item.id;
      if (!row.own || messageId === null || row.item.deleted) {
        return [];
      }
      return readers
        .filter((member) => (member.last_read_message_id ?? 0) >= messageId)
        .map((member) => member.username);
    },
    [readers],
  );

  const matchIds = useMemo(
    () => new Set(search.matches.map((match) => match.id)),
    [search.matches],
  );
  const currentMatchId = search.current?.id;
  const highlightFor = useCallback(
    (row: FeedRow): Highlight | null =>
      row.item.id !== null && matchIds.has(row.item.id)
        ? { query: search.query, current: row.item.id === currentMatchId }
        : null,
    [matchIds, search.query, currentMatchId],
  );

  const { hasNextPage, isFetchingNextPage, fetchNextPage } = messages;
  useEffect(() => {
    if (currentMatchId === undefined) {
      return;
    }
    if (!serverMessages.some((message) => message.id === currentMatchId)) {
      if (hasNextPage && !isFetchingNextPage) {
        void fetchNextPage();
      }
      return;
    }
    document
      .querySelector(`article[data-message-id="${currentMatchId.toString()}"]`)
      ?.scrollIntoView({ block: "center" });
  }, [currentMatchId, serverMessages, hasNextPage, isFetchingNextPage, fetchNextPage]);

  const focusComposer = () => {
    inputRef.current?.focus();
  };

  useEffect(() => {
    if (mode !== null) {
      inputRef.current?.focus();
    }
  }, [mode]);

  const startMode = (next: NonNullable<ComposerMode>) => {
    editMessage.reset();
    if (next.kind === "edit") {
      setEditDraft(next.message.content);
    }
    setMode(next);
  };

  const closeMenu = useCallback(
    (restoreFocus: boolean) => {
      const key = menu?.item.key;
      setMenu(null);
      if (restoreFocus && key !== undefined) {
        focusMessage(key);
      }
    },
    [menu],
  );

  const openMenu = useCallback((row: FeedRow, point: MenuPoint) => {
    setMenu({ item: row.item, own: row.own, x: point.x, y: point.y });
  }, []);

  const react = (messageId: number, reaction: ReactionType, add: boolean) => {
    toggleReaction.mutate(
      { messageId, reaction, add },
      {
        onError: (error) => {
          setNotice(`Couldn't update the reaction. ${errorMessage(error)}`);
        },
      },
    );
  };

  const handleSubmit = (content: string) => {
    if (mode?.kind === "edit") {
      const messageId = mode.message.id;
      if (messageId === null || content === mode.message.content) {
        setMode(null);
        return;
      }
      editMessage.mutate(
        { messageId, content },
        {
          onSuccess: () => {
            setMode(null);
            setEditDraft("");
          },
        },
      );
      return;
    }
    send({
      chatId: id,
      content,
      replyToMessageId: mode?.kind === "reply" ? mode.message.id : null,
    });
    setDraft("");
    setMode(null);
    if (scroller.current !== null) {
      scroller.current.scrollTop = 0;
    }
  };

  const editLast = () => {
    const last = rows.findLast((row) => row.own && row.item.id !== null && !row.item.deleted);
    if (last !== undefined) {
      startMode({ kind: "edit", message: last.item });
    }
  };

  if (chat.isError && isMissingChat(chat.error)) {
    return (
      <StatePanel
        visual={null}
        title="Chat not found"
        description="This chat doesn't exist or you're not a member."
      >
        <Link
          to="/chats"
          className="inline-flex h-touch items-center justify-center rounded-md border border-border-input bg-surface font-semibold text-text no-underline"
        >
          Back to chats
        </Link>
      </StatePanel>
    );
  }
  if (chat.isLoadingError) {
    return (
      <ErrorState
        title="Chat didn't load"
        description="This conversation could not be opened right now."
        error={chat.error}
        onRetry={() => void chat.refetch()}
        retryLabel="Retry"
      />
    );
  }

  let body;
  if (messages.isPending) {
    body = <MessageSkeleton />;
  } else if (messages.isLoadingError) {
    body = (
      <ErrorState
        title="Messages didn't load"
        description="This conversation could not be opened right now. Your messages are safe."
        error={messages.error}
        onRetry={() => void messages.refetch()}
        retryLabel="Retry"
      />
    );
  } else if (rows.length === 0) {
    body = <p className="py-10 text-center text-base text-text-3">No messages yet. Say hello!</p>;
  } else {
    body = (
      <MessageList
        rows={rows}
        isGroup={isGroup}
        currentUserId={currentUserId}
        nameOf={nameOf}
        readersOf={readersOf}
        highlightFor={highlightFor}
        onOpenMenu={openMenu}
        onToggleReaction={react}
        onRetry={retry}
        onDiscard={discard}
        onLeaveFeed={focusComposer}
        hasOlder={messages.hasNextPage}
        loadingOlder={messages.isFetchingNextPage}
        olderFailed={messages.isFetchNextPageError}
        onLoadOlder={() => void messages.fetchNextPage()}
      />
    );
  }

  const composerContext: ComposerContext | null =
    mode === null
      ? null
      : {
          kind: mode.kind,
          title:
            mode.kind === "edit"
              ? "Editing message"
              : `Replying to ${mode.message.senderId === currentUserId ? "yourself" : nameOf(mode.message.senderId)}`,
          snippet: mode.message.content,
        };

  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col">
        {search.open ? (
          <ChatSearchBar
            search={search}
            onClose={() => {
              search.close();
              setSearchClosed(true);
            }}
          />
        ) : (
          <ChatHeader
            chat={chat.data}
            memberCount={isGroup ? members.data?.length : undefined}
            onMuteChange={(muted) => {
              setMute.mutate(muted);
            }}
            onSearch={search.start}
            focusSearch={searchClosed}
            membersOpen={membersOpen}
            onToggleMembers={() => {
              setMembersOpen((open) => !open);
            }}
          />
        )}
        {setMute.isError && (
          <ActionAlert
            message={`Couldn't update notifications. ${errorMessage(setMute.error)}`}
            onDismiss={() => {
              setMute.reset();
            }}
          />
        )}
        {(chat.isRefetchError || messages.isRefetchError) && (
          <RefreshNotice
            message="Couldn't refresh this chat."
            onRetry={() => {
              void chat.refetch();
              void messages.refetch();
            }}
          />
        )}
        {notice !== null && (
          <ActionAlert
            message={notice}
            onDismiss={() => {
              setNotice(null);
            }}
          />
        )}
        <div
          ref={scroller}
          aria-busy={messages.isPending}
          className="flex min-h-0 flex-1 [scrollbar-width:thin] flex-col-reverse overflow-y-auto"
        >
          <div className="mx-auto w-full max-w-content px-4 pb-3 desk:px-6">{body}</div>
        </div>
        <div aria-live="polite" className="sr-only">
          {announcement}
        </div>
        {chat.data && (
          <Composer
            inputRef={inputRef}
            value={mode?.kind === "edit" ? editDraft : draft}
            onChange={mode?.kind === "edit" ? setEditDraft : setDraft}
            onSubmit={handleSubmit}
            context={composerContext}
            onCancelContext={() => {
              setMode(null);
              editMessage.reset();
            }}
            onEditLast={editLast}
            pending={editMessage.isPending}
            error={
              editMessage.isError
                ? `Couldn't save the edit. ${errorMessage(editMessage.error)}`
                : null
            }
          />
        )}
      </div>
      {membersOpen && isGroup && chat.data && (
        <GroupInfoPanel
          chat={chat.data}
          members={members.data}
          membersError={members.error}
          currentUserId={currentUserId}
          onClose={() => {
            setMembersOpen(false);
          }}
        />
      )}
      {menu !== null && (
        <MessageMenu
          target={menu}
          currentUserId={currentUserId}
          onClose={closeMenu}
          onReact={(reaction, add) => {
            if (menu.item.id !== null) {
              react(menu.item.id, reaction, add);
            }
          }}
          onReply={() => {
            startMode({ kind: "reply", message: menu.item });
          }}
          onEdit={() => {
            startMode({ kind: "edit", message: menu.item });
          }}
          onDelete={() => {
            deleteMessage.reset();
            setDeleting(menu.item);
          }}
        />
      )}
      <ConfirmDialog
        open={deleting !== null}
        title="Delete message?"
        description="It will be deleted for everyone in this chat."
        confirmLabel="Delete"
        pending={deleteMessage.isPending}
        error={deleteMessage.error}
        onClose={() => {
          setDeleting(null);
        }}
        onConfirm={() => {
          const messageId = deleting?.id;
          if (messageId === undefined || messageId === null) {
            return;
          }
          deleteMessage.mutate(messageId, {
            onSuccess: () => {
              setDeleting(null);
              if (mode?.message.id === messageId) {
                setMode(null);
              }
            },
          });
        }}
      />
    </div>
  );
}
