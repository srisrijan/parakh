// Shape of a student's answer to one test question, as sent to save_response.

export type QuestionType =
  | 'mcq_single' | 'mcq_multi' | 'true_false' | 'fill_blank' | 'numeric'
  | 'short_answer' | 'long_answer' | 'match' | 'coding';

export interface AnswerValue {
  selectedOptionIds: string[];
  text: string | null;
  numeric: number | null;
}

export const EMPTY_ANSWER: AnswerValue = { selectedOptionIds: [], text: null, numeric: null };

export function isAnswered(a: AnswerValue | undefined): boolean {
  if (!a) return false;
  return a.selectedOptionIds.length > 0 || (a.text !== null && a.text.trim() !== '') || a.numeric !== null;
}

/** Normalise an answer so empty strings never count as answered on the server. */
export function normaliseAnswer(a: AnswerValue): AnswerValue {
  return {
    selectedOptionIds: [...a.selectedOptionIds],
    text: a.text !== null && a.text.trim() !== '' ? a.text : null,
    numeric: a.numeric !== null && Number.isFinite(a.numeric) ? a.numeric : null,
  };
}

export function toggleOption(a: AnswerValue, optionId: string, type: QuestionType): AnswerValue {
  if (type === 'mcq_multi') {
    const has = a.selectedOptionIds.includes(optionId);
    return { ...a, selectedOptionIds: has ? a.selectedOptionIds.filter((x) => x !== optionId) : [...a.selectedOptionIds, optionId] };
  }
  return { ...a, selectedOptionIds: [optionId] };
}
