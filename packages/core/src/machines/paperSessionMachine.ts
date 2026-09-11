export type PaperQuestionStatus = "unseen" | "seen" | "answered" | "flagged";

interface PaperProgress {
  currentIndex: number;
  questionStatuses: PaperQuestionStatus[];
  remainingSeconds: number;
}

export type PaperSessionState =
  | { status: "idle" }
  | { status: "joining" }
  | { status: "instructions"; testTitle: string; questionCount: number; timeLimitMinutes: number }
  | ({ status: "in_progress" } & PaperProgress)
  | ({ status: "review" } & PaperProgress)
  | { status: "submitting" }
  | { status: "submitted"; submittedAt: number };

export type PaperSessionEvent =
  | { type: "JOIN_REQUESTED" }
  | { type: "JOINED"; testTitle: string; questionCount: number; timeLimitMinutes: number }
  | { type: "BEGIN" }
  | { type: "NAVIGATE"; index: number }
  | { type: "ANSWER_CHANGED"; index: number }
  | { type: "CLEAR_RESPONSE"; index: number }
  | { type: "TOGGLE_FLAG"; index: number }
  | { type: "TICK"; remainingSeconds: number }
  | { type: "GO_TO_REVIEW" }
  | { type: "BACK_TO_QUESTIONS" }
  | { type: "SUBMIT_REQUESTED" }
  | { type: "SUBMIT_CONFIRMED" }
  | { type: "TIME_EXPIRED" }
  | { type: "SUBMITTED"; submittedAt: number };

export const initialPaperSessionState: PaperSessionState = { status: "idle" };

function withStatus(
  statuses: PaperQuestionStatus[],
  index: number,
  status: PaperQuestionStatus
): PaperQuestionStatus[] {
  return statuses.map((s, i) => (i === index ? status : s));
}

function markSeenIfUnseen(statuses: PaperQuestionStatus[], index: number): PaperQuestionStatus[] {
  const current = statuses[index];
  if (current !== "unseen") return statuses;
  return withStatus(statuses, index, "seen");
}

export function paperSessionReducer(state: PaperSessionState, event: PaperSessionEvent): PaperSessionState {
  switch (event.type) {
    case "JOIN_REQUESTED":
      if (state.status !== "idle") return state;
      return { status: "joining" };

    case "JOINED":
      if (state.status !== "joining") return state;
      return {
        status: "instructions",
        testTitle: event.testTitle,
        questionCount: event.questionCount,
        timeLimitMinutes: event.timeLimitMinutes,
      };

    case "BEGIN": {
      if (state.status !== "instructions") return state;
      const questionStatuses: PaperQuestionStatus[] = Array.from(
        { length: state.questionCount },
        (_, i) => (i === 0 ? "seen" : "unseen")
      );
      return {
        status: "in_progress",
        currentIndex: 0,
        questionStatuses,
        remainingSeconds: state.timeLimitMinutes * 60,
      };
    }

    case "NAVIGATE": {
      if (state.status !== "in_progress") return state;
      return {
        ...state,
        currentIndex: event.index,
        questionStatuses: markSeenIfUnseen(state.questionStatuses, event.index),
      };
    }

    case "ANSWER_CHANGED": {
      if (state.status !== "in_progress") return state;
      return { ...state, questionStatuses: withStatus(state.questionStatuses, event.index, "answered") };
    }

    case "CLEAR_RESPONSE": {
      if (state.status !== "in_progress") return state;
      return { ...state, questionStatuses: withStatus(state.questionStatuses, event.index, "seen") };
    }

    case "TOGGLE_FLAG": {
      if (state.status !== "in_progress") return state;
      const current = state.questionStatuses[event.index];
      const next: PaperQuestionStatus = current === "flagged" ? "seen" : "flagged";
      return { ...state, questionStatuses: withStatus(state.questionStatuses, event.index, next) };
    }

    case "TICK": {
      if (state.status !== "in_progress" && state.status !== "review") return state;
      return { ...state, remainingSeconds: event.remainingSeconds };
    }

    case "GO_TO_REVIEW":
      if (state.status !== "in_progress") return state;
      return { ...state, status: "review" };

    case "BACK_TO_QUESTIONS":
      if (state.status !== "review") return state;
      return { ...state, status: "in_progress" };

    case "SUBMIT_CONFIRMED":
      if (state.status !== "review" && state.status !== "in_progress") return state;
      return { status: "submitting" };

    case "TIME_EXPIRED":
      if (state.status !== "in_progress" && state.status !== "review") return state;
      return { status: "submitting" };

    case "SUBMITTED":
      if (state.status !== "submitting") return state;
      return { status: "submitted", submittedAt: event.submittedAt };

    default:
      return state;
  }
}
