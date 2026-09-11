import type { AnswerValue, Question } from "./question";
import type { TestSettings } from "./test";

function arraysEqualAsSets(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const setB = new Set(b);
  return a.every((item) => setB.has(item));
}

export function isAnswerCorrect(question: Question, value: AnswerValue | undefined): boolean {
  if (value === undefined) return false;
  const correct = question.correctAnswer;
  if (Array.isArray(correct)) {
    return Array.isArray(value) && arraysEqualAsSets(correct, value);
  }
  if (typeof correct === "number") {
    return typeof value === "number" && value === correct;
  }
  if (typeof value === "string") {
    return value.trim().toLowerCase() === correct.trim().toLowerCase();
  }
  return false;
}

export interface ScoreResult {
  isCorrect: boolean;
  awardedPoints: number;
}

/**
 * Negative marking only applies to attempted questions; an unanswered
 * question never loses points.
 */
export function scoreAnswer(
  question: Question,
  value: AnswerValue | undefined,
  settings: Pick<TestSettings, "negativeMarking">
): ScoreResult {
  if (value === undefined) {
    return { isCorrect: false, awardedPoints: 0 };
  }
  const correct = isAnswerCorrect(question, value);
  if (correct) {
    return { isCorrect: true, awardedPoints: question.points };
  }
  const penalty = settings.negativeMarking.enabled
    ? -Math.round(question.points * settings.negativeMarking.fraction * 100) / 100
    : 0;
  return { isCorrect: false, awardedPoints: penalty };
}
