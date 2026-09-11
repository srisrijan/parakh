import * as React from "react";
import { Check, Plus, X } from "lucide-react";
import type { Question, QuestionOption } from "@parakh/core";
import { cn } from "../../lib/utils";

const IDENTITY_CLASS = ["border-option-a text-option-a", "border-option-b text-option-b", "border-option-c text-option-c", "border-option-d text-option-d"];

interface QuestionCanvasProps {
  question: Question;
  onChange: (patch: Partial<Question>) => void;
}

function isSelected(question: Question, optionId: string): boolean {
  return Array.isArray(question.correctAnswer) ? question.correctAnswer.includes(optionId) : question.correctAnswer === optionId;
}

function toggleCorrect(question: Question, optionId: string): Question["correctAnswer"] {
  if (question.type === "mcq_multi") {
    const current = Array.isArray(question.correctAnswer) ? question.correctAnswer : [];
    return current.includes(optionId) ? current.filter((id) => id !== optionId) : [...current, optionId];
  }
  return optionId;
}

export function QuestionCanvas({ question, onChange }: QuestionCanvasProps) {
  const showOptions = question.type === "mcq_single" || question.type === "mcq_multi" || question.type === "true_false";

  function updateOption(id: string, text: string) {
    onChange({ options: question.options?.map((o) => (o.id === id ? { ...o, text } : o)) });
  }

  function addOption() {
    const options = question.options ?? [];
    const nextId = String.fromCharCode(97 + options.length);
    onChange({ options: [...options, { id: nextId, text: "" } satisfies QuestionOption] });
  }

  function removeOption(id: string) {
    onChange({
      options: question.options?.filter((o) => o.id !== id),
      correctAnswer: Array.isArray(question.correctAnswer)
        ? question.correctAnswer.filter((c) => c !== id)
        : question.correctAnswer === id
          ? ""
          : question.correctAnswer,
    });
  }

  return (
    <div className="mx-auto flex h-full max-w-2xl flex-col gap-6 overflow-y-auto p-8">
      <textarea
        value={question.prompt}
        onChange={(e) => onChange({ prompt: e.target.value })}
        placeholder="Type your question…"
        rows={2}
        className="w-full resize-none border-0 bg-transparent font-display text-2xl font-semibold text-ink-primary placeholder:text-ink-muted focus:outline-none"
      />

      {showOptions && (
        <div className="flex flex-col gap-2.5">
          {question.options?.map((option, index) => {
            const selected = isSelected(question, option.id);
            const identity = IDENTITY_CLASS[index % IDENTITY_CLASS.length];
            return (
              <div
                key={option.id}
                className={cn(
                  "flex items-center gap-3 rounded-lg border-2 bg-surface px-4 py-3",
                  selected ? identity : "border-border"
                )}
              >
                <button
                  type="button"
                  onClick={() => onChange({ correctAnswer: toggleCorrect(question, option.id) })}
                  className={cn(
                    "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2",
                    selected ? identity : "border-border-strong"
                  )}
                  aria-label={selected ? "Marked correct" : "Mark as correct"}
                >
                  {selected && <Check className="h-3 w-3" />}
                </button>
                <input
                  value={option.text}
                  onChange={(e) => updateOption(option.id, e.target.value)}
                  placeholder={`Option ${option.id.toUpperCase()}`}
                  disabled={question.type === "true_false"}
                  className="flex-1 bg-transparent text-sm text-ink-primary placeholder:text-ink-muted focus:outline-none disabled:text-ink-secondary"
                />
                {question.type !== "true_false" && question.options && question.options.length > 2 && (
                  <button onClick={() => removeOption(option.id)} className="text-ink-muted hover:text-destructive" aria-label="Remove option">
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            );
          })}
          {question.type !== "true_false" && (question.options?.length ?? 0) < 6 && (
            <button
              onClick={addOption}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-border py-2.5 text-sm font-medium text-ink-secondary hover:border-accent hover:text-accent"
            >
              <Plus className="h-4 w-4" /> Add option
            </button>
          )}
        </div>
      )}

      {question.type === "numeric" && (
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-ink-secondary">Correct numeric answer</label>
          <input
            type="number"
            value={typeof question.correctAnswer === "number" ? question.correctAnswer : ""}
            onChange={(e) => onChange({ correctAnswer: Number(e.target.value) })}
            className="w-40 rounded-md border border-border bg-surface px-3 py-2 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          />
        </div>
      )}

      {question.type === "short_answer" && (
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-ink-secondary">Accepted answer</label>
          <input
            value={typeof question.correctAnswer === "string" ? question.correctAnswer : ""}
            onChange={(e) => onChange({ correctAnswer: e.target.value })}
            placeholder="e.g. Banker's Algorithm"
            className="w-full max-w-sm rounded-md border border-border bg-surface px-3 py-2 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          />
          <p className="text-xs text-ink-muted">Matched case-insensitively, trimmed of extra spaces.</p>
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <label className="text-sm font-medium text-ink-secondary">Explanation (shown after reveal)</label>
        <textarea
          value={question.explanation ?? ""}
          onChange={(e) => onChange({ explanation: e.target.value })}
          rows={2}
          placeholder="Optional — why this is the right answer"
          className="w-full resize-none rounded-md border border-border bg-surface px-3 py-2 text-sm placeholder:text-ink-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        />
      </div>
    </div>
  );
}
