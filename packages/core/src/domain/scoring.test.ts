import { describe, expect, it } from "vitest";
import { isAnswerCorrect, scoreAnswer } from "./scoring";
import type { Question } from "./question";

const mcq: Question = {
  id: "q1",
  type: "mcq_single",
  prompt: "?",
  options: [{ id: "a", text: "x" }, { id: "b", text: "y" }],
  correctAnswer: "b",
  points: 4,
  difficulty: "easy",
  topic: "t",
  reviewed: true,
};

const multi: Question = { ...mcq, id: "q2", type: "mcq_multi", correctAnswer: ["a", "b"] };
const numeric: Question = { ...mcq, id: "q3", type: "numeric", correctAnswer: 42, options: undefined };
const shortAnswer: Question = { ...mcq, id: "q4", type: "short_answer", correctAnswer: "Banker's Algorithm", options: undefined };

describe("isAnswerCorrect", () => {
  it("matches single-select by option id", () => {
    expect(isAnswerCorrect(mcq, "b")).toBe(true);
    expect(isAnswerCorrect(mcq, "a")).toBe(false);
  });

  it("matches multi-select regardless of order", () => {
    expect(isAnswerCorrect(multi, ["b", "a"])).toBe(true);
    expect(isAnswerCorrect(multi, ["a"])).toBe(false);
  });

  it("matches numeric answers exactly", () => {
    expect(isAnswerCorrect(numeric, 42)).toBe(true);
    expect(isAnswerCorrect(numeric, 41)).toBe(false);
  });

  it("matches short answers case-insensitively and trimmed", () => {
    expect(isAnswerCorrect(shortAnswer, "  banker's algorithm ")).toBe(true);
    expect(isAnswerCorrect(shortAnswer, "round robin")).toBe(false);
  });

  it("treats an unanswered question as incorrect", () => {
    expect(isAnswerCorrect(mcq, undefined)).toBe(false);
  });
});

describe("scoreAnswer", () => {
  const noPenalty = { negativeMarking: { enabled: false, fraction: 0.25 } };
  const withPenalty = { negativeMarking: { enabled: true, fraction: 0.25 } };

  it("awards full points for a correct answer", () => {
    expect(scoreAnswer(mcq, "b", noPenalty)).toEqual({ isCorrect: true, awardedPoints: 4 });
  });

  it("awards zero for an unanswered question even with negative marking on", () => {
    expect(scoreAnswer(mcq, undefined, withPenalty)).toEqual({ isCorrect: false, awardedPoints: 0 });
  });

  it("awards zero for a wrong answer when negative marking is off", () => {
    expect(scoreAnswer(mcq, "a", noPenalty)).toEqual({ isCorrect: false, awardedPoints: 0 });
  });

  it("deducts the configured fraction for a wrong, attempted answer", () => {
    expect(scoreAnswer(mcq, "a", withPenalty)).toEqual({ isCorrect: false, awardedPoints: -1 });
  });
});
