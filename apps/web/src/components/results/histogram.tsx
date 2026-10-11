'use client';
import { useState } from 'react';

/** Single-series score distribution: ink bars, no legend, hover tooltip, table fallback. */
export function ScoreHistogram({ buckets }: { buckets: { bucket: number; students: number }[] }) {
  const data = Array.from({ length: 10 }, (_, i) => ({ bucket: i * 10, students: buckets.find((b) => b.bucket === i * 10)?.students ?? 0 }));
  const max = Math.max(1, ...data.map((d) => d.students));
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const H = 160;
  return (
    <figure className="space-y-2">
      <div className="flex items-center justify-between">
        <figcaption className="text-sm font-medium">Score distribution <span className="font-normal text-muted-foreground">· students per 10% band</span></figcaption>
        <button type="button" className="cursor-pointer text-xs text-muted-foreground underline underline-offset-4" onClick={() => setTable((t) => !t)}>{table ? 'Show chart' : 'Show as table'}</button>
      </div>
      {table ? (
        <table className="w-full text-sm"><tbody>{data.map((d) => <tr key={d.bucket} className="border-b"><td className="py-1 tabular-nums">{d.bucket}–{d.bucket === 90 ? 100 : d.bucket + 9}%</td><td className="py-1 text-right tabular-nums">{d.students}</td></tr>)}</tbody></table>
      ) : (
        <div className="relative">
          <div className="flex items-end gap-[2px] border-b border-input" style={{ height: H }} role="img" aria-label={data.map((d) => `${d.bucket}%: ${d.students}`).join(', ')}>
            {data.map((d, i) => (
              <div key={d.bucket} className="relative flex h-full flex-1 cursor-default items-end" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
                <div className="w-full rounded-t-[4px] bg-foreground" style={{ height: d.students ? Math.max(2, (d.students / max) * (H - 8)) : 0, opacity: hover === null || hover === i ? 1 : 0.45 }} />
                {hover === i ? (
                  <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 -translate-x-1/2 rounded-md border bg-card px-2 py-1 text-xs whitespace-nowrap shadow">
                    <span className="tabular-nums">{d.bucket}–{d.bucket === 90 ? 100 : d.bucket + 9}%</span> · <strong className="tabular-nums">{d.students}</strong> student{d.students === 1 ? '' : 's'}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
          <div className="mt-1 flex gap-[2px] text-[11px] text-muted-foreground tabular-nums">{data.map((d) => <span key={d.bucket} className="flex-1 text-center">{d.bucket}</span>)}</div>
        </div>
      )}
    </figure>
  );
}
