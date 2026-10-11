'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AnswerSyncQueue, computeSkew, DEFAULT_PROFILE, derivePaletteState, EMPTY_ANSWER, isAnswered, normaliseAnswer,
  type AnswerValue, type PaletteState, type ProctorEvent, type SyncStatus, type SyncStore,
} from '@parakh/core';
import { sb } from '@/lib/db';
import { ensureSeqAtLeast, IdbSyncStore } from '@/lib/exam/idb-store';
import type { Paper } from '@/lib/exam/types';
import { WebProctoringAdapter } from '@/lib/exam/web-proctoring';

export type Warning = { id: string; level: number; reason: string };

/**
 * Everything the runner needs that isn't layout: local answers (the buffer),
 * palette state, the offline queue, heartbeats and proctoring.
 * Refreshing the page loses nothing: answers come back from the server and
 * any unsent writes come back from IndexedDB.
 */
export function useExamSession(paper: Paper, fetchedAtMs: number, rttMs: number) {
  const attemptId = paper.attempt_id;
  const skew = useMemo(() => computeSkew(paper.server_now, fetchedAtMs, rttMs), [paper.server_now, fetchedAtMs, rttMs]);

  const [answers, setAnswers] = useState<Record<string, AnswerValue>>(() => {
    const out: Record<string, AnswerValue> = {};
    for (const r of paper.responses) out[r.test_question_id] = { selectedOptionIds: r.selected_option_ids ?? [], text: r.answer_text, numeric: r.numeric_answer === null ? null : Number(r.numeric_answer) };
    return out;
  });
  const [marked, setMarked] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(Object.entries(paper.states).map(([k, s]) => [k, s === 'marked' || s === 'answered_and_marked'])));
  const [visited, setVisited] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(Object.entries(paper.states).map(([k, s]) => [k, s !== 'not_visited'])));
  const [status, setStatus] = useState<SyncStatus>({ state: 'idle', pending: 0, lastSavedAt: null, lastError: null });
  const [ready, setReady] = useState(false);
  const [remoteStatus, setRemoteStatus] = useState<string>('in_progress');
  const [warnings, setWarnings] = useState<Warning[]>([]);
  const [online, setOnline] = useState(true);

  const queueRef = useRef<AnswerSyncQueue | null>(null);
  const answersRef = useRef(answers);
  const markedRef = useRef(marked);
  answersRef.current = answers;
  markedRef.current = marked;
  const debounce = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const visitedRef = useRef(visited);
  // Writes made in the few ms before IndexedDB opens are held here, never dropped.
  const early = useRef<{ tq: string; a: AnswerValue; m: boolean }[]>([]);

  // Queue + store. Pending writes from a previous tab are replayed on top of server state.
  useEffect(() => {
    let disposed = false;
    let store: SyncStore;
    ensureSeqAtLeast(attemptId, Number(paper.max_seq) || 0);
    void (async () => {
      store = await IdbSyncStore.create();
      if (disposed) return;
      const pending = (await store.list(attemptId)).sort((a, b) => a.seq - b.seq);
      if (pending.length) {
        setAnswers((cur) => { const n = { ...cur }; pending.forEach((w) => { n[w.testQuestionId] = w.answer; }); return n; });
        setMarked((cur) => { const n = { ...cur }; pending.forEach((w) => { n[w.testQuestionId] = w.paletteState === 'marked' || w.paletteState === 'answered_and_marked'; }); return n; });
      }
      const q = new AnswerSyncQueue({
        attemptId, store, uuid: () => crypto.randomUUID(), onStatus: setStatus,
        send: async (w) => {
          const { error } = await sb().rpc('save_response', {
            p_attempt_id: w.attemptId, p_test_question_id: w.testQuestionId,
            p_selected_options: w.answer.selectedOptionIds, p_answer_text: (w.answer.text ?? undefined) as string,
            p_numeric_answer: (w.answer.numeric ?? undefined) as number, p_client_seq: w.seq,
            p_palette_state: w.paletteState, p_packet_id: w.packetId,
          });
          if (error) throw error;
        },
      });
      queueRef.current = q;
      for (const e of early.current.splice(0)) {
        void q.enqueue(e.tq, normaliseAnswer(e.a), derivePaletteState({ visited: true, answered: isAnswered(e.a), marked: e.m }));
      }
      setReady(true);
      void q.flush();
    })();
    return () => { disposed = true; queueRef.current?.dispose(); debounce.current.forEach(clearTimeout); };
  }, [attemptId, paper.max_seq]);

  const paletteOf = useCallback((tq: string, a = answersRef.current[tq], m = markedRef.current[tq]): PaletteState =>
    derivePaletteState({ visited: true, answered: isAnswered(a), marked: !!m }), []);

  const send = useCallback((tq: string, a: AnswerValue, m: boolean) => {
    const t = debounce.current.get(tq);
    if (t) { clearTimeout(t); debounce.current.delete(tq); }
    const q = queueRef.current;
    if (!q) { early.current.push({ tq, a, m }); return; }
    void q.enqueue(tq, normaliseAnswer(a), derivePaletteState({ visited: true, answered: isAnswered(a), marked: m }));
  }, []);

  /** Option clicks, marks and navigation save immediately; typing debounces 800 ms. */
  const setAnswer = useCallback((tq: string, a: AnswerValue, opts: { debounce?: boolean } = {}) => {
    setAnswers((cur) => ({ ...cur, [tq]: a }));
    if (!visitedRef.current[tq]) { visitedRef.current = { ...visitedRef.current, [tq]: true }; setVisited(visitedRef.current); }
    answersRef.current = { ...answersRef.current, [tq]: a };
    if (opts.debounce) {
      const prev = debounce.current.get(tq);
      if (prev) clearTimeout(prev);
      debounce.current.set(tq, setTimeout(() => { debounce.current.delete(tq); send(tq, answersRef.current[tq] ?? EMPTY_ANSWER, !!markedRef.current[tq]); }, 800));
    } else send(tq, a, !!markedRef.current[tq]);
  }, [send]);

  const toggleMark = useCallback((tq: string) => {
    const m = !markedRef.current[tq];
    setMarked((cur) => ({ ...cur, [tq]: m }));
    markedRef.current = { ...markedRef.current, [tq]: m };
    send(tq, answersRef.current[tq] ?? EMPTY_ANSWER, m);
  }, [send]);

  /** First visit persists the palette's "not answered" state so a refresh keeps it. */
  const visit = useCallback((tq: string) => {
    if (visitedRef.current[tq]) return;
    visitedRef.current = { ...visitedRef.current, [tq]: true };
    setVisited(visitedRef.current);
    send(tq, answersRef.current[tq] ?? EMPTY_ANSWER, !!markedRef.current[tq]);
  }, [send]);

  /** Push any debounced text, then wait for the queue. Resolves with what's still unsent. */
  const flushAll = useCallback(async (timeoutMs = 8000) => {
    debounce.current.forEach((t, tq) => { clearTimeout(t); debounce.current.delete(tq); send(tq, answersRef.current[tq] ?? EMPTY_ANSWER, !!markedRef.current[tq]); });
    const q = queueRef.current;
    if (!q) return 0;
    await Promise.race([q.retryNow(), new Promise((r) => setTimeout(r, timeoutMs))]);
    return q.getStatus().pending;
  }, [send]);

  // Connectivity
  useEffect(() => {
    const up = () => { setOnline(true); void queueRef.current?.retryNow(); };
    const down = () => setOnline(false);
    setOnline(navigator.onLine);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down); };
  }, []);

  // Heartbeat: keeps the invigilator view live and tells us if the attempt was closed elsewhere.
  useEffect(() => {
    const every = (paper.proctoring?.heartbeat_interval_sec ?? DEFAULT_PROFILE.heartbeat_interval_sec) * 1000;
    let seq = 0;
    const beat = async () => {
      const { data, error } = await sb().rpc('record_heartbeat', { p_attempt_id: attemptId, p_seq: ++seq });
      if (error || !data) return;
      const d = data as unknown as { status: string; warnings: Warning[] };
      setRemoteStatus(d.status);
      setWarnings(d.warnings ?? []);
    };
    void beat();
    const id = setInterval(beat, every);
    const onVis = () => { if (document.visibilityState === 'visible') void beat(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', onVis); };
  }, [attemptId, paper.proctoring?.heartbeat_interval_sec]);

  // Proctoring: presence and focus, batched. Preview attempts are not recorded server-side.
  const [fullscreen, setFullscreen] = useState(true);
  const adapterRef = useRef<WebProctoringAdapter | null>(null);
  useEffect(() => {
    const profile = { ...DEFAULT_PROFILE, ...(paper.proctoring ?? {}) };
    const adapter = new WebProctoringAdapter(profile);
    adapterRef.current = adapter;
    const buffer: ProctorEvent[] = [];
    const flush = async () => {
      if (!buffer.length || paper.is_preview) { buffer.length = 0; return; }
      const batch = buffer.splice(0, buffer.length);
      const { data, error } = await sb().rpc('log_proctor_events', {
        p_attempt_id: attemptId,
        p_events: batch.map((e) => ({ type: e.type, occurred_at: e.occurredAt, duration_ms: e.durationMs ?? null, details: e.details ?? {} })) as never,
      });
      if (error) { buffer.unshift(...batch.slice(-150)); return; }
      const w = (data as unknown as { warning: Warning | null })?.warning;
      if (w) setWarnings((cur) => (cur.some((x) => x.id === w.id) ? cur : [...cur, w]));
    };
    adapter.start((e) => {
      buffer.push(e);
      if (e.type === 'fullscreen_exit') setFullscreen(false);
      if (e.type === 'fullscreen_enter') setFullscreen(true);
      if (e.type === 'visibility_visible' || e.type === 'network_restored') void flush();
    });
    setFullscreen(!profile.require_fullscreen || adapter.isFullscreen() || !adapter.capabilities().fullscreen);
    const id = setInterval(flush, 5000);
    return () => { clearInterval(id); void flush(); adapter.stop(); };
  }, [attemptId, paper.proctoring, paper.is_preview]);

  const acknowledge = useCallback(async (id: string) => {
    setWarnings((cur) => cur.filter((w) => w.id !== id));
    await sb().rpc('acknowledge_warning', { p_warning_id: id });
  }, []);

  const states = useMemo(() => {
    const out: Record<string, PaletteState> = {};
    for (const q of paper.questions) {
      const tq = q.test_question_id;
      out[tq] = derivePaletteState({ visited: !!visited[tq], answered: isAnswered(answers[tq]), marked: !!marked[tq] });
    }
    return out;
  }, [paper.questions, answers, marked, visited]);

  return {
    skew, answers, states, marked, status, ready, online, remoteStatus, warnings, fullscreen,
    setAnswer, toggleMark, visit, flushAll, acknowledge, paletteOf,
    requireFullscreen: !!paper.proctoring?.require_fullscreen,
    requestFullscreen: () => adapterRef.current?.requestFullscreen(),
  };
}
