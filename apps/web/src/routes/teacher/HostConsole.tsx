import * as React from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ExternalLink, Lock, Play, SkipForward, Square } from "lucide-react";
import { useHostSessionMachine } from "@parakh/ui-logic";
import { useLiveAnswers, useParticipants, useSession, useTest } from "../../lib/queries";
import { broadcastQuestionAcrossTabs } from "../../providers/transport";
import * as api from "../../lib/mockApi";
import { ResponseDistributionChart } from "../../components/ResponseDistributionChart";
import { Button } from "../../components/ui/button";
import { Badge } from "../../components/ui/badge";

export function HostConsole() {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const { data: session } = useSession(sessionId);
  const { data: test } = useTest(session?.testId);
  const { data: participants = [] } = useParticipants(sessionId);
  const participantIds = React.useMemo(() => participants.map((p) => p.id), [participants]);
  const { data: liveAnswers = [] } = useLiveAnswers(participantIds);
  const [state, dispatch] = useHostSessionMachine();
  const [remaining, setRemaining] = React.useState(0);

  React.useEffect(() => {
    if (state.status === "draft") dispatch({ type: "OPEN_LOBBY" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const currentQuestion = state.status === "running" || state.status === "paused" || state.status === "revealing" ? test?.questions[state.questionIndex] : undefined;

  const responseCounts = React.useMemo(() => {
    const counts: Record<string, number> = {};
    if (!currentQuestion) return counts;
    for (const answer of liveAnswers) {
      if (answer.questionId !== currentQuestion.id) continue;
      const key = typeof answer.value === "string" ? answer.value : JSON.stringify(answer.value);
      counts[key] = (counts[key] ?? 0) + 1;
    }
    return counts;
  }, [liveAnswers, currentQuestion?.id]);

  React.useEffect(() => {
    if (state.status !== "running" || !currentQuestion) return;
    const total = currentQuestion.timeLimitSeconds ?? 20;
    const start = Date.now();
    setRemaining(total);
    const id = setInterval(() => {
      const left = Math.max(0, total - Math.floor((Date.now() - start) / 1000));
      setRemaining(left);
      if (left <= 0) {
        clearInterval(id);
        handleLock();
      }
    }, 250);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.status === "running" ? state.questionIndex : -1]);

  if (!session || !test) return null;

  async function handleStart() {
    await api.startSession(session!.id);
    dispatch({ type: "START", totalQuestions: test!.questions.length });
    broadcastQuestion(0);
  }

  function broadcastQuestion(index: number) {
    const question = test!.questions[index];
    if (!question) return;
    broadcastQuestionAcrossTabs(sessionId!, {
      question,
      questionIndex: index,
      totalQuestions: test!.questions.length,
      durationSeconds: question.timeLimitSeconds ?? 20,
      startedAt: Date.now(),
    });
  }

  function handleLock() {
    dispatch({ type: "LOCK_ANSWERS" });
  }

  async function handleNext() {
    const wasLast = state.status === "revealing" && state.questionIndex >= state.totalQuestions - 1;
    dispatch({ type: "NEXT_QUESTION" });
    if (wasLast) {
      await api.endSession(session!.id);
      return;
    }
    if (state.status === "revealing") broadcastQuestion(state.questionIndex + 1);
  }

  async function handleSkip() {
    if (state.status !== "running") return;
    const wasLast = state.questionIndex >= state.totalQuestions - 1;
    dispatch({ type: "SKIP_QUESTION" });
    if (wasLast) {
      await api.endSession(session!.id);
    } else {
      broadcastQuestion(state.questionIndex + 1);
    }
  }

  const chartData = (currentQuestion?.options ?? []).map((o) => ({ label: o.text.slice(0, 12), count: responseCounts[o.id] ?? 0 }));

  return (
    <div className="min-h-screen bg-canvas">
      <header className="flex items-center justify-between border-b border-border bg-surface px-6 py-3">
        <div>
          <p className="font-display font-semibold text-ink-primary">{test.title}</p>
          <p className="text-xs text-ink-muted">Join code {session.joinCode}</p>
        </div>
        <div className="flex items-center gap-3">
          <Badge variant="live">{participants.length} joined</Badge>
          <Button variant="secondary" size="sm" asChild>
            <a href={`/sessions/${session.id}/present`} target="_blank" rel="noreferrer">
              <ExternalLink className="h-4 w-4" /> Open projector
            </a>
          </Button>
        </div>
      </header>

      <div className="mx-auto max-w-3xl px-6 py-10">
        {state.status === "lobby" && (
          <div className="text-center">
            <p className="font-code text-6xl font-semibold tracking-widest text-ink-primary">{session.joinCode}</p>
            <p className="mt-3 text-ink-secondary">{participants.length} students in the lobby</p>
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              {participants.map((p) => (
                <span key={p.id} className="animate-rise-in rounded-full bg-subtle px-3 py-1 text-sm text-ink-secondary">
                  {p.displayName}
                </span>
              ))}
            </div>
            <Button size="lg" className="mt-8" onClick={handleStart}>
              <Play className="h-4 w-4" /> Start
            </Button>
          </div>
        )}

        {(state.status === "running" || state.status === "revealing") && currentQuestion && (
          <div>
            <div className="flex items-center justify-between">
              <p className="text-sm text-ink-muted">Question {state.questionIndex + 1} of {state.totalQuestions}</p>
              {state.status === "running" && <span className="font-tabular text-2xl font-semibold text-live">{remaining}</span>}
            </div>
            <p className="mt-3 font-display text-2xl font-semibold text-ink-primary">{currentQuestion.prompt}</p>
            <div className="mt-6 rounded-lg border border-border bg-surface p-4">
              <p className="mb-2 text-sm font-medium text-ink-secondary">
                {Object.values(responseCounts).reduce((a, b) => a + b, 0)} responses
              </p>
              <ResponseDistributionChart data={chartData} />
            </div>
            <div className="mt-6 flex items-center gap-3">
              {state.status === "running" ? (
                <>
                  <Button size="lg" onClick={handleLock}>
                    <Lock className="h-4 w-4" /> Lock answers
                  </Button>
                  <Button variant="secondary" onClick={handleSkip}>
                    <SkipForward className="h-4 w-4" /> Skip
                  </Button>
                </>
              ) : (
                <Button size="lg" onClick={handleNext}>
                  {state.questionIndex >= state.totalQuestions - 1 ? (
                    <>
                      <Square className="h-4 w-4" /> End session
                    </>
                  ) : (
                    "Next question"
                  )}
                </Button>
              )}
            </div>
          </div>
        )}

        {state.status === "complete" && (
          <div className="text-center">
            <p className="font-display text-2xl font-semibold text-ink-primary">Session complete</p>
            <p className="mt-2 text-ink-secondary">Results and the leaderboard are ready.</p>
            <Button size="lg" className="mt-6" onClick={() => navigate(`/teacher/tests/${test.id}/results`)}>
              View results
            </Button>
            <div className="mt-2">
              <Link to="/teacher" className="text-sm text-ink-muted hover:underline">Back to dashboard</Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
