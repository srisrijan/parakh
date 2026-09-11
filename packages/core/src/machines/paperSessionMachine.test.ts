import { describe, expect, it } from "vitest";
import { initialPaperSessionState, paperSessionReducer, type PaperSessionState } from "./paperSessionMachine";

function begin(questionCount: number, timeLimitMinutes = 30): PaperSessionState {
  let state = paperSessionReducer(initialPaperSessionState, { type: "JOIN_REQUESTED" });
  state = paperSessionReducer(state, { type: "JOINED", testTitle: "Deadlocks Midterm", questionCount, timeLimitMinutes });
  return paperSessionReducer(state, { type: "BEGIN" });
}

describe("paperSessionReducer", () => {
  it("initializes question statuses with only the first question seen", () => {
    const state = begin(4);
    if (state.status !== "in_progress") throw new Error("unreachable");
    expect(state.questionStatuses).toEqual(["seen", "unseen", "unseen", "unseen"]);
    expect(state.remainingSeconds).toBe(30 * 60);
  });

  it("marks a question seen on navigation and answered once a value is recorded", () => {
    let state = begin(3);
    state = paperSessionReducer(state, { type: "NAVIGATE", index: 1 });
    if (state.status !== "in_progress") throw new Error("unreachable");
    expect(state.questionStatuses[1]).toBe("seen");

    state = paperSessionReducer(state, { type: "ANSWER_CHANGED", index: 1 });
    if (state.status !== "in_progress") throw new Error("unreachable");
    expect(state.questionStatuses[1]).toBe("answered");

    state = paperSessionReducer(state, { type: "CLEAR_RESPONSE", index: 1 });
    if (state.status !== "in_progress") throw new Error("unreachable");
    expect(state.questionStatuses[1]).toBe("seen");
  });

  it("toggles flagged status independently of answer state", () => {
    let state = begin(2);
    state = paperSessionReducer(state, { type: "TOGGLE_FLAG", index: 0 });
    if (state.status !== "in_progress") throw new Error("unreachable");
    expect(state.questionStatuses[0]).toBe("flagged");

    state = paperSessionReducer(state, { type: "TOGGLE_FLAG", index: 0 });
    if (state.status !== "in_progress") throw new Error("unreachable");
    expect(state.questionStatuses[0]).toBe("seen");
  });

  it("moves through review and submits, preserving progress across the review screen", () => {
    let state = begin(2);
    state = paperSessionReducer(state, { type: "GO_TO_REVIEW" });
    expect(state.status).toBe("review");

    state = paperSessionReducer(state, { type: "BACK_TO_QUESTIONS" });
    expect(state.status).toBe("in_progress");

    state = paperSessionReducer(state, { type: "SUBMIT_CONFIRMED" });
    expect(state.status).toBe("submitting");

    state = paperSessionReducer(state, { type: "SUBMITTED", submittedAt: 12345 });
    expect(state).toEqual({ status: "submitted", submittedAt: 12345 });
  });

  it("auto-submits when time expires mid-exam", () => {
    const state = paperSessionReducer(begin(2), { type: "TIME_EXPIRED" });
    expect(state.status).toBe("submitting");
  });
});
