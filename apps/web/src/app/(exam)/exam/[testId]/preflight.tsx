'use client';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowLeft, Check, Circle, Info, Minus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { formatDuration, mapError } from '@parakh/core';
import { Button, cn, Field, Input, Placeholder } from '@parakh/ui';
import { ThemeToggle } from '@/components/theme-toggle';
import { sb, unwrap } from '@/lib/db';
import { storageAvailable } from '@/lib/exam/idb-store';
import type { Preflight as PF } from '@/lib/exam/types';
import { fmtDateTime } from '@/lib/format';

type Check = { label: string; state: 'checking' | 'ok' | 'warn' | 'fail'; detail?: string };

function deviceId() {
  try {
    let id = localStorage.getItem('parakh:device');
    if (!id) { id = crypto.randomUUID(); localStorage.setItem('parakh:device', id); }
    return id;
  } catch { return undefined; }
}

const BLOCKED: Record<string, string> = {
  TEST_NOT_OPEN_YET: "This test hasn't opened yet.",
  TEST_CLOSED: 'This test has closed.',
  LATE_ENTRY_CUTOFF_PASSED: 'Entry to this test has closed. Speak to your teacher if you think this is wrong.',
  MAX_ATTEMPTS_REACHED: "You've used all your attempts for this test.",
  TEST_NOT_PUBLISHED: "This test isn't open to students yet.",
};

export function Preflight({ testId }: { testId: string }) {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [checks, setChecks] = useState<Check[]>([]);
  const [startError, setStartError] = useState<string | null>(null);

  const pf = useQuery({
    queryKey: ['preflight', testId],
    queryFn: async () => unwrap(await sb().rpc('get_test_preflight', { p_test_id: testId })) as unknown as PF,
    retry: false,
  });

  useEffect(() => {
    if (!pf.data) return;
    const p = pf.data;
    const skewMin = Math.round((Date.now() - Date.parse(p.server_now)) / 60000);
    const fsSupported = !!document.documentElement.requestFullscreen;
    setChecks([
      { label: 'Connection', state: navigator.onLine ? 'ok' : 'fail', detail: navigator.onLine ? 'Online' : "You're offline. Connect to start; once started, answers are kept on this device if the connection drops." },
      { label: 'Storage on this device', state: 'checking' },
      {
        label: 'Full screen',
        state: fsSupported ? 'ok' : p.proctoring?.require_fullscreen ? 'warn' : 'ok',
        detail: fsSupported ? (p.proctoring?.require_fullscreen ? 'The exam opens in full screen.' : 'Supported') : p.proctoring?.require_fullscreen ? "This browser can't go full screen. You can still sit the exam; your teacher will see it wasn't available." : 'Not needed',
      },
      { label: 'Clock', state: 'ok', detail: Math.abs(skewMin) >= 2 ? `Your device clock is ${Math.abs(skewMin)} minutes ${skewMin > 0 ? 'fast' : 'slow'}. That's fine — the timer uses the server's time.` : 'In step with the server' },
    ]);
    void storageAvailable().then((s) => setChecks((cur) => cur.map((c) => (c.label === 'Storage on this device'
      ? { ...c, state: s.idb ? 'ok' : s.local ? 'warn' : 'fail', detail: s.idb ? 'Answers can be kept here if you go offline.' : s.local ? 'Limited: answers are kept in this tab only if you go offline. Avoid private browsing.' : "This browser is blocking storage (private mode?). You can sit the exam, but stay online." }
      : c))));
  }, [pf.data]);

  const start = useMutation({
    mutationFn: async () => {
      // Fullscreen needs the click's user gesture, so ask before the network call.
      if (pf.data?.proctoring?.require_fullscreen && document.documentElement.requestFullscreen && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen().catch(() => undefined);
      }
      return unwrap(await sb().rpc('start_attempt', { p_test_id: testId, p_password: password || undefined, p_device_id: deviceId(), p_preview: !!pf.data?.is_owner })) as unknown as { id: string };
    },
    onSuccess: (a) => router.replace(`/exam/attempt/${a.id}`),
    onError: (e) => setStartError(mapError(e).message),
  });

  if (pf.isPending) return <Shell><Placeholder className="h-10 w-2/3" /><Placeholder className="mt-6 h-28" /><Placeholder className="mt-6 h-48" /></Shell>;
  if (pf.isError || !pf.data) {
    return (
      <Shell>
        <h1 className="font-display text-3xl font-normal">This test isn’t available to you</h1>
        <p className="mt-3 text-muted-foreground">{mapError(pf.error).message}</p>
        <Link href="/student" className="mt-6 inline-block text-sm font-medium underline underline-offset-4">Back to my tests</Link>
      </Shell>
    );
  }

  const p = pf.data;
  const resuming = !!p.in_progress_attempt_id;
  const nextNumber = Math.min(p.attempts_used + 1, p.max_attempts);
  const ready = checks.length > 0 && checks.every((c) => c.state !== 'checking') && !checks.some((c) => c.state === 'fail' && c.label === 'Connection');
  const needsPw = p.requires_password && !resuming && !p.is_owner;
  const label = p.is_owner ? 'Start preview' : resuming ? 'Resume my attempt' : `Start attempt ${nextNumber} of ${p.max_attempts}`;

  return (
    <Shell>
      {p.is_owner ? <p className="mb-4 rounded-md border border-foreground px-3 py-2 text-sm font-medium">You own this test. Starting opens a preview that never counts in results.</p> : null}
      <h1 className="font-display text-3xl font-normal leading-tight sm:text-4xl">{p.title}</h1>
      {p.description ? <p className="mt-2 text-muted-foreground">{p.description}</p> : null}

      <dl className="mt-8 grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border sm:grid-cols-4">
        {[
          ['Time', p.duration_seconds ? formatDuration(p.duration_seconds) : 'No limit'],
          ['Questions', String(p.question_count)],
          ['Marks', String(Number(p.total_marks))],
          ['Attempts', `${p.attempts_used} of ${p.max_attempts} used`],
        ].map(([k, v]) => (
          <div key={k} className="bg-card px-4 py-3">
            <dt className="text-xs text-muted-foreground">{k}</dt>
            <dd className="mt-0.5 font-mono text-lg tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      {p.duration_seconds && p.base_duration_seconds && p.duration_seconds > p.base_duration_seconds ? (
        <p className="mt-2 text-sm text-muted-foreground">Includes extra time arranged for you.</p>
      ) : null}

      <section className="mt-8">
        <h2 className="text-sm font-medium">Before you start</h2>
        <ul className="mt-2 space-y-1.5 text-sm text-muted-foreground">
          {p.closes_at ? <li>The test closes {fmtDateTime(p.closes_at)}. Your time ends then even if you started late.</li> : null}
          <li>The timer runs on the server. Closing the tab doesn’t pause it.</li>
          <li>Answers save as you go. If your connection drops, keep working — they’re kept on this device and sent when you’re back online.</li>
          {p.negative_marking ? <li>Some wrong answers lose marks. Leaving a question blank never does.</li> : null}
          {!p.allow_free_navigation ? <li>You can only move forward — you can’t go back to earlier questions.</li> : null}
          {p.proctoring?.require_fullscreen ? <li>The exam asks for full screen. Leaving it, or switching tabs, is recorded and your teacher can see it.</li> : null}
          {p.proctoring?.block_copy_paste ? <li>Copy and paste are turned off.</li> : null}
        </ul>
        {p.instructions ? <div className="mt-4 rounded-md border bg-card p-4 text-sm leading-relaxed whitespace-pre-wrap">{p.instructions}</div> : null}
      </section>

      <section className="mt-8" aria-label="Readiness check">
        <h2 className="text-sm font-medium">Readiness check</h2>
        <ul className="mt-2 divide-y rounded-lg border bg-card">
          {checks.map((c) => (
            <li key={c.label} className="flex items-start gap-3 px-4 py-3 text-sm">
              <span className={cn('mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border', c.state === 'ok' && 'border-foreground bg-primary text-primary-foreground')}>
                {c.state === 'ok' ? <Check className="size-3" aria-hidden /> : c.state === 'checking' ? <Circle className="size-2.5" aria-hidden /> : c.state === 'warn' ? <Info className="size-3" aria-hidden /> : <Minus className="size-3" aria-hidden />}
              </span>
              <span className="flex-1"><span className="font-medium">{c.label}</span>{c.detail ? <span className="block text-muted-foreground">{c.state === 'checking' ? 'Checking…' : c.detail}</span> : c.state === 'checking' ? <span className="block text-muted-foreground">Checking…</span> : null}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-8 border-t pt-6">
        {p.blocked_reason ? (
          <div>
            <p className="font-medium">{BLOCKED[p.blocked_reason] ?? mapError({ message: p.blocked_reason }).message}</p>
            {p.blocked_reason === 'TEST_NOT_OPEN_YET' && p.opens_at ? <p className="mt-1 text-sm text-muted-foreground">It opens {fmtDateTime(p.opens_at)}. Come back then — this page will let you start.</p> : null}
            <Link href="/student" className="mt-4 inline-block text-sm font-medium underline underline-offset-4">Back to my tests</Link>
          </div>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); setStartError(null); start.mutate(); }} className="space-y-4">
            {needsPw ? (
              <Field label="Exam password" htmlFor="pf-pw" hint="Your teacher gives you this in the exam room.">
                <Input id="pf-pw" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="off" required className="h-12 font-mono text-lg" />
              </Field>
            ) : null}
            {startError ? <p role="alert" className="text-sm font-medium">{startError}</p> : null}
            <Button type="submit" size="xl" className="w-full sm:w-auto" disabled={!ready || start.isPending || (needsPw && !password)}>
              {start.isPending ? 'Starting…' : label}
            </Button>
            {!resuming && !p.is_owner ? <p className="text-sm text-muted-foreground">Starting uses one of your {p.max_attempts} attempt{p.max_attempts === 1 ? '' : 's'}. The clock starts when you press the button.</p> : null}
          </form>
        )}
      </section>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-2xl px-4 py-6 sm:py-10">
      <div className="mb-8 flex items-center justify-between">
        <Link href="/go" className="inline-flex h-11 items-center gap-2 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" aria-hidden /> My tests</Link>
        <ThemeToggle />
      </div>
      {children}
    </div>
  );
}
