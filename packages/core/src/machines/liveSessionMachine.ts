import type { AnswerValue } from "../domain/question";
import type { LiveQuestionFrame } from "../transport/ExamTransport";

export type LiveSessionStatus =
  | "idle"
  | "joining"
  | "lobby"
  | "question_active"
  | "answer_locked"
  | "interstitial"
  | "finished";

export type LiveSessionState =
  | { status: "idle" }
  | { status: "joining" }
  | { status: "lobby"; testTitle: string; teacherName: string; questionCount: number }
  | { status: "question_active"; question: LiveQuestionFrame; remainingSeconds: number }
  | { status: "answer_locked"; question: LiveQuestionFrame; answer: AnswerValue }
  | {
      status: "interstitial";
      lastQuestionCorrect?: boolean;
      pointsAwarded?: number;
      rank?: number;
      previousRank?: number;
    }
  | { status: "finished"; finalRank: number; finalScore: number };

export type LiveSessionEvent =
  | { type: "JOIN_REQUESTED" }
  | { type: "JOINED"; testTitle: string; teacherName: string; questionCount: number }
  | { type: "QUESTION_PUSHED"; question: LiveQuestionFrame }
  | { type: "TICK"; remainingSeconds: number }
  | { type: "ANSWER_SUBMITTED"; answer: AnswerValue }
  | { type: "TIME_EXPIRED" }
  | { type: "REVEALED"; correct?: boolean; pointsAwarded?: number; rank?: number; previousRank?: number }
  | { type: "SESSION_ENDED"; finalRank: number; finalScore: number };

export const initialLiveSessionState: LiveSessionState = { status: "idle" };

export function liveSessionReducer(state: LiveSessionState, event: LiveSessionEvent): LiveSessionState {
  switch (event.type) {
    case "JOIN_REQUESTED":
      if (state.status !== "idle") return state;
      return { status: "joining" };

    case "JOINED":
      if (state.status !== "joining") return state;
      return {
        status: "lobby",
        testTitle: event.testTitle,
        teacherName: event.teacherName,
        questionCount: event.questionCount,
      };

    case "QUESTION_PUSHED":
      if (state.status !== "lobby" && state.status !== "interstitial") return state;
      return {
        status: "question_active",
        question: event.question,
        remainingSeconds: event.question.durationSeconds,
      };

    case "TICK":
      if (state.status !== "question_active") return state;
      return { ...state, remainingSeconds: event.remainingSeconds };

    case "ANSWER_SUBMITTED":
      if (state.status !== "question_active") return state;
      return { status: "answer_locked", question: state.question, answer: event.answer };

    case "TIME_EXPIRED":
      if (state.status !== "question_active") return state;
      return { status: "answer_locked", question: state.question, answer: "" };

    case "REVEALED":
      if (state.status !== "answer_locked") return state;
      return {
        status: "interstitial",
        lastQuestionCorrect: event.correct,
        pointsAwarded: event.pointsAwarded,
        rank: event.rank,
        previousRank: event.previousRank,
      };

    case "SESSION_ENDED":
      if (state.status !== "interstitial" && state.status !== "question_active" && state.status !== "answer_locked") {
        return state;
      }
      return { status: "finished", finalRank: event.finalRank, finalScore: event.finalScore };

    default:
      return state;
  }
}
