'use client';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2 } from 'lucide-react';
import Link from 'next/link';
import { use } from 'react';
import { buttonVariants } from '@parakh/ui';
import { ThemeToggle } from '@/components/theme-toggle';
import { sb, unwrap } from '@/lib/db';
import type { AttemptResult } from '@/lib/exam/types';
import { fmtDateTime } from '@/lib/format';

export default function DonePage({ params }: { params: Promise<{ attemptId: string }> }) {
  const { attemptId } = use(params);
  const r = useQuery({
    queryKey: ['result', attemptId],
    queryFn: async () => unwrap(await sb().rpc('get_attempt_result', { p_attempt_id: attemptId })) as unknown as AttemptResult,
    retry: 3,
  });
  const res = r.data;
  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col px-6 py-6">
      <div className="flex justify-end"><ThemeToggle /></div>
      <div className="flex flex-1 flex-col justify-center py-10">
        <CheckCircle2 className="size-10" aria-hidden />
        <h1 className="mt-4 text-3xl font-medium">Your answers are in.</h1>
        <p className="mt-3 text-muted-foreground">
          {res ? <>{res.title}{'submitted_at' in res && res.submitted_at ? <> · submitted {fmtDateTime(res.submitted_at)}</> : null}</> : 'Submitted.'}
        </p>
        {res?.visible ? (
          <div className="mt-8 rounded-lg border bg-card p-5">
            <p className="text-sm text-muted-foreground">{res.is_preview ? 'Preview score' : 'Your score'}</p>
            <p className="mt-1 font-mono text-4xl tabular-nums">{Number(res.score)} <span className="text-xl text-muted-foreground">/ {Number(res.max_score)}</span></p>
            {res.grading_status === 'needs_manual' ? <p className="mt-2 text-sm text-muted-foreground">Some answers are marked by hand, so this may go up.</p> : null}
          </div>
        ) : res && !res.visible ? (
          <p className="mt-8 rounded-lg border bg-card p-5 text-sm text-muted-foreground">
            {res.reason === 'AFTER_CLOSE' ? `Results are released after the test closes${res.closes_at ? ` (${fmtDateTime(res.closes_at)})` : ''}.` : res.reason === 'MANUAL' ? 'Your teacher will release results after marking.' : res.reason === 'NEVER' ? "Your teacher isn't sharing scores for this test." : 'Your attempt is being recorded.'}
          </p>
        ) : null}
        <div className="mt-8 flex flex-wrap gap-2">
          {res?.visible && !res.is_preview ? <Link href={`/student/results/${attemptId}`} className={buttonVariants({ size: 'lg' })}>See my answers</Link> : null}
          {res?.visible && res.is_preview ? <Link href={`/teacher/tests/${res.test_id}`} className={buttonVariants({ size: 'lg' })}>Back to the test</Link> : null}
          <Link href="/go" className={buttonVariants({ size: 'lg', variant: res?.visible ? 'outline' : 'default' })}>{res?.visible && res.is_preview ? 'Home' : 'My tests'}</Link>
        </div>
      </div>
    </div>
  );
}
