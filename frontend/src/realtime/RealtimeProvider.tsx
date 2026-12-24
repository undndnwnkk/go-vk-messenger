import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useSyncExternalStore, type ReactNode } from "react";

import { API_URL } from "../api/client";
import { readToken } from "../auth/tokenStore";
import { useAuth } from "../auth/useAuth";
import { applyDeliveredMessage } from "./applyServerEvent";
import { createEventSync, reloadChats } from "./eventSync";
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
  const { token, checkSession } = useAuth();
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
    const eventSync = createEventSync(queryClient);

    const unsubscribers = [
      eventSync.stop,
      client.onEvent(eventSync.apply),
      client.onOpen(() => {
        outbox.flush();
        void reloadChats(queryClient);
      }),
      client.onRefused(checkSession),
    ];
    const reconnect = () => {
      client.reconnectNow();
    };
    const drop = () => {
      client.dropConnection();
    };
    window.addEventListener("online", reconnect);
    window.addEventListener("offline", drop);
    client.start();

    return () => {
      window.removeEventListener("online", reconnect);
      window.removeEventListener("offline", drop);
      for (const unsubscribe of unsubscribers) {
        unsubscribe();
      }
      client.stop();
      outbox.clear();
    };
  }, [runtime, queryClient, checkSession]);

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
        outbox?.enqueue(input);
      },
      retry: (localId: string) => {
        outbox?.retry(localId);
      },
      discard: (localId: string) => {
        outbox?.discard(localId);
      },
      onEvent: (listener) => runtime?.client.onEvent(listener) ?? subscribeNothing(),
    };
  }, [runtime, status]);

  return <RealtimeContext value={value}>{children}</RealtimeContext>;
}
