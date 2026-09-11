import { describe, expect, it } from "vitest";
import { initialLiveSessionState, liveSessionReducer } from "./liveSessionMachine";
import type { LiveQuestionFrame } from "../transport/ExamTransport";

const frame: LiveQuestionFrame = {
  question: {
    id: "q1",
    type: "mcq_single",
    prompt: "2 + 2 = ?",
    options: [{ id: "a", text: "3" }, { id: "b", text: "4" }],
    correctAnswer: "b",
    points: 5,
    difficulty: "easy",
    topic: "Math",
    reviewed: true,
  },
  questionIndex: 0,
  totalQuestions: 3,
  durationSeconds: 20,
  startedAt: Date.now(),
};

describe("liveSessionReducer", () => {
  it("walks the full happy path: idle -> joining -> lobby -> question -> locked -> interstitial -> finished", () => {
    let state = initialLiveSessionState;
    state = liveSessionReducer(state, { type: "JOIN_REQUESTED" });
    expect(state.status).toBe("joining");

    state = liveSessionReducer(state, {
      type: "JOINED",
      testTitle: "OS Quiz",
      teacherName: "Dr. Kulkarni",
      questionCount: 3,
    });
    expect(state.status).toBe("lobby");

    state = liveSessionReducer(state, { type: "QUESTION_PUSHED", question: frame });
    expect(state.status).toBe("question_active");
    if (state.status !== "question_active") throw new Error("unreachable");
    expect(state.remainingSeconds).toBe(20);

    state = liveSessionReducer(state, { type: "TICK", remainingSeconds: 15 });
    if (state.status !== "question_active") throw new Error("unreachable");
    expect(state.remainingSeconds).toBe(15);

    state = liveSessionReducer(state, { type: "ANSWER_SUBMITTED", answer: "b" });
    expect(state.status).toBe("answer_locked");

    state = liveSessionReducer(state, {
      type: "REVEALED",
      correct: true,
      pointsAwarded: 5,
      rank: 2,
      previousRank: 4,
    });
    expect(state.status).toBe("interstitial");

    state = liveSessionReducer(state, { type: "SESSION_ENDED", finalRank: 2, finalScore: 40 });
    expect(state).toEqual({ status: "finished", finalRank: 2, finalScore: 40 });
  });

  it("loops from interstitial back to question_active on the next push", () => {
    const state = liveSessionReducer({ status: "interstitial" }, { type: "QUESTION_PUSHED", question: frame });
    expect(state.status).toBe("question_active");
  });

  it("ignores events that do not apply to the current state", () => {
    const state = liveSessionReducer(initialLiveSessionState, { type: "ANSWER_SUBMITTED", answer: "x" });
    expect(state).toEqual(initialLiveSessionState);
  });

  it("locks with an empty answer when time expires unanswered", () => {
    const active = liveSessionReducer(
      liveSessionReducer(
        liveSessionReducer(initialLiveSessionState, { type: "JOIN_REQUESTED" }),
        { type: "JOINED", testTitle: "t", teacherName: "t", questionCount: 1 }
      ),
      { type: "QUESTION_PUSHED", question: frame }
    );
    const locked = liveSessionReducer(active, { type: "TIME_EXPIRED" });
    expect(locked).toEqual({ status: "answer_locked", question: frame, answer: "" });
  });
});
