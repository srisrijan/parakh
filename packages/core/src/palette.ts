// The five Moodle-style palette states (enum palette_state).

export const PALETTE_STATES = ['not_visited', 'not_answered', 'answered', 'marked', 'answered_and_marked'] as const;
export type PaletteState = (typeof PALETTE_STATES)[number];

export const PALETTE_LABEL: Record<PaletteState, string> = {
  answered: 'Answered',
  not_answered: 'Not answered',
  marked: 'Marked for review',
  answered_and_marked: 'Answered and marked',
  not_visited: 'Not visited',
};

export function derivePaletteState(opts: { visited: boolean; answered: boolean; marked: boolean }): PaletteState {
  if (opts.marked) return opts.answered ? 'answered_and_marked' : 'marked';
  if (opts.answered) return 'answered';
  return opts.visited ? 'not_answered' : 'not_visited';
}

export function isMarked(s: PaletteState): boolean {
  return s === 'marked' || s === 'answered_and_marked';
}

export interface PaletteSummary {
  answered: number;
  notAnswered: number;
  marked: number;
  notVisited: number;
  total: number;
}

export function summarisePalette(states: PaletteState[]): PaletteSummary {
  const s = { answered: 0, notAnswered: 0, marked: 0, notVisited: 0, total: states.length };
  for (const st of states) {
    if (st === 'answered' || st === 'answered_and_marked') s.answered++;
    else if (st === 'not_visited') s.notVisited++;
    else s.notAnswered++;
    if (isMarked(st)) s.marked++;
  }
  return s;
}
