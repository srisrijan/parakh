import { describe, expect, it } from "vitest";
import { hostSessionReducer, initialHostSessionState } from "./hostSessionMachine";

describe("hostSessionReducer", () => {
  it("runs the full host lifecycle for a 2-question test", () => {
    let state = hostSessionReducer(initialHostSessionState, { type: "OPEN_LOBBY" });
    expect(state).toEqual({ status: "lobby", joinedCount: 0 });

    state = hostSessionReducer(state, { type: "PARTICIPANT_JOINED" });
    state = hostSessionReducer(state, { type: "PARTICIPANT_JOINED" });
    expect(state).toEqual({ status: "lobby", joinedCount: 2 });

    state = hostSessionReducer(state, { type: "START", totalQuestions: 2 });
    expect(state).toEqual({ status: "running", questionIndex: 0, totalQuestions: 2 });

    state = hostSessionReducer(state, { type: "PAUSE" });
    expect(state.status).toBe("paused");

    state = hostSessionReducer(state, { type: "RESUME" });
    expect(state.status).toBe("running");

    state = hostSessionReducer(state, { type: "LOCK_ANSWERS" });
    expect(state.status).toBe("revealing");

    state = hostSessionReducer(state, { type: "NEXT_QUESTION" });
    expect(state).toEqual({ status: "running", questionIndex: 1, totalQuestions: 2 });

    state = hostSessionReducer(state, { type: "LOCK_ANSWERS" });
    state = hostSessionReducer(state, { type: "NEXT_QUESTION" });
    expect(state).toEqual({ status: "complete" });
  });

  it("SKIP_QUESTION advances the same way as reveal+next", () => {
    let state = hostSessionReducer(initialHostSessionState, { type: "OPEN_LOBBY" });
    state = hostSessionReducer(state, { type: "START", totalQuestions: 3 });
    state = hostSessionReducer(state, { type: "SKIP_QUESTION" });
    expect(state).toEqual({ status: "running", questionIndex: 1, totalQuestions: 3 });
  });

  it("END_SESSION always forces completion", () => {
    const state = hostSessionReducer({ status: "lobby", joinedCount: 5 }, { type: "END_SESSION" });
    expect(state).toEqual({ status: "complete" });
  });
});
