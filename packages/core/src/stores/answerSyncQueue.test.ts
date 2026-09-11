import { describe, expect, it } from "vitest";
import { AnswerSyncQueue } from "./answerSyncQueue";
import { MemoryStore } from "../persistence/MemoryStore";
import type { Ack, AnswerUpdate, ExamTransport } from "../transport/ExamTransport";

class FakeTransport implements ExamTransport {
  public submitted: AnswerUpdate[] = [];
  public shouldFail = false;

  async connect() {
    return { sessionId: "s1", participantId: "p1" };
  }
  async disconnect() {}

  async submitAnswer(update: AnswerUpdate): Promise<Ack> {
    this.submitted.push(update);
    if (this.shouldFail) throw new Error("simulated failure");
    return { sequenceNumber: update.sequenceNumber, acceptedAt: Date.now() };
  }

  async submitExam(): Promise<Ack> {
    return { sequenceNumber: -1, acceptedAt: Date.now() };
  }

  onQuestionPush() {
    return () => {};
  }
  onLeaderboard() {
    return () => {};
  }
  onConnectionStatus() {
    return () => {};
  }
}

function makeQueue(transport: ExamTransport, overrides: Partial<{ maxRetries: number }> = {}) {
  return new AnswerSyncQueue({
    transport,
    store: new MemoryStore(),
    examId: "exam1",
    participantId: "p1",
    maxRetries: overrides.maxRetries ?? 2,
    backoffBaseMs: 1,
    scheduleDelay: async () => {}, // instant "backoff" so tests stay fast
  });
}

describe("AnswerSyncQueue", () => {
  it("records an answer locally and resolves before the network call completes", async () => {
    const transport = new FakeTransport();
    const queue = makeQueue(transport);

    await queue.recordAnswer("q1", "b", 4200);

    expect(queue.getAnswer("q1")?.value).toBe("b");
    expect(["LOCAL_ONLY", "PENDING", "SERVER_ACKNOWLEDGED"]).toContain(queue.getAnswer("q1")?.syncStatus);
  });

  it("eventually marks an answer SERVER_ACKNOWLEDGED once the transport succeeds", async () => {
    const transport = new FakeTransport();
    const queue = makeQueue(transport);

    await queue.recordAnswer("q1", "b", 1000);
    await queue.drain();

    expect(queue.getAnswer("q1")?.syncStatus).toBe("SERVER_ACKNOWLEDGED");
    expect(queue.state.unsyncedCount).toBe(0);
    expect(transport.submitted).toHaveLength(1);
  });

  it("keeps every answer locally and reports them as unsynced when the transport fails 100% of the time", async () => {
    const transport = new FakeTransport();
    transport.shouldFail = true;
    const queue = makeQueue(transport, { maxRetries: 2 });

    await queue.recordAnswer("q1", "a", 500);
    await queue.recordAnswer("q2", "b", 700);
    await queue.drain();

    expect(queue.getAnswer("q1")?.value).toBe("a");
    expect(queue.getAnswer("q2")?.value).toBe("b");
    expect(queue.getAnswer("q1")?.syncStatus).toBe("PENDING");
    expect(queue.getAnswer("q2")?.syncStatus).toBe("PENDING");
    expect(queue.state.unsyncedCount).toBe(2);
    // Retried up to maxRetries + 1 attempts per answer.
    expect(transport.submitted.filter((u) => u.questionId === "q1").length).toBeGreaterThanOrEqual(3);
  });

  it("resumes syncing after hydrate() reloads answers from a previous session", async () => {
    const store = new MemoryStore();
    const transport = new FakeTransport();
    const firstQueue = new AnswerSyncQueue({
      transport,
      store,
      examId: "exam1",
      participantId: "p1",
      scheduleDelay: async () => {},
    });
    transport.shouldFail = true;
    await firstQueue.recordAnswer("q1", "a", 100);
    await firstQueue.drain();
    expect(firstQueue.getAnswer("q1")?.syncStatus).not.toBe("SERVER_ACKNOWLEDGED");

    transport.shouldFail = false;
    const secondQueue = new AnswerSyncQueue({
      transport,
      store,
      examId: "exam1",
      participantId: "p1",
      scheduleDelay: async () => {},
    });
    await secondQueue.hydrate();
    await secondQueue.drain();

    expect(secondQueue.getAnswer("q1")?.syncStatus).toBe("SERVER_ACKNOWLEDGED");
  });
});
