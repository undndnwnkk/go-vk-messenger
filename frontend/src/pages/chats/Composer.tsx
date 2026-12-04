import { useState, type KeyboardEvent } from "react";

import { Icon } from "../../components/Icon";

export const MAX_MESSAGE_LENGTH = 4000;

interface ComposerProps {
  onSend: (content: string) => void;
}

export function Composer({ onSend }: ComposerProps) {
  const [draft, setDraft] = useState("");
  const content = draft.trim();

  const submit = () => {
    if (content === "") {
      return;
    }
    onSend(content);
    setDraft("");
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      className="flex-none border-t border-border bg-surface px-4 pt-3 pb-4 desk:px-6"
    >
      <div className="mx-auto flex max-w-content items-end gap-2">
        <div className="flex min-h-touch min-w-0 flex-1 items-center rounded-[14px] border field-focus border-border-input bg-surface-2 px-3.5">
          <textarea
            aria-label="Message"
            placeholder="Write a message…"
            rows={1}
            maxLength={MAX_MESSAGE_LENGTH}
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
            }}
            onKeyDown={handleKeyDown}
            className="[field-sizing:content] max-h-40 min-h-[42px] w-full min-w-0 resize-none border-0 bg-transparent py-2.5 text-md text-text outline-none placeholder:text-text-3"
          />
        </div>
        <button
          type="submit"
          aria-label="Send message"
          disabled={content === ""}
          className="flex size-touch flex-none items-center justify-center rounded-[14px] bg-accent text-accent-fg hover:bg-accent-hover disabled:cursor-not-allowed disabled:bg-sunken disabled:text-text-3"
        >
          <Icon name="send" strokeWidth={2} />
        </button>
      </div>
    </form>
  );
}
