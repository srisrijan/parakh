import * as React from "react";
import { useParams } from "react-router-dom";
import { useParticipants, useSession, useTest, useAnswersFor } from "../../lib/queries";
import { computeResults } from "../../lib/mockApi";
import { getParticipantId } from "../../lib/participantSession";
import { Badge } from "../../components/ui/badge";

export function ResultView() {
  const { sessionId } = useParams();
  const { data: session } = useSession(sessionId);
  const { data: test } = useTest(session?.testId);
  const { data: participants = [] } = useParticipants(sessionId);
  const participantIds = React.useMemo(() => participants.map((p) => p.id), [participants]);
  const { data: answers = [] } = useAnswersFor(participantIds);
  const participantId = sessionId ? getParticipantId(sessionId) : null;

  if (!test) return null;

  const results = computeResults(test, participants, answers);
  const myIndex = results.findIndex((r) => r.participant.id === participantId);
  const me = results[myIndex];
  const top10 = results.slice(0, 10);
  const showMeSeparately = myIndex >= 10;

  const topicBreakdown = new Map<string, { correct: number; total: number }>();
  if (me) {
    for (const question of test.questions) {
      const answer = answers.find((a) => a.participantId === me.participant.id && a.questionId === question.id);
      const entry = topicBreakdown.get(question.topic) ?? { correct: 0, total: 0 };
      entry.total += 1;
      if (answer?.isCorrect) entry.correct += 1;
      topicBreakdown.set(question.topic, entry);
    }
  }

  return (
    <div className="min-h-screen bg-canvas px-4 py-10">
      <div className="mx-auto max-w-lg text-center">
        <p className="text-sm text-ink-muted">{test.title}</p>
        <p className="mt-2 font-display text-5xl font-bold text-ink-primary">{me?.score ?? 0}</p>
        <p className="text-ink-secondary">points · rank #{myIndex >= 0 ? myIndex + 1 : "—"} of {results.length}</p>

        {topicBreakdown.size > 0 && (
          <div className="mt-8 rounded-lg border border-border bg-surface p-4 text-left">
            <p className="mb-3 text-sm font-semibold text-ink-secondary">By topic</p>
            <div className="flex flex-col gap-2">
              {Array.from(topicBreakdown.entries()).map(([topic, stat]) => (
                <div key={topic} className="flex items-center justify-between text-sm">
                  <span className="text-ink-primary">{topic}</span>
                  <span className="font-tabular text-ink-secondary">{stat.correct}/{stat.total}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="mt-8 rounded-lg border border-border bg-surface p-4 text-left">
          <p className="mb-3 text-sm font-semibold text-ink-secondary">Leaderboard</p>
          <ol className="flex flex-col gap-1.5">
            {top10.map((r, i) => (
              <li
                key={r.participant.id}
                className={`flex items-center justify-between rounded-md px-2 py-1.5 text-sm ${
                  r.participant.id === participantId ? "bg-accent/10 text-accent" : "text-ink-primary"
                }`}
              >
                <span className="flex items-center gap-2">
                  <span className="font-tabular w-5 text-ink-muted">{i + 1}</span>
                  {r.participant.displayName}
                  {r.participant.kind === "guest" && <Badge variant="outline">Guest</Badge>}
                </span>
                <span className="font-tabular">{r.score}</span>
              </li>
            ))}
            {showMeSeparately && me && (
              <>
                <li className="px-2 text-center text-xs text-ink-muted">···</li>
                <li className="flex items-center justify-between rounded-md bg-accent/10 px-2 py-1.5 text-sm text-accent">
                  <span className="flex items-center gap-2">
                    <span className="font-tabular w-5">{myIndex + 1}</span>
                    {me.participant.displayName}
                  </span>
                  <span className="font-tabular">{me.score}</span>
                </li>
              </>
            )}
          </ol>
        </div>
      </div>
    </div>
  );
}
