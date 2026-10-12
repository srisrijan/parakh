'use client';
import { Check, Circle, Minus, PenLine, X } from 'lucide-react';
import { formatDuration, TYPE_LABEL } from '@parakh/core';
import { Badge, Card, cn, Notice } from '@parakh/ui';
import type { AttemptResult, ResultItem } from '@/lib/exam/types';
import { fmtDateTime, fmtNum } from '@/lib/format';

type Visible = Extract<AttemptResult, { visible: true }>;

/** A low score is information, not an alarm: neutral tone, no red, outcomes by icon + label. */
export function ResultView({ r, studentName }: { r: Visible; studentName?: string }) {
  const answered = r.items.filter((i) => i.answer.selected_option_ids.length || i.answer.answer_text || i.answer.numeric_answer !== null).length;
  const correct = r.items.filter((i) => i.is_correct).length;
  // attempt_topic_scores is per topic × difficulty; show one row per topic.
  const topics = Object.values(r.topics.reduce<Record<string, Visible['topics'][number]>>((acc, t) => {
    const c = acc[t.topic] ?? { topic: t.topic, correct: 0, total: 0, marks: 0, possible: 0 };
    acc[t.topic] = { topic: t.topic, correct: c.correct + Number(t.correct), total: c.total + Number(t.total), marks: c.marks + Number(t.marks), possible: c.possible + Number(t.possible) };
    return acc;
  }, {}));
  return (
    <div className="space-y-8">
      <Card className="grid grid-cols-2 gap-px overflow-hidden bg-border sm:grid-cols-4">
        {[
          ['Score', <span key="s" className="tabular-nums">{fmtNum(r.score)} <span className="text-base text-muted-foreground">/ {fmtNum(r.max_score)}</span></span>],
          ['Percentage', `${fmtNum(r.percentage)}%`],
          ['Correct', `${correct} of ${r.items.length}`],
          ['Time taken', formatDuration(r.time_spent_seconds)],
        ].map(([k, v]) => (
          <div key={k as string} className="bg-card px-5 py-4">
            <p className="text-sm text-muted-foreground">{k}</p>
            <p className="font-display mt-1 text-3xl font-normal tabular-nums">{v}</p>
          </div>
        ))}
      </Card>
      <p className="-mt-5 text-sm text-muted-foreground">
        {studentName ? `${studentName} · ` : ''}Attempt {r.attempt_number} · submitted {fmtDateTime(r.submitted_at)}{r.status === 'auto_submitted' ? ' (automatically, at the time limit)' : ''} · {answered} of {r.items.length} answered
        {r.passing_marks != null ? ` · pass mark ${fmtNum(r.passing_marks)} — ${Number(r.score) >= Number(r.passing_marks) ? 'passed' : 'not reached'}` : ''}
      </p>
      {r.grading_status === 'needs_manual' ? <Notice>Some answers are waiting to be marked by hand. The score will update when that’s done.</Notice> : null}

      {topics.length > 1 ? (
        <section>
          <h2 className="font-display mb-3 text-xl font-medium">By topic</h2>
          <ul className="space-y-3">
            {topics.map((t) => {
              const pct = t.possible ? Math.max(0, Number(t.marks)) / Number(t.possible) : 0;
              return (
                <li key={t.topic} className="grid grid-cols-[minmax(8rem,14rem)_1fr_auto] items-center gap-3 text-sm">
                  <span className="truncate">{t.topic}</span>
                  <span className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden><span className="block h-full bg-foreground" style={{ width: `${Math.round(pct * 100)}%` }} /></span>
                  <span className="text-muted-foreground tabular-nums">{t.correct}/{t.total} correct</span>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <section>
        <h2 className="font-display mb-1 text-xl font-medium">Your answers</h2>
        {!r.shows_correct_answers ? <p className="mb-3 text-sm text-muted-foreground">Your teacher has chosen not to show the correct answers for this test.</p> : <div className="mb-3" />}
        <ol className="space-y-4">{r.items.map((it, i) => <Item key={it.test_question_id} it={it} n={i + 1} showKey={r.shows_correct_answers} />)}</ol>
      </section>
    </div>
  );
}

function Outcome({ it }: { it: ResultItem }) {
  const blank = !(it.answer.selected_option_ids.length || it.answer.answer_text || it.answer.numeric_answer !== null);
  if (it.grade_status === 'needs_manual') return <Badge variant="outline"><PenLine className="size-3" aria-hidden /> Waiting for marking</Badge>;
  if (blank) return <Badge variant="muted"><Minus className="size-3" aria-hidden /> Not answered</Badge>;
  if (it.is_correct) return <Badge variant="default"><Check className="size-3" aria-hidden /> Correct</Badge>;
  if (it.is_correct === false) return <Badge variant="outline"><X className="size-3" aria-hidden /> Incorrect</Badge>;
  return <Badge variant="outline"><PenLine className="size-3" aria-hidden /> Marked by teacher</Badge>;
}

function Item({ it, n, showKey }: { it: ResultItem; n: number; showKey: boolean }) {
  const key = showKey ? it.key : null;
  return (
    <li className="rounded-lg border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
        <span>Question {n} · {TYPE_LABEL[it.type]}</span>
        <span className="flex items-center gap-2"><Outcome it={it} /><span className="font-medium tabular-nums text-foreground">{fmtNum(it.awarded ?? 0)} / {fmtNum(it.max)}</span></span>
      </div>
      <p className="mt-3 leading-relaxed whitespace-pre-wrap">{it.stem}</p>
      {it.options.length ? (
        <ul className="mt-3 space-y-1.5">
          {it.options.map((o, i) => {
            const mine = it.answer.selected_option_ids.includes(o.id);
            const right = key?.correct_option_ids?.includes(o.id);
            return (
              <li key={o.id} className={cn('flex items-center gap-3 rounded-md border px-3 py-2 text-sm', mine && 'border-foreground', right && 'bg-accent')}>
                <span className="w-5 font-mono text-xs text-muted-foreground">{String.fromCharCode(65 + i)}</span>
                <span className="flex-1">{o.content}</span>
                {mine ? <span className="text-xs font-medium">Your answer</span> : null}
                {right ? <span className="inline-flex items-center gap-1 text-xs font-semibold"><Check className="size-3.5" aria-hidden /> Correct answer</span> : null}
                {!mine && !right ? <Circle className="size-3 text-transparent" aria-hidden /> : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
          <div className="rounded-md border px-3 py-2"><p className="text-xs text-muted-foreground">Your answer</p><p className="mt-0.5 font-mono whitespace-pre-wrap">{it.answer.numeric_answer ?? it.answer.answer_text ?? '—'}</p></div>
          {key && (key.numeric_value !== null || key.accepted_answers?.length) ? (
            <div className="rounded-md border bg-accent px-3 py-2"><p className="text-xs text-muted-foreground">Accepted</p>
              <p className="mt-0.5 font-mono">{key.numeric_value !== null ? `${fmtNum(key.numeric_value)}${Number(key.numeric_tolerance) ? ` ± ${fmtNum(key.numeric_tolerance)}` : ''}` : key.accepted_answers.join(' · ')}</p></div>
          ) : null}
        </div>
      )}
      {it.feedback ? <p className="mt-3 rounded-md bg-muted px-3 py-2 text-sm"><span className="font-medium">Teacher’s comment: </span>{it.feedback}</p> : null}
      {it.explanation ? <p className="mt-3 text-sm text-muted-foreground"><span className="font-medium text-foreground">Explanation: </span>{it.explanation}</p> : null}
    </li>
  );
}
