'use client';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import Link from 'next/link';
import { describeFocus, formatDuration } from '@parakh/core';
import { Badge, Button, EmptyState, Placeholder, Table, TBody, Td, Th, THead, Tr } from '@parakh/ui';
import { downloadCsv } from '@/lib/csv';
import { sb, unwrap } from '@/lib/db';
import { fmtDateTime, fmtNum } from '@/lib/format';

export type GradeRow = {
  attempt_id: string; student_name: string; roll_number: string | null; email: string | null; attempt_number: number; status: string;
  started_at: string; submitted_at: string | null; time_spent_seconds: number; score: number | null; max_score: number | null; percentage: number | null;
  grading_status: string; integrity_risk: string; tab_switches: number; fullscreen_exits: number; total_blur_ms: number; warnings_issued: number;
};

const RISK: Record<string, string> = { none: 'Steady', low: 'Some', medium: 'Review', high: 'Review closely' };

export function GradebookTab({ testId, title }: { testId: string; title: string }) {
  const g = useQuery({
    queryKey: ['gradebook', testId],
    queryFn: async () => (unwrap(await sb().rpc('test_gradebook', { p_test_id: testId })) as unknown as GradeRow[] | null) ?? [],
    refetchInterval: 30_000,
  });
  if (g.isPending) return <Placeholder className="h-96" />;
  if (!g.data?.length) return <EmptyState title="Nobody has started yet">Students appear here when they start an attempt.</EmptyState>;

  const exportCsv = () => downloadCsv(`${title} gradebook`, [
    ['Roll number', 'Name', 'Email', 'Attempt', 'Status', 'Started', 'Submitted', 'Time (min)', 'Score', 'Out of', 'Percent', 'Marking', 'Tab switches', 'Full-screen exits', 'Time away (s)', 'Warnings'],
    ...g.data.map((r) => [r.roll_number, r.student_name, r.email, r.attempt_number, r.status, r.started_at, r.submitted_at, Math.round(r.time_spent_seconds / 60), r.score, r.max_score, r.percentage, r.grading_status, r.tab_switches, r.fullscreen_exits, Math.round(r.total_blur_ms / 1000), r.warnings_issued]),
  ]);

  return (
    <div className="space-y-3">
      <div className="flex justify-between gap-3">
        <p className="text-sm text-muted-foreground">{g.data.length} attempt{g.data.length === 1 ? '' : 's'}. Focus describes presence on the exam tab only — it can’t see other screens or devices.</p>
        <Button variant="outline" onClick={exportCsv}><Download aria-hidden /> Export CSV</Button>
      </div>
      <div className="rounded-lg border bg-card">
        <Table>
          <THead><Tr><Th>Roll no.</Th><Th>Student</Th><Th>Attempt</Th><Th>Submitted</Th><Th className="text-right">Time</Th><Th className="text-right">Score</Th><Th>Marking</Th><Th>Focus</Th></Tr></THead>
          <TBody>
            {g.data.map((r) => (
              <Tr key={r.attempt_id}>
                <Td className="font-mono text-xs">{r.roll_number ?? '—'}</Td>
                <Td><Link href={`/teacher/tests/${testId}/attempts/${r.attempt_id}`} className="font-medium hover:underline">{r.student_name}</Link></Td>
                <Td className="tabular-nums">{r.attempt_number}</Td>
                <Td className="whitespace-nowrap text-muted-foreground">{r.status === 'in_progress' ? <Badge variant="default">Sitting now</Badge> : <>{fmtDateTime(r.submitted_at)}{r.status === 'auto_submitted' ? ' · auto' : ''}</>}</Td>
                <Td className="text-right tabular-nums">{r.status === 'in_progress' ? '—' : formatDuration(r.time_spent_seconds)}</Td>
                <Td className="text-right font-mono tabular-nums">{r.score === null ? '—' : `${fmtNum(r.score)} / ${fmtNum(r.max_score)}`}</Td>
                <Td>{r.grading_status === 'needs_manual' ? <Badge variant="strong">To mark</Badge> : r.grading_status === 'pending' ? '—' : <Badge variant="muted">{r.grading_status === 'regraded' ? 'Regraded' : r.grading_status === 'manually_graded' ? 'Marked' : 'Auto'}</Badge>}</Td>
                <Td className="max-w-60 text-xs" title={describeFocus(r)}>
                  <span className={r.integrity_risk === 'medium' || r.integrity_risk === 'high' ? 'font-semibold' : 'text-muted-foreground'}>{RISK[r.integrity_risk] ?? r.integrity_risk}</span>
                  {r.tab_switches || r.fullscreen_exits ? <span className="block text-muted-foreground">{describeFocus(r)}</span> : null}
                </Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      </div>
    </div>
  );
}
