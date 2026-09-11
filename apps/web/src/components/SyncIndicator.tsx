import * as React from "react";
import { CloudOff, Check } from "lucide-react";
import { cn } from "../lib/utils";

export function SyncIndicator({ unsyncedCount }: { unsyncedCount: number }) {
  const [open, setOpen] = React.useState(false);
  const synced = unsyncedCount === 0;

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className={cn(
          "flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium backdrop-blur",
          synced ? "border-white/10 bg-white/5 text-stage-subtle" : "border-live/40 bg-live/10 text-live"
        )}
        aria-label={synced ? "All answers synced" : `${unsyncedCount} answers not yet synced`}
      >
        {synced ? <Check className="h-3 w-3" /> : <CloudOff className="h-3 w-3" />}
        <span className="font-tabular">{synced ? "Synced" : unsyncedCount}</span>
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-2 w-56 rounded-md border border-white/10 bg-stage-bg p-3 text-xs text-stage-subtle shadow-lg">
          {synced
            ? "Every answer has reached the server."
            : `${unsyncedCount} answer${unsyncedCount > 1 ? "s are" : " is"} saved on this device and will sync automatically once the connection is stable. Nothing is lost.`}
        </div>
      )}
    </div>
  );
}
