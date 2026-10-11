// Server-authoritative timer maths (build plan §2.1). The client never computes
// a deadline — it receives one and counts down against skew-corrected time.

/** skew > 0 means the local clock runs ahead of the server. Computed once. */
export function computeSkew(serverNowIso: string, localNowMs: number, roundTripMs = 0): number {
  const serverNow = Date.parse(serverNowIso) + roundTripMs / 2;
  return localNowMs - serverNow;
}

export function serverNow(localNowMs: number, skewMs: number): number {
  return localNowMs - skewMs;
}

export function remainingMs(deadlineIso: string | null, localNowMs: number, skewMs: number): number | null {
  if (!deadlineIso) return null;
  return Math.max(0, Date.parse(deadlineIso) - serverNow(localNowMs, skewMs));
}

export type TimerPhase = 'normal' | 'five_minutes' | 'one_minute' | 'expired' | 'untimed';

export function timerPhase(remaining: number | null): TimerPhase {
  if (remaining === null) return 'untimed';
  if (remaining <= 0) return 'expired';
  if (remaining <= 60_000) return 'one_minute';
  if (remaining <= 5 * 60_000) return 'five_minutes';
  return 'normal';
}

/** 42:17 or 1:02:05. Always rounds up so the display never reads 0:00 early. */
export function formatClock(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

export function formatDuration(seconds: number | null | undefined): string {
  if (!seconds) return 'No time limit';
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  if (h && m) return `${h} h ${m} min`;
  if (h) return h === 1 ? '1 hour' : `${h} hours`;
  return m === 1 ? "1 minute" : `${m} minutes`;
}
