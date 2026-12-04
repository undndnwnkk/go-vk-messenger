import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useSyncExternalStore, type ReactNode } from "react";

import { flattenMessages } from "../api/cache";
import { API_URL } from "../api/client";
import { messagesQuery, queryKeys } from "../api/queries";
import type { User } from "../api/types";
import { readToken } from "../auth/tokenStore";
import { useAuth } from "../auth/useAuth";
import { applyDeliveredMessage, applyServerEvent } from "./applyServerEvent";
import { Outbox } from "./Outbox";
import {
  RealtimeClient,
  type ConnectionStatus,
  type RealtimeClientOptions,
} from "./RealtimeClient";
import { RealtimeContext, type RealtimeContextValue, type SendInput } from "./realtimeContext";
import { websocketUrl } from "./websocketUrl";

export type RealtimeOverrides = Partial<Omit<RealtimeClientOptions, "getToken">>;

interface RealtimeProviderProps {
  children: ReactNode;
  overrides?: RealtimeOverrides | undefined;
}

const stoppedStatus = (): ConnectionStatus => "stopped";

function subscribeNothing(): () => void {
  return () => undefined;
}

export function RealtimeProvider({ children, overrides }: RealtimeProviderProps) {
  const { token } = useAuth();
  const queryClient = useQueryClient();

  const runtime = useMemo(() => {
    if (token === null) {
      return null;
    }
    const client = new RealtimeClient({
      url: websocketUrl(API_URL, window.location.origin),
      getToken: readToken,
      ...overrides,
    });
    const outbox = new Outbox({
      transport: {
        isOpen: () => client.getStatus() === "open",
        sendMessage: (input) => client.sendMessage(input),
      },
      onDelivered: (_localId, message) => {
        applyDeliveredMessage(queryClient, message);
      },
    });
    return { client, outbox };
  }, [token, queryClient, overrides]);

  useEffect(() => {
    if (runtime === null) {
      return;
    }
    const { client, outbox } = runtime;

    const resync = async (reconnected: boolean) => {
      if (reconnected) {
        await queryClient.invalidateQueries({ queryKey: queryKeys.chats });
      }
      const me = queryClient.getQueryData<User>(queryKeys.me);
      if (me === undefined) {
        outbox.flush();
        return;
      }
      await outbox.reconcile(me.id, async (chatId) =>
        flattenMessages(
          await queryClient.infiniteQuery({ ...messagesQuery(chatId), staleTime: 0 }),
        ),
      );
    };

    const unsubscribers = [
      client.onEvent((event) => {
        applyServerEvent(queryClient, event);
      }),
      client.onOpen(({ reconnected }) => {
        void resync(reconnected);
      }),
    ];
    const reconnect = () => {
      client.reconnectNow();
    };
    window.addEventListener("online", reconnect);
    client.start();

    return () => {
      window.removeEventListener("online", reconnect);
      for (const unsubscribe of unsubscribers) {
        unsubscribe();
      }
      client.stop();
      outbox.clear();
    };
  }, [runtime, queryClient]);

  const subscribeStatus = useCallback(
    (onChange: () => void) => runtime?.client.onStatus(onChange) ?? subscribeNothing(),
    [runtime],
  );
  const status = useSyncExternalStore(
    subscribeStatus,
    runtime === null ? stoppedStatus : () => runtime.client.getStatus(),
  );

  const value = useMemo<RealtimeContextValue>(() => {
    const outbox = runtime?.outbox ?? null;
    return {
      status,
      outbox,
      send: (input: SendInput) => {
        if (outbox === null) {
          return;
        }
        const newest = flattenMessages(
          queryClient.getQueryData(messagesQuery(input.chatId).queryKey),
        )[0];
        outbox.enqueue({ ...input, afterId: newest?.id ?? 0 });
      },
      retry: (localId: string) => {
        outbox?.retry(localId);
      },
    };
  }, [runtime, status, queryClient]);

  return <RealtimeContext value={value}>{children}</RealtimeContext>;
}
