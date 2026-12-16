import { cn } from '@parakh/ui';

/**
 * Word-by-word rise, adapted from the 21st.dev "Prisma hero" WordsPullUp.
 * Plain CSS instead of Framer Motion so it renders on the server, ships no JS,
 * and collapses to the final state under prefers-reduced-motion. Only transform
 * and opacity animate, so nothing shifts layout.
 */
export function WordsPullUp({ text, className, delay = 0, footnote }: {
  text: string;
  className?: string;
  /** Seconds before the first word starts. */
  delay?: number;
  /** Small mark set after the last word, e.g. "*". */
  footnote?: string;
}) {
  const words = text.split(' ');
  return (
    <span className={cn('inline-flex flex-wrap', className)}>
      {words.map((word, i) => (
        <span
          key={i}
          className="pull-up relative inline-block"
          style={{ animationDelay: `${delay + i * 0.08}s`, marginRight: i === words.length - 1 ? 0 : '0.25em' }}
        >
          {word}
          {footnote && i === words.length - 1 ? (
            <span aria-hidden className="absolute top-[0.6em] -right-[0.35em] text-[0.3em]">{footnote}</span>
          ) : null}
        </span>
      ))}
    </span>
  );
}
