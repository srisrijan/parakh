import { Check, Circle, Square, SquareCheck } from 'lucide-react';
import { cn } from '@parakh/ui';

export type PreviewQuestion = {
  type: string;
  stem: string;
  options: { content: string; correct: boolean }[];
  accepted_answers?: string[] | null;
  numeric_value?: number | null;
  numeric_tolerance?: number | null;
  explanation?: string | null;
};

/**
 * Read-only rendering of a question with its answer marked. Correct options
 * are shown by icon + weight, never by colour (Graphite: no red/green).
 */
export function QuestionPreview({ q, size = 'md', showExplanation = true }: { q: PreviewQuestion; size?: 'sm' | 'md'; showExplanation?: boolean }) {
  const multi = q.type === 'mcq_multi';
  return (
    <div className={cn('space-y-3', size === 'sm' ? 'text-sm' : 'text-[0.9375rem]')}>
      <p className="leading-relaxed whitespace-pre-wrap">{q.stem}</p>
      {q.options.length ? (
        <ul className="space-y-1.5" aria-label="Options">
          {q.options.map((o, i) => (
            <li key={i} className={cn('flex items-start gap-2.5 rounded-md border px-3 py-2', o.correct ? 'border-foreground font-medium' : 'border-border text-muted-foreground')}>
              <span className="mt-0.5 shrink-0 [&_svg]:size-4" aria-hidden>
                {multi ? (o.correct ? <SquareCheck /> : <Square />) : o.correct ? <Check /> : <Circle />}
              </span>
              <span className="min-w-0 flex-1">{o.content}</span>
              {o.correct ? <span className="sr-only">(correct answer)</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {q.type === 'numeric' && q.numeric_value != null ? (
        <p><span className="text-muted-foreground">Answer: </span><span className="font-mono font-medium tabular-nums">{q.numeric_value}</span>{q.numeric_tolerance ? <span className="text-muted-foreground"> ± {q.numeric_tolerance}</span> : null}</p>
      ) : null}
      {q.accepted_answers?.length && !q.options.length ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-muted-foreground">Accepted:</span>
          {q.accepted_answers.map((a) => <span key={a} className="rounded-md border border-foreground px-2 py-0.5 font-mono text-sm">{a}</span>)}
        </div>
      ) : null}
      {showExplanation && q.explanation ? (
        <p className="border-l-2 pl-3 text-sm text-muted-foreground"><span className="font-medium text-foreground">Why: </span>{q.explanation}</p>
      ) : null}
    </div>
  );
}
