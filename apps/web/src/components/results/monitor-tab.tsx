'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Megaphone } from 'lucide-react';
import { useEffect, useState } from 'react';
import { describeFocus, formatClock } from '@parakh/core';
import { Badge, Button, Dialog, EmptyState, Field, Input, Placeholder, Table, TBody, Td, Th, THead, toast, Tr } from '@parakh/ui';
import { sb, toastError, unwrap } from '@/lib/db';
import { relTime } from '@/lib/format';

type Live = { attempt_id: string; student_name: string; roll_number: string | null; started_at: string; deadline_at: string | null; heartbeat_at: string | null; alive: boolean; answered: number; total: number; tab_switches: number; fullscreen_exits: number; total_blur_ms: number; warnings_issued: number; risk: string };

/** Invigilator view: a subscription to attempts and warnings, not a poll. */
export function MonitorTab({ testId }: { testId: string }) {
  const qc = useQueryClient();
  const [warnFor, setWarnFor] = useState<Live | null>(null);
  const [, tick] = useState(0);
  const live = useQuery({
    queryKey: ['monitor', testId],
    queryFn: async () => (unwrap(await sb().rpc('test_monitor', { p_test_id: testId })) as unknown as Live[] | null) ?? [],
    // Answer counts and heartbeats aren't on a realtime table, so refresh them gently too.
    refetchInterval: 20_000,
  });
  useEffect(() => {
    const ch = sb().channel(`monitor-${testId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'attempts', filter: `test_id=eq.${testId}` }, () => qc.invalidateQueries({ queryKey: ['monitor', testId] }))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'proctor_warnings' }, () => qc.invalidateQueries({ queryKey: ['monitor', testId] }))
      .subscribe();
    const t = setInterval(() => tick((x) => x + 1), 1000);
    return () => { void sb().removeChannel(ch); clearInterval(t); };
  }, [testId, qc]);

  if (live.isPending) return <Placeholder className="h-72" />;
  if (!live.data?.length) return <EmptyState title="Nobody is sitting this test right now">Students appear here the moment they start, and drop off when they submit.</EmptyState>;
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">{live.data.length} sitting now. “Last seen” is the exam tab’s heartbeat; a gap usually means a closed laptop or lost connection — answers are still saved on their device.</p>
      <div className="rounded-lg border bg-card">
        <Table>
          <THead><Tr><Th>Student</Th><Th className="text-right">Answered</Th><Th className="text-right">Time left</Th><Th>Last seen</Th><Th>Focus</Th><Th /></Tr></THead>
          <TBody>
            {live.data.map((r) => {
              const left = r.deadline_at ? Math.max(0, Date.parse(r.deadline_at) - Date.now()) : null;
              return (
                <Tr key={r.attempt_id}>
                  <Td><span className="font-medium">{r.student_name}</span> <span className="font-mono text-xs text-muted-foreground">{r.roll_number}</span></Td>
                  <Td className="text-right tabular-nums">{r.answered} / {r.total}</Td>
                  <Td className="text-right font-mono tabular-nums">{left === null ? '—' : formatClock(left)}</Td>
                  <Td>{r.alive ? <span className="text-sm">{relTime(r.heartbeat_at)}</span> : <Badge variant="strong">No signal · {relTime(r.heartbeat_at)}</Badge>}</Td>
                  <Td className="max-w-64 text-xs">{r.tab_switches || r.fullscreen_exits ? <span className={r.risk === 'medium' || r.risk === 'high' ? 'font-semibold' : ''}>{describeFocus(r)}</span> : <span className="text-muted-foreground">On the exam tab</span>}{r.warnings_issued ? <span className="block text-muted-foreground">{r.warnings_issued} warning{r.warnings_issued === 1 ? '' : 's'} shown</span> : null}</Td>
                  <Td className="text-right"><Button size="sm" variant="ghost" onClick={() => setWarnFor(r)}><Megaphone aria-hidden /> Message</Button></Td>
                </Tr>
              );
            })}
          </TBody>
        </Table>
      </div>
      <WarnDialog r={warnFor} onClose={() => setWarnFor(null)} />
    </div>
  );
}

function WarnDialog({ r, onClose }: { r: Live | null; onClose: () => void }) {
  const [text, setText] = useState('Please stay on the exam tab until you submit.');
  const send = useMutation({
    mutationFn: async () => unwrap(await sb().rpc('issue_warning', { p_attempt_id: r!.attempt_id, p_reason: text })),
    onSuccess: () => { toast('Message sent', { description: 'It appears at the top of their exam within a few seconds.' }); onClose(); },
    onError: (e) => toastError(e),
  });
  return (
    <Dialog open={!!r} onClose={onClose} title={`Message ${r?.student_name ?? ''}`} description="Shown as a calm banner in their exam. It doesn't stop the timer or submit anything."
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={!text.trim() || send.isPending} onClick={() => send.mutate()}>Send message</Button></>}>
      <Field label="Message" htmlFor="warn-msg"><Input id="warn-msg" value={text} onChange={(e) => setText(e.target.value)} maxLength={300} /></Field>
    </Dialog>
  );
}
