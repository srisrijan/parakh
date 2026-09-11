import * as React from "react";
import { MockTransport, type ExamTransport, type LeaderboardSnapshot, type LiveQuestionFrame } from "@parakh/core";

/**
 * The ONLY file in apps/web that imports a concrete ExamTransport. Phase 2's
 * HttpWsTransport (or Phase 3's BleMeshTransport) drops in here — nothing
 * else in the app, including both exam runners and the host console,
 * references a transport implementation directly.
 */
const examTransport = new MockTransport({
  latencyMsRange: [200, 700],
  failureRate: 0,
});

/**
 * MockTransport's in-memory broker only spans one JS heap, but the host
 * console, the projector view, and each student are meant to live in
 * separate browser tabs. BroadcastChannel bridges live broadcasts across
 * tabs that are already open. A tab that opens *after* a broadcast already
 * fired (the common case: a student's lobby redirects to the live runner
 * only once the host has started) would otherwise miss it entirely, so the
 * last frame is also retained in localStorage and replayed on connect.
 */
const channel = typeof window !== "undefined" && "BroadcastChannel" in window ? new BroadcastChannel("parakh-mock-transport") : null;

const LAST_QUESTION_PREFIX = "parakh:lastQuestion:";
const LAST_LEADERBOARD_PREFIX = "parakh:lastLeaderboard:";

function persistLastValue(prefix: string, sessionId: string, value: unknown): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(prefix + sessionId, JSON.stringify(value));
  } catch {
    // Ignore quota/serialization errors — this is a mock retained-broadcast cache.
  }
}

channel?.addEventListener("message", (event: MessageEvent) => {
  const { type, sessionId, payload } = event.data ?? {};
  if (type === "question") examTransport.broadcastQuestion(sessionId, payload);
  if (type === "leaderboard") examTransport.broadcastLeaderboard(sessionId, payload);
});

export function broadcastQuestionAcrossTabs(sessionId: string, frame: LiveQuestionFrame): void {
  examTransport.broadcastQuestion(sessionId, frame);
  persistLastValue(LAST_QUESTION_PREFIX, sessionId, frame);
  channel?.postMessage({ type: "question", sessionId, payload: frame });
}

export function broadcastLeaderboardAcrossTabs(sessionId: string, snapshot: LeaderboardSnapshot): void {
  examTransport.broadcastLeaderboard(sessionId, snapshot);
  persistLastValue(LAST_LEADERBOARD_PREFIX, sessionId, snapshot);
  channel?.postMessage({ type: "leaderboard", sessionId, payload: snapshot });
}

/**
 * Replays the last retained question/leaderboard broadcast for a session
 * into this tab's local transport. Call after subscribing onQuestionPush /
 * onLeaderboard so a late-opened tab (e.g. a student redirected into the
 * live runner after the host already started) catches up immediately.
 */
export function catchUpOnRetainedBroadcasts(sessionId: string): void {
  if (typeof window === "undefined") return;
  try {
    const rawQuestion = window.localStorage.getItem(LAST_QUESTION_PREFIX + sessionId);
    if (rawQuestion) examTransport.broadcastQuestion(sessionId, JSON.parse(rawQuestion) as LiveQuestionFrame);
    const rawLeaderboard = window.localStorage.getItem(LAST_LEADERBOARD_PREFIX + sessionId);
    if (rawLeaderboard) examTransport.broadcastLeaderboard(sessionId, JSON.parse(rawLeaderboard) as LeaderboardSnapshot);
  } catch {
    // Ignore malformed cache entries.
  }
}

const TransportContext = React.createContext<ExamTransport>(examTransport);

export function TransportProvider({ children }: { children: React.ReactNode }) {
  return <TransportContext.Provider value={examTransport}>{children}</TransportContext.Provider>;
}

export function useExamTransport(): ExamTransport {
  return React.useContext(TransportContext);
}

/** Host-only controls (broadcast, answer feed) that sit outside the participant-facing ExamTransport interface. */
export function getMockTransportControls() {
  return examTransport;
}
