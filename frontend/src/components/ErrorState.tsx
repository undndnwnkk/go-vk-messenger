import type { ReactNode } from "react";

import { errorStatusLabel } from "../api/errors";
import { Button } from "./Button";
import { Icon } from "./Icon";
import { StatePanel, type HeadingLevel } from "./StatePanel";

interface ErrorStateProps {
  title: string;
  description: string;
  error: unknown;
  onRetry: () => void;
  retryLabel?: string;
  headingLevel?: HeadingLevel | undefined;
  children?: ReactNode;
}

export function ErrorState({
  title,
  description,
  error,
  onRetry,
  retryLabel = "Try again",
  headingLevel,
  children,
}: ErrorStateProps) {
  const status = errorStatusLabel(error);
  return (
    <StatePanel
      title={title}
      description={description}
      headingLevel={headingLevel}
      visual={
        <div className="flex size-14 items-center justify-center rounded-full bg-danger-soft text-danger">
          <Icon name="alert" size={28} strokeWidth={1.8} />
        </div>
      }
    >
      <Button onClick={onRetry} icon={<Icon name="retry" size={18} />}>
        {retryLabel}
      </Button>
      {children}
      {status && <div className="mt-1 text-xs text-text-3">{status}</div>}
    </StatePanel>
  );
}
