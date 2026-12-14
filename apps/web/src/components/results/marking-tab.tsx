'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { useState } from 'react';
import { Badge, Button, cn, EmptyState, Input, Placeholder, Textarea, toast } from '@parakh/ui';
import { sb, toastError, unwrap } from '@/lib/db';
import { fmtNum } from '@/lib/format';

type Ans = { attempt_id: string; student_name: string; roll_number: string | null; answer_text: string | null; awarded: number; status: string; feedback: string | null };
type Item = { test_question_id: string; position: number; stem: string; type: string; marks: number; pending: number; accepted_answers: string[]; answers: Ans[] };

/** Grade vertically: one question across every student, which is faster and fairer. */
export function MarkingTab({ testId }: { testId: string }) {
  const ws = useQuery({
    queryKey: ['marking', testId],
    queryFn: async () => (unwrap(await sb().rpc('grading_workspace', { p_test_id: testId })) as unknown as Item[] | null) ?? [],
  });
  const [current, setCurrent] = useState<string | null>(null);
  if (ws.isPending) return <Placeholder className="h-96" />;
  const items = (ws.data ?? []).filter((i) => i.answers.length);
  if (!items.length) return <EmptyState title="Nothing to mark by hand">Long answers, and short answers with no accepted answers, land here after students submit. Everything else was marked automatically.</EmptyState>;
  const sel = items.find((i) => i.test_question_id === current) ?? items[0]!;
  return (
    <div className="grid gap-6 lg:grid-cols-[16rem_1fr]">
      <nav aria-label="Questions to mark" className="space-y-1">
        {items.map((i) => (
          <button key={i.test_question_id} type="button" onClick={() => setCurrent(i.test_question_id)}
            className={cn('flex w-full cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-left text-sm', sel.test_question_id === i.test_question_id ? 'bg-accent font-medium' : 'hover:bg-accent/60')}>
            <span className="font-mono text-xs text-muted-foreground">Q{i.position}</span>
            <span className="min-w-0 flex-1 truncate">{i.stem}</span>
            {Number(i.pending) ? <Badge variant="strong" className="tabular-nums">{i.pending}</Badge> : <Check className="size-4" aria-label="All marked" />}
          </button>
        ))}
      </nav>
      <section className="min-w-0 space-y-4">
        <div className="rounded-lg border bg-card p-4">
          <p className="text-xs text-muted-foreground">Q{sel.position} · out of {fmtNum(sel.marks)}</p>
          <p className="mt-1 whitespace-pre-wrap">{sel.stem}</p>
          {sel.accepted_answers?.length ? <p className="mt-2 text-sm text-muted-foreground">Accepted answers: {sel.accepted_answers.join(' · ')}</p> : null}
        </div>
        <ol className="space-y-3">{sel.answers.map((a) => <AnswerCard key={a.attempt_id} a={a} item={sel} testId={testId} />)}</ol>
      </section>
    </div>
  );
}

function AnswerCard({ a, item, testId }: { a: Ans; item: Item; testId: string }) {
  const qc = useQueryClient();
  const [marks, setMarks] = useState(a.status === 'needs_manual' ? '' : String(Number(a.awarded)));
  const [fb, setFb] = useState(a.feedback ?? '');
  const save = useMutation({
    mutationFn: async () => unwrap(await sb().rpc('grade_response_manual', { p_attempt_id: a.attempt_id, p_test_question_id: item.test_question_id, p_marks: Number(marks), p_feedback: fb || undefined })),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['marking', testId] }); qc.invalidateQueries({ queryKey: ['gradebook', testId] }); toast(`Marked ${a.student_name}`); },
    onError: (e) => toastError(e),
  });
  const done = a.status === 'manually_graded';
  return (
    <li className={cn('rounded-lg border bg-card p-4', !done && 'border-foreground')}>
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="font-medium">{a.student_name} <span className="font-mono text-xs text-muted-foreground">{a.roll_number}</span></span>
        {done ? <Badge variant="muted"><Check className="size-3" aria-hidden /> Marked</Badge> : <Badge variant="strong">To mark</Badge>}
      </div>
      <p className="mt-2 rounded-md bg-muted px-3 py-2 text-sm whitespace-pre-wrap">{a.answer_text ?? <span className="text-muted-foreground">No answer</span>}</p>
      <form className="mt-3 grid gap-2 sm:grid-cols-[8rem_1fr_auto] sm:items-start" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <label className="sr-only" htmlFor={`mk-${a.attempt_id}`}>Marks</label>
        <div className="flex items-center gap-1.5">
          <Input id={`mk-${a.attempt_id}`} type="number" min={0} max={Number(item.marks)} step="0.25" required value={marks} onChange={(e) => setMarks(e.target.value)} className="font-mono" />
          <span className="text-sm text-muted-foreground">/ {fmtNum(item.marks)}</span>
        </div>
        <Textarea rows={1} className="min-h-10" value={fb} onChange={(e) => setFb(e.target.value)} placeholder="Comment for the student (optional)" aria-label="Comment" />
        <Button type="submit" disabled={save.isPending || marks === ''}>{done ? 'Update' : 'Save mark'}</Button>
      </form>
    </li>
  );
}
