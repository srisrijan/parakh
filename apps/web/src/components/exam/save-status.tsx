'use client';
import { CloudOff, Loader, Check } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { SyncStatus } from '@parakh/core';

/** Always visible, always honest (§5.3). */
export function SaveStatus({ status, online }: { status: SyncStatus; online: boolean }) {
  const [, tick] = useState(0);
  useEffect(() => { const id = setInterval(() => tick((x) => x + 1), 1000); return () => clearInterval(id); }, []);
  const offline = !online || status.state === 'offline';
  let text: string;
  let Icon = Check;
  if (offline) {
    Icon = CloudOff;
    text = status.pending ? `Offline — ${status.pending} answer${status.pending === 1 ? '' : 's'} stored on this device` : 'Offline — your answers are stored on this device';
  } else if (status.state === 'saving' || status.pending > 0) {
    Icon = Loader;
    text = 'Saving…';
  } else if (status.lastSavedAt) {
    const s = Math.max(0, Math.round((Date.now() - status.lastSavedAt) / 1000));
    text = s < 5 ? 'Saved' : s < 60 ? `Saved ${s}s ago` : `Saved ${Math.floor(s / 60)} min ago`;
  } else text = 'All answers saved';
  return (
    <p role="status" aria-live="polite" className="flex h-6 items-center gap-1.5 text-sm text-muted-foreground tabular-nums">
      <Icon className="size-3.5 shrink-0" aria-hidden /> <span className={offline ? 'font-medium text-foreground' : ''}>{text}</span>
    </p>
  );
}
