import type { InfiniteData, QueryClient } from "@tanstack/react-query";

import { queryKeys } from "./queries";
import type {
  Chat,
  ChatLastMessage,
  ChatMember,
  ChatMuteState,
  ChatReadState,
  Message,
  MessagePage,
  MessageReactions,
  User,
} from "./types";

export type MessagesData = InfiniteData<MessagePage, number | undefined>;

function editTime(message: Message): number {
  return message.edited_at === null ? 0 : Date.parse(message.edited_at);
}

export function mergeMessage(current: Message, incoming: Message): Message {
  if (current.deleted) {
    return current;
  }
  if (incoming.deleted) {
    return incoming;
  }
  const base = editTime(incoming) < editTime(current) ? current : incoming;
  const reactions = incoming.reactions_version > current.reactions_version ? incoming : current;
  return {
    ...base,
    reactions: reactions.reactions,
    reactions_version: reactions.reactions_version,
  };
}

function refreshReply(message: Message, source: Message): Message {
  if (message.reply_to?.id !== source.id) {
    return message;
  }
  return {
    ...message,
    reply_to: {
      ...message.reply_to,
      content: source.content,
      edited: source.edited,
      edited_at: source.edited_at,
      deleted: source.deleted,
      deleted_at: source.deleted_at,
    },
  };
}

function mapMessages(data: MessagesData, map: (message: Message) => Message): MessagesData {
  const pages: MessagePage[] = [];
  let changed = false;
  for (const page of data.pages) {
    const messages = page.messages.map(map);
    if (messages.some((message, index) => message !== page.messages[index])) {
      changed = true;
      pages.push({ ...page, messages });
    } else {
      pages.push(page);
    }
  }
  return changed ? { ...data, pages } : data;
}

function findMessage(data: MessagesData, id: number): Message | undefined {
  for (const page of data.pages) {
    const found = page.messages.find((message) => message.id === id);
    if (found !== undefined) {
      return found;
    }
  }
  return undefined;
}

export function flattenMessages(data: InfiniteData<MessagePage> | undefined): Message[] {
  return data?.pages.flatMap((page) => page.messages) ?? [];
}

export function insertMessage(queryClient: QueryClient, message: Message): void {
  queryClient.setQueryData<MessagesData>(queryKeys.messages(message.chat_id), (data) => {
    if (data === undefined) {
      return data;
    }
    if (findMessage(data, message.id) !== undefined) {
      return mapMessages(data, (current) =>
        current.id === message.id ? mergeMessage(current, message) : current,
      );
    }
    const [first, ...rest] = data.pages;
    if (first === undefined) {
      return data;
    }
    const messages = [message, ...first.messages].sort((a, b) => b.id - a.id);
    return { ...data, pages: [{ ...first, messages }, ...rest] };
  });
}

export function replaceMessage(queryClient: QueryClient, message: Message): void {
  queryClient.setQueryData<MessagesData>(queryKeys.messages(message.chat_id), (data) => {
    if (data === undefined) {
      return data;
    }
    const updated = mapMessages(data, (current) =>
      current.id === message.id ? mergeMessage(current, message) : current,
    );
    const source = findMessage(updated, message.id) ?? message;
    return mapMessages(updated, (current) => refreshReply(current, source));
  });
}

export function applyReactions(queryClient: QueryClient, state: MessageReactions): void {
  queryClient.setQueryData<MessagesData>(queryKeys.messages(state.chat_id), (data) => {
    if (data === undefined) {
      return data;
    }
    return mapMessages(data, (message) => {
      if (
        message.id !== state.message_id ||
        message.deleted ||
        message.reactions_version >= state.reactions_version
      ) {
        return message;
      }
      return {
        ...message,
        reactions: state.reactions,
        reactions_version: state.reactions_version,
      };
    });
  });
}

function updateChats(queryClient: QueryClient, chatId: string, update: (chat: Chat) => Chat): void {
  queryClient.setQueryData<Chat>(queryKeys.chat(chatId), (chat) => (chat ? update(chat) : chat));
  queryClient.setQueryData<Chat[]>(queryKeys.chats, (chats) =>
    chats?.map((chat) => (chat.id === chatId ? update(chat) : chat)),
  );
}

export function senderUsername(
  queryClient: QueryClient,
  chat: Chat,
  senderId: string,
  me: User | null,
): string | null {
  if (me?.id === senderId) {
    return me.username;
  }
  if (chat.peer?.id === senderId) {
    return chat.peer.username;
  }
  const members = queryClient.getQueryData<ChatMember[]>(queryKeys.members(chat.id));
  return members?.find((member) => member.user_id === senderId)?.username ?? null;
}

function invalidateChatList(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ queryKey: queryKeys.chats, exact: true });
}

export function recordNewMessage(
  queryClient: QueryClient,
  message: Message,
  me: User | null,
): void {
  const chats = queryClient.getQueryData<Chat[]>(queryKeys.chats);
  if (chats === undefined) {
    return;
  }
  const chat = chats.find((candidate) => candidate.id === message.chat_id);
  if (chat === undefined) {
    invalidateChatList(queryClient);
    return;
  }
  if (chat.last_message !== undefined && chat.last_message.id >= message.id) {
    return;
  }
  const username = senderUsername(queryClient, chat, message.sender_id, me);
  if (username === null) {
    invalidateChatList(queryClient);
    return;
  }
  const lastMessage: ChatLastMessage = {
    id: message.id,
    sender_id: message.sender_id,
    sender_username: username,
    content: message.content,
    deleted: message.deleted,
    created_at: message.created_at,
  };
  const fromOthers = message.sender_id !== me?.id;
  const update = (current: Chat): Chat =>
    current.last_message !== undefined && current.last_message.id >= message.id
      ? current
      : {
          ...current,
          last_message: lastMessage,
          unread_count: current.unread_count + (fromOthers ? 1 : 0),
        };
  queryClient.setQueryData<Chat>(queryKeys.chat(chat.id), (current) =>
    current ? update(current) : current,
  );
  queryClient.setQueryData<Chat[]>(queryKeys.chats, (current) => {
    if (current === undefined) {
      return current;
    }
    const updated = current.find((candidate) => candidate.id === chat.id);
    if (updated === undefined) {
      return current;
    }
    return [update(updated), ...current.filter((candidate) => candidate.id !== chat.id)];
  });
}

export function recordChangedMessage(queryClient: QueryClient, message: Message): void {
  const chats = queryClient.getQueryData<Chat[]>(queryKeys.chats);
  const chat = chats?.find((candidate) => candidate.id === message.chat_id);
  if (message.deleted && chat !== undefined && chat.unread_count > 0) {
    invalidateChatList(queryClient);
  }
  updateChats(queryClient, message.chat_id, (current) => {
    const last = current.last_message;
    if (last?.id !== message.id || last.deleted) {
      return current;
    }
    return {
      ...current,
      last_message: { ...last, content: message.content, deleted: message.deleted },
    };
  });
}

export function withMuteState(chat: Chat, state: ChatMuteState): Chat {
  if (chat.id !== state.chat_id || chat.mute_version > state.mute_version) {
    return chat;
  }
  return { ...chat, muted: state.muted, mute_version: state.mute_version };
}

export function applyMuteState(queryClient: QueryClient, state: ChatMuteState): void {
  updateChats(queryClient, state.chat_id, (chat) => withMuteState(chat, state));
}

export function applyReadState(queryClient: QueryClient, state: ChatReadState): void {
  queryClient.setQueryData<ChatMember[]>(queryKeys.members(state.chat_id), (members) =>
    members?.map((member) =>
      member.user_id === state.user_id &&
      (member.last_read_message_id ?? 0) < state.last_read_message_id
        ? { ...member, last_read_message_id: state.last_read_message_id }
        : member,
    ),
  );
}

export function applyOwnRead(queryClient: QueryClient, state: ChatReadState): void {
  const chat =
    queryClient.getQueryData<Chat[]>(queryKeys.chats)?.find((item) => item.id === state.chat_id) ??
    queryClient.getQueryData<Chat>(queryKeys.chat(state.chat_id));
  if (chat !== undefined && (chat.last_message?.id ?? 0) > state.last_read_message_id) {
    invalidateChatList(queryClient);
    return;
  }
  updateChats(queryClient, state.chat_id, (current) => ({
    ...current,
    unread_count: 0,
    last_read_message_id: state.last_read_message_id,
  }));
}
