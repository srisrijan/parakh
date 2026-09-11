import { ChevronDown, ChevronUp, Copy, Plus, Sparkles, Trash2 } from "lucide-react";
import type { Question } from "@parakh/core";
import { cn } from "../../lib/utils";
import { questionIsComplete } from "./questionDefaults";

interface FilmstripProps {
  questions: Question[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onMove: (id: string, direction: "up" | "down") => void;
}

const TYPE_LABEL: Record<Question["type"], string> = {
  mcq_single: "Single choice",
  mcq_multi: "Multi choice",
  true_false: "True / False",
  short_answer: "Short answer",
  numeric: "Numeric",
};

export function Filmstrip({ questions, activeId, onSelect, onAdd, onDuplicate, onDelete, onMove }: FilmstripProps) {
  return (
    <div className="flex h-full w-56 shrink-0 flex-col border-r border-border bg-surface">
      <div className="flex-1 overflow-y-auto p-2">
        {questions.map((question, index) => {
          const isActive = question.id === activeId;
          const complete = questionIsComplete(question);
          return (
            <div
              key={question.id}
              onClick={() => onSelect(question.id)}
              className={cn(
                "group relative mb-2 cursor-pointer rounded-md border p-2.5 transition-colors",
                isActive ? "border-accent bg-accent/5" : "border-border hover:border-border-strong"
              )}
            >
              <div className="flex items-center justify-between">
                <span className="font-tabular text-xs font-semibold text-ink-muted">{index + 1}</span>
                <div className="flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                  <button onClick={(e) => { e.stopPropagation(); onMove(question.id, "up"); }} className="rounded p-0.5 hover:bg-subtle" aria-label="Move up">
                    <ChevronUp className="h-3 w-3" />
                  </button>
                  <button onClick={(e) => { e.stopPropagation(); onMove(question.id, "down"); }} className="rounded p-0.5 hover:bg-subtle" aria-label="Move down">
                    <ChevronDown className="h-3 w-3" />
                  </button>
                  <button onClick={(e) => { e.stopPropagation(); onDuplicate(question.id); }} className="rounded p-0.5 hover:bg-subtle" aria-label="Duplicate">
                    <Copy className="h-3 w-3" />
                  </button>
                  <button onClick={(e) => { e.stopPropagation(); onDelete(question.id); }} className="rounded p-0.5 hover:bg-subtle" aria-label="Delete">
                    <Trash2 className="h-3 w-3 text-destructive" />
                  </button>
                </div>
                {!complete && <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-destructive" title="Incomplete" />}
              </div>
              <p className="mt-1 line-clamp-2 text-sm text-ink-primary">{question.prompt || "Untitled question"}</p>
              <div className="mt-1.5 flex items-center gap-1">
                <span className="text-[11px] text-ink-muted">{TYPE_LABEL[question.type]}</span>
                {question.sourceRef && (
                  <span title="AI-drafted">
                    <Sparkles className="h-3 w-3 text-accent" />
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <button
        onClick={onAdd}
        className="m-2 flex items-center justify-center gap-1.5 rounded-md border border-dashed border-border py-2 text-sm font-medium text-ink-secondary hover:border-accent hover:text-accent"
      >
        <Plus className="h-4 w-4" /> Add slide
      </button>
    </div>
  );
}
