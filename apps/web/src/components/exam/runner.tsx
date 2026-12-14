'use client';
import { ChevronLeft, ChevronRight, Eraser, Flag, Grid3x3, Maximize, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EMPTY_ANSWER, isMarked, mapError, summarisePalette } from '@parakh/core';
import { Button, cn, Dialog } from '@parakh/ui';
import { sb } from '@/lib/db';
import type { Paper } from '@/lib/exam/types';
import { Palette } from './palette';
import { QuestionView } from './question-view';
import { SaveStatus } from './save-status';
import { TimeNotice, TimerDisplay, useCountdown } from './timer';
import { useExamSession } from './use-exam-session';

type Screen = 'exam' | 'deadline' | 'submitting' | 'offline-submit';

export function Runner({ paper, fetchedAtMs, rttMs }: { paper: Paper; fetchedAtMs: number; rttMs: number }) {
  const router = useRouter();
  const s = useExamSession(paper, fetchedAtMs, rttMs);
  const { remaining, phase } = useCountdown(paper.server_deadline_at, s.skew);
  const qs = paper.questions;
  const perPage = Math.max(1, paper.test.questions_per_page || 1);
  const pages = useMemo(() => Array.from({ length: Math.ceil(qs.length / perPage) }, (_, i) => qs.slice(i * perPage, i * perPage + perPage)), [qs, perPage]);
  const [page, setPage] = useState(() => {
    // Resume at the first question not yet answered.
    const i = qs.findIndex((q) => (paper.states[q.test_question_id] ?? 'not_visited') === 'not_visited');
    return i < 0 ? 0 : Math.floor(i / perPage);
  });
  const [sheet, setSheet] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [screen, setScreen] = useState<Screen>('exam');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [clearNonce, setClearNonce] = useState<Record<string, number>>({});
  const submitted = useRef(false);
  const free = paper.test.allow_free_navigation;
  const sectionTitle = useMemo(() => new Map(paper.sections.map((x) => [x.id, x.title])), [paper.sections]);
  const ids = useMemo(() => qs.map((q) => q.test_question_id), [qs]);
  const onPage = pages[page] ?? [];
  const firstIndex = page * perPage;

  useEffect(() => { if (s.ready) onPage.forEach((q) => s.visit(q.test_question_id)); }, [page, s.ready]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { window.scrollTo(0, 0); }, [page]);

  const finish = useCallback(async (auto: boolean) => {
    if (submitted.current) return;
    submitted.current = true;
    setScreen('submitting');
    const left = await s.flushAll(auto ? 6000 : 10000);
    if (left > 0 && !navigator.onLine) {
      // Answers are safe in IndexedDB; the sweeper will grade what reached the server.
      submitted.current = false;
      setScreen('offline-submit');
      return;
    }
    const { error } = await sb().rpc('submit_attempt', { p_attempt_id: paper.attempt_id, p_auto: auto });
    if (error && mapError(error).kind !== 'conflict') {
      submitted.current = false;
      setSubmitError(mapError(error).message);
      setScreen(auto ? 'deadline' : 'exam');
      return;
    }
    router.replace(`/exam/attempt/${paper.attempt_id}/done`);
  }, [s, paper.attempt_id, router]);

  // T−0: submit for the student. A convenience — the server sweeper is the guarantee.
  useEffect(() => { if (phase === 'expired' && screen === 'exam') void finish(true); }, [phase, screen, finish]);
  // Server said the deadline passed: calm full-screen state, never a toast.
  useEffect(() => { if (s.status.state === 'deadline') { setScreen('deadline'); void sb().rpc('submit_attempt', { p_attempt_id: paper.attempt_id, p_auto: true }); } }, [s.status.state, paper.attempt_id]);
  // Submitted elsewhere (another tab, the sweeper, the teacher).
  useEffect(() => {
    if ((s.remoteStatus !== 'in_progress' || s.status.state === 'closed') && !submitted.current) router.replace(`/exam/attempt/${paper.attempt_id}/done`);
  }, [s.remoteStatus, s.status.state, paper.attempt_id, router]);
  // Retry an offline submit as soon as we're back.
  useEffect(() => { if (screen === 'offline-submit' && s.online) void finish(phase === 'expired'); }, [screen, s.online, finish, phase]);

  const go = (p: number) => { if (p >= 0 && p < pages.length && (free || p > page)) { setPage(p); setSheet(false); } };
  const jumpTo = (i: number) => go(Math.floor(i / perPage));
  const summary = summarisePalette(ids.map((id) => s.states[id] ?? 'not_visited'));

  if (screen === 'deadline') return <Calm title="Time’s up — your answers up to the deadline were saved." body="You don’t need to do anything else." onDone={() => router.replace(`/exam/attempt/${paper.attempt_id}/done`)} />;
  if (screen === 'offline-submit') return <Calm title="You’re offline right now." body={`Your answers are stored on this device. Reconnect and we’ll send them${phase === 'expired' ? '' : ' and submit'} automatically — keep this page open.`} />;

  return (
    <div className="flex min-h-dvh flex-col">
      {paper.is_preview ? (
        <div className="border-b-2 border-foreground bg-primary px-4 py-1.5 text-center text-sm font-medium text-primary-foreground">
          Preview — this attempt never counts and students can’t see it
        </div>
      ) : null}
      <header className="sticky top-0 z-30 border-b bg-background">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4">
          <div className="min-w-0 flex-1">
            <p className="hidden truncate text-sm font-medium sm:block">{paper.test.title}</p>
            <p className="font-mono text-sm text-muted-foreground tabular-nums">Q {firstIndex + 1}{perPage > 1 ? `–${firstIndex + onPage.length}` : ''} / {qs.length}</p>
          </div>
          <TimerDisplay remaining={remaining} phase={phase} />
          <Button onClick={() => setConfirm(true)} disabled={screen === 'submitting'} className="h-10">Submit</Button>
        </div>
        <TimeNotice phase={phase} />
        {s.requireFullscreen && !s.fullscreen ? (
          <div className="flex items-center justify-between gap-3 border-t bg-muted px-4 py-2 text-sm">
            <span>This exam asks for full screen. Leaving it is recorded.</span>
            <Button size="sm" variant="outline" onClick={() => void s.requestFullscreen()}><Maximize aria-hidden /> Return to full screen</Button>
          </div>
        ) : null}
        {s.warnings.slice(-1).map((w) => (
          <div key={w.id} role="status" className="flex items-center justify-between gap-3 border-t border-foreground bg-card px-4 py-2 text-sm">
            <span className="font-medium">{w.reason}</span>
            <Button size="sm" variant="outline" onClick={() => void s.acknowledge(w.id)}>I understand</Button>
          </div>
        ))}
      </header>

      <div className="mx-auto grid w-full max-w-6xl flex-1 gap-8 px-4 pt-6 pb-28 lg:grid-cols-[1fr_17rem] lg:pb-10">
        <main className="min-w-0">
          <div className="space-y-12">
            {onPage.map((q, k) => {
              const tq = q.test_question_id;
              return (
                <div key={tq} className="space-y-5">
                  <QuestionView key={`${tq}-${clearNonce[tq] ?? 0}`} q={q} n={firstIndex + k + 1} answer={s.answers[tq]} sectionTitle={q.section_id ? sectionTitle.get(q.section_id) : undefined}
                    negativeMarking={paper.test.negative_marking} onChange={(a, o) => s.setAnswer(tq, a, o)} />
                  <div className="flex flex-wrap gap-2">
                    <Button variant="ghost" className="h-11" onClick={() => { s.setAnswer(tq, EMPTY_ANSWER); setClearNonce((c) => ({ ...c, [tq]: (c[tq] ?? 0) + 1 })); }}>
                      <Eraser aria-hidden /> Clear answer
                    </Button>
                    {paper.test.allow_mark_for_review ? (
                      <Button variant={isMarked(s.states[tq] ?? 'not_visited') ? 'secondary' : 'ghost'} className={cn('h-11', isMarked(s.states[tq] ?? 'not_visited') && 'ring-1 ring-foreground')} aria-pressed={isMarked(s.states[tq] ?? 'not_visited')} onClick={() => s.toggleMark(tq)}>
                        <Flag aria-hidden /> {isMarked(s.states[tq] ?? 'not_visited') ? 'Marked for review' : 'Mark for review'}
                      </Button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>

          <nav aria-label="Question navigation" className="mt-10 hidden items-center justify-between border-t pt-5 lg:flex">
            {free ? <Button variant="outline" size="lg" onClick={() => go(page - 1)} disabled={page === 0}><ChevronLeft aria-hidden /> Previous</Button> : <span />}
            <SaveStatus status={s.status} online={s.online} />
            {page < pages.length - 1
              ? <Button size="lg" onClick={() => go(page + 1)}>Next <ChevronRight aria-hidden /></Button>
              : <Button size="lg" onClick={() => setConfirm(true)}>Review and submit</Button>}
          </nav>
        </main>

        {paper.test.show_palette ? (
          <aside className="hidden lg:block" aria-label="Questions">
            <div className="sticky top-24 space-y-4">
              <Palette ids={ids} states={s.states} current={new Set(onPage.map((q) => q.test_question_id))} onJump={jumpTo} canJump={free} />
            </div>
          </aside>
        ) : null}
      </div>

      {/* Phone: one-handed bottom bar, 44 px+ targets. */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-background px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] lg:hidden">
        <div className="mb-1.5 flex justify-center"><SaveStatus status={s.status} online={s.online} /></div>
        <div className="grid grid-cols-3 gap-2">
          <Button variant="outline" className="h-12" onClick={() => go(page - 1)} disabled={!free || page === 0} aria-label="Previous question"><ChevronLeft aria-hidden /> Prev</Button>
          <Button variant="secondary" className="h-12" onClick={() => setSheet(true)} disabled={!paper.test.show_palette} aria-label="Open question palette">
            <Grid3x3 aria-hidden /> <span className="tabular-nums">{summary.answered}/{summary.total}</span>
          </Button>
          {page < pages.length - 1
            ? <Button className="h-12" onClick={() => go(page + 1)} aria-label="Next question">Next <ChevronRight aria-hidden /></Button>
            : <Button className="h-12" onClick={() => setConfirm(true)}>Submit</Button>}
        </div>
      </div>

      <Dialog open={sheet} onClose={() => setSheet(false)} side="bottom" title="Questions" className="lg:hidden">
        <Palette ids={ids} states={s.states} current={new Set(onPage.map((q) => q.test_question_id))} onJump={jumpTo} canJump={free} />
      </Dialog>

      <Dialog open={confirm} onClose={() => setConfirm(false)} title="Submit your answers?"
        description={paper.is_preview ? 'This is a preview, so nothing is recorded against you.' : 'You can’t change anything after submitting.'}
        footer={<>
          <Button variant="ghost" className="h-11" onClick={() => setConfirm(false)}><X aria-hidden /> Keep working</Button>
          <Button className="h-11" disabled={screen === 'submitting'} onClick={() => { setConfirm(false); void finish(false); }}>{screen === 'submitting' ? 'Submitting…' : 'Submit now'}</Button>
        </>}>
        <dl className="grid grid-cols-2 gap-3 text-sm">
          {[['Answered', summary.answered], ['Not answered', summary.total - summary.answered], ['Marked for review', summary.marked], ['Total', summary.total]].map(([k, v]) => (
            <div key={k as string} className="rounded-md border px-3 py-2"><dt className="text-muted-foreground">{k}</dt><dd className="font-mono text-xl tabular-nums">{v}</dd></div>
          ))}
        </dl>
        {summary.total - summary.answered > 0 ? <p className="mt-3 text-sm">{summary.total - summary.answered} question{summary.total - summary.answered === 1 ? ' is' : 's are'} unanswered.</p> : null}
        {s.status.pending > 0 ? <p className="mt-2 text-sm text-muted-foreground">{s.status.pending} answer{s.status.pending === 1 ? '' : 's'} still sending — we’ll finish that before submitting.</p> : null}
      </Dialog>

      {screen === 'submitting' ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-background/90">
          <p className="text-lg">Submitting your answers…</p>
        </div>
      ) : null}
      {submitError ? <p role="alert" className="fixed inset-x-4 bottom-32 z-40 mx-auto max-w-md rounded-md border border-foreground bg-card px-4 py-3 text-sm lg:bottom-6">{submitError} Try Submit again.</p> : null}
    </div>
  );
}

function Calm({ title, body, onDone }: { title: string; body: string; onDone?: () => void }) {
  return (
    <div className="grid min-h-dvh place-items-center px-6">
      <div className="max-w-lg text-center">
        <h1 className="text-2xl leading-snug font-medium sm:text-3xl">{title}</h1>
        <p className="mt-4 text-muted-foreground">{body}</p>
        {onDone ? <Button size="lg" className="mt-8" onClick={onDone}>Continue</Button> : null}
      </div>
    </div>
  );
}
