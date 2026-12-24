import { Icon } from "../../components/Icon";
import { useRealtime } from "../../realtime/useRealtime";

export function ConnectionBanner() {
  const { status } = useRealtime();
  return (
    <div role="status" className="flex-none">
      {status === "reconnecting" && (
        <div className="flex min-h-10 items-center justify-center gap-2.5 border-b border-warn-border bg-warn-soft px-6 py-2 text-center text-sm font-medium text-warn-text">
          <Icon name="spinner" size={16} strokeWidth={2} className="animate-spin" />
          <span>Reconnecting… Messages will send when you are back online.</span>
        </div>
      )}
    </div>
  );
}
