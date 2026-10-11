'use client';
import { useEffect, useRef, useState } from 'react';
import { formatClock, remainingMs, timerPhase, type TimerPhase } from '@parakh/core';
import { cn } from '@parakh/ui';

/** Counts down against skew-corrected server time. Never computes a deadline itself. */
export function useCountdown(deadlineIso: string | null, skewMs: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);
  const remaining = remainingMs(deadlineIso, now, skewMs);
  return { remaining, phase: timerPhase(remaining) };
}

export function TimerDisplay({ remaining, phase }: { remaining: number | null; phase: TimerPhase }) {
  return (
    <div role="timer" aria-live="off" aria-label={remaining === null ? 'No time limit' : `Time left ${formatClock(remaining)}`}
      className={cn(
        // Fixed width so the header never reflows as digits change.
        'inline-flex h-10 min-w-[6.5rem] items-center justify-center rounded-md border px-3 font-mono text-lg tabular-nums',
        phase === 'normal' && 'font-normal',
        phase === 'five_minutes' && 'border-foreground font-semibold',
        phase === 'one_minute' && 'border-2 border-foreground font-bold',
        phase === 'untimed' && 'text-sm text-muted-foreground',
      )}>
      {remaining === null ? 'No limit' : formatClock(remaining)}
    </div>
  );
}

/** Non-modal notice at T−5:00 and T−1:00. No red, no flashing, no sound. */
export function TimeNotice({ phase }: { phase: TimerPhase }) {
  const seen = useRef(new Set<TimerPhase>());
  const [show, setShow] = useState<TimerPhase | null>(null);
  useEffect(() => {
    if ((phase === 'five_minutes' || phase === 'one_minute') && !seen.current.has(phase)) {
      seen.current.add(phase);
      setShow(phase);
    }
  }, [phase]);
  if (!show) return <div className="h-0" aria-hidden />;
  return (
    <div role="status" className="flex items-center justify-between gap-3 border-b bg-muted px-4 py-2 text-sm">
      <span><strong className="font-semibold">{show === 'five_minutes' ? '5 minutes left.' : '1 minute left.'}</strong> Your answers are saving as you go.</span>
      <button type="button" onClick={() => setShow(null)} className="h-9 cursor-pointer rounded px-2 text-sm underline underline-offset-4">OK</button>
    </div>
  );
}
