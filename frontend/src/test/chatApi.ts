import { http, HttpResponse } from "msw";

import type { Chat, ChatMember, Message } from "../api/types";
import { me } from "./fixtures";
import { apiUrl } from "./http";
import { server } from "./server";

export interface HistoryPage {
  messages: Message[];
  next_cursor?: number;
}

export function member(
  chat: Chat,
  person: { id: string; username: string },
  overrides: Partial<ChatMember> = {},
): ChatMember {
  return {
    chat_id: chat.id,
    user_id: person.id,
    username: person.username,
    role: "member",
    joined_at: "2026-12-01T09:00:00Z",
    ...overrides,
  };
}

export function mockChatApi(
  chat: Chat,
  history: () => HistoryPage,
  members: () => ChatMember[] = () => [member(chat, me)],
) {
  server.use(
    http.get(apiUrl("/api/v1/me"), () => HttpResponse.json(me)),
    http.get(apiUrl("/api/v1/chats"), () => HttpResponse.json([chat])),
    http.get(apiUrl("/api/v1/chats/:id"), () => HttpResponse.json(chat)),
    http.get(apiUrl("/api/v1/chats/:id/messages"), () => HttpResponse.json(history())),
    http.get(apiUrl("/api/v1/chats/:id/members"), () => HttpResponse.json(members())),
    http.post(apiUrl("/api/v1/chats/:id/read"), async ({ request }) => {
      const body = (await request.json()) as { message_id: number };
      return HttpResponse.json({
        chat_id: chat.id,
        user_id: me.id,
        last_read_message_id: body.message_id,
      });
    }),
  );
}
