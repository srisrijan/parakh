import { describe, expect, it } from "vitest";
import { convertQuestionType, createBlankQuestion, questionIsComplete } from "./questionDefaults";

describe("questionIsComplete", () => {
  it("is false for a blank single-choice question", () => {
    expect(questionIsComplete(createBlankQuestion("mcq_single"))).toBe(false);
  });

  it("is true once the prompt and every option are filled and one is marked correct", () => {
    const q = createBlankQuestion("mcq_single");
    q.prompt = "2 + 2 = ?";
    q.options = [{ id: "a", text: "3" }, { id: "b", text: "4" }];
    q.correctAnswer = "b";
    expect(questionIsComplete(q)).toBe(true);
  });

  it("requires at least one selected option for multi-select", () => {
    const q = createBlankQuestion("mcq_multi");
    q.prompt = "Pick primes";
    q.options = [{ id: "a", text: "2" }, { id: "b", text: "4" }];
    q.correctAnswer = [];
    expect(questionIsComplete(q)).toBe(false);
    q.correctAnswer = ["a"];
    expect(questionIsComplete(q)).toBe(true);
  });

  it("requires a non-empty accepted answer for short_answer questions", () => {
    const q = createBlankQuestion("short_answer");
    q.prompt = "Name the algorithm";
    expect(questionIsComplete(q)).toBe(false);
    q.correctAnswer = "Banker's algorithm";
    expect(questionIsComplete(q)).toBe(true);
  });
});

describe("convertQuestionType", () => {
  it("preserves prompt, points, and topic across a type switch", () => {
    const original = createBlankQuestion("mcq_single");
    original.prompt = "What is a deadlock?";
    original.points = 7;
    original.topic = "Deadlocks";

    const converted = convertQuestionType(original, "short_answer");

    expect(converted.id).toBe(original.id);
    expect(converted.prompt).toBe(original.prompt);
    expect(converted.points).toBe(7);
    expect(converted.topic).toBe("Deadlocks");
    expect(converted.type).toBe("short_answer");
    expect(converted.options).toBeUndefined();
  });

  it("resets options when converting into a choice-based type", () => {
    const original = createBlankQuestion("short_answer");
    original.correctAnswer = "answer";
    const converted = convertQuestionType(original, "mcq_single");
    expect(converted.options).toHaveLength(2);
    expect(converted.correctAnswer).toBe("");
  });
});
