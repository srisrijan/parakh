import type { QuestionDraft } from '../questions';

export interface ImportError {
  line_number: number;
  raw_line: string;
  error_code: string;
  message: string;
  hint: string;
}

export interface ParseResult {
  questions: { line: number; draft: QuestionDraft }[];
  errors: ImportError[];
}

/** Split text into blank-line separated blocks, remembering each block's first line number. */
export function blocks(text: string): { start: number; lines: string[] }[] {
  const out: { start: number; lines: string[] }[] = [];
  let cur: { start: number; lines: string[] } | null = null;
  text.replace(/\r\n?/g, '\n').split('\n').forEach((line, i) => {
    if (line.trim() === '') {
      if (cur) out.push(cur);
      cur = null;
    } else {
      cur ??= { start: i + 1, lines: [] };
      cur.lines.push(line);
    }
  });
  if (cur) out.push(cur);
  return out;
}
