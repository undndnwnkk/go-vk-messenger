import { useMutation, useQueryClient } from "@tanstack/react-query";

import {
  applyMuteState,
  applyOwnRead,
  applyReactions,
  recordChangedMessage,
  replaceMessage,
} from "./cache";
import { api, unwrap } from "./client";
import { queryKeys } from "./queries";
import type { Chat, Message, ReactionType } from "./types";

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
    onSuccess: (state) => {
      applyOwnRead(queryClient, state);
    },
  });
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
      applyMuteState(queryClient, state);
    },
  });
}

export function useEditMessage(chatId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { messageId: number; content: string }) =>
      unwrap(
        api.PATCH("/api/v1/chats/{chatID}/messages/{messageID}", {
          params: { path: { chatID: chatId, messageID: input.messageId } },
          body: { content: input.content },
        }),
      ),
    onSuccess: (message: Message) => {
      replaceMessage(queryClient, message);
      recordChangedMessage(queryClient, message);
    },
  });
}

export function useDeleteMessage(chatId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (messageId: number) =>
      unwrap(
        api.DELETE("/api/v1/chats/{chatID}/messages/{messageID}", {
          params: { path: { chatID: chatId, messageID: messageId } },
        }),
      ),
    onSuccess: (message: Message) => {
      replaceMessage(queryClient, message);
      recordChangedMessage(queryClient, message);
    },
  });
}

export function useToggleReaction(chatId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { messageId: number; reaction: ReactionType; add: boolean }) => {
      const params = {
        path: { chatID: chatId, messageID: input.messageId, reaction: input.reaction },
      };
      return unwrap(
        input.add
          ? api.PUT("/api/v1/chats/{chatID}/messages/{messageID}/reactions/{reaction}", { params })
          : api.DELETE("/api/v1/chats/{chatID}/messages/{messageID}/reactions/{reaction}", {
              params,
            }),
      );
    },
    onSuccess: (state) => {
      applyReactions(queryClient, state);
    },
  });
}

export function useAddMember(chatId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) =>
      unwrap(
        api.POST("/api/v1/chats/{chatID}/members/{userID}", {
          params: { path: { chatID: chatId, userID: userId } },
        }),
      ),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.members(chatId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.users }),
      ]),
  });
}

export function useRemoveMember(chatId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) =>
      unwrap(
        api.DELETE("/api/v1/chats/{chatID}/members/{userID}", {
          params: { path: { chatID: chatId, userID: userId } },
        }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.members(chatId) }),
  });
}

export function useLeaveGroup(chatId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) =>
      unwrap(
        api.DELETE("/api/v1/chats/{chatID}/members/{userID}", {
          params: { path: { chatID: chatId, userID: userId } },
        }),
      ),
    onSuccess: () => {
      queryClient.setQueryData<Chat[]>(queryKeys.chats, (chats) =>
        chats?.filter((chat) => chat.id !== chatId),
      );
      queryClient.removeQueries({ queryKey: queryKeys.chat(chatId) });
    },
  });
}
