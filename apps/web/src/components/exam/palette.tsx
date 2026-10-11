'use client';
import { PALETTE_LABEL, type PaletteState, summarisePalette } from '@parakh/core';
import { cn } from '@parakh/ui';

/**
 * Five states, told apart by fill and shape — never by hue:
 *   answered            solid ink square
 *   not answered        outlined square
 *   marked              outlined square, ink corner flag
 *   answered + marked   solid square, page-coloured corner flag
 *   not visited         dashed outline, muted number
 */
export function PaletteCell({ state, current, n, onClick, disabled, size = 'md' }: {
  state: PaletteState; current?: boolean; n: number; onClick?: () => void; disabled?: boolean; size?: 'md' | 'sm';
}) {
  const filled = state === 'answered' || state === 'answered_and_marked';
  const flagged = state === 'marked' || state === 'answered_and_marked';
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-current={current ? 'step' : undefined}
      aria-label={`Question ${n}: ${PALETTE_LABEL[state]}${current ? ', current' : ''}`}
      className={cn(
        'relative grid shrink-0 place-items-center overflow-hidden rounded-md font-mono tabular-nums disabled:cursor-default',
        size === 'md' ? 'size-11 text-sm' : 'size-5 text-[0] ',
        filled ? 'bg-primary text-primary-foreground' : 'bg-card text-foreground',
        state === 'not_visited' ? 'border border-dashed border-input text-muted-foreground' : !filled && 'border border-input',
        current && 'outline-2 outline-offset-2 outline-foreground',
        onClick && !disabled && 'cursor-pointer',
      )}
    >
      {size === 'md' ? n : null}
      {flagged ? (
        <span aria-hidden className={cn('absolute top-0 right-0 border-l-transparent border-b-transparent', size === 'md' ? 'border-[7px]' : 'border-[4px]', filled ? 'border-t-background border-r-background' : 'border-t-foreground border-r-foreground')} />
      ) : null}
    </button>
  );
}

export function PaletteLegend() {
  const order: PaletteState[] = ['answered', 'not_answered', 'marked', 'answered_and_marked', 'not_visited'];
  return (
    <ul className="grid grid-cols-1 gap-1.5 text-xs text-muted-foreground">
      {order.map((s) => (
        <li key={s} className="flex items-center gap-2"><PaletteCell state={s} n={0} size="sm" /> {PALETTE_LABEL[s]}</li>
      ))}
    </ul>
  );
}

export function Palette({ ids, states, current, onJump, canJump }: {
  ids: string[]; states: Record<string, PaletteState>; current: Set<string>; onJump: (i: number) => void; canJump: boolean;
}) {
  const s = summarisePalette(ids.map((id) => states[id] ?? 'not_visited'));
  return (
    <div className="space-y-4">
      <p className="text-sm tabular-nums"><span className="font-medium">{s.answered}</span> of {s.total} answered{s.marked ? <> · <span className="font-medium">{s.marked}</span> marked</> : null}</p>
      <div className="grid grid-cols-5 gap-2" role="list" aria-label="Question palette">
        {ids.map((id, i) => (
          <div role="listitem" key={id}>
            <PaletteCell state={states[id] ?? 'not_visited'} n={i + 1} current={current.has(id)} onClick={canJump ? () => onJump(i) : undefined} disabled={!canJump} />
          </div>
        ))}
      </div>
      <PaletteLegend />
      {!canJump ? <p className="text-xs text-muted-foreground">This test moves forward only.</p> : null}
    </div>
  );
}
