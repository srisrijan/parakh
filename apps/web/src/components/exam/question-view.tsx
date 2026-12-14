'use client';
import { Check } from 'lucide-react';
import { type AnswerValue, EMPTY_ANSWER, toggleOption } from '@parakh/core';
import { cn, Input, Textarea } from '@parakh/ui';
import type { PaperQuestion } from '@/lib/exam/types';

export function QuestionView({ q, n, answer, onChange, sectionTitle, negativeMarking }: {
  q: PaperQuestion; n: number; answer: AnswerValue | undefined; sectionTitle?: string; negativeMarking: boolean;
  onChange: (a: AnswerValue, opts?: { debounce?: boolean }) => void;
}) {
  const a = answer ?? EMPTY_ANSWER;
  const multi = q.type === 'mcq_multi';
  const neg = negativeMarking ? Number(q.negative_marks) : 0;
  const marks = Number(q.marks);
  return (
    <article aria-labelledby={`q-${q.test_question_id}`} className="space-y-5">
      <header className="flex flex-wrap items-baseline justify-between gap-2 text-sm text-muted-foreground">
        <span>{sectionTitle ? <>{sectionTitle} · </> : null}<span className="font-mono">Question {n}</span></span>
        <span className="tabular-nums">{marks} mark{marks === 1 ? '' : 's'}{neg ? ` · −${neg} if wrong` : ''}</span>
      </header>
      <h2 id={`q-${q.test_question_id}`} className="text-lg leading-relaxed font-normal whitespace-pre-wrap text-foreground sm:text-xl">{q.stem}</h2>

      {q.options.length ? (
        <div role={multi ? 'group' : 'radiogroup'} aria-label={multi ? 'Choose all that apply' : 'Choose one'} className="space-y-2.5">
          {multi ? <p className="text-sm text-muted-foreground">Choose all that apply.</p> : null}
          {q.options.map((o, i) => {
            const sel = a.selectedOptionIds.includes(o.id);
            const letter = String.fromCharCode(65 + i);
            return (
              <button
                key={o.id}
                type="button"
                role={multi ? 'checkbox' : 'radio'}
                aria-checked={sel}
                onClick={() => onChange(toggleOption(a, o.id, q.type))}
                className={cn(
                  'flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 text-left text-base',
                  sel ? 'border-2 border-foreground bg-accent px-[11px] font-medium' : 'border-input bg-card hover:bg-accent/50',
                )}
              >
                <span aria-hidden className={cn('grid size-8 shrink-0 place-items-center border font-mono text-sm', multi ? 'rounded-md' : 'rounded-full', sel ? 'border-foreground bg-primary text-primary-foreground' : 'border-input')}>
                  {sel ? <Check className="size-4" /> : letter}
                </span>
                <span className="min-w-0 flex-1 leading-snug">{o.content}</span>
              </button>
            );
          })}
        </div>
      ) : q.type === 'numeric' ? (
        <div className="max-w-xs space-y-1.5">
          <label htmlFor={`a-${q.test_question_id}`} className="text-sm font-medium">Your answer</label>
          <Input id={`a-${q.test_question_id}`} inputMode="decimal" autoComplete="off" className="h-12 font-mono text-lg"
            defaultValue={a.numeric ?? ''} key={q.test_question_id}
            onChange={(e) => { const v = e.target.value.trim().replace(',', '.'); onChange({ ...a, numeric: v === '' || Number.isNaN(Number(v)) ? null : Number(v) }, { debounce: true }); }} />
          <p className="text-xs text-muted-foreground">Numbers only, for example 17 or 3.14.</p>
        </div>
      ) : q.type === 'long_answer' ? (
        <div className="space-y-1.5">
          <label htmlFor={`a-${q.test_question_id}`} className="text-sm font-medium">Your answer</label>
          <Textarea id={`a-${q.test_question_id}`} rows={10} className="text-base" defaultValue={a.text ?? ''} key={q.test_question_id}
            onChange={(e) => onChange({ ...a, text: e.target.value }, { debounce: true })} />
        </div>
      ) : (
        <div className="max-w-xl space-y-1.5">
          <label htmlFor={`a-${q.test_question_id}`} className="text-sm font-medium">Your answer</label>
          <Input id={`a-${q.test_question_id}`} autoComplete="off" autoCapitalize="off" spellCheck={false} className="h-12 text-base" defaultValue={a.text ?? ''} key={q.test_question_id}
            onChange={(e) => onChange({ ...a, text: e.target.value }, { debounce: true })} />
        </div>
      )}
    </article>
  );
}
