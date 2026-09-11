import { createStore } from "zustand/vanilla";
import type { AnswerValue } from "../domain/question";
import type { Answer, SyncStatus } from "../domain/answer";
import type { ExamTransport } from "../transport/ExamTransport";
import type { KeyValueStore } from "../persistence/KeyValueStore";

export interface AnswerQueueState {
  answers: Record<string, Answer>;
  unsyncedCount: number;
}

export interface AnswerSyncQueueDeps {
  transport: ExamTransport;
  store: KeyValueStore;
  examId: string;
  participantId: string;
  storageKeyPrefix?: string;
  now?: () => number;
  maxRetries?: number;
  backoffBaseMs?: number;
  random?: () => number;
  scheduleDelay?: (ms: number) => Promise<void>;
}

function countUnsynced(answers: Record<string, Answer>): number {
  return Object.values(answers).filter((a) => a.syncStatus !== "SERVER_ACKNOWLEDGED").length;
}

const defaultScheduleDelay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Local-first answer store with a background sync queue. The exam runner
 * writes here and reads from here as the source of truth; it never awaits
 * the network. Answers sync opportunistically through the injected
 * ExamTransport with randomized backoff, and a capped number of attempts
 * before parking as PENDING for the UI's sync indicator to surface.
 */
export class AnswerSyncQueue {
  private vanillaStore = createStore<AnswerQueueState>(() => ({ answers: {}, unsyncedCount: 0 }));
  private nextSequence = 1;
  private drainPromise: Promise<void> | null = null;

  constructor(private deps: AnswerSyncQueueDeps) {}

  get state(): AnswerQueueState {
    return this.vanillaStore.getState();
  }

  subscribe(listener: (state: AnswerQueueState) => void): () => void {
    return this.vanillaStore.subscribe(listener);
  }

  private storageKey(questionId: string): string {
    const prefix = this.deps.storageKeyPrefix ?? "answerQueue";
    return `${prefix}:${this.deps.examId}:${this.deps.participantId}:${questionId}`;
  }

  /** Loads any answers persisted from a previous session and resumes syncing. */
  async hydrate(): Promise<void> {
    const keys = await this.deps.store.keys(this.storageKey(""));
    const answers: Record<string, Answer> = {};
    for (const key of keys) {
      const answer = await this.deps.store.get<Answer>(key);
      if (answer) answers[answer.questionId] = answer;
    }
    const maxSeq = Object.values(answers).reduce((max, a) => Math.max(max, a.sequenceNumber), 0);
    this.nextSequence = maxSeq + 1;
    this.setState({ answers, unsyncedCount: countUnsynced(answers) });
    await this.drain();
  }

  getAnswer(questionId: string): Answer | undefined {
    return this.state.answers[questionId];
  }

  /** Records an answer locally and returns immediately; syncing happens in the background. */
  async recordAnswer(questionId: string, value: AnswerValue, timeTakenMs: number): Promise<void> {
    const now = this.deps.now?.() ?? Date.now();
    const sequenceNumber = this.nextSequence;
    this.nextSequence += 1;
    const answer: Answer = {
      participantId: this.deps.participantId,
      questionId,
      value,
      submittedAt: now,
      sequenceNumber,
      syncStatus: "LOCAL_ONLY",
      timeTakenMs,
    };
    await this.deps.store.set(this.storageKey(questionId), answer);
    this.patchAnswer(answer);
    void this.drain();
  }

  private patchAnswer(answer: Answer): void {
    const answers = { ...this.state.answers, [answer.questionId]: answer };
    this.setState({ answers, unsyncedCount: countUnsynced(answers) });
  }

  private setState(patch: Partial<AnswerQueueState>): void {
    this.vanillaStore.setState(patch);
  }

  private async persistStatus(answer: Answer, status: SyncStatus): Promise<Answer> {
    const updated = { ...answer, syncStatus: status };
    await this.deps.store.set(this.storageKey(answer.questionId), updated);
    this.patchAnswer(updated);
    return updated;
  }

  /**
   * Attempts to sync every unsynced answer. Safe to call repeatedly and
   * concurrently — an in-flight drain is shared rather than re-started, so
   * every caller's await resolves only once the sweep actually finishes.
   */
  async drain(): Promise<void> {
    if (!this.drainPromise) {
      this.drainPromise = this.runDrain().finally(() => {
        this.drainPromise = null;
      });
    }
    return this.drainPromise;
  }

  /**
   * Sweeps repeatedly until nothing is left to send. A question that
   * exhausts its retries is excluded for the rest of *this* sweep (so the
   * loop terminates) but is eligible again on the next drain() call — every
   * new answer or reconnect is another chance to catch the backlog up.
   */
  private async runDrain(): Promise<void> {
    const gaveUpThisSweep = new Set<string>();
    for (;;) {
      const pending = Object.values(this.state.answers).filter(
        (a) => (a.syncStatus === "LOCAL_ONLY" || a.syncStatus === "PENDING") && !gaveUpThisSweep.has(a.questionId)
      );
      if (pending.length === 0) return;
      for (const answer of pending) {
        const gaveUp = await this.syncOne(answer, 0);
        if (gaveUp) gaveUpThisSweep.add(answer.questionId);
      }
    }
  }

  /** Returns true if retries were exhausted without an ack (the answer stays parked as PENDING). */
  private async syncOne(answer: Answer, attempt: number): Promise<boolean> {
    const maxRetries = this.deps.maxRetries ?? 5;
    const inFlight = await this.persistStatus(answer, "PENDING");
    try {
      await this.deps.transport.submitAnswer({
        examId: this.deps.examId,
        participantId: this.deps.participantId,
        questionId: inFlight.questionId,
        answer: inFlight.value,
        sequenceNumber: inFlight.sequenceNumber,
        clientTimestamp: inFlight.submittedAt,
      });
      const acked = { ...inFlight, syncStatus: "SERVER_ACKNOWLEDGED" as const };
      await this.deps.store.set(this.storageKey(inFlight.questionId), acked);
      this.patchAnswer(acked);
      return false;
    } catch {
      if (attempt >= maxRetries) {
        return true; // parked as PENDING; the sync indicator surfaces this
      }
      const base = this.deps.backoffBaseMs ?? 800;
      const jitter = this.deps.random?.() ?? Math.random();
      const delayMs = base * 1.6 ** attempt * (0.7 + jitter * 0.6);
      const wait = this.deps.scheduleDelay ?? defaultScheduleDelay;
      await wait(delayMs);
      return this.syncOne(inFlight, attempt + 1);
    }
  }
}
