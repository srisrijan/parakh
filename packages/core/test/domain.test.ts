import { describe, expect, it } from 'vitest';
import {
  computeSkew, remainingMs, timerPhase, formatClock, derivePaletteState, summarisePalette,
  scoreAttempt, scoreItem, mapError, describeSchedule, validateDraft, editForks, toggleOption, EMPTY_ANSWER,
} from '../src';

describe('timer', () => {
  it('stays correct when the OS clock is 20 minutes fast', () => {
    const serverNowIso = '2026-10-14T10:00:00.000Z';
    const fastLocal = Date.parse(serverNowIso) + 20 * 60_000;
    const skew = computeSkew(serverNowIso, fastLocal);
    const deadline = '2026-10-14T11:00:00.000Z';
    expect(remainingMs(deadline, fastLocal, skew)).toBe(60 * 60_000);
    expect(remainingMs(deadline, fastLocal + 30_000, skew)).toBe(59.5 * 60_000);
  });
  it('phases at T-5 and T-1', () => {
    expect(timerPhase(6 * 60_000)).toBe('normal');
    expect(timerPhase(5 * 60_000)).toBe('five_minutes');
    expect(timerPhase(59_000)).toBe('one_minute');
    expect(timerPhase(0)).toBe('expired');
    expect(timerPhase(null)).toBe('untimed');
  });
  it('formats', () => {
    expect(formatClock(42 * 60_000 + 17_000)).toBe('42:17');
    expect(formatClock(3725_000)).toBe('1:02:05');
    expect(formatClock(100)).toBe('0:01');
  });
});

describe('palette', () => {
  it('derives the five states', () => {
    expect(derivePaletteState({ visited: false, answered: false, marked: false })).toBe('not_visited');
    expect(derivePaletteState({ visited: true, answered: false, marked: false })).toBe('not_answered');
    expect(derivePaletteState({ visited: true, answered: true, marked: false })).toBe('answered');
    expect(derivePaletteState({ visited: true, answered: false, marked: true })).toBe('marked');
    expect(derivePaletteState({ visited: true, answered: true, marked: true })).toBe('answered_and_marked');
  });
  it('summarises', () => {
    const s = summarisePalette(['answered', 'answered_and_marked', 'marked', 'not_visited', 'not_answered']);
    expect(s).toEqual({ answered: 2, notAnswered: 2, marked: 2, notVisited: 1, total: 5 });
  });
});

describe('scoring', () => {
  it('grades multi-select regardless of order', () => {
    const o = scoreItem({ type: 'mcq_multi', marks: 2, negativeMarks: 0, key: { correctOptionIds: ['a', 'c'] }, answer: { selectedOptionIds: ['c', 'a'], text: null, numeric: null } });
    expect(o).toEqual({ correct: true, awarded: 2, manual: false });
  });
  it('matches hand-computed negative marking', () => {
    // 4 questions x 4 marks, -1 for wrong: 2 right, 1 wrong, 1 blank = 8 - 1 = 7 / 16
    const k = { correctOptionIds: ['x'] };
    const r = (sel: string[] | null) => ({ type: 'mcq_single' as const, marks: 4, negativeMarks: 1, key: k, answer: sel ? { selectedOptionIds: sel, text: null, numeric: null } : null });
    const res = scoreAttempt([r(['x']), r(['x']), r(['y']), r(null)]);
    expect(res.score).toBe(7);
    expect(res.max).toBe(16);
    expect(res.percentage).toBe(43.75);
  });
  it('never goes below zero overall', () => {
    const res = scoreAttempt([{ type: 'mcq_single', marks: 1, negativeMarks: 2, key: { correctOptionIds: ['x'] }, answer: { selectedOptionIds: ['y'], text: null, numeric: null } }]);
    expect(res.score).toBe(0);
  });
  it('numeric tolerance and text normalisation', () => {
    expect(scoreItem({ type: 'numeric', marks: 1, negativeMarks: 0, key: { numericValue: 9.81, numericTolerance: 0.01 }, answer: { selectedOptionIds: [], text: null, numeric: 9.8 } }).correct).toBe(true);
    expect(scoreItem({ type: 'fill_blank', marks: 1, negativeMarks: 0, key: { acceptedAnswers: ['Round  Robin'] }, answer: { selectedOptionIds: [], text: ' round robin ', numeric: null } }).correct).toBe(true);
    expect(scoreItem({ type: 'long_answer', marks: 5, negativeMarks: 0, key: {}, answer: null }).manual).toBe(true);
  });
});

describe('errors', () => {
  it('maps RPC codes to copy', () => {
    expect(mapError({ message: 'DEADLINE_PASSED' }).kind).toBe('deadline');
    expect(mapError({ message: 'INVALID_QUESTION: Add at least two options.' }).message).toBe('Add at least two options.');
    expect(mapError(new TypeError('Failed to fetch')).kind).toBe('network');
  });
});

describe('schedule preview', () => {
  const tz = { timeZone: 'Asia/Kolkata' };
  it('describes the canonical case', () => {
    const s = describeSchedule({
      opens_at: '2026-10-14T04:30:00Z', closes_at: '2026-10-14T06:00:00Z', duration_seconds: 3600,
      late_entry_cutoff_sec: 900, submit_grace_sec: 30, max_attempts: 1,
    }, tz).join(' ');
    expect(s).toContain('Opens Wed 14 Oct, 10:00. Closes 11:30.');
    expect(s).toContain('Students get 1 hour.');
    expect(s).toContain('Entry closes 10:15.');
    expect(s).toContain('Late submissions accepted for 30 seconds past the deadline.');
  });
  it('flags a window shorter than the duration', () => {
    const s = describeSchedule({ opens_at: '2026-10-14T04:30:00Z', closes_at: '2026-10-14T05:00:00Z', duration_seconds: 3600, late_entry_cutoff_sec: 0, submit_grace_sec: 0, max_attempts: 2 }, tz).join(' ');
    expect(s).toContain('nobody gets the full time');
    expect(s).toContain('no grace period');
    expect(s).toContain('2 attempts');
  });
  it('handles no times at all', () => {
    const s = describeSchedule({ opens_at: null, closes_at: null, duration_seconds: null, late_entry_cutoff_sec: 600, submit_grace_sec: 30, max_attempts: 1 }, tz).join(' ');
    expect(s).toContain('never time out');
    expect(s).toContain('no opening time is set');
  });
});

describe('questions', () => {
  it('validates like the server', () => {
    expect(validateDraft({ type: 'mcq_single', stem: 'Q', options: [{ content: 'a' }, { content: 'b' }], key: { correct: [] } })).toBe('Mark exactly one option as correct.');
    expect(validateDraft({ type: 'mcq_single', stem: 'Q', options: [{ content: 'a' }, { content: 'A ' }], key: { correct: [0] } })).toBe('Two options have the same text.');
    expect(validateDraft({ type: 'numeric', stem: 'Q', key: { numeric_value: 3 } })).toBeNull();
  });
  it('D-04 forks only when a non-draft test uses the question', () => {
    expect(editForks([{ testStatus: 'draft' }])).toBe(false);
    expect(editForks([{ testStatus: 'draft' }, { testStatus: 'published' }])).toBe(true);
  });
  it('toggles options', () => {
    const a = toggleOption(toggleOption(EMPTY_ANSWER, 'x', 'mcq_multi'), 'y', 'mcq_multi');
    expect(a.selectedOptionIds).toEqual(['x', 'y']);
    expect(toggleOption(a, 'z', 'mcq_single').selectedOptionIds).toEqual(['z']);
  });
});
