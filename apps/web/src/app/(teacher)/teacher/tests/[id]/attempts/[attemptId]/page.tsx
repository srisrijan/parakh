'use client';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { use } from 'react';
import { mapError } from '@parakh/core';
import { EmptyState, PageHeader, Placeholder } from '@parakh/ui';
import { ResultView } from '@/components/results/result-view';
import { sb, unwrap } from '@/lib/db';
import type { AttemptResult } from '@/lib/exam/types';

export default function TeacherAttempt({ params }: { params: Promise<{ id: string; attemptId: string }> }) {
  const { id, attemptId } = use(params);
  const r = useQuery({ queryKey: ['result', attemptId], queryFn: async () => unwrap(await sb().rpc('get_attempt_result', { p_attempt_id: attemptId })) as unknown as AttemptResult });
  if (r.isPending) return <Placeholder className="h-96" />;
  if (r.isError) return <EmptyState title="Attempt unavailable">{mapError(r.error).message}</EmptyState>;
  return (
    <>
      <PageHeader eyebrow={<Link href={`/teacher/tests/${id}/results?tab=gradebook`} className="hover:underline">Gradebook</Link>} title={r.data.title} />
      {r.data.visible ? <ResultView r={r.data} /> : <EmptyState title="Still in progress">This attempt hasn't been submitted.</EmptyState>}
    </>
  );
}
