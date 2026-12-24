import type { KeyboardEvent, Ref } from "react";

import { Icon } from "../../components/Icon";

export const MAX_MESSAGE_LENGTH = 4000;

export interface ComposerContext {
  kind: "reply" | "edit";
  title: string;
  snippet: string;
}

interface ComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (content: string) => void;
  context: ComposerContext | null;
  onCancelContext: () => void;
  onEditLast?: () => void;
  pending?: boolean;
  error?: string | null;
  inputRef?: Ref<HTMLTextAreaElement>;
}

export function Composer({
  value,
  onChange,
  onSubmit,
  context,
  onCancelContext,
  onEditLast,
  pending = false,
  error = null,
  inputRef,
}: ComposerProps) {
  const content = value.trim();
  const editing = context?.kind === "edit";

  const submit = () => {
    if (content === "" || pending) {
      return;
    }
    onSubmit(content);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) {
      return;
    }
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submit();
    } else if (event.key === "Escape" && context !== null) {
      event.preventDefault();
      onCancelContext();
    } else if (event.key === "ArrowUp" && value === "" && context === null && onEditLast) {
      event.preventDefault();
      onEditLast();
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
      <div className="mx-auto max-w-content">
        {context !== null && (
          <div className="mb-2 flex items-center gap-3 rounded-md border border-border bg-surface-2 py-1 pr-1 pl-3.5">
            <span className="text-accent">
              <Icon name={context.kind === "reply" ? "reply" : "edit"} size={18} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-accent">{context.title}</div>
              <div className="truncate text-sm text-text-2">{context.snippet}</div>
            </div>
            <button
              type="button"
              aria-label={context.kind === "reply" ? "Cancel reply" : "Cancel editing"}
              onClick={onCancelContext}
              className="flex size-touch flex-none items-center justify-center rounded-md text-text-2 hover:bg-row-hover"
            >
              <Icon name="close" />
            </button>
          </div>
        )}
        {error !== null && (
          <p role="alert" className="m-0 mb-2 text-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex items-end gap-2">
          <div className="flex min-h-touch min-w-0 flex-1 items-center rounded-[14px] border field-focus border-border-input bg-surface-2 px-3.5">
            <textarea
              ref={inputRef}
              aria-label={editing ? "Edit message" : "Message"}
              placeholder="Write a message…"
              rows={1}
              maxLength={MAX_MESSAGE_LENGTH}
              value={value}
              onChange={(event) => {
                onChange(event.target.value);
              }}
              onKeyDown={handleKeyDown}
              className="[field-sizing:content] max-h-40 min-h-[42px] w-full min-w-0 resize-none border-0 bg-transparent py-2.5 text-md text-text outline-none placeholder:text-text-3"
            />
          </div>
          <button
            type="submit"
            aria-label={editing ? "Save changes" : "Send message"}
            disabled={content === "" || pending}
            className="flex size-touch flex-none items-center justify-center rounded-[14px] bg-accent text-accent-fg hover:bg-accent-hover disabled:cursor-not-allowed disabled:bg-sunken disabled:text-text-3"
          >
            <Icon name={editing ? "check" : "send"} strokeWidth={2} />
          </button>
        </div>
      </div>
    </form>
  );
}
