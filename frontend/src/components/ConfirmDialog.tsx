import { useId } from "react";

import { errorMessage } from "../api/errors";
import { Button } from "./Button";
import { Dialog } from "./Dialog";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  pending?: boolean;
  error?: unknown;
  onConfirm: () => void;
  onClose: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  pending = false,
  error = null,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  const titleId = useId();
  const descriptionId = useId();
  return (
    <Dialog
      open={open}
      labelledBy={titleId}
      describedBy={descriptionId}
      role="alertdialog"
      size="compact"
      onClose={onClose}
    >
      <div className="flex flex-col gap-2 p-6">
        <h2 id={titleId} className="m-0 text-lg font-semibold">
          {title}
        </h2>
        <p id={descriptionId} className="m-0 text-base text-text-2">
          {description}
        </p>
        {error !== null && error !== undefined && (
          <p role="alert" className="m-0 text-base text-danger">
            {errorMessage(error)}
          </p>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="secondary" fullWidth={false} data-autofocus onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" fullWidth={false} disabled={pending} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
