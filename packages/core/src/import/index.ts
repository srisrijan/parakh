import { parseAiken } from './aiken';
import { parseCsv } from './csv';
import { parseGift } from './gift';
import { validateDraft } from '../questions';
import type { ParseResult } from './types';

export type ImportFormat = 'aiken' | 'gift' | 'csv';
export type { ImportError, ParseResult } from './types';
export { parseAiken, parseCsv, parseGift };

/** Parse, then run the same validation the server will, so errors come back with line numbers. */
export function parseImport(format: ImportFormat, text: string): ParseResult {
  const r = format === 'aiken' ? parseAiken(text) : format === 'gift' ? parseGift(text) : parseCsv(text);
  const ok: ParseResult['questions'] = [];
  for (const q of r.questions) {
    const problem = validateDraft(q.draft);
    if (problem) {
      const raw = text.replace(/\r\n?/g, '\n').split('\n')[q.line - 1] ?? '';
      r.errors.push({ line_number: q.line, raw_line: raw, error_code: 'INVALID_QUESTION', message: problem, hint: 'Fix this question in the file and import again.' });
    } else ok.push(q);
  }
  r.errors.sort((a, b) => a.line_number - b.line_number);
  return { questions: ok, errors: r.errors };
}

export function detectFormat(filename: string, text: string): ImportFormat {
  if (/\.csv$/i.test(filename)) return 'csv';
  if (/\.gift$/i.test(filename) || /\{[^}]*[=~#][^}]*\}/.test(text)) return 'gift';
  return 'aiken';
}
