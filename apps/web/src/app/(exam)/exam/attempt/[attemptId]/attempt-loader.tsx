'use client';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { errorCode, mapError } from '@parakh/core';
import { Button } from '@parakh/ui';
import { Runner } from '@/components/exam/runner';
import { sb } from '@/lib/db';
import type { Paper } from '@/lib/exam/types';

export function AttemptLoader({ attemptId }: { attemptId: string }) {
  const router = useRouter();
  const paper = useQuery({
    queryKey: ['paper', attemptId],
    staleTime: Infinity,
    gcTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: (n, e) => n < 4 && errorCode(e) === 'NETWORK',
    queryFn: async () => {
      const t0 = Date.now();
      const { data, error } = await sb().rpc('get_attempt_paper', { p_attempt_id: attemptId });
      const t1 = Date.now();
      if (error) throw error;
      return { paper: data as unknown as Paper, fetchedAtMs: t1, rttMs: t1 - t0 };
    },
  });

  const code = paper.error ? errorCode(paper.error) : null;
  useEffect(() => { if (code === 'ATTEMPT_NOT_ACTIVE') router.replace(`/exam/attempt/${attemptId}/done`); }, [code, attemptId, router]);

  if (paper.data) return <Runner paper={paper.data.paper} fetchedAtMs={paper.data.fetchedAtMs} rttMs={paper.data.rttMs} />;
  if (paper.isError && code !== 'ATTEMPT_NOT_ACTIVE') {
    return (
      <div className="grid min-h-dvh place-items-center px-6 text-center">
        <div className="max-w-md">
          <h1 className="text-2xl font-medium">We couldn’t open your exam</h1>
          <p className="mt-3 text-muted-foreground">{code === 'NETWORK' ? "You're offline. Reconnect and try again — your time is held by the server, and any answers you already gave are safe." : mapError(paper.error).message}</p>
          <div className="mt-6 flex justify-center gap-2">
            <Button onClick={() => paper.refetch()}>Try again</Button>
            <Link href="/student" className="inline-flex h-10 items-center px-4 text-sm underline underline-offset-4">My tests</Link>
          </div>
        </div>
      </div>
    );
  }
  // Fixed-size skeleton matching the runner, so first paint doesn't shift (§5.3).
  return (
    <div className="flex min-h-dvh flex-col" aria-busy="true" aria-label="Loading your exam">
      <div className="border-b"><div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4">
        <div className="flex-1"><div className="h-4 w-40 rounded bg-muted" /></div>
        <div className="h-10 w-[6.5rem] rounded-md border" /><div className="h-10 w-20 rounded-md bg-muted" />
      </div></div>
      <div className="mx-auto grid w-full max-w-6xl gap-8 px-4 pt-6 lg:grid-cols-[1fr_17rem]">
        <div className="space-y-4"><div className="h-4 w-32 rounded bg-muted" /><div className="h-16 rounded bg-muted" />{[0, 1, 2, 3].map((i) => <div key={i} className="h-14 rounded-lg border" />)}</div>
        <div className="hidden grid-cols-5 gap-2 self-start lg:grid">{Array.from({ length: 20 }, (_, i) => <div key={i} className="size-11 rounded-md border border-dashed" />)}</div>
      </div>
    </div>
  );
}
