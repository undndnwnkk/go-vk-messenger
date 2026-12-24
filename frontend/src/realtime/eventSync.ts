import type { QueryClient } from "@tanstack/react-query";

import { queryKeys } from "../api/queries";
import type { WsServerEvent } from "../api/types";
import { applyServerEvent } from "./applyServerEvent";

export interface EventSync {
  apply: (event: WsServerEvent) => void;
  stop: () => void;
}

export function createEventSync(queryClient: QueryClient): EventSync {
  const cache = queryClient.getQueryCache();
  const duringFetch = new Map<string, WsServerEvent[]>();

  const unsubscribe = cache.subscribe((change) => {
    const hash = change.query.queryHash;
    if (change.type === "removed") {
      duringFetch.delete(hash);
      return;
    }
    if (change.type !== "updated") {
      return;
    }
    const { action } = change;
    if (action.type === "error") {
      duringFetch.delete(hash);
      return;
    }
    if (action.type !== "success" || action.manual === true) {
      return;
    }
    const events = duringFetch.get(hash) ?? [];
    duringFetch.delete(hash);
    for (const event of events) {
      applyServerEvent(queryClient, event);
    }
  });

  return {
    apply: (event) => {
      const fetching = cache.findAll({ queryKey: queryKeys.chats, fetchStatus: "fetching" });
      for (const { queryHash } of fetching) {
        duringFetch.set(queryHash, [...(duringFetch.get(queryHash) ?? []), event]);
      }
      applyServerEvent(queryClient, event);
    },
    stop: () => {
      unsubscribe();
      duringFetch.clear();
    },
  };
}

export async function reloadChats(queryClient: QueryClient): Promise<void> {
  await queryClient.cancelQueries({ queryKey: queryKeys.chats });
  await queryClient.invalidateQueries({ queryKey: queryKeys.chats });
}
