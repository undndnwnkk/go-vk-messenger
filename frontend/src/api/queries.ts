import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";

import { api, unwrap } from "./client";

export const queryKeys = {
  me: ["me"] as const,
  users: ["users"] as const,
  userSearch: (query: string) => ["users", "search", query] as const,
  chats: ["chats"] as const,
  chat: (chatId: string) => ["chats", chatId] as const,
  messages: (chatId: string) => ["chats", chatId, "messages"] as const,
  members: (chatId: string) => ["chats", chatId, "members"] as const,
  messageSearch: (chatId: string, query: string) => ["chats", chatId, "search", query] as const,
};

export const MESSAGES_PAGE_SIZE = 50;

export const meQuery = queryOptions({
  queryKey: queryKeys.me,
  queryFn: ({ signal }) => unwrap(api.GET("/api/v1/me", { signal })),
  staleTime: Infinity,
});

export const chatsQuery = queryOptions({
  queryKey: queryKeys.chats,
  queryFn: ({ signal }) => unwrap(api.GET("/api/v1/chats", { signal })),
  refetchOnWindowFocus: true,
});

export function userSearchQuery(query: string) {
  return queryOptions({
    queryKey: queryKeys.userSearch(query),
    queryFn: ({ signal }) =>
      unwrap(api.GET("/api/v1/users/search", { params: { query: { q: query } }, signal })),
    staleTime: 30_000,
  });
}

export function chatQuery(chatId: string) {
  return queryOptions({
    queryKey: queryKeys.chat(chatId),
    queryFn: ({ signal }) =>
      unwrap(api.GET("/api/v1/chats/{chatID}", { params: { path: { chatID: chatId } }, signal })),
  });
}

export function messagesQuery(chatId: string) {
  return infiniteQueryOptions({
    queryKey: queryKeys.messages(chatId),
    queryFn: ({ pageParam, signal }) =>
      unwrap(
        api.GET("/api/v1/chats/{chatID}/messages", {
          params: {
            path: { chatID: chatId },
            query:
              pageParam === undefined
                ? { limit: MESSAGES_PAGE_SIZE }
                : { limit: MESSAGES_PAGE_SIZE, before_id: pageParam },
          },
          signal,
        }),
      ),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (page) => page.next_cursor ?? undefined,
  });
}

export function membersQuery(chatId: string) {
  return queryOptions({
    queryKey: queryKeys.members(chatId),
    queryFn: ({ signal }) =>
      unwrap(
        api.GET("/api/v1/chats/{chatID}/members", { params: { path: { chatID: chatId } }, signal }),
      ),
  });
}

export function messageSearchQuery(chatId: string, query: string) {
  return queryOptions({
    queryKey: queryKeys.messageSearch(chatId, query),
    queryFn: ({ signal }) =>
      unwrap(
        api.GET("/api/v1/chats/{chatID}/messages/search", {
          params: { path: { chatID: chatId }, query: { q: query } },
          signal,
        }),
      ),
    enabled: query !== "",
    staleTime: 10_000,
  });
}
