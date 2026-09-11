export type HostSessionState =
  | { status: "draft" }
  | { status: "lobby"; joinedCount: number }
  | { status: "running"; questionIndex: number; totalQuestions: number }
  | { status: "paused"; questionIndex: number; totalQuestions: number }
  | { status: "revealing"; questionIndex: number; totalQuestions: number }
  | { status: "complete" };

export type HostSessionEvent =
  | { type: "OPEN_LOBBY" }
  | { type: "PARTICIPANT_JOINED" }
  | { type: "PARTICIPANT_LEFT" }
  | { type: "START"; totalQuestions: number }
  | { type: "PAUSE" }
  | { type: "RESUME" }
  | { type: "LOCK_ANSWERS" }
  | { type: "NEXT_QUESTION" }
  | { type: "SKIP_QUESTION" }
  | { type: "END_SESSION" };

export const initialHostSessionState: HostSessionState = { status: "draft" };

export function hostSessionReducer(state: HostSessionState, event: HostSessionEvent): HostSessionState {
  switch (event.type) {
    case "OPEN_LOBBY":
      if (state.status !== "draft") return state;
      return { status: "lobby", joinedCount: 0 };

    case "PARTICIPANT_JOINED":
      if (state.status !== "lobby") return state;
      return { ...state, joinedCount: state.joinedCount + 1 };

    case "PARTICIPANT_LEFT":
      if (state.status !== "lobby") return state;
      return { ...state, joinedCount: Math.max(0, state.joinedCount - 1) };

    case "START":
      if (state.status !== "lobby") return state;
      return { status: "running", questionIndex: 0, totalQuestions: event.totalQuestions };

    case "PAUSE":
      if (state.status !== "running") return state;
      return { status: "paused", questionIndex: state.questionIndex, totalQuestions: state.totalQuestions };

    case "RESUME":
      if (state.status !== "paused") return state;
      return { status: "running", questionIndex: state.questionIndex, totalQuestions: state.totalQuestions };

    case "LOCK_ANSWERS":
      if (state.status !== "running") return state;
      return { status: "revealing", questionIndex: state.questionIndex, totalQuestions: state.totalQuestions };

    case "SKIP_QUESTION":
      if (state.status !== "running") return state;
      return advanceOrComplete(state.questionIndex, state.totalQuestions);

    case "NEXT_QUESTION":
      if (state.status !== "revealing") return state;
      return advanceOrComplete(state.questionIndex, state.totalQuestions);

    case "END_SESSION":
      return { status: "complete" };

    default:
      return state;
  }
}

function advanceOrComplete(questionIndex: number, totalQuestions: number): HostSessionState {
  const next = questionIndex + 1;
  if (next >= totalQuestions) return { status: "complete" };
  return { status: "running", questionIndex: next, totalQuestions };
}
