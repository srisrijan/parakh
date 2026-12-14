// Offline-first answer queue (build plan §2.2.3, R3).
//
// Every answer write carries a monotonic client_seq and a globally unique
// packet_id, so replaying the queue — once, twice, out of order — is safe by
// construction: the server dedupes on packet_id and ignores stale seqs.
//
// Storage and transport are injected so this runs unchanged on web
// (IndexedDB + localStorage) and, in Phase 6, React Native.

import type { AnswerValue } from './answers';
import { errorCode } from './errors';
import type { PaletteState } from './palette';

export interface PendingWrite {
  packetId: string;
  attemptId: string;
  testQuestionId: string;
  seq: number;
  answer: AnswerValue;
  paletteState: PaletteState;
  createdAt: number;
}

export interface SyncStore {
  list(attemptId: string): Promise<PendingWrite[]>;
  put(w: PendingWrite): Promise<void>;
  remove(packetId: string): Promise<void>;
  /** Must survive a reload: a reset counter makes every later write look stale. */
  nextSeq(attemptId: string): number;
}

export type SyncState = 'idle' | 'saving' | 'saved' | 'offline' | 'deadline' | 'closed' | 'error';

export interface SyncStatus {
  state: SyncState;
  pending: number;
  lastSavedAt: number | null;
  lastError: string | null;
}

export interface AnswerSyncQueueOptions {
  attemptId: string;
  store: SyncStore;
  send: (w: PendingWrite) => Promise<void>;
  uuid: () => string;
  now?: () => number;
  onStatus?: (s: SyncStatus) => void;
  maxBackoffMs?: number;
}

export function backoffMs(failures: number, max = 30_000): number {
  return Math.min(max, 1000 * 2 ** Math.max(0, failures - 1));
}

export class AnswerSyncQueue {
  private o: Required<Omit<AnswerSyncQueueOptions, 'onStatus'>> & Pick<AnswerSyncQueueOptions, 'onStatus'>;
  private status: SyncStatus = { state: 'idle', pending: 0, lastSavedAt: null, lastError: null };
  private flushing: Promise<void> | null = null;
  private failures = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private stopped = false;

  constructor(opts: AnswerSyncQueueOptions) {
    this.o = { now: () => Date.now(), maxBackoffMs: 30_000, ...opts };
  }

  getStatus(): SyncStatus {
    return this.status;
  }

  private set(p: Partial<SyncStatus>) {
    this.status = { ...this.status, ...p };
    this.o.onStatus?.(this.status);
  }

  async enqueue(testQuestionId: string, answer: AnswerValue, paletteState: PaletteState): Promise<PendingWrite> {
    const w: PendingWrite = {
      packetId: this.o.uuid(),
      attemptId: this.o.attemptId,
      testQuestionId,
      seq: this.o.store.nextSeq(this.o.attemptId),
      answer,
      paletteState,
      createdAt: this.o.now(),
    };
    // Persist before sending: if the tab dies mid-request the write survives.
    await this.o.store.put(w);
    this.set({ pending: this.status.pending + 1 });
    void this.flush();
    return w;
  }

  /** Send everything pending, oldest seq first. Concurrent calls share one run. */
  flush(): Promise<void> {
    if (this.stopped) return Promise.resolve();
    if (!this.flushing) {
      this.flushing = this.run().finally(() => {
        this.flushing = null;
      });
    }
    return this.flushing;
  }

  private async run(): Promise<void> {
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    for (;;) {
      const all = (await this.o.store.list(this.o.attemptId)).sort((a, b) => a.seq - b.seq);
      this.set({ pending: all.length });
      if (!all.length) {
        if (this.status.state === 'saving' || this.status.state === 'offline') this.set({ state: 'saved' });
        return;
      }
      // Only the newest write per question matters; older ones are superseded.
      const newest = new Map<string, PendingWrite>();
      for (const w of all) newest.set(w.testQuestionId, w);
      for (const w of all) {
        if (newest.get(w.testQuestionId) !== w) await this.o.store.remove(w.packetId);
      }
      const batch = [...newest.values()].sort((a, b) => a.seq - b.seq);
      this.set({ state: 'saving', pending: batch.length });

      for (const w of batch) {
        try {
          await this.o.send(w);
          await this.o.store.remove(w.packetId);
          this.failures = 0;
          this.set({ pending: Math.max(0, this.status.pending - 1), lastSavedAt: this.o.now(), lastError: null });
        } catch (err) {
          const code = errorCode(err);
          if (code === 'DEADLINE_PASSED') {
            this.stopped = true;
            this.set({ state: 'deadline', lastError: code });
            return;
          }
          if (code === 'ATTEMPT_NOT_ACTIVE' || code === 'ATTEMPT_NOT_FOUND' || code === 'FORBIDDEN') {
            this.stopped = true;
            this.set({ state: 'closed', lastError: code });
            return;
          }
          this.failures++;
          this.set({ state: 'offline', lastError: code });
          this.retryTimer = setTimeout(() => void this.flush(), backoffMs(this.failures, this.o.maxBackoffMs));
          return;
        }
      }
    }
  }

  /** Call on `online` events and on reconnect. */
  retryNow(): Promise<void> {
    this.failures = 0;
    return this.flush();
  }

  dispose() {
    this.stopped = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
  }
}

/** In-memory store, for tests and as a fallback when IndexedDB is unavailable. */
export class MemorySyncStore implements SyncStore {
  private rows = new Map<string, PendingWrite>();
  private seqs = new Map<string, number>();
  async list(attemptId: string) {
    return [...this.rows.values()].filter((r) => r.attemptId === attemptId);
  }
  async put(w: PendingWrite) {
    this.rows.set(w.packetId, w);
  }
  async remove(packetId: string) {
    this.rows.delete(packetId);
  }
  nextSeq(attemptId: string) {
    const n = (this.seqs.get(attemptId) ?? 0) + 1;
    this.seqs.set(attemptId, n);
    return n;
  }
}
