'use client';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { use } from 'react';
import { mapError } from '@parakh/core';
import { EmptyState, PageHeader, Placeholder } from '@parakh/ui';
import { ResultView } from '@/components/results/result-view';
import { sb, unwrap } from '@/lib/db';
import type { AttemptResult } from '@/lib/exam/types';
import { fmtDateTime } from '@/lib/format';

export default function StudentResult({ params }: { params: Promise<{ attemptId: string }> }) {
  const { attemptId } = use(params);
  const r = useQuery({
    queryKey: ['result', attemptId],
    queryFn: async () => unwrap(await sb().rpc('get_attempt_result', { p_attempt_id: attemptId })) as unknown as AttemptResult,
  });
  if (r.isPending) return <Placeholder className="h-96" />;
  if (r.isError) return <EmptyState title="Result unavailable">{mapError(r.error).message}</EmptyState>;
  const res = r.data;
  return (
    <>
      <PageHeader eyebrow={<Link href="/student" className="hover:underline">My tests</Link>} title={res.title} />
      {res.visible ? <ResultView r={res} /> : (
        <EmptyState title="Not released yet">
          {res.reason === 'AFTER_CLOSE' ? `Results come out after the test closes${res.closes_at ? ` on ${fmtDateTime(res.closes_at)}` : ''}.` : res.reason === 'MANUAL' ? 'Your teacher will release results after marking.' : res.reason === 'NEVER' ? "Your teacher isn't sharing scores for this test." : 'This attempt has not been submitted.'}
        </EmptyState>
      )}
    </>
  );
}
