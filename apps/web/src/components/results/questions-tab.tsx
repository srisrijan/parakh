'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { TYPE_LABEL, type QuestionType } from '@parakh/core';
import { Button, Checkbox, Dialog, EmptyState, Field, Input, Notice, Placeholder, Table, TBody, Td, Th, THead, toast, Tr } from '@parakh/ui';
import { sb, toastError, unwrap } from '@/lib/db';
import { fmtNum } from '@/lib/format';

type Perf = { test_question_id: string; question_id: string; position: number; stem: string; type: QuestionType; topic: string | null; marks: number; graded_count: number; correct_count: number; facility_index: number | null; avg_marks: number | null; unattempted: number };

/** Item analysis: the view that tells a teacher which of *their* questions was badly written. */
export function QuestionsTab({ testId }: { testId: string }) {
  const [fix, setFix] = useState<Perf | null>(null);
  const perf = useQuery({
    queryKey: ['analytics', testId, 'items'],
    queryFn: async () => unwrap(await sb().from('question_performance').select('*').eq('test_id', testId).order('position')) as unknown as Perf[],
  });
  const disc = useQuery({
    queryKey: ['analytics', testId, 'disc'],
    queryFn: async () => new Map(((unwrap(await sb().rpc('question_discrimination', { p_test_id: testId })) ?? []) as { test_question_id: string; discrimination: number }[]).map((r) => [r.test_question_id, Number(r.discrimination)])),
  });
  if (perf.isPending) return <Placeholder className="h-96" />;
  const rows = perf.data ?? [];
  if (!rows.some((r) => r.graded_count > 0)) return <EmptyState title="No graded answers yet">Item analysis appears once students have submitted.</EmptyState>;

  const flag = (r: Perf) => {
    const f = r.facility_index === null ? null : Number(r.facility_index);
    const dd = disc.data?.get(r.test_question_id);
    if (dd !== undefined && dd < 0) return 'Stronger students did worse — check the key';
    if (f !== null && f < 0.2) return 'Almost nobody got this — check the key or wording';
    if (f !== null && f > 0.95) return 'Everyone got this — it may be too easy';
    if (dd !== undefined && dd < 0.15 && r.graded_count >= 10) return "Doesn't separate strong and weak students";
    return null;
  };

  return (
    <div className="space-y-3">
      <p className="max-w-3xl text-sm text-muted-foreground">
        <strong className="font-medium text-foreground">Facility</strong> is the share of students who got it right.{' '}
        <strong className="font-medium text-foreground">Discrimination</strong> compares the top and bottom 27% of the class: near zero or negative usually means an ambiguous question or a wrong answer key.
      </p>
      <div className="rounded-lg border bg-card">
        <Table>
          <THead><Tr><Th className="w-12">#</Th><Th>Question</Th><Th className="w-40">Facility</Th><Th className="text-right">Discrimination</Th><Th className="text-right">Avg marks</Th><Th>Note</Th><Th /></Tr></THead>
          <TBody>
            {rows.map((r) => {
              const f = r.facility_index === null ? null : Number(r.facility_index);
              const note = flag(r);
              const dd = disc.data?.get(r.test_question_id);
              return (
                <Tr key={r.test_question_id}>
                  <Td className="font-mono text-xs tabular-nums">Q{r.position}</Td>
                  <Td className="max-w-80"><span className="line-clamp-2">{r.stem}</span><span className="text-xs text-muted-foreground">{TYPE_LABEL[r.type]}{r.topic ? ` · ${r.topic}` : ''}</span></Td>
                  <Td>
                    {f === null ? '—' : (
                      <span className="flex items-center gap-2" title={`${r.correct_count} of ${r.graded_count} correct`}>
                        <span className="h-2 w-20 overflow-hidden rounded-full bg-muted" aria-hidden><span className="block h-full rounded-r-[4px] bg-foreground" style={{ width: `${f * 100}%` }} /></span>
                        <span className="tabular-nums">{Math.round(f * 100)}%</span>
                      </span>
                    )}
                  </Td>
                  <Td className="text-right font-mono tabular-nums">{dd === undefined ? '—' : fmtNum(dd)}</Td>
                  <Td className="text-right font-mono whitespace-nowrap tabular-nums">{r.avg_marks === null ? '—' : `${fmtNum(r.avg_marks)} / ${fmtNum(r.marks)}`}</Td>
                  <Td className={note ? 'text-sm font-medium' : 'text-muted-foreground'}>{note ?? '—'}</Td>
                  <Td className="text-right">{['mcq_single', 'mcq_multi', 'true_false', 'numeric', 'fill_blank', 'short_answer'].includes(r.type) ? <Button size="sm" variant="ghost" onClick={() => setFix(r)}>Correct key</Button> : null}</Td>
                </Tr>
              );
            })}
          </TBody>
        </Table>
      </div>
      <FixKeyDialog testId={testId} item={fix} onClose={() => setFix(null)} />
    </div>
  );
}

function FixKeyDialog({ testId, item, onClose }: { testId: string; item: Perf | null; onClose: () => void }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['fix-key', item?.question_id],
    enabled: !!item,
    queryFn: async () => unwrap(await sb().from('questions').select('id, type, stem, question_options(id, content, position), question_keys(correct_option_ids, accepted_answers, numeric_value, numeric_tolerance)').eq('id', item!.question_id).single()),
  });
  const [picked, setPicked] = useState<string[] | null>(null);
  const [accepted, setAccepted] = useState<string | null>(null);
  const [numeric, setNumeric] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const key = q.data ? (Array.isArray(q.data.question_keys) ? q.data.question_keys[0] : q.data.question_keys) : null;
  const opts = [...(q.data?.question_options ?? [])].sort((a, b) => a.position - b.position);
  const sel: string[] = picked ?? key?.correct_option_ids ?? [];
  const save = useMutation({
    mutationFn: async () => unwrap(await sb().rpc('correct_answer_key', {
      p_test_id: testId, p_test_question_id: item!.test_question_id, p_reason: reason || undefined,
      p_key: (opts.length ? { correct_option_ids: sel } : numeric !== null ? { numeric_value: Number(numeric) } : { accepted_answers: (accepted ?? '').split('|').map((s) => s.trim()).filter(Boolean) }) as never,
    })) as unknown as { attempts: number; changed: number },
    onSuccess: (r) => { qc.invalidateQueries({ queryKey: ['analytics', testId] }); qc.invalidateQueries({ queryKey: ['gradebook', testId] }); toast('Answer key corrected', { description: `Regraded ${r.attempts} attempt${r.attempts === 1 ? '' : 's'}; ${r.changed} score${r.changed === 1 ? '' : 's'} changed.` }); close(); },
    onError: (e) => toastError(e),
  });
  const close = () => { setPicked(null); setAccepted(null); setNumeric(null); setReason(''); onClose(); };
  const multi = q.data?.type === 'mcq_multi';
  return (
    <Dialog open={!!item} onClose={close} title={`Correct the key for Q${item?.position ?? ''}`} description="Every submitted attempt is regraded. Answers you marked by hand are kept."
      footer={<><Button variant="ghost" onClick={close}>Cancel</Button><Button disabled={save.isPending || !q.data} onClick={() => save.mutate()}>Save and regrade</Button></>}>
      {!q.data ? <Placeholder className="h-32" /> : (
        <div className="space-y-4">
          <p className="text-sm">{q.data.stem}</p>
          {opts.length ? (
            <ul className="space-y-1.5">
              {opts.map((o, i) => (
                <li key={o.id}>
                  <label className="flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2 text-sm">
                    <Checkbox checked={sel.includes(o.id)} onChange={() => setPicked(multi ? (sel.includes(o.id) ? sel.filter((x) => x !== o.id) : [...sel, o.id]) : [o.id])} />
                    <span className="font-mono text-xs text-muted-foreground">{String.fromCharCode(65 + i)}</span> {o.content}
                  </label>
                </li>
              ))}
            </ul>
          ) : q.data.type === 'numeric' ? (
            <Field label="Correct value" htmlFor="fk-num"><Input id="fk-num" className="font-mono" type="number" step="any" value={numeric ?? String(key?.numeric_value ?? '')} onChange={(e) => setNumeric(e.target.value)} /></Field>
          ) : (
            <Field label="Accepted answers" htmlFor="fk-acc" hint="Separate several with |"><Input id="fk-acc" className="font-mono" value={accepted ?? (key?.accepted_answers ?? []).join(' | ')} onChange={(e) => setAccepted(e.target.value)} /></Field>
          )}
          <Field label="Reason (kept in the regrade log)" htmlFor="fk-reason"><Input id="fk-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Key had B; correct answer is C" /></Field>
          <Notice>This edits the version students sat, so scores and released results update for everyone.</Notice>
        </div>
      )}
    </Dialog>
  );
}
