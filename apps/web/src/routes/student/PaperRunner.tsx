import * as React from "react";
import { useNavigate, useParams } from "react-router-dom";
import { AnswerSyncQueue, type AnswerValue } from "@parakh/core";
import { usePaperSessionMachine, useAnswerSyncQueue } from "@parakh/ui-logic";
import { useSession, useTest, useTeacher } from "../../lib/queries";
import { useExamTransport } from "../../providers/transport";
import { LocalStorageKeyValueStore } from "../../lib/localStorageKeyValueStore";
import { getParticipantId } from "../../lib/participantSession";
import { QuestionOptionButton } from "../../components/QuestionOptionButton";
import { SyncIndicator } from "../../components/SyncIndicator";
import { Button } from "../../components/ui/button";
import { cn } from "../../lib/utils";

const STATUS_STYLE: Record<string, string> = {
  unseen: "border-white/15 text-stage-subtle",
  seen: "border-white/30 text-stage-text",
  answered: "border-success bg-success/20 text-success",
  flagged: "border-live bg-live/20 text-live",
};

function startKey(sessionId: string) {
  return `parakh:paper-start:${sessionId}`;
}

export function PaperRunner() {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const { data: session } = useSession(sessionId);
  const { data: test } = useTest(session?.testId);
  const { data: teacher } = useTeacher();
  const transport = useExamTransport();
  const [state, dispatch] = usePaperSessionMachine();
  const participantId = sessionId ? getParticipantId(sessionId) : null;
  const [showReviewConfirm, setShowReviewConfirm] = React.useState(false);
  const [paletteOpen, setPaletteOpen] = React.useState(false);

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
    if (!test || !teacher || !sessionId) return;
    dispatch({ type: "JOIN_REQUESTED" });
    dispatch({
      type: "JOINED",
      testTitle: test.title,
      questionCount: test.questions.length,
      timeLimitMinutes: test.settings.globalTimeLimitMinutes ?? 60,
    });
    dispatch({ type: "BEGIN" });
    void queue.hydrate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [test?.id, teacher?.id, sessionId]);

  React.useEffect(() => {
    if (state.status !== "in_progress" && state.status !== "review") return;
    if (!sessionId) return;
    const existing = window.localStorage.getItem(startKey(sessionId));
    const startedAt = existing ? Number(existing) : Date.now();
    if (!existing) window.localStorage.setItem(startKey(sessionId), String(startedAt));
    const totalSeconds = (test?.settings.globalTimeLimitMinutes ?? 60) * 60;
    const id = setInterval(() => {
      const remaining = Math.max(0, totalSeconds - Math.floor((Date.now() - startedAt) / 1000));
      dispatch({ type: "TICK", remainingSeconds: remaining });
      if (remaining <= 0) {
        clearInterval(id);
        dispatch({ type: "TIME_EXPIRED" });
      }
    }, 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.status === "in_progress" || state.status === "review", sessionId, test?.id]);

  React.useEffect(() => {
    if (state.status === "submitting" && participantId && sessionId) {
      transport
        .submitExam(session?.testId ?? sessionId, participantId)
        .catch(() => undefined)
        .finally(() => dispatch({ type: "SUBMITTED", submittedAt: Date.now() }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.status]);

  if (state.status === "submitted") {
    navigate(`/s/${sessionId}/result`, { replace: true });
    return null;
  }

  if (!test || (state.status !== "in_progress" && state.status !== "review" && state.status !== "submitting")) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-stage-bg text-stage-text">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-live border-t-transparent" />
      </div>
    );
  }

  if (state.status === "submitting") {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-stage-bg text-stage-text">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-live border-t-transparent" />
        <p className="text-stage-subtle">Submitting your paper…</p>
      </div>
    );
  }

  const currentIndex = state.currentIndex;
  const questionStatuses = state.questionStatuses;
  const remainingSeconds = state.remainingSeconds;
  const isReview = state.status === "review";

  const question = test.questions[currentIndex];
  if (!question) return null;
  const currentAnswer = queueState.answers[question.id]?.value;
  const minutesLeft = Math.floor(remainingSeconds / 60);
  const secondsLeft = remainingSeconds % 60;
  const lowTime = remainingSeconds <= 60;

  async function handleAnswer(value: AnswerValue) {
    await queue.recordAnswer(question!.id, value, 0);
    dispatch({ type: "ANSWER_CHANGED", index: currentIndex });
  }

  function goTo(index: number) {
    if (!test!.settings.allowBacktracking && index < currentIndex) return;
    if (isReview) dispatch({ type: "BACK_TO_QUESTIONS" });
    dispatch({ type: "NAVIGATE", index });
    setPaletteOpen(false);
  }

  const unansweredCount = questionStatuses.filter((s) => s !== "answered").length;

  const palette = (
    <div className="grid grid-cols-6 gap-2 sm:grid-cols-5">
      {test.questions.map((q, i) => (
        <button
          key={q.id}
          onClick={() => goTo(i)}
          className={cn(
            "flex h-9 w-9 items-center justify-center rounded-md border font-tabular text-sm",
            STATUS_STYLE[questionStatuses[i] ?? "unseen"],
            currentIndex === i && "ring-2 ring-live"
          )}
        >
          {i + 1}
        </button>
      ))}
    </div>
  );

  return (
    <div className="flex min-h-screen flex-col bg-stage-bg text-stage-text">
      <header className="flex items-center justify-between border-b border-white/10 px-4 py-3 sm:px-6">
        <p className="truncate text-sm text-stage-subtle">{test.title}</p>
        <div className="flex items-center gap-3">
          <span className={cn("font-tabular text-lg font-semibold", lowTime && "text-live")}>
            {minutesLeft}:{String(secondsLeft).padStart(2, "0")}
          </span>
          <SyncIndicator unsyncedCount={queueState.unsyncedCount} />
        </div>
      </header>

      {lowTime && state.status === "in_progress" && (
        <div className="bg-live/15 px-4 py-1.5 text-center text-sm text-live">Less than a minute left — auto-submitting soon.</div>
      )}

      <div className="flex flex-1">
        <div className="flex-1 px-5 py-8 sm:px-10">
          {state.status === "review" ? (
            <div className="mx-auto max-w-xl">
              <h2 className="font-display text-2xl font-semibold">Review before you submit</h2>
              <p className="mt-1 text-stage-subtle">{unansweredCount} question{unansweredCount === 1 ? "" : "s"} unanswered or flagged.</p>
              <ul className="mt-6 flex flex-col gap-2">
                {test.questions.map((q, i) => {
                  const status = questionStatuses[i];
                  if (status === "answered") return null;
                  return (
                    <li key={q.id}>
                      <button
                        onClick={() => goTo(i)}
                        className="flex w-full items-center justify-between rounded-md border border-white/10 px-3 py-2 text-left text-sm"
                      >
                        <span>Question {i + 1}</span>
                        <span className={cn("text-xs uppercase", status === "flagged" ? "text-live" : "text-stage-subtle")}>{status}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              <div className="mt-8 flex gap-3">
                <Button variant="secondary" onClick={() => dispatch({ type: "BACK_TO_QUESTIONS" })}>
                  Back to questions
                </Button>
                <Button variant="destructive" onClick={() => setShowReviewConfirm(true)}>
                  Submit paper
                </Button>
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-2xl">
              <p className="text-sm text-stage-subtle">Question {currentIndex + 1} of {test.questions.length}</p>
              <p className="mt-3 font-display text-2xl font-semibold sm:text-3xl">{question.prompt}</p>
              <div className="mt-8 grid gap-3">
                {question.options ? (
                  question.options.map((option, index) => (
                    <QuestionOptionButton
                      key={option.id}
                      index={index}
                      text={option.text}
                      size="stage"
                      selected={
                        question.type === "mcq_multi"
                          ? Array.isArray(currentAnswer) && currentAnswer.includes(option.id)
                          : currentAnswer === option.id
                      }
                      onClick={() => {
                        if (question.type === "mcq_multi") {
                          const prev = Array.isArray(currentAnswer) ? currentAnswer : [];
                          const next = prev.includes(option.id) ? prev.filter((id) => id !== option.id) : [...prev, option.id];
                          handleAnswer(next);
                        } else {
                          handleAnswer(option.id);
                        }
                      }}
                    />
                  ))
                ) : question.type === "numeric" ? (
                  <input
                    type="number"
                    value={typeof currentAnswer === "number" ? currentAnswer : ""}
                    onChange={(e) => handleAnswer(Number(e.target.value))}
                    className="w-48 rounded-md border-2 border-white/20 bg-transparent px-4 py-3 text-lg focus:outline-none focus-visible:border-live"
                  />
                ) : (
                  <input
                    type="text"
                    value={typeof currentAnswer === "string" ? currentAnswer : ""}
                    onChange={(e) => handleAnswer(e.target.value)}
                    className="w-full rounded-md border-2 border-white/20 bg-transparent px-4 py-3 text-lg focus:outline-none focus-visible:border-live"
                  />
                )}
              </div>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Button variant="secondary" disabled={currentIndex === 0} onClick={() => goTo(currentIndex - 1)}>
                  Previous
                </Button>
                <Button
                  variant="secondary"
                  disabled={currentIndex >= test.questions.length - 1}
                  onClick={() => goTo(currentIndex + 1)}
                >
                  Next
                </Button>
                <Button variant="ghost" onClick={() => dispatch({ type: "TOGGLE_FLAG", index: currentIndex })}>
                  {questionStatuses[currentIndex] === "flagged" ? "Unmark" : "Mark for review"}
                </Button>
                {currentAnswer !== undefined && (
                  <Button variant="ghost" onClick={() => dispatch({ type: "CLEAR_RESPONSE", index: currentIndex })}>
                    Clear response
                  </Button>
                )}
                <div className="ml-auto sm:hidden">
                  <Button variant="secondary" onClick={() => setPaletteOpen(true)}>
                    Questions
                  </Button>
                </div>
                <Button className="hidden sm:inline-flex" onClick={() => dispatch({ type: "GO_TO_REVIEW" })}>
                  Review &amp; submit
                </Button>
              </div>
            </div>
          )}
        </div>

        <aside className="hidden w-64 shrink-0 border-l border-white/10 p-4 sm:block">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-stage-subtle">Questions</p>
          {palette}
          <div className="mt-4 flex flex-col gap-1.5 text-xs text-stage-subtle">
            <span><span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-success" />Answered</span>
            <span><span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-live" />Flagged</span>
            <span><span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-white/30" />Seen</span>
          </div>
        </aside>
      </div>

      {paletteOpen && (
        <div className="fixed inset-0 z-30 flex items-end bg-overlay sm:hidden" onClick={() => setPaletteOpen(false)}>
          <div className="w-full rounded-t-xl bg-stage-bg p-4" onClick={(e) => e.stopPropagation()}>
            <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-stage-subtle">Questions</p>
            {palette}
            <Button className="mt-4 w-full" onClick={() => { setPaletteOpen(false); dispatch({ type: "GO_TO_REVIEW" }); }}>
              Review &amp; submit
            </Button>
          </div>
        </div>
      )}

      {showReviewConfirm && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-overlay px-4">
          <div className="w-full max-w-sm rounded-lg border border-white/10 bg-stage-bg p-6 text-center">
            <p className="font-display text-lg font-semibold">Submit your paper?</p>
            <p className="mt-2 text-sm text-stage-subtle">{unansweredCount} question{unansweredCount === 1 ? "" : "s"} left unanswered. You can't change answers after this.</p>
            <div className="mt-6 flex justify-center gap-3">
              <Button variant="secondary" onClick={() => setShowReviewConfirm(false)}>Keep working</Button>
              <Button variant="destructive" onClick={() => dispatch({ type: "SUBMIT_CONFIRMED" })}>Submit</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
