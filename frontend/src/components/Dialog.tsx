import { useEffect, useRef, type ReactNode } from "react";

const sizes = {
  full: "h-full max-h-none w-full max-w-none desk:m-auto desk:h-[min(640px,calc(100%-48px))] desk:w-[520px] desk:rounded-xl desk:border desk:border-border desk:shadow-pop",
  compact:
    "m-auto h-auto max-h-[calc(100%-32px)] w-[min(400px,calc(100%-32px))] max-w-none rounded-xl border border-border shadow-pop",
} as const;

interface DialogProps {
  open: boolean;
  labelledBy: string;
  describedBy?: string;
  role?: "dialog" | "alertdialog";
  size?: keyof typeof sizes;
  onClose: () => void;
  children: ReactNode;
}

export function Dialog({
  open,
  labelledBy,
  describedBy,
  role = "dialog",
  size = "full",
  onClose,
  children,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog === null) {
      return;
    }
    if (open && !dialog.open) {
      dialog.showModal();
      dialog.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      role={role === "alertdialog" ? "alertdialog" : undefined}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      onClose={onClose}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
      className={`m-0 flex-col overflow-hidden border-0 bg-surface p-0 text-text backdrop:bg-overlay open:flex ${sizes[size]}`}
    >
      {open && children}
    </dialog>
  );
}
