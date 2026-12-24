import type { QueryClient } from "@tanstack/react-query";

import {
  applyMuteState,
  applyReactions,
  applyReadState,
  insertMessage,
  recordChangedMessage,
  recordNewMessage,
  replaceMessage,
} from "../api/cache";
import { queryKeys } from "../api/queries";
import type { Message, User, WsServerEvent } from "../api/types";

function currentUser(queryClient: QueryClient): User | null {
  return queryClient.getQueryData<User>(queryKeys.me) ?? null;
}

export function applyDeliveredMessage(queryClient: QueryClient, message: Message): void {
  insertMessage(queryClient, message);
  recordNewMessage(queryClient, message, currentUser(queryClient));
}

export function applyServerEvent(queryClient: QueryClient, event: WsServerEvent): void {
  switch (event.type) {
    case "message_created":
    case "message_ack":
      applyDeliveredMessage(queryClient, event.data);
      return;
    case "message_edited":
    case "message_deleted":
      replaceMessage(queryClient, event.data);
      recordChangedMessage(queryClient, event.data);
      return;
    case "reactions_updated":
      applyReactions(queryClient, event.data);
      return;
    case "chat_mute_updated":
      applyMuteState(queryClient, event.data);
      return;
    case "read_updated":
      applyReadState(queryClient, event.data);
      return;
    case "pong":
    case "error":
      return;
  }
}
