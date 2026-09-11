import * as React from "react";
import { useNavigate, useParams } from "react-router-dom";
import { AnswerSyncQueue, scoreAnswer, type AnswerValue } from "@parakh/core";
import { useLiveSessionMachine, useAnswerSyncQueue } from "@parakh/ui-logic";
import { useSession, useTest, useTeacher } from "../../lib/queries";
import { useExamTransport, catchUpOnRetainedBroadcasts } from "../../providers/transport";
import { LocalStorageKeyValueStore } from "../../lib/localStorageKeyValueStore";
import { getParticipantId } from "../../lib/participantSession";
import * as api from "../../lib/mockApi";
import { QuestionOptionButton } from "../../components/QuestionOptionButton";
import { SyncIndicator } from "../../components/SyncIndicator";
import { cn } from "../../lib/utils";

export function LiveRunner() {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const { data: session } = useSession(sessionId);
  const { data: test } = useTest(session?.testId);
  const { data: teacher } = useTeacher();
  const transport = useExamTransport();
  const [state, dispatch] = useLiveSessionMachine();
  const participantId = sessionId ? getParticipantId(sessionId) : null;

  const queue = React.useMemo(
    () =>
      new AnswerSyncQueue({
        transport,
        store: new LocalStorageKeyValueStore(),
        examId: sessionId ?? "unknown",
        participantId: participantId ?? "unknown",
      }),
    [transport, sessionId, participantId]
  );
  const queueState = useAnswerSyncQueue(queue);

  React.useEffect(() => {
    if (!sessionId || !participantId || !test || !teacher) return;
    dispatch({ type: "JOIN_REQUESTED" });
    dispatch({ type: "JOINED", testTitle: test.title, teacherName: teacher.name, questionCount: test.questions.length });
    let unsubQuestion = () => {};
    transport.connect({ sessionId, participantId }).then(() => {
      unsubQuestion = transport.onQuestionPush((frame) => dispatch({ type: "QUESTION_PUSHED", question: frame }));
      catchUpOnRetainedBroadcasts(sessionId);
    });
    return () => unsubQuestion();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, participantId, test?.id, teacher?.id]);

  React.useEffect(() => {
    if (state.status !== "question_active") return;
    const start = Date.now();
    const total = state.question.durationSeconds;
    const id = setInterval(() => {
      const remaining = Math.max(0, total - Math.floor((Date.now() - start) / 1000));
      dispatch({ type: "TICK", remainingSeconds: remaining });
      if (remaining <= 0) {
        clearInterval(id);
        dispatch({ type: "TIME_EXPIRED" });
      }
    }, 250);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.status === "question_active" ? state.question.question.id : null]);

  async function handleAnswer(value: AnswerValue) {
    if (state.status !== "question_active" || !test || !participantId) return;
    dispatch({ type: "ANSWER_SUBMITTED", answer: value });
    const question = state.question.question;
    const { isCorrect, awardedPoints } = scoreAnswer(question, value, test.settings);
    await api.recordAnswerResult({
      participantId,
      questionId: question.id,
      value,
      submittedAt: Date.now(),
      sequenceNumber: state.question.questionIndex,
      syncStatus: "SERVER_ACKNOWLEDGED",
      timeTakenMs: (question.timeLimitSeconds ?? state.question.durationSeconds) * 1000 - state.remainingSeconds * 1000,
      isCorrect,
      awardedPoints,
    });
    await queue.recordAnswer(question.id, value, 0);
    dispatch({ type: "REVEALED", correct: isCorrect, pointsAwarded: awardedPoints });
  }

  if (!session || !test) return null;

  if (state.status === "finished") {
    navigate(`/s/${sessionId}/result`, { replace: true });
    return null;
  }

  return (
    <div className="flex min-h-screen flex-col bg-stage-bg text-stage-text">
      <div className="fixed right-3 top-3 z-10">
        <SyncIndicator unsyncedCount={queueState.unsyncedCount} />
      </div>

      {state.status === "lobby" && (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 px-4 text-center">
          <p className="text-stage-subtle">Waiting for the next question…</p>
        </div>
      )}

      {(state.status === "question_active" || state.status === "answer_locked") && (
        <>
          <div className="h-1.5 w-full bg-white/10">
            <div
              className="h-full bg-live transition-[width] duration-200 ease-linear"
              style={{
                width: `${
                  state.status === "question_active"
                    ? (state.remainingSeconds / state.question.durationSeconds) * 100
                    : 0
                }%`,
              }}
            />
          </div>
          <div className="flex flex-1 flex-col justify-center gap-8 px-5 py-8 sm:px-10">
            <div className="mx-auto w-full max-w-2xl">
              <div className="flex items-center justify-between text-sm text-stage-subtle">
                <span>
                  Question {state.status === "question_active" ? state.question.questionIndex + 1 : "—"} of {test.questions.length}
                </span>
                {state.status === "question_active" && state.remainingSeconds <= 5 && (
                  <span className={cn("font-tabular text-xl font-bold", "text-live")}>{state.remainingSeconds}</span>
                )}
              </div>
              <p className="mt-4 font-display text-2xl font-semibold sm:text-3xl">{state.question.question.prompt}</p>
              <div className="mt-8 grid gap-3">
                {state.question.question.options?.map(
                  (option, index) => (
                    <QuestionOptionButton
                      key={option.id}
                      index={index}
                      text={option.text}
                      size="stage"
                      disabled={state.status !== "question_active"}
                      selected={state.status === "answer_locked" && state.answer === option.id}
                      onClick={() => handleAnswer(option.id)}
                    />
                  )
                )}
              </div>
              {state.status === "answer_locked" && (
                <p className="mt-6 text-center text-stage-subtle">Answer received — waiting for the room…</p>
              )}
            </div>
          </div>
        </>
      )}

      {state.status === "interstitial" && (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-4 text-center">
          <p className={cn("font-display text-3xl font-bold", state.lastQuestionCorrect ? "text-success" : "text-destructive")}>
            {state.lastQuestionCorrect ? "Correct!" : "Not quite"}
          </p>
          {typeof state.pointsAwarded === "number" && (
            <p className="font-tabular text-stage-subtle">{state.pointsAwarded >= 0 ? "+" : ""}{state.pointsAwarded} points</p>
          )}
          <p className="mt-4 text-stage-subtle">Waiting for the next question…</p>
        </div>
      )}
    </div>
  );
}
