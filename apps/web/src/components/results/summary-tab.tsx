'use client';
import { useQuery } from '@tanstack/react-query';
import { formatDuration } from '@parakh/core';
import { Card, EmptyState, Placeholder } from '@parakh/ui';
import { sb, unwrap } from '@/lib/db';
import { fmtNum } from '@/lib/format';
import { ScoreHistogram } from './histogram';

export function SummaryTab({ testId }: { testId: string }) {
  const a = useQuery({
    queryKey: ['analytics', testId],
    queryFn: async () => unwrap(await sb().from('test_analytics').select('*').eq('test_id', testId).maybeSingle()),
    refetchInterval: 30_000,
  });
  const dist = useQuery({
    queryKey: ['analytics', testId, 'dist'],
    queryFn: async () => unwrap(await sb().rpc('test_score_distribution', { p_test_id: testId })) as { bucket: number; students: number }[],
  });
  const median = useQuery({
    queryKey: ['analytics', testId, 'median'],
    queryFn: async () => {
      const rows = (unwrap(await sb().rpc('test_gradebook', { p_test_id: testId })) as unknown as { percentage: number | null; status: string }[] | null) ?? [];
      const v = rows.filter((r) => r.percentage !== null && r.status !== 'in_progress').map((r) => Number(r.percentage)).sort((x, y) => x - y);
      return v.length ? (v.length % 2 ? v[(v.length - 1) / 2]! : (v[v.length / 2 - 1]! + v[v.length / 2]!) / 2) : null;
    },
  });
  if (a.isPending) return <Placeholder className="h-64" />;
  const d = a.data;
  if (!d || !Number(d.submissions)) {
    return <EmptyState title="No submissions yet">{Number(d?.in_progress) ? `${d!.in_progress} student${Number(d!.in_progress) === 1 ? ' is' : 's are'} sitting it now — follow them on the Live tab.` : 'Results appear here as soon as the first student submits. Teacher previews never count.'}</EmptyState>;
  }
  return (
    <div className="space-y-8">
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border sm:grid-cols-3 lg:grid-cols-6">
        {[
          ['Submitted', fmtNum(d.submissions)],
          ['Sitting now', fmtNum(d.in_progress)],
          ['Average', d.avg_percentage != null ? `${fmtNum(d.avg_percentage, 1)}%` : '—'],
          ['Median', median.data != null ? `${fmtNum(median.data, 1)}%` : '—'],
          ['Range', d.lowest != null ? `${fmtNum(d.lowest, 0)}–${fmtNum(d.highest, 0)}%` : '—'],
          ['Average time', d.avg_seconds ? formatDuration(Number(d.avg_seconds)) : '—'],
        ].map(([k, v]) => (
          <div key={k} className="bg-card px-4 py-3"><dt className="text-xs text-muted-foreground">{k}</dt><dd className="font-display mt-0.5 text-2xl font-normal tabular-nums">{v}</dd></div>
        ))}
      </dl>
      <Card className="p-5"><ScoreHistogram buckets={dist.data ?? []} /></Card>
      {Number(d.flagged) ? <p className="text-sm text-muted-foreground">{fmtNum(d.flagged)} attempt{Number(d.flagged) === 1 ? '' : 's'} left the exam tab often enough to review — see the Gradebook’s focus column.</p> : null}
    </div>
  );
}
