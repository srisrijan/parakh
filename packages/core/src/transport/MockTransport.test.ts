import { describe, expect, it } from "vitest";
import { MockTransport, resetMockTransportBrokers } from "./MockTransport";

describe("MockTransport", () => {
  it("acknowledges a submitted answer after connecting", async () => {
    resetMockTransportBrokers();
    const transport = new MockTransport({ latencyMsRange: [1, 2], failureRate: 0 });
    await transport.connect({ sessionId: "s1", participantId: "p1" });

    const ack = await transport.submitAnswer({
      examId: "exam1",
      participantId: "p1",
      questionId: "q1",
      answer: "a",
      sequenceNumber: 1,
      clientTimestamp: Date.now(),
    });

    expect(ack.sequenceNumber).toBe(1);
    expect(ack.acceptedAt).toBeGreaterThan(0);
  });

  it("rejects when failureRate is 1.0", async () => {
    resetMockTransportBrokers();
    const transport = new MockTransport({ latencyMsRange: [1, 2], failureRate: 1 });
    await expect(
      transport.submitAnswer({
        examId: "exam1",
        participantId: "p1",
        questionId: "q1",
        answer: "a",
        sequenceNumber: 1,
        clientTimestamp: Date.now(),
      })
    ).rejects.toThrow();
  });

  it("delivers a host-broadcast question to a subscribed participant", async () => {
    resetMockTransportBrokers();
    const sessionId = "s2";
    const student = new MockTransport({ latencyMsRange: [1, 2] });
    await student.connect({ sessionId, participantId: "p1" });

    const received: string[] = [];
    student.onQuestionPush((frame) => received.push(frame.question.id));

    const host = new MockTransport({ latencyMsRange: [1, 2] });
    host.broadcastQuestion(sessionId, {
      question: {
        id: "q1",
        type: "mcq_single",
        prompt: "?",
        options: [{ id: "a", text: "x" }],
        correctAnswer: "a",
        points: 1,
        difficulty: "easy",
        topic: "t",
        reviewed: true,
      },
      questionIndex: 0,
      totalQuestions: 1,
      durationSeconds: 10,
      startedAt: Date.now(),
    });

    expect(received).toEqual(["q1"]);
  });
});
