import { createId, type Question, type QuestionType } from "@parakh/core";

export function createBlankQuestion(type: QuestionType = "mcq_single"): Question {
  const base = {
    id: createId("q"),
    prompt: "",
    explanation: undefined,
    points: 4,
    difficulty: "medium" as const,
    topic: "",
    reviewed: true,
  };
  switch (type) {
    case "mcq_single":
    case "mcq_multi":
      return {
        ...base,
        type,
        options: [
          { id: "a", text: "" },
          { id: "b", text: "" },
        ],
        correctAnswer: type === "mcq_multi" ? [] : "",
      };
    case "true_false":
      return {
        ...base,
        type,
        options: [
          { id: "a", text: "True" },
          { id: "b", text: "False" },
        ],
        correctAnswer: "a",
      };
    case "numeric":
      return { ...base, type, correctAnswer: 0 };
    case "short_answer":
      return { ...base, type, correctAnswer: "" };
  }
}

export function questionIsComplete(question: Question): boolean {
  if (!question.prompt.trim()) return false;
  if (question.type === "mcq_single" || question.type === "mcq_multi" || question.type === "true_false") {
    if (!question.options || question.options.some((o) => !o.text.trim())) return false;
    if (Array.isArray(question.correctAnswer) ? question.correctAnswer.length === 0 : !question.correctAnswer) {
      return false;
    }
  }
  if (question.type === "short_answer" && !question.correctAnswer) return false;
  return true;
}

export function convertQuestionType(question: Question, newType: QuestionType): Question {
  const blank = createBlankQuestion(newType);
  return {
    ...blank,
    id: question.id,
    prompt: question.prompt,
    explanation: question.explanation,
    points: question.points,
    difficulty: question.difficulty,
    topic: question.topic,
    timeLimitSeconds: question.timeLimitSeconds,
  };
}
