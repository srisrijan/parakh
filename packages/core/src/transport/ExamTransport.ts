import type { AnswerValue, Question } from "../domain/question";
import type { SyncStatus } from "../domain/answer";

export type { SyncStatus };

export interface AnswerUpdate {
  examId: string;
  participantId: string;
  questionId: string;
  answer: AnswerValue;
  sequenceNumber: number;
  clientTimestamp: number;
}

export interface Ack {
  sequenceNumber: number;
  acceptedAt: number;
}

export interface SessionCredentials {
  sessionId: string;
  participantId: string;
}

export interface ConnectionHandle {
  sessionId: string;
  participantId: string;
}

export type ConnectionStatus = "connecting" | "connected" | "reconnecting" | "offline";

export interface LiveQuestionFrame {
  question: Question;
  questionIndex: number;
  totalQuestions: number;
  durationSeconds: number;
  startedAt: number;
}

export interface LeaderboardEntry {
  participantId: string;
  displayName: string;
  score: number;
  rank: number;
  previousRank?: number;
}

export interface LeaderboardSnapshot {
  entries: LeaderboardEntry[];
  generatedAt: number;
}

export type Unsubscribe = () => void;

/**
 * The single seam all exam traffic crosses. Phase 1 ships MockTransport only;
 * later phases add HttpWsTransport and BleMeshTransport behind this same
 * interface so the exam runners never change.
 */
export interface ExamTransport {
  connect(session: SessionCredentials): Promise<ConnectionHandle>;
  disconnect(): Promise<void>;

  submitAnswer(update: AnswerUpdate): Promise<Ack>;
  submitExam(examId: string, participantId: string): Promise<Ack>;

  onQuestionPush(cb: (q: LiveQuestionFrame) => void): Unsubscribe;
  onLeaderboard(cb: (l: LeaderboardSnapshot) => void): Unsubscribe;
  onConnectionStatus(cb: (s: ConnectionStatus) => void): Unsubscribe;
}
