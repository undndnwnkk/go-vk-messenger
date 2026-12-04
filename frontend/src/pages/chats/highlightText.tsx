import type { ReactNode } from "react";

export interface Highlight {
  query: string;
  current: boolean;
}

export function highlightText(text: string, highlight: Highlight | null): ReactNode {
  const needle = highlight?.query.trim().toLowerCase() ?? "";
  if (highlight === null || needle === "") {
    return text;
  }
  const lower = text.toLowerCase();
  const parts: ReactNode[] = [];
  let cursor = 0;
  let index = lower.indexOf(needle);
  while (index !== -1) {
    if (index > cursor) {
      parts.push(text.slice(cursor, index));
    }
    parts.push(
      <mark
        key={index}
        className={`rounded-xs px-px ${highlight.current ? "bg-hl-current text-on-hl-current" : "bg-hl text-on-hl"}`}
      >
        {text.slice(index, index + needle.length)}
      </mark>,
    );
    cursor = index + needle.length;
    index = lower.indexOf(needle, cursor);
  }
  if (cursor < text.length) {
    parts.push(text.slice(cursor));
  }
  return parts;
}
