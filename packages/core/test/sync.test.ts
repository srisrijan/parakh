import { describe, expect, it, vi } from 'vitest';
import { AnswerSyncQueue, MemorySyncStore, type PendingWrite } from '../src';

let n = 0;
const uuid = () => `p-${++n}`;
const ans = (id: string) => ({ selectedOptionIds: [id], text: null, numeric: null });

/** A fake server with save_response semantics: dedupe on packet, ignore stale seq. */
function fakeServer() {
  const packets = new Set<string>();
  const rows = new Map<string, { seq: number; value: string }>();
  let online = true;
  return {
    rows, packets,
    setOnline(v: boolean) { online = v; },
    async send(w: PendingWrite) {
      if (!online) throw new TypeError('Failed to fetch');
      if (packets.has(w.packetId)) return;
      packets.add(w.packetId);
      const cur = rows.get(w.testQuestionId);
      if (!cur || w.seq >= cur.seq) rows.set(w.testQuestionId, { seq: w.seq, value: w.answer.selectedOptionIds[0]! });
    },
  };
}

describe('AnswerSyncQueue', () => {
  it('queues offline and flushes on reconnect with nothing lost', async () => {
    vi.useFakeTimers();
    const srv = fakeServer();
    const store = new MemorySyncStore();
    const q = new AnswerSyncQueue({ attemptId: 'a', store, send: srv.send, uuid });
    srv.setOnline(false);
    for (let i = 1; i <= 20; i++) await q.enqueue(`q${i}`, ans(`o${i}`), 'answered');
    await q.flush();
    expect(q.getStatus().state).toBe('offline');
    expect((await store.list('a')).length).toBe(20);
    srv.setOnline(true);
    await q.retryNow();
    expect(srv.rows.size).toBe(20);
    expect(q.getStatus()).toMatchObject({ state: 'saved', pending: 0 });
    q.dispose();
    vi.useRealTimers();
  });

  it('replaying the same queue twice changes nothing', async () => {
    const srv = fakeServer();
    const writes: PendingWrite[] = [
      { packetId: 'x1', attemptId: 'a', testQuestionId: 'q1', seq: 1, answer: ans('A'), paletteState: 'answered', createdAt: 0 },
      { packetId: 'x2', attemptId: 'a', testQuestionId: 'q1', seq: 2, answer: ans('B'), paletteState: 'answered', createdAt: 0 },
    ];
    for (const w of [...writes, ...writes, writes[0]!]) await srv.send(w);
    expect(srv.rows.get('q1')).toEqual({ seq: 2, value: 'B' });
  });

  it('only the newest write per question is sent', async () => {
    const srv = fakeServer();
    const spy = vi.fn(srv.send);
    const store = new MemorySyncStore();
    const q = new AnswerSyncQueue({ attemptId: 'b', store, send: spy, uuid });
    srv.setOnline(false);
    await q.enqueue('q1', ans('A'), 'answered');
    await q.enqueue('q1', ans('B'), 'answered');
    await q.enqueue('q1', ans('C'), 'answered_and_marked');
    await q.flush();
    srv.setOnline(true);
    spy.mockClear();
    await q.retryNow();
    expect(spy).toHaveBeenCalledTimes(1);
    expect(srv.rows.get('q1')?.value).toBe('C');
    q.dispose();
  });

  it('stops calmly on DEADLINE_PASSED', async () => {
    const store = new MemorySyncStore();
    const q = new AnswerSyncQueue({ attemptId: 'c', store, send: async () => { throw { message: 'DEADLINE_PASSED' }; }, uuid });
    await q.enqueue('q1', ans('A'), 'answered');
    await q.flush();
    expect(q.getStatus().state).toBe('deadline');
  });

  it('seq is monotonic per attempt', () => {
    const s = new MemorySyncStore();
    expect([s.nextSeq('a'), s.nextSeq('a'), s.nextSeq('b'), s.nextSeq('a')]).toEqual([1, 2, 1, 3]);
  });
});
