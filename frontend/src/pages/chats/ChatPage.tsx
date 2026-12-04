import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { Link, useParams } from "react-router";

import { flattenMessages } from "../../api/cache";
import { errorMessage, isApiError } from "../../api/errors";
import { useMarkChatRead, useSetChatMute } from "../../api/mutations";
import { chatQuery, membersQuery, messagesQuery } from "../../api/queries";
import { useAuth } from "../../auth/useAuth";
import { ErrorState } from "../../components/ErrorState";
import { Icon } from "../../components/Icon";
import { StatePanel } from "../../components/StatePanel";
import { useDocumentVisible } from "../../lib/useDocumentVisible";
import { useOutboxEntries, useRealtime } from "../../realtime/useRealtime";
import { ChatHeader } from "./ChatHeader";
import { Composer } from "./Composer";
import { buildFeed } from "./feed";
import { MessageList } from "./MessageList";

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

export function ChatRoute() {
  const { id = "" } = useParams();
  return <ChatPage key={id} id={id} />;
}

function ChatPage({ id }: { id: string }) {
  const { user } = useAuth();
  const currentUserId = user?.id ?? "";
  const chat = useQuery(chatQuery(id));
  const isGroup = chat.data?.type === "group";
  const members = useQuery({ ...membersQuery(id), enabled: isGroup });
  const messages = useInfiniteQuery(messagesQuery(id));
  const pending = useOutboxEntries(id);
  const { send, retry } = useRealtime();
  const { mutate: markRead } = useMarkChatRead();
  const setMute = useSetChatMute(id);
  const visible = useDocumentVisible();
  const scroller = useRef<HTMLDivElement>(null);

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

  const rows = useMemo(
    () => buildFeed(serverMessages, pending, currentUserId),
    [serverMessages, pending, currentUserId],
  );

  const handleSend = (content: string) => {
    send({ chatId: id, content });
    if (scroller.current !== null) {
      scroller.current.scrollTop = 0;
    }
  };

  if (chat.isError) {
    if (isMissingChat(chat.error)) {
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
  } else if (messages.isError) {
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
        onRetry={retry}
        hasOlder={messages.hasNextPage}
        loadingOlder={messages.isFetchingNextPage}
        olderFailed={messages.isFetchNextPageError}
        onLoadOlder={() => void messages.fetchNextPage()}
      />
    );
  }

  return (
    <>
      <ChatHeader
        chat={chat.data}
        memberCount={members.data?.length}
        onMuteChange={(muted) => {
          setMute.mutate(muted);
        }}
      />
      {setMute.isError && (
        <div
          role="alert"
          className="flex flex-none items-center gap-2 border-b border-border bg-danger-soft px-4 py-2 text-base text-danger desk:px-6"
        >
          <Icon name="alert" size={18} />
          <span className="min-w-0 flex-1">
            Couldn't update notifications. {errorMessage(setMute.error)}
          </span>
          <button
            type="button"
            onClick={() => {
              setMute.reset();
            }}
            className="flex-none font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}
      <div
        ref={scroller}
        aria-busy={messages.isPending}
        className="flex min-h-0 flex-1 [scrollbar-width:thin] flex-col-reverse overflow-y-auto"
      >
        <div className="mx-auto w-full max-w-content px-4 pb-3 desk:px-6">{body}</div>
      </div>
      {chat.data && <Composer onSend={handleSend} />}
    </>
  );
}
