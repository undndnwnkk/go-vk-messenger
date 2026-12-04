import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { messageSearchQuery } from "../../api/queries";
import { useDebouncedValue } from "../../lib/useDebouncedValue";

const SEARCH_DELAY_MS = 300;

export function useChatSearch(chatId: string) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const debounced = useDebouncedValue(text.trim(), SEARCH_DELAY_MS);
  const query = open ? debounced : "";
  const results = useQuery({
    ...messageSearchQuery(chatId, query),
    placeholderData: keepPreviousData,
  });
  const [cursor, setCursor] = useState({ query: "", index: 0 });
  const matches = query === "" ? [] : (results.data ?? []);
  const index =
    cursor.query === query ? Math.min(cursor.index, Math.max(0, matches.length - 1)) : 0;
  const current = matches[index] ?? null;

  const move = (step: number) => {
    if (matches.length === 0) {
      return;
    }
    setCursor({ query, index: (index + step + matches.length) % matches.length });
  };

  return {
    open,
    text,
    query,
    matches,
    index,
    current,
    isSearching: results.isFetching,
    error: results.error,
    start: () => {
      setOpen(true);
    },
    close: () => {
      setOpen(false);
      setText("");
      setCursor({ query: "", index: 0 });
    },
    setText,
    next: () => {
      move(1);
    },
    previous: () => {
      move(-1);
    },
  };
}

export type ChatSearch = ReturnType<typeof useChatSearch>;
