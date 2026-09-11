import type { Difficulty, Question, QuestionType } from "@parakh/core";
import { Label } from "../../components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../components/ui/select";
import { Input } from "../../components/ui/input";
import { convertQuestionType } from "./questionDefaults";

interface InspectorProps {
  question: Question;
  onChange: (patch: Partial<Question>) => void;
  onConvertType: (question: Question) => void;
}

const TYPES: { value: QuestionType; label: string }[] = [
  { value: "mcq_single", label: "Single choice" },
  { value: "mcq_multi", label: "Multi choice" },
  { value: "true_false", label: "True / False" },
  { value: "short_answer", label: "Short answer" },
  { value: "numeric", label: "Numeric" },
];

const DIFFICULTIES: Difficulty[] = ["easy", "medium", "hard"];

export function Inspector({ question, onChange, onConvertType }: InspectorProps) {
  return (
    <div className="flex h-full w-72 shrink-0 flex-col gap-5 overflow-y-auto border-l border-border bg-surface p-4">
      <div className="flex flex-col gap-1.5">
        <Label>Question type</Label>
        <Select
          value={question.type}
          onValueChange={(value) => onConvertType(convertQuestionType(question, value as QuestionType))}
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {TYPES.map((t) => (
              <SelectItem key={t.value} value={t.value}>
                {t.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-ink-muted">Switching type keeps your prompt and settings; option content may be reset.</p>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="points">Points</Label>
        <Input
          id="points"
          type="number"
          min={1}
          value={question.points}
          onChange={(e) => onChange({ points: Math.max(1, Number(e.target.value) || 1) })}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="timer">Time limit (seconds, live mode)</Label>
        <Input
          id="timer"
          type="number"
          min={5}
          placeholder="Default"
          value={question.timeLimitSeconds ?? ""}
          onChange={(e) => onChange({ timeLimitSeconds: e.target.value ? Number(e.target.value) : undefined })}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label>Difficulty</Label>
        <div className="flex gap-1.5">
          {DIFFICULTIES.map((d) => (
            <button
              key={d}
              onClick={() => onChange({ difficulty: d })}
              className={`flex-1 rounded-md border px-2 py-1.5 text-xs font-medium capitalize ${
                question.difficulty === d ? "border-accent bg-accent/10 text-accent" : "border-border text-ink-secondary"
              }`}
            >
              {d}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="topic">Topic</Label>
        <Input id="topic" value={question.topic} onChange={(e) => onChange({ topic: e.target.value })} placeholder="e.g. Process Scheduling" />
      </div>
    </div>
  );
}
