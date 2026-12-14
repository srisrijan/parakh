// Question drafts as accepted by the save_question RPC, plus the D-04 rule.
// Correctness lives in `key` and is written to question_keys — never to options.

import type { QuestionType } from './answers';

export type Difficulty = 'easy' | 'medium' | 'hard';
export type Bloom = 'remember' | 'understand' | 'apply' | 'analyze' | 'evaluate' | 'create';

export interface QuestionKeyDraft {
  correct?: number[];             // option indexes (0-based)
  accepted_answers?: string[];
  case_sensitive?: boolean;
  trim_whitespace?: boolean;
  regex_pattern?: string | null;
  numeric_value?: number | null;
  numeric_tolerance?: number;
}

export interface QuestionDraft {
  type: QuestionType;
  stem: string;
  difficulty?: Difficulty;
  bloom?: Bloom | null;
  topic?: string | null;
  subtopic?: string | null;
  tags?: string[];
  default_marks?: number;
  default_negative?: number;
  explanation?: string | null;
  folder_id?: string | null;
  course_id?: string | null;
  options?: { content: string }[];
  key: QuestionKeyDraft;
}

export const EDITABLE_TYPES: QuestionType[] = ['mcq_single', 'mcq_multi', 'true_false', 'fill_blank', 'numeric', 'short_answer', 'long_answer'];

export const TYPE_LABEL: Record<QuestionType, string> = {
  mcq_single: 'Single choice',
  mcq_multi: 'Multiple choice',
  true_false: 'True / false',
  fill_blank: 'Fill in the blank',
  numeric: 'Numeric',
  short_answer: 'Short answer',
  long_answer: 'Long answer',
  match: 'Match',
  coding: 'Coding',
};

export const OPTION_TYPES: QuestionType[] = ['mcq_single', 'mcq_multi', 'true_false'];

/** Client-side mirror of private.validate_question. Returns the first problem, or null. */
export function validateDraft(d: QuestionDraft): string | null {
  if (!d.stem?.trim()) return 'The question text is empty.';
  if (d.type === 'match' || d.type === 'coding') return `${TYPE_LABEL[d.type]} questions are not supported by this editor yet.`;
  const opts = d.options ?? [];
  const correct = d.key.correct ?? [];
  if (OPTION_TYPES.includes(d.type)) {
    if (opts.length < 2) return 'Add at least two options.';
    if (d.type === 'true_false' && opts.length !== 2) return 'True/false questions have exactly two options.';
    if (opts.some((o) => !o.content.trim())) return 'One of the options is empty.';
    if (new Set(opts.map((o) => o.content.trim().toLowerCase())).size !== opts.length) return 'Two options have the same text.';
    if ((d.type === 'mcq_single' || d.type === 'true_false') && correct.length !== 1) return 'Mark exactly one option as correct.';
    if (d.type === 'mcq_multi' && correct.length < 1) return 'Mark at least one option as correct.';
    if (correct.some((i) => i < 0 || i >= opts.length)) return 'A correct answer points at an option that does not exist.';
  } else if (d.type === 'fill_blank') {
    if (!(d.key.accepted_answers ?? []).some((a) => a.trim()) && !d.key.regex_pattern) return 'Add at least one accepted answer.';
  } else if (d.type === 'numeric') {
    if (d.key.numeric_value == null || Number.isNaN(d.key.numeric_value)) return 'Enter the correct numeric value.';
    if ((d.key.numeric_tolerance ?? 0) < 0) return 'Tolerance cannot be negative.';
  }
  if ((d.default_marks ?? 1) < 0) return 'Marks cannot be negative.';
  return null;
}

export function blankDraft(type: QuestionType): QuestionDraft {
  if (type === 'true_false') return { type, stem: '', options: [{ content: 'True' }, { content: 'False' }], key: { correct: [] }, default_marks: 1 };
  if (OPTION_TYPES.includes(type)) return { type, stem: '', options: [{ content: '' }, { content: '' }, { content: '' }, { content: '' }], key: { correct: [] }, default_marks: 1 };
  if (type === 'numeric') return { type, stem: '', key: { numeric_value: null, numeric_tolerance: 0 }, default_marks: 1 };
  return { type, stem: '', key: { accepted_answers: [], case_sensitive: false, trim_whitespace: true }, default_marks: 1 };
}

/**
 * D-04 — fork-on-edit. Editing a question referenced by any non-draft test
 * creates a new version; the published test keeps pointing at the old one.
 * Draft tests follow the new version. Enforced server-side in save_question.
 */
export function editForks(usage: { testStatus: 'draft' | 'published' | 'archived' }[]): boolean {
  return usage.some((u) => u.testStatus !== 'draft');
}
