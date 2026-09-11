import * as React from "react";
import { QuestionOptionButton } from "../../components/QuestionOptionButton";
import { ResponseDistributionChart } from "../../components/ResponseDistributionChart";
import { Badge } from "../../components/ui/badge";

const DEMO_QUESTION = {
  prompt: "Which traversal of a binary search tree visits nodes in ascending sorted order?",
  options: ["Pre-order", "In-order", "Post-order", "Level-order"],
  correctIndex: 1,
};

const BASE_COUNTS = [4, 21, 6, 3];

export function LiveQuestionHero() {
  const [selected, setSelected] = React.useState<number | null>(null);
  const [counts, setCounts] = React.useState<number[] | null>(null);
  const [seconds, setSeconds] = React.useState(18);

  React.useEffect(() => {
    if (selected !== null) return;
    const id = setInterval(() => setSeconds((s) => (s > 0 ? s - 1 : 0)), 1000);
    return () => clearInterval(id);
  }, [selected]);

  function handleSelect(index: number) {
    setSelected(index);
    const finalCounts = BASE_COUNTS.map((c, i) => (i === index ? c + 1 : c));
    // Peer responses "arrive" over the next beat, then settle.
    setTimeout(() => setCounts(finalCounts), 250);
  }

  function reset() {
    setSelected(null);
    setCounts(null);
    setSeconds(18);
  }

  const chartData = DEMO_QUESTION.options.map((label, i) => ({ label: label.slice(0, 10), count: counts?.[i] ?? 0 }));

  return (
    <div className="w-full rounded-xl border border-border bg-surface p-5 shadow-sm sm:p-6">
      <div className="mb-4 flex items-center justify-between">
        <Badge variant="live">Live · Question 3 of 8</Badge>
        <span className="font-tabular text-sm text-ink-muted">{selected === null ? `0:${String(seconds).padStart(2, "0")}` : "Locked"}</span>
      </div>
      <p className="mb-5 font-display text-xl font-semibold text-ink-primary sm:text-2xl">{DEMO_QUESTION.prompt}</p>
      <div className="grid gap-2.5 sm:grid-cols-2">
        {DEMO_QUESTION.options.map((text, index) => (
          <QuestionOptionButton
            key={text}
            index={index}
            text={text}
            selected={selected === index}
            disabled={selected !== null}
            onClick={() => handleSelect(index)}
          />
        ))}
      </div>

      {counts && (
        <div className="mt-6 border-t border-border pt-5">
          <p className="mb-2 text-sm font-medium text-ink-secondary">How the room answered</p>
          <ResponseDistributionChart data={chartData} height={140} />
          <button onClick={reset} className="mt-3 text-sm font-medium text-accent hover:underline">
            Try another question
          </button>
        </div>
      )}
      {selected === null && (
        <p className="mt-4 text-sm text-ink-muted">Tap an option — this is the exact screen students see live.</p>
      )}
    </div>
  );
}
