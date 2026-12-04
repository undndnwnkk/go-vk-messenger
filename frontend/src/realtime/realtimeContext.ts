import { createContext } from "react";

import type { WsServerEvent } from "../api/types";
import type { Outbox } from "./Outbox";
import type { ConnectionStatus } from "./RealtimeClient";

export interface SendInput {
  chatId: string;
  content: string;
  replyToMessageId?: number | null;
}

export interface RealtimeContextValue {
  status: ConnectionStatus;
  outbox: Outbox | null;
  send: (input: SendInput) => void;
  retry: (localId: string) => void;
  discard: (localId: string) => void;
  onEvent: (listener: (event: WsServerEvent) => void) => () => void;
}

export const RealtimeContext = createContext<RealtimeContextValue | null>(null);
