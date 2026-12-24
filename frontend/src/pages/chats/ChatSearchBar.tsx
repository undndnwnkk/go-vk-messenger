import { errorMessage } from "../../api/errors";
import { Icon } from "../../components/Icon";
import { IconButton } from "../../components/IconButton";
import type { ChatSearch } from "./useChatSearch";

function counterText(search: ChatSearch): string {
  if (search.query === "") {
    return "";
  }
  if (search.error) {
    return errorMessage(search.error);
  }
  if (search.matches.length === 0) {
    return search.isSearching ? "Searching…" : "No results";
  }
  return `${(search.index + 1).toString()} of ${search.matches.length.toString()}`;
}

export function ChatSearchBar({ search, onClose }: { search: ChatSearch; onClose: () => void }) {
  const hasMatches = search.matches.length > 0;
  return (
    <header className="flex h-header-mobile flex-none items-center gap-1 border-b border-border bg-surface pr-3 pl-3 desk:h-header desk:gap-2 desk:pl-6">
      <div className="flex h-touch min-w-0 flex-1 items-center gap-2 rounded-md border field-focus border-transparent bg-sunken px-3.5">
        <span className="text-text-3">
          <Icon name="search" size={18} />
        </span>
        <input
          type="search"
          aria-label="Search in conversation"
          placeholder="Search in conversation"
          autoFocus
          value={search.text}
          onChange={(event) => {
            search.setText(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              if (event.shiftKey) {
                search.previous();
              } else {
                search.next();
              }
            } else if (event.key === "Escape") {
              event.preventDefault();
              onClose();
            }
          }}
          className="h-10 min-w-0 flex-1 border-0 bg-transparent text-md text-text outline-none placeholder:text-text-3 [&::-webkit-search-cancel-button]:hidden"
        />
        <span role="status" className="flex-none text-sm font-medium text-text-2">
          {counterText(search)}
        </span>
      </div>
      <IconButton
        label="Next match"
        icon="chevronUp"
        disabled={!hasMatches}
        onClick={search.next}
      />
      <IconButton
        label="Previous match"
        icon="chevronDown"
        disabled={!hasMatches}
        onClick={search.previous}
      />
      <IconButton label="Close search" icon="close" onClick={onClose} />
    </header>
  );
}
