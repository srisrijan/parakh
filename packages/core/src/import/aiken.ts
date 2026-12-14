// Aiken: stem line(s), lettered options "A. text" or "A) text", then "ANSWER: X".
import { blocks, type ParseResult } from './types';

const OPT = /^\s*([A-Z])[.)]\s+(.*)$/;
const ANS = /^\s*ANSWER\s*:\s*(.*)$/i;

export function parseAiken(text: string): ParseResult {
  const res: ParseResult = { questions: [], errors: [] };
  for (const b of blocks(text)) {
    const stem: string[] = [];
    const opts: { letter: string; content: string }[] = [];
    let answer: string | null = null;
    let answerLine = b.start;
    let bad: { line: number; raw: string; code: string; msg: string; hint: string } | null = null;

    b.lines.forEach((raw, i) => {
      if (bad) return;
      const ln = b.start + i;
      const a = raw.match(ANS);
      const o = raw.match(OPT);
      if (a) {
        answer = (a[1] ?? '').trim().toUpperCase();
        answerLine = ln;
      } else if (o && answer === null) {
        const letter = o[1]!;
        const expected = String.fromCharCode(65 + opts.length);
        if (letter !== expected) {
          bad = { line: ln, raw, code: 'OPTION_OUT_OF_ORDER', msg: `Option ${letter} appears where ${expected} was expected.`, hint: `Re-letter the options A, B, C… in order.` };
          return;
        }
        opts.push({ letter, content: (o[2] ?? '').trim() });
      } else if (opts.length === 0 && answer === null) {
        stem.push(raw.trim());
      } else {
        bad = { line: ln, raw, code: 'UNEXPECTED_LINE', msg: 'This line is not an option or an ANSWER line.', hint: 'Options look like "A. text". Put a blank line between questions.' };
      }
    });

    const first = b.lines[0] ?? '';
    if (bad) {
      const e = bad as { line: number; raw: string; code: string; msg: string; hint: string };
      res.errors.push({ line_number: e.line, raw_line: e.raw, error_code: e.code, message: e.msg, hint: e.hint });
      continue;
    }
    if (!stem.length) {
      res.errors.push({ line_number: b.start, raw_line: first, error_code: 'MISSING_STEM', message: 'The question has no text before its options.', hint: 'Write the question on the line above option A.' });
      continue;
    }
    if (opts.length < 2) {
      res.errors.push({ line_number: b.start, raw_line: first, error_code: 'TOO_FEW_OPTIONS', message: `Found ${opts.length} option${opts.length === 1 ? '' : 's'}; Aiken needs at least two.`, hint: 'Add options as "A. text", "B. text" on their own lines.' });
      continue;
    }
    if (answer === null) {
      res.errors.push({ line_number: b.start + b.lines.length - 1, raw_line: b.lines[b.lines.length - 1] ?? '', error_code: 'MISSING_ANSWER', message: 'No ANSWER line.', hint: 'End the question with a line like "ANSWER: B".' });
      continue;
    }
    const idx = opts.findIndex((o) => o.letter === answer);
    if (idx < 0) {
      res.errors.push({ line_number: answerLine, raw_line: b.lines[answerLine - b.start] ?? '', error_code: 'ANSWER_NOT_AN_OPTION', message: `ANSWER: ${answer} doesn't match any option.`, hint: `Use one of ${opts.map((o) => o.letter).join(', ')}.` });
      continue;
    }
    res.questions.push({
      line: b.start,
      draft: { type: 'mcq_single', stem: stem.join('\n'), options: opts.map((o) => ({ content: o.content })), key: { correct: [idx] }, default_marks: 1 },
    });
  }
  return res;
}
