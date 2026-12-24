import { QueryClient } from "@tanstack/react-query";

import { applyOwnRead, flattenMessages, type MessagesData } from "../api/cache";
import { queryKeys } from "../api/queries";
import type { Chat, ChatMember, Message } from "../api/types";
import { alice, bob, makeChat, makeMessage, me } from "../test/fixtures";
import { applyServerEvent } from "./applyServerEvent";

const chatId = "chat-1";
const groupId = "group-1";

function page(messages: Message[], next_cursor?: number) {
  return next_cursor === undefined ? { messages } : { messages, next_cursor };
}

function setup() {
  const queryClient = new QueryClient();
  queryClient.setQueryData(queryKeys.me, me);
  const direct = makeChat({
    id: chatId,
    type: "direct",
    peer: bob,
    last_message: {
      id: 10,
      sender_id: bob.id,
      sender_username: bob.username,
      content: "older",
      deleted: false,
      created_at: "2026-12-01T09:00:00Z",
    },
  });
  const group = makeChat({ id: groupId, type: "group", title: "Team" });
  queryClient.setQueryData<Chat[]>(queryKeys.chats, [group, direct]);
  queryClient.setQueryData<Chat>(queryKeys.chat(chatId), direct);
  const data: MessagesData = {
    pages: [
      page(
        [
          makeMessage({ id: 10, chat_id: chatId, sender_id: bob.id, content: "older" }),
          makeMessage({
            id: 9,
            chat_id: chatId,
            sender_id: me.id,
            content: "reply",
            reply_to_message_id: 8,
            reply_to: {
              id: 8,
              sender_id: bob.id,
              content: "quoted",
              edited: false,
              edited_at: null,
              deleted: false,
              deleted_at: null,
            },
          }),
        ],
        8,
      ),
      page([makeMessage({ id: 8, chat_id: chatId, sender_id: bob.id, content: "quoted" })]),
    ],
    pageParams: [undefined, 8],
  };
  queryClient.setQueryData(queryKeys.messages(chatId), data);
  return queryClient;
}

function messages(queryClient: QueryClient): Message[] {
  return flattenMessages(queryClient.getQueryData<MessagesData>(queryKeys.messages(chatId)));
}

function chats(queryClient: QueryClient): Chat[] {
  return queryClient.getQueryData<Chat[]>(queryKeys.chats) ?? [];
}

function invalidated(queryClient: QueryClient, key: readonly unknown[]): boolean {
  return queryClient.getQueryState(key)?.isInvalidated ?? false;
}

test("replaying a message after the chat list went back counts it once per cached chat", () => {
  const queryClient = setup();
  const before = chats(queryClient);
  const event = {
    type: "message_created",
    data: makeMessage({ id: 11, chat_id: chatId, sender_id: bob.id, content: "new" }),
  } as const;

  applyServerEvent(queryClient, event);
  queryClient.setQueryData(queryKeys.chats, before);
  applyServerEvent(queryClient, event);

  expect(chats(queryClient)[0]).toMatchObject({ id: chatId, unread_count: 1 });
  expect(queryClient.getQueryData<Chat>(queryKeys.chat(chatId))).toMatchObject({
    unread_count: 1,
    last_message: { id: 11 },
  });
});

test("a new message lands on top of the feed once and updates the chat list", () => {
  const queryClient = setup();
  const incoming = makeMessage({ id: 11, chat_id: chatId, sender_id: bob.id, content: "new" });
  applyServerEvent(queryClient, { type: "message_created", data: incoming });
  applyServerEvent(queryClient, { type: "message_created", data: incoming });

  expect(messages(queryClient).map((message) => message.id)).toEqual([11, 10, 9, 8]);
  const [first, second] = chats(queryClient);
  expect(first?.id).toBe(chatId);
  expect(first?.unread_count).toBe(1);
  expect(first?.last_message).toMatchObject({ id: 11, sender_username: "bob", content: "new" });
  expect(second?.id).toBe(groupId);
  expect(queryClient.getQueryData<Chat>(queryKeys.chat(chatId))?.unread_count).toBe(1);
});

test("own messages do not count as unread", () => {
  const queryClient = setup();
  applyServerEvent(queryClient, {
    type: "message_created",
    data: makeMessage({ id: 11, chat_id: chatId, sender_id: me.id, content: "mine" }),
  });

  expect(chats(queryClient)[0]?.unread_count).toBe(0);
  expect(chats(queryClient)[0]?.last_message?.sender_username).toBe(me.username);
});

test("a group message uses member names and refetches the list when the sender is unknown", () => {
  const queryClient = setup();
  queryClient.setQueryData<ChatMember[]>(queryKeys.members(groupId), [
    {
      chat_id: groupId,
      user_id: alice.id,
      username: alice.username,
      role: "member",
      joined_at: "2026-12-01T09:00:00Z",
    },
  ]);
  applyServerEvent(queryClient, {
    type: "message_created",
    data: makeMessage({ id: 20, chat_id: groupId, sender_id: alice.id }),
  });
  expect(chats(queryClient)[0]?.last_message?.sender_username).toBe("alice");
  expect(invalidated(queryClient, queryKeys.chats)).toBe(false);

  applyServerEvent(queryClient, {
    type: "message_created",
    data: makeMessage({ id: 21, chat_id: groupId, sender_id: "stranger" }),
  });
  expect(invalidated(queryClient, queryKeys.chats)).toBe(true);
});

test("a message for a chat missing from the list refetches the list", () => {
  const queryClient = setup();
  applyServerEvent(queryClient, {
    type: "message_created",
    data: makeMessage({ id: 1, chat_id: "brand-new" }),
  });

  expect(invalidated(queryClient, queryKeys.chats)).toBe(true);
});

test("edits replace content, refresh quoted replies and never undo a deletion", () => {
  const queryClient = setup();
  applyServerEvent(queryClient, {
    type: "message_edited",
    data: makeMessage({
      id: 8,
      chat_id: chatId,
      sender_id: bob.id,
      content: "quoted, fixed",
      edited: true,
      edited_at: "2026-12-01T10:00:00Z",
    }),
  });
  expect(messages(queryClient).find((message) => message.id === 8)?.content).toBe("quoted, fixed");
  expect(messages(queryClient).find((message) => message.id === 9)?.reply_to?.content).toBe(
    "quoted, fixed",
  );

  applyServerEvent(queryClient, {
    type: "message_edited",
    data: makeMessage({
      id: 8,
      chat_id: chatId,
      sender_id: bob.id,
      content: "stale edit",
      edited: true,
      edited_at: "2026-12-01T09:59:00Z",
    }),
  });
  expect(messages(queryClient).find((message) => message.id === 8)?.content).toBe("quoted, fixed");

  applyServerEvent(queryClient, {
    type: "message_deleted",
    data: makeMessage({
      id: 8,
      chat_id: chatId,
      sender_id: bob.id,
      content: "",
      deleted: true,
      deleted_at: "2026-12-01T10:01:00Z",
    }),
  });
  applyServerEvent(queryClient, {
    type: "message_edited",
    data: makeMessage({
      id: 8,
      chat_id: chatId,
      sender_id: bob.id,
      content: "late edit",
      edited: true,
      edited_at: "2026-12-01T10:02:00Z",
    }),
  });
  const deleted = messages(queryClient).find((message) => message.id === 8);
  expect(deleted?.deleted).toBe(true);
  expect(deleted?.content).toBe("");
  expect(messages(queryClient).find((message) => message.id === 9)?.reply_to?.deleted).toBe(true);
});

test("deleting the last message updates the chat preview", () => {
  const queryClient = setup();
  applyServerEvent(queryClient, {
    type: "message_deleted",
    data: makeMessage({ id: 10, chat_id: chatId, sender_id: bob.id, content: "", deleted: true }),
  });

  expect(chats(queryClient)[1]?.last_message).toMatchObject({ id: 10, deleted: true, content: "" });
});

test("reactions follow the highest version and skip deleted messages", () => {
  const queryClient = setup();
  const like = { reaction: "like" as const, count: 1, user_ids: [me.id] };
  applyServerEvent(queryClient, {
    type: "reactions_updated",
    data: { chat_id: chatId, message_id: 10, reactions_version: 2, reactions: [like] },
  });
  applyServerEvent(queryClient, {
    type: "reactions_updated",
    data: { chat_id: chatId, message_id: 10, reactions_version: 1, reactions: [] },
  });
  expect(messages(queryClient)[0]?.reactions).toEqual([like]);

  applyServerEvent(queryClient, {
    type: "message_deleted",
    data: makeMessage({ id: 10, chat_id: chatId, sender_id: bob.id, content: "", deleted: true }),
  });
  applyServerEvent(queryClient, {
    type: "reactions_updated",
    data: { chat_id: chatId, message_id: 10, reactions_version: 3, reactions: [like] },
  });
  expect(messages(queryClient)[0]?.reactions).toEqual([]);
});

test("mute updates respect mute_version", () => {
  const queryClient = setup();
  applyServerEvent(queryClient, {
    type: "chat_mute_updated",
    data: { chat_id: chatId, muted: true, mute_version: 2 },
  });
  applyServerEvent(queryClient, {
    type: "chat_mute_updated",
    data: { chat_id: chatId, muted: false, mute_version: 1 },
  });

  expect(queryClient.getQueryData<Chat>(queryKeys.chat(chatId))?.muted).toBe(true);
  expect(chats(queryClient).find((chat) => chat.id === chatId)?.muted).toBe(true);
});

test("read updates move a member's read position forward only", () => {
  const queryClient = setup();
  queryClient.setQueryData<ChatMember[]>(queryKeys.members(chatId), [
    {
      chat_id: chatId,
      user_id: bob.id,
      username: bob.username,
      role: "member",
      joined_at: "2026-12-01T09:00:00Z",
      last_read_message_id: 5,
    },
  ]);
  applyServerEvent(queryClient, {
    type: "read_updated",
    data: { chat_id: chatId, user_id: bob.id, last_read_message_id: 9 },
  });
  applyServerEvent(queryClient, {
    type: "read_updated",
    data: { chat_id: chatId, user_id: bob.id, last_read_message_id: 7 },
  });

  expect(
    queryClient.getQueryData<ChatMember[]>(queryKeys.members(chatId))?.[0]?.last_read_message_id,
  ).toBe(9);
});

test("reading up to the newest message clears the unread badge without a refetch", () => {
  const queryClient = setup();
  queryClient.setQueryData<Chat[]>(queryKeys.chats, (list) =>
    list?.map((chat) => ({ ...chat, unread_count: 3 })),
  );
  applyOwnRead(queryClient, { chat_id: chatId, user_id: me.id, last_read_message_id: 10 });

  expect(chats(queryClient).find((chat) => chat.id === chatId)?.unread_count).toBe(0);
  expect(invalidated(queryClient, queryKeys.chats)).toBe(false);

  applyOwnRead(queryClient, { chat_id: groupId, user_id: me.id, last_read_message_id: 0 });
  expect(invalidated(queryClient, queryKeys.chats)).toBe(false);

  queryClient.setQueryData<Chat[]>(queryKeys.chats, (list) =>
    list?.map((chat) =>
      chat.id === chatId && chat.last_message
        ? { ...chat, unread_count: 2, last_message: { ...chat.last_message, id: 12 } }
        : chat,
    ),
  );
  applyOwnRead(queryClient, { chat_id: chatId, user_id: me.id, last_read_message_id: 10 });
  expect(invalidated(queryClient, queryKeys.chats)).toBe(true);
});
