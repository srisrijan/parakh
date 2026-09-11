import * as React from "react";
import { cn } from "../lib/utils";

const LENGTH = 6;

export function JoinCodeInput({ value, onChange, onComplete }: { value: string; onChange: (v: string) => void; onComplete?: (v: string) => void }) {
  const refs = React.useRef<(HTMLInputElement | null)[]>([]);
  const chars = value.toUpperCase().padEnd(LENGTH).slice(0, LENGTH).split("");

  function setChar(index: number, char: string) {
    const next = chars.slice();
    next[index] = char || " ";
    const joined = next.join("").trimEnd();
    onChange(joined);
    if (char && index < LENGTH - 1) refs.current[index + 1]?.focus();
    if (joined.replace(/\s/g, "").length === LENGTH) onComplete?.(joined);
  }

  function handlePaste(e: React.ClipboardEvent) {
    e.preventDefault();
    const pasted = e.clipboardData.getData("text").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, LENGTH);
    onChange(pasted);
    if (pasted.length === LENGTH) {
      refs.current[LENGTH - 1]?.focus();
      onComplete?.(pasted);
    }
  }

  return (
    <div className="flex gap-2" onPaste={handlePaste}>
      {chars.map((char, i) => (
        <input
          key={i}
          ref={(el) => (refs.current[i] = el)}
          value={char.trim()}
          onChange={(e) => setChar(i, e.target.value.slice(-1).toUpperCase())}
          onKeyDown={(e) => {
            if (e.key === "Backspace" && !char.trim() && i > 0) refs.current[i - 1]?.focus();
          }}
          maxLength={1}
          inputMode="text"
          aria-label={`Join code character ${i + 1}`}
          className={cn(
            "h-14 w-11 rounded-md border-2 border-border bg-surface text-center font-code text-2xl font-semibold uppercase text-ink-primary focus:outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent sm:h-16 sm:w-12"
          )}
        />
      ))}
    </div>
  );
}
