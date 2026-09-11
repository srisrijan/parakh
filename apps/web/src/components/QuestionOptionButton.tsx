import { Check } from "lucide-react";
import { cn } from "../lib/utils";

const IDENTITY = [
  { letter: "A", shape: "circle", className: "border-option-a text-option-a" },
  { letter: "B", shape: "triangle", className: "border-option-b text-option-b" },
  { letter: "C", shape: "square", className: "border-option-c text-option-c" },
  { letter: "D", shape: "diamond", className: "border-option-d text-option-d" },
] as const;

function ShapeMarker({ index, filled }: { index: number; filled: boolean }) {
  const identity = IDENTITY[index % IDENTITY.length]!;
  const bg = filled ? "currentColor" : "transparent";
  const common = "h-5 w-5 shrink-0 border-2";
  if (identity.shape === "circle") return <span className={cn(common, "rounded-full", identity.className)} style={{ background: bg }} />;
  if (identity.shape === "square") return <span className={cn(common, "rounded-[3px]", identity.className)} style={{ background: bg }} />;
  if (identity.shape === "diamond") return <span className={cn(common, "rotate-45 rounded-[2px]", identity.className)} style={{ background: bg }} />;
  return (
    <span
      className={cn("h-5 w-5 shrink-0 border-2", identity.className)}
      style={{
        clipPath: "polygon(50% 0%, 0% 100%, 100% 100%)",
        background: bg,
      }}
    />
  );
}

export interface QuestionOptionButtonProps {
  index: number;
  text: string;
  selected?: boolean;
  correct?: boolean;
  incorrect?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  size?: "default" | "stage";
}

export function QuestionOptionButton({
  index,
  text,
  selected,
  correct,
  incorrect,
  disabled,
  onClick,
  size = "default",
}: QuestionOptionButtonProps) {
  const identity = IDENTITY[index % IDENTITY.length]!;
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-3 rounded-lg border-2 bg-surface text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed",
        size === "stage" ? "min-h-14 px-5 py-4 text-lg" : "min-h-11 px-4 py-3 text-sm",
        selected ? identity.className : "border-border text-ink-primary hover:border-border-strong",
        correct && "border-success bg-success/10 text-success",
        incorrect && "border-destructive bg-destructive/10 text-destructive"
      )}
    >
      <ShapeMarker index={index} filled={Boolean(selected || correct)} />
      <span className="flex-1">{text}</span>
      {correct && <Check className="h-5 w-5 text-success" />}
    </button>
  );
}
