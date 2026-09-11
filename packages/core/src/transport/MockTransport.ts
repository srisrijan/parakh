import type {
  Ack,
  AnswerUpdate,
  ConnectionHandle,
  ConnectionStatus,
  ExamTransport,
  LeaderboardSnapshot,
  LiveQuestionFrame,
  SessionCredentials,
  Unsubscribe,
} from "./ExamTransport";

export interface MockTransportOptions {
  /** [min, max] ms of simulated round-trip latency. */
  latencyMsRange?: [number, number];
  /** Fraction 0..1 of requests that reject as a simulated network failure. */
  failureRate?: number;
  random?: () => number;
}

export interface HostAnswerEvent extends AnswerUpdate {
  acceptedAt: number;
}

interface SessionBroker {
  questionListeners: Set<(q: LiveQuestionFrame) => void>;
  leaderboardListeners: Set<(l: LeaderboardSnapshot) => void>;
  answerListeners: Set<(a: HostAnswerEvent) => void>;
  /** Retained last value so a participant who subscribes just after a broadcast still catches up. */
  lastQuestionFrame: LiveQuestionFrame | null;
  lastLeaderboard: LeaderboardSnapshot | null;
}

const brokers = new Map<string, SessionBroker>();

function getBroker(sessionId: string): SessionBroker {
  let broker = brokers.get(sessionId);
  if (!broker) {
    broker = {
      questionListeners: new Set(),
      leaderboardListeners: new Set(),
      answerListeners: new Set(),
      lastQuestionFrame: null,
      lastLeaderboard: null,
    };
    brokers.set(sessionId, broker);
  }
  return broker;
}

/** Clears all in-memory session brokers. Intended for test teardown. */
export function resetMockTransportBrokers(): void {
  brokers.clear();
}

/**
 * In-memory, setTimeout-driven implementation of ExamTransport. Simulates
 * realistic latency and failure so the offline-first UI (retry, sync queue,
 * "unsynced answers" indicator) can be exercised without a real backend.
 */
export class MockTransport implements ExamTransport {
  private latencyRange: [number, number];
  private failureRate: number;
  private random: () => number;
  private connection: ConnectionHandle | null = null;
  private broker: SessionBroker | null = null;
  private statusListeners = new Set<(s: ConnectionStatus) => void>();

  constructor(options: MockTransportOptions = {}) {
    this.latencyRange = options.latencyMsRange ?? [250, 900];
    this.failureRate = options.failureRate ?? 0;
    this.random = options.random ?? Math.random;
  }

  setFailureRate(rate: number): void {
    this.failureRate = Math.min(1, Math.max(0, rate));
  }

  setLatencyRange(range: [number, number]): void {
    this.latencyRange = range;
  }

  private latencyMs(): number {
    const [min, max] = this.latencyRange;
    return min + this.random() * (max - min);
  }

  private simulate<T>(produce: () => T): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      setTimeout(() => {
        if (this.random() < this.failureRate) {
          reject(new Error("MockTransport: simulated network failure"));
          return;
        }
        resolve(produce());
      }, this.latencyMs());
    });
  }

  private setStatus(status: ConnectionStatus): void {
    this.statusListeners.forEach((cb) => cb(status));
  }

  async connect(session: SessionCredentials): Promise<ConnectionHandle> {
    this.setStatus("connecting");
    this.broker = getBroker(session.sessionId);
    try {
      const handle = await this.simulate<ConnectionHandle>(() => ({
        sessionId: session.sessionId,
        participantId: session.participantId,
      }));
      this.connection = handle;
      this.setStatus("connected");
      return handle;
    } catch (error) {
      this.setStatus("offline");
      throw error;
    }
  }

  async disconnect(): Promise<void> {
    this.connection = null;
    this.broker = null;
    this.setStatus("offline");
  }

  async submitAnswer(update: AnswerUpdate): Promise<Ack> {
    const ack = await this.simulate<Ack>(() => ({
      sequenceNumber: update.sequenceNumber,
      acceptedAt: Date.now(),
    }));
    this.broker?.answerListeners.forEach((cb) => cb({ ...update, acceptedAt: ack.acceptedAt }));
    return ack;
  }

  async submitExam(_examId: string, _participantId: string): Promise<Ack> {
    return this.simulate<Ack>(() => ({ sequenceNumber: -1, acceptedAt: Date.now() }));
  }

  onQuestionPush(cb: (q: LiveQuestionFrame) => void): Unsubscribe {
    const broker = this.broker;
    if (!broker) return () => {};
    broker.questionListeners.add(cb);
    if (broker.lastQuestionFrame) cb(broker.lastQuestionFrame);
    return () => broker.questionListeners.delete(cb);
  }

  onLeaderboard(cb: (l: LeaderboardSnapshot) => void): Unsubscribe {
    const broker = this.broker;
    if (!broker) return () => {};
    broker.leaderboardListeners.add(cb);
    if (broker.lastLeaderboard) cb(broker.lastLeaderboard);
    return () => broker.leaderboardListeners.delete(cb);
  }

  onConnectionStatus(cb: (s: ConnectionStatus) => void): Unsubscribe {
    this.statusListeners.add(cb);
    return () => this.statusListeners.delete(cb);
  }

  // --- Host-side broadcast API. Used by the host console; not part of the
  // ExamTransport interface itself since it is a one-to-many admin action
  // rather than participant traffic. Keyed by sessionId so it works whether
  // or not the host holds an active `connect()`ed instance.
  broadcastQuestion(sessionId: string, frame: LiveQuestionFrame): void {
    const broker = getBroker(sessionId);
    broker.lastQuestionFrame = frame;
    broker.questionListeners.forEach((cb) => cb(frame));
  }

  broadcastLeaderboard(sessionId: string, snapshot: LeaderboardSnapshot): void {
    const broker = getBroker(sessionId);
    broker.lastLeaderboard = snapshot;
    broker.leaderboardListeners.forEach((cb) => cb(snapshot));
  }

  onAnswerReceived(sessionId: string, cb: (event: HostAnswerEvent) => void): Unsubscribe {
    const broker = getBroker(sessionId);
    broker.answerListeners.add(cb);
    return () => broker.answerListeners.delete(cb);
  }
}
