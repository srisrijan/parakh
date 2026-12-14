// Mirror of grade_attempt() for objective types. The server is authoritative;
// this exists so the arithmetic is unit-testable and previewable.

import type { QuestionType } from './answers';

export interface ScoringKey {
  correctOptionIds?: string[];
  acceptedAnswers?: string[];
  caseSensitive?: boolean;
  trimWhitespace?: boolean;
  numericValue?: number | null;
  numericTolerance?: number;
}

export interface ScoringInput {
  type: QuestionType;
  marks: number;
  negativeMarks: number;
  key: ScoringKey;
  answer: { selectedOptionIds: string[]; text: string | null; numeric: number | null } | null;
}

export type ItemOutcome = { correct: boolean | null; awarded: number; manual: boolean };

export function normalizeText(t: string, caseSensitive = false, trim = true): string {
  const x = trim ? t.replace(/\s+/g, ' ').trim() : t;
  return caseSensitive ? x : x.toLowerCase();
}

export function setsEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const s = new Set(a);
  return b.every((x) => s.has(x)) && new Set(b).size === s.size;
}

export function scoreItem(i: ScoringInput): ItemOutcome {
  const k = i.key;
  if ((i.type === 'long_answer' || i.type === 'short_answer') && !(k.acceptedAnswers?.length)) {
    return { correct: null, awarded: 0, manual: true };
  }
  const a = i.answer;
  const answered = !!a && (a.selectedOptionIds.length > 0 || (a.text ?? null) !== null || a.numeric !== null);
  if (!answered || !a) return { correct: null, awarded: 0, manual: false };

  let correct: boolean | null = null;
  switch (i.type) {
    case 'mcq_single':
    case 'true_false':
    case 'mcq_multi':
      correct = setsEqual(a.selectedOptionIds, k.correctOptionIds ?? []);
      break;
    case 'numeric':
      correct = k.numericValue != null && a.numeric !== null && Math.abs(a.numeric - k.numericValue) <= (k.numericTolerance ?? 0);
      break;
    case 'fill_blank':
    case 'short_answer': {
      const n = normalizeText(a.text ?? '', k.caseSensitive, k.trimWhitespace ?? true);
      correct = (k.acceptedAnswers ?? []).some((x) => normalizeText(x, k.caseSensitive, k.trimWhitespace ?? true) === n);
      break;
    }
    default:
      correct = null;
  }
  const awarded = correct ? i.marks : correct === false ? -i.negativeMarks : 0;
  return { correct, awarded, manual: false };
}

export function scoreAttempt(items: ScoringInput[]) {
  let total = 0;
  let max = 0;
  let manual = false;
  const outcomes = items.map((it) => {
    const o = scoreItem(it);
    max += it.marks;
    total += o.awarded;
    manual ||= o.manual;
    return o;
  });
  const score = Math.max(total, 0);
  return { outcomes, score, max, percentage: max > 0 ? Math.round((score / max) * 10000) / 100 : 0, needsManual: manual };
}
