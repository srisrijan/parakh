'use client';
import { MemorySyncStore, type PendingWrite, type SyncStore } from '@parakh/core';

const DB = 'parakh-exam';
const STORE = 'pending';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      const s = req.result.createObjectStore(STORE, { keyPath: 'packetId' });
      s.createIndex('attemptId', 'attemptId');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx<T>(db: IDBDatabase, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const r = fn(t.objectStore(STORE));
    t.oncomplete = () => resolve(r.result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

const seqKey = (attemptId: string) => `parakh:seq:${attemptId}`;

/**
 * Pending answer writes live in IndexedDB so they survive a refresh, a crash or
 * a closed tab. The seq counter lives in localStorage and is synchronous, so a
 * write's seq is fixed before anything async happens.
 */
export class IdbSyncStore implements SyncStore {
  private constructor(private db: IDBDatabase) {}

  static async create(): Promise<SyncStore> {
    try {
      return new IdbSyncStore(await open());
    } catch {
      return new MemorySyncStore();
    }
  }

  list(attemptId: string) {
    return tx<PendingWrite[]>(this.db, 'readonly', (s) => s.index('attemptId').getAll(attemptId));
  }
  async put(w: PendingWrite) {
    await tx(this.db, 'readwrite', (s) => s.put(w));
  }
  async remove(packetId: string) {
    await tx(this.db, 'readwrite', (s) => s.delete(packetId));
  }
  nextSeq(attemptId: string) {
    return bumpSeq(attemptId);
  }
}

export function bumpSeq(attemptId: string): number {
  let n = 0;
  try { n = Number(localStorage.getItem(seqKey(attemptId)) ?? 0) || 0; } catch { /* storage blocked */ }
  n = Math.max(n, memSeq.get(attemptId) ?? 0) + 1;
  memSeq.set(attemptId, n);
  try { localStorage.setItem(seqKey(attemptId), String(n)); } catch { /* keep the in-memory value */ }
  return n;
}
const memSeq = new Map<string, number>();

/** Never let the counter fall behind what the server has already seen (localStorage cleared, new device). */
export function ensureSeqAtLeast(attemptId: string, serverMax: number) {
  let n = 0;
  try { n = Number(localStorage.getItem(seqKey(attemptId)) ?? 0) || 0; } catch { /* ignore */ }
  const v = Math.max(n, memSeq.get(attemptId) ?? 0, serverMax);
  memSeq.set(attemptId, v);
  try { localStorage.setItem(seqKey(attemptId), String(v)); } catch { /* ignore */ }
}

export async function storageAvailable(): Promise<{ local: boolean; idb: boolean }> {
  let local = false;
  try { localStorage.setItem('parakh:probe', '1'); localStorage.removeItem('parakh:probe'); local = true; } catch { /* blocked */ }
  let idb = false;
  try { const db = await open(); db.close(); idb = true; } catch { /* blocked */ }
  return { local, idb };
}
