'use client';
import { useQuery } from '@tanstack/react-query';
import { ClipboardList } from 'lucide-react';
import Link from 'next/link';
import { formatDuration } from '@parakh/core';
import { buttonVariants, Card, EmptyState, PageHeader, Placeholder } from '@parakh/ui';
import { sb, unwrap } from '@/lib/db';
import type { MyTest } from '@/lib/exam/types';
import { fmtDateTime, fmtNum } from '@/lib/format';
import { JoinClass } from './join-class';

export function DashboardView() {
  const tests = useQuery({
    queryKey: ['my-tests'],
    queryFn: async () => unwrap(await sb().rpc('list_my_tests')) as unknown as MyTest[],
    refetchInterval: 60_000,
  });
  const groups = {
    open: (tests.data ?? []).filter((t) => t.phase === 'open'),
    upcoming: (tests.data ?? []).filter((t) => t.phase === 'upcoming'),
    closed: (tests.data ?? []).filter((t) => t.phase === 'closed'),
  };
  return (
    <>
      <PageHeader title="My tests" description="Tests your teachers have set for you." />
      {tests.isPending ? <div className="space-y-3"><Placeholder className="h-32" /><Placeholder className="h-32" /></div> : tests.isError ? (
        <EmptyState title="Couldn't load your tests">Check your connection and reload the page.</EmptyState>
      ) : !tests.data.length ? (
        <EmptyState icon={<ClipboardList />} title="No tests yet">
          <p>When a teacher assigns a test to your class it appears here. If your teacher gave you a class code, join the class first.</p>
          <div className="mx-auto mt-5 max-w-sm text-left"><JoinClass /></div>
        </EmptyState>
      ) : (
        <div className="space-y-10">
          {groups.open.length ? <Group title="Open now" tests={groups.open} /> : null}
          {groups.upcoming.length ? <Group title="Coming up" tests={groups.upcoming} /> : null}
          {groups.closed.length ? <Group title="Closed" tests={groups.closed} /> : null}
          {!groups.open.length ? <p className="text-sm text-muted-foreground">Nothing is open right now.</p> : null}
        </div>
      )}
    </>
  );
}

function Group({ title, tests }: { title: string; tests: MyTest[] }) {
  return (
    <section>
      <h2 className="font-display mb-3 text-xl font-medium">{title}</h2>
      <div className="grid gap-3">{tests.map((t) => <TestCard key={t.test_id} t={t} />)}</div>
    </section>
  );
}

function TestCard({ t }: { t: MyTest }) {
  const last = t.attempts?.[0];
  const left = t.max_attempts - t.attempts_used;
  const canStart = t.phase === 'open' && (t.in_progress_attempt_id || left > 0);
  const review = last?.results_visible ? `/student/results/${last.attempt_id}` : null;
  return (
    <Card className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:gap-6 sm:p-5">
      <div className="min-w-0 flex-1">
        {t.course_name ? <p className="text-xs text-muted-foreground">{t.course_name}</p> : null}
        <h3 className="mt-0.5 text-base font-medium">{t.title}</h3>
        <p className="mt-1 text-sm text-muted-foreground tabular-nums">
          {t.question_count} questions · {fmtNum(t.total_marks)} marks · {formatDuration(t.duration_seconds)}
          {t.phase === 'upcoming' && t.opens_at ? ` · opens ${fmtDateTime(t.opens_at)}` : t.closes_at ? ` · ${t.phase === 'closed' ? 'closed' : 'closes'} ${fmtDateTime(t.closes_at)}` : ''}
        </p>
        <p className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
          {last ? (
            last.results_visible && last.score !== null ? (
              <span>Scored <span className="font-semibold tabular-nums">{fmtNum(last.score)} / {fmtNum(last.max_score)}</span> on attempt {last.attempt_number}</span>
            ) : <span className="text-muted-foreground">Attempt {last.attempt_number} submitted · result not released yet</span>
          ) : null}
          <span className="text-muted-foreground tabular-nums">{t.attempts_used} of {t.max_attempts} attempt{t.max_attempts === 1 ? '' : 's'} used</span>
        </p>
      </div>
      <div className="flex shrink-0 flex-col gap-2 sm:w-40">
        {t.in_progress_attempt_id ? (
          <Link href={`/exam/${t.test_id}`} className={buttonVariants({ size: 'lg' })}>Resume attempt</Link>
        ) : canStart ? (
          <Link href={`/exam/${t.test_id}`} className={buttonVariants({ size: 'lg', variant: last ? 'outline' : 'default' })}>{last ? 'Try again' : 'Start'}</Link>
        ) : null}
        {review ? <Link href={review} className={buttonVariants({ size: 'lg', variant: canStart ? 'ghost' : 'outline' })}>Review answers</Link> : null}
      </div>
    </Card>
  );
}
