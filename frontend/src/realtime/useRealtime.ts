import { useContext, useMemo, useSyncExternalStore } from "react";

import type { OutboxEntry } from "./Outbox";
import { RealtimeContext, type RealtimeContextValue } from "./realtimeContext";

const noEntries: readonly OutboxEntry[] = [];

function subscribeNothing(): () => void {
  return () => undefined;
}

export function useRealtime(): RealtimeContextValue {
  const value = useContext(RealtimeContext);
  if (value === null) {
    throw new Error("useRealtime must be used inside RealtimeProvider");
  }
  return value;
}

export function useOutboxEntries(chatId: string): OutboxEntry[] {
  const { outbox } = useRealtime();
  const entries = useSyncExternalStore(
    outbox?.subscribe ?? subscribeNothing,
    outbox?.getSnapshot ?? (() => noEntries),
  );
  return useMemo(() => entries.filter((entry) => entry.chatId === chatId), [entries, chatId]);
}
