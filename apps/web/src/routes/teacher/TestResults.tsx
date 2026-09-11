import * as React from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Download } from "lucide-react";
import { useClassGroup, useParticipants, useAnswersFor, useSessionsForTest, useTest } from "../../lib/queries";
import { computeResults } from "../../lib/mockApi";
import { exportResultsToXlsx } from "../../lib/exportResults";
import { Button } from "../../components/ui/button";
import { Badge } from "../../components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../components/ui/tabs";

export function TestResults() {
  const { testId } = useParams();
  const { data: test } = useTest(testId);
  const { data: sessions = [] } = useSessionsForTest(testId);
  const session = sessions[0];
  const { data: participants = [] } = useParticipants(session?.id);
  const { data: classGroup } = useClassGroup(test?.classGroupId);
  const participantIds = React.useMemo(() => participants.map((p) => p.id), [participants]);
  const { data: answers = [] } = useAnswersFor(participantIds);

  if (!test) return null;

  const results = computeResults(test, participants, answers);
  const attempted = results.filter((r) => r.attempted > 0);
  const avgScore = attempted.length ? Math.round((attempted.reduce((s, r) => s + r.score, 0) / attempted.length) * 10) / 10 : 0;

  const questionStats = test.questions.map((q) => {
    const qAnswers = answers.filter((a) => a.questionId === q.id);
    const correct = qAnswers.filter((a) => a.isCorrect).length;
    return { question: q, attempted: qAnswers.length, correct, rate: qAnswers.length ? Math.round((correct / qAnswers.length) * 100) : 0 };
  });

  const topicMap = new Map<string, { correct: number; total: number }>();
  for (const stat of questionStats) {
    const entry = topicMap.get(stat.question.topic) ?? { correct: 0, total: 0 };
    entry.correct += stat.correct;
    entry.total += stat.attempted;
    topicMap.set(stat.question.topic, entry);
  }

  function heatColor(rate: number) {
    if (rate >= 80) return "bg-success/20 text-success";
    if (rate >= 60) return "bg-live/15 text-live";
    return "bg-destructive/10 text-destructive";
  }

  return (
    <div className="p-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link to="/teacher" className="rounded p-1.5 text-ink-muted hover:bg-subtle"><ArrowLeft className="h-4 w-4" /></Link>
          <div>
            <h1 className="font-display text-2xl font-semibold text-ink-primary">{test.title} — results</h1>
            <p className="text-sm text-ink-muted">{participants.length} participants · average score {avgScore}</p>
          </div>
        </div>
        <Button onClick={() => exportResultsToXlsx(test, participants, answers, classGroup)}>
          <Download className="h-4 w-4" /> Download results (.xlsx)
        </Button>
      </div>

      <Tabs defaultValue="students" className="mt-6">
        <TabsList>
          <TabsTrigger value="students">Students</TabsTrigger>
          <TabsTrigger value="questions">Question analysis</TabsTrigger>
          <TabsTrigger value="topics">Topic heatmap</TabsTrigger>
        </TabsList>

        <TabsContent value="students">
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full min-w-[720px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-border bg-subtle text-left text-xs uppercase tracking-wide text-ink-muted">
                  <th className="px-4 py-2 font-medium">#</th>
                  <th className="px-4 py-2 font-medium">Name</th>
                  <th className="px-4 py-2 font-medium">Roll / Email</th>
                  <th className="px-4 py-2 font-medium">Score</th>
                  <th className="px-4 py-2 font-medium">%</th>
                  <th className="px-4 py-2 font-medium">Time</th>
                  <th className="px-4 py-2 font-medium">Attempted</th>
                </tr>
              </thead>
              <tbody>
                {results.map((r, i) => (
                  <tr key={r.participant.id} className="border-b border-border last:border-0">
                    <td className="px-4 py-2 font-tabular text-ink-muted">{i + 1}</td>
                    <td className="px-4 py-2 text-ink-primary">
                      {r.participant.displayName}
                      {r.participant.kind === "guest" && <Badge className="ml-2" variant="outline">Guest</Badge>}
                    </td>
                    <td className="px-4 py-2 text-ink-secondary">{r.participant.rollNumber ?? r.participant.email ?? "—"}</td>
                    <td className="px-4 py-2 font-tabular text-ink-primary">{r.score}</td>
                    <td className="px-4 py-2 font-tabular text-ink-secondary">{Math.round((r.correctCount / test.questions.length) * 100)}%</td>
                    <td className="px-4 py-2 font-tabular text-ink-secondary">{Math.round(r.totalTimeMs / 1000)}s</td>
                    <td className="px-4 py-2 font-tabular text-ink-secondary">{r.attempted}/{test.questions.length}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </TabsContent>

        <TabsContent value="questions">
          <div className="flex flex-col gap-2">
            {questionStats.map((stat, i) => (
              <div key={stat.question.id} className="flex items-center gap-4 rounded-lg border border-border bg-surface p-3">
                <span className="font-tabular text-sm text-ink-muted">{i + 1}</span>
                <p className="flex-1 truncate text-sm text-ink-primary">{stat.question.prompt}</p>
                <span className="text-xs text-ink-muted">{stat.question.topic}</span>
                <div className="h-2 w-32 overflow-hidden rounded-full bg-subtle">
                  <div className="h-full bg-accent" style={{ width: `${stat.rate}%` }} />
                </div>
                <span className="w-12 text-right font-tabular text-sm text-ink-secondary">{stat.rate}%</span>
              </div>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="topics">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from(topicMap.entries()).map(([topic, stat]) => {
              const rate = stat.total ? Math.round((stat.correct / stat.total) * 100) : 0;
              return (
                <div key={topic} className={`rounded-lg p-4 ${heatColor(rate)}`}>
                  <p className="font-medium">{topic}</p>
                  <p className="mt-1 font-tabular text-2xl font-semibold">{rate}%</p>
                  <p className="text-xs opacity-80">{stat.correct}/{stat.total} correct</p>
                </div>
              );
            })}
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
