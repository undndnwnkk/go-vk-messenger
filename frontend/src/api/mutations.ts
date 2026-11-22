import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api, unwrap } from "./client";
import { queryKeys } from "./queries";
import type { Chat, ChatMuteState } from "./types";

function useInvalidateAfterChatCreated() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.chats, exact: true }),
      queryClient.invalidateQueries({ queryKey: queryKeys.users }),
    ]);
}

export function useCreateDirectChat() {
  const invalidate = useInvalidateAfterChatCreated();
  return useMutation({
    mutationFn: (userId: string) =>
      unwrap(api.POST("/api/v1/chats/direct", { body: { user2_id: userId } })),
    onSuccess: invalidate,
  });
}

export function useCreateGroupChat() {
  const invalidate = useInvalidateAfterChatCreated();
  return useMutation({
    mutationFn: (input: { title: string; userIds: string[] }) =>
      unwrap(
        api.POST("/api/v1/chats/group", { body: { title: input.title, user_ids: input.userIds } }),
      ),
    onSuccess: invalidate,
  });
}

export function useMarkChatRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { chatId: string; messageId: number }) =>
      unwrap(
        api.POST("/api/v1/chats/{chatID}/read", {
          params: { path: { chatID: input.chatId } },
          body: { message_id: input.messageId },
        }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.chats, exact: true }),
  });
}

function withMuteState(chat: Chat, state: ChatMuteState): Chat {
  if (chat.id !== state.chat_id || chat.mute_version > state.mute_version) {
    return chat;
  }
  return { ...chat, muted: state.muted, mute_version: state.mute_version };
}

export function useSetChatMute(chatId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (muted: boolean) =>
      unwrap(
        api.PATCH("/api/v1/chats/{chatID}/mute", {
          params: { path: { chatID: chatId } },
          body: { muted },
        }),
      ),
    onSuccess: (state) => {
      queryClient.setQueryData<Chat>(queryKeys.chat(chatId), (chat) =>
        chat ? withMuteState(chat, state) : chat,
      );
      queryClient.setQueryData<Chat[]>(queryKeys.chats, (chats) =>
        chats?.map((chat) => withMuteState(chat, state)),
      );
    },
  });
}
