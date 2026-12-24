import { Icon } from "./Icon";

interface RefreshNoticeProps {
  message: string;
  onRetry: () => void;
}

export function RefreshNotice({ message, onRetry }: RefreshNoticeProps) {
  return (
    <div
      role="alert"
      className="flex min-h-10 flex-none items-center justify-center gap-2.5 border-b border-border bg-danger-soft px-4 py-2 text-center text-sm font-medium text-danger"
    >
      <Icon name="alert" size={16} strokeWidth={2} />
      <span>{message}</span>
      <button
        type="button"
        onClick={onRetry}
        className="rounded-sm font-semibold underline underline-offset-2 hover:no-underline"
      >
        Retry
      </button>
    </div>
  );
}
