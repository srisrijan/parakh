// GIFT (subset): ::title:: stem { =right ~wrong }, {T}/{F}, {#value:tolerance},
// { =a =b } short answer, {} essay. "//" comments are ignored.
import type { QuestionDraft } from '../questions';
import { blocks, type ParseResult } from './types';

function unescape(s: string) {
  return s.replace(/\\([~=#{}:])/g, '$1').trim();
}

/** Split an answer body on unescaped ~ / = markers. */
function tokens(body: string): { mark: '=' | '~'; text: string }[] {
  const out: { mark: '=' | '~'; text: string }[] = [];
  let cur: { mark: '=' | '~'; text: string } | null = null;
  for (let i = 0; i < body.length; i++) {
    const c = body[i]!;
    if (c === '\\' && i + 1 < body.length) {
      if (cur) cur.text += c + body[i + 1];
      i++;
    } else if (c === '=' || c === '~') {
      if (cur) out.push(cur);
      cur = { mark: c, text: '' };
    } else if (cur) {
      cur.text += c;
    }
  }
  if (cur) out.push(cur);
  return out.map((t) => ({ mark: t.mark, text: unescape(t.text.replace(/#.*$/s, '')) })); // drop per-answer feedback
}

export function parseGift(text: string): ParseResult {
  const res: ParseResult = { questions: [], errors: [] };
  for (const b of blocks(text)) {
    const kept = b.lines.filter((l) => !l.trim().startsWith('//'));
    if (!kept.length) continue;
    const raw = kept.join('\n');
    const first = kept[0]!;
    const err = (code: string, message: string, hint: string) =>
      res.errors.push({ line_number: b.start, raw_line: first, error_code: code, message, hint });

    const open = raw.search(/(?<!\\)\{/);
    const close = raw.search(/(?<!\\)\}(?![\s\S]*(?<!\\)\})/);
    if (open < 0 || close < open) {
      err('MISSING_ANSWER_BLOCK', 'No { … } answer block found.', 'Put the answers in braces, e.g. "Capital of France? { =Paris ~Lyon }".');
      continue;
    }
    let stem = (raw.slice(0, open) + ' ' + raw.slice(close + 1)).replace(/^::.*?::/s, '').replace(/\s+/g, ' ');
    stem = unescape(stem.replace(/^\[\w+\]/, ''));
    const body = raw.slice(open + 1, close).trim();
    if (!stem) { err('MISSING_STEM', 'The question has no text.', 'Write the question before the { … } block.'); continue; }

    let draft: QuestionDraft | null = null;
    if (/^(T|TRUE|F|FALSE)$/i.test(body)) {
      const t = /^T/i.test(body);
      draft = { type: 'true_false', stem, options: [{ content: 'True' }, { content: 'False' }], key: { correct: [t ? 0 : 1] } };
    } else if (body.startsWith('#')) {
      const m = body.slice(1).trim().match(/^(-?[\d.]+)(?::([\d.]+))?$/);
      if (!m) { err('BAD_NUMERIC', `"${body}" is not a number.`, 'Numeric answers look like {#3.14} or {#3.14:0.01}.'); continue; }
      draft = { type: 'numeric', stem, key: { numeric_value: Number(m[1]), numeric_tolerance: m[2] ? Number(m[2]) : 0 } };
    } else if (body === '') {
      draft = { type: 'long_answer', stem, key: {} };
    } else {
      const toks = tokens(body);
      if (!toks.length) { err('BAD_ANSWER_BLOCK', 'The answer block has no = or ~ answers.', 'Mark the right answer with = and wrong ones with ~.'); continue; }
      const right = toks.filter((t) => t.mark === '=');
      if (toks.every((t) => t.mark === '=')) {
        draft = { type: 'short_answer', stem, key: { accepted_answers: right.map((t) => t.text) } };
      } else if (right.length === 0) {
        err('NO_CORRECT_ANSWER', 'None of the answers is marked correct.', 'Start the correct answer with = instead of ~.');
        continue;
      } else {
        draft = {
          type: right.length > 1 ? 'mcq_multi' : 'mcq_single',
          stem,
          options: toks.map((t) => ({ content: t.text })),
          key: { correct: toks.map((t, i) => (t.mark === '=' ? i : -1)).filter((i) => i >= 0) },
        };
      }
    }
    res.questions.push({ line: b.start, draft: { default_marks: 1, ...draft } });
  }
  return res;
}
