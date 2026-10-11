// CSV: header row required. Columns (case-insensitive):
//   type, stem, option_a … option_f, correct, marks, negative, difficulty, topic, explanation
// correct: letters for choice questions ("B" or "A;C"), the value for numeric
// ("9.81" or "9.81±0.01" / "9.81:0.01"), accepted answers for text ("cat|kitten").
import type { QuestionType } from '../answers';
import type { Difficulty, QuestionDraft } from '../questions';
import type { ParseResult } from './types';

export function parseCsvRows(text: string): { line: number; cells: string[] }[] {
  const rows: { line: number; cells: string[] }[] = [];
  let cells: string[] = [];
  let cell = '';
  let q = false;
  let line = 1;
  let rowStart = 1;
  const src = text.replace(/\r\n?/g, '\n');
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (q) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else { if (c === '\n') line++; cell += c; }
    } else if (c === '"') q = true;
    else if (c === ',') { cells.push(cell); cell = ''; }
    else if (c === '\n') {
      cells.push(cell);
      if (cells.some((x) => x.trim() !== '')) rows.push({ line: rowStart, cells });
      cells = []; cell = ''; line++; rowStart = line;
    } else cell += c;
  }
  cells.push(cell);
  if (cells.some((x) => x.trim() !== '')) rows.push({ line: rowStart, cells });
  return rows;
}

const TYPE_ALIASES: Record<string, QuestionType> = {
  mcq: 'mcq_single', mcq_single: 'mcq_single', single: 'mcq_single',
  mcq_multi: 'mcq_multi', multi: 'mcq_multi', multiple: 'mcq_multi',
  true_false: 'true_false', tf: 'true_false', truefalse: 'true_false',
  fill_blank: 'fill_blank', blank: 'fill_blank', fill: 'fill_blank',
  numeric: 'numeric', number: 'numeric',
  short_answer: 'short_answer', short: 'short_answer',
  long_answer: 'long_answer', essay: 'long_answer', long: 'long_answer',
};

export function parseCsv(text: string): ParseResult {
  const res: ParseResult = { questions: [], errors: [] };
  const rows = parseCsvRows(text);
  const head = rows.shift();
  if (!head) return res;
  const cols = head.cells.map((c) => c.trim().toLowerCase());
  const col = (name: string) => cols.indexOf(name);
  if (col('stem') < 0 || col('correct') < 0) {
    res.errors.push({ line_number: head.line, raw_line: head.cells.join(','), error_code: 'BAD_HEADER', message: 'The header row needs at least "stem" and "correct" columns.', hint: 'First row: type,stem,option_a,option_b,option_c,option_d,correct,marks' });
    return res;
  }
  const optCols = ['a', 'b', 'c', 'd', 'e', 'f'].map((l) => col(`option_${l}`)).filter((i) => i >= 0);

  for (const r of rows) {
    const get = (i: number) => (i >= 0 ? (r.cells[i] ?? '').trim() : '');
    const raw = r.cells.join(',');
    const err = (code: string, message: string, hint: string) => res.errors.push({ line_number: r.line, raw_line: raw, error_code: code, message, hint });
    const options = optCols.map(get).filter(Boolean);
    const typeRaw = get(col('type')).toLowerCase();
    const type: QuestionType | undefined = typeRaw ? TYPE_ALIASES[typeRaw] : options.length ? 'mcq_single' : 'short_answer';
    if (!type) { err('UNKNOWN_TYPE', `"${typeRaw}" is not a question type.`, 'Use mcq_single, mcq_multi, true_false, fill_blank, numeric, short_answer or long_answer.'); continue; }
    const stem = get(col('stem'));
    if (!stem) { err('MISSING_STEM', 'The stem column is empty.', 'Put the question text in the "stem" column.'); continue; }
    const correct = get(col('correct'));
    const marksRaw = get(col('marks'));
    const marks = marksRaw ? Number(marksRaw) : 1;
    if (Number.isNaN(marks) || marks < 0) { err('BAD_MARKS', `"${marksRaw}" is not a valid mark.`, 'Marks must be a number like 1 or 2.5.'); continue; }
    const negRaw = get(col('negative'));
    const diff = get(col('difficulty')).toLowerCase();
    const base = {
      stem, default_marks: marks, default_negative: negRaw ? Number(negRaw) || 0 : 0,
      difficulty: (['easy', 'medium', 'hard'].includes(diff) ? diff : undefined) as Difficulty | undefined,
      topic: get(col('topic')) || null, explanation: get(col('explanation')) || null,
    };

    let draft: QuestionDraft;
    if (type === 'true_false') {
      const t = /^(t|true|a)$/i.test(correct);
      const f = /^(f|false|b)$/i.test(correct);
      if (!t && !f) { err('BAD_CORRECT', `"${correct}" should be True or False.`, 'Write True or False in the "correct" column.'); continue; }
      draft = { ...base, type, options: [{ content: 'True' }, { content: 'False' }], key: { correct: [t ? 0 : 1] } };
    } else if (type === 'mcq_single' || type === 'mcq_multi') {
      if (options.length < 2) { err('TOO_FEW_OPTIONS', `Found ${options.length} option${options.length === 1 ? '' : 's'}; need at least two.`, 'Fill option_a and option_b at minimum.'); continue; }
      const letters = correct.toUpperCase().split(/[;|\s]+/).filter(Boolean);
      const idx = letters.map((l) => l.charCodeAt(0) - 65);
      if (!letters.length || idx.some((i, n) => letters[n]!.length !== 1 || i < 0 || i >= options.length)) {
        err('BAD_CORRECT', `"${correct}" doesn't point at an option.`, `Use letters ${options.map((_, i) => String.fromCharCode(65 + i)).join(', ')}; separate several with ";".`); continue;
      }
      draft = { ...base, type: idx.length > 1 ? 'mcq_multi' : type, options: options.map((content) => ({ content })), key: { correct: idx } };
    } else if (type === 'numeric') {
      const m = correct.match(/^(-?[\d.]+)\s*(?:[±:]\s*([\d.]+))?$/);
      if (!m) { err('BAD_NUMERIC', `"${correct}" is not a number.`, 'Write the value, optionally with a tolerance: 9.81:0.01'); continue; }
      draft = { ...base, type, key: { numeric_value: Number(m[1]), numeric_tolerance: m[2] ? Number(m[2]) : 0 } };
    } else if (type === 'long_answer') {
      draft = { ...base, type, key: {} };
    } else {
      const accepted = correct.split('|').map((s) => s.trim()).filter(Boolean);
      if (!accepted.length) { err('BAD_CORRECT', 'No accepted answer given.', 'Separate several accepted answers with "|".'); continue; }
      draft = { ...base, type, key: { accepted_answers: accepted } };
    }
    res.questions.push({ line: r.line, draft });
  }
  return res;
}
