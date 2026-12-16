/**
 * Locate the model's source_quote inside a passage so the review queue can
 * highlight it. Matching ignores case, curly-vs-straight quotes and runs of
 * whitespace (PDF text is full of line breaks). If the whole quote is not
 * there, the longest leading run of ≥ 6 words is used, flagged as partial.
 */
export type Highlight = { before: string; match: string; after: string; partial: boolean };

const fold = (s: string) => s.toLowerCase().replace(/[‘’`]/g, "'").replace(/[“”]/g, '"').replace(/[‐-―]/g, '-');

export function findQuote(content: string, quote: string | null | undefined): Highlight | null {
  if (!quote) return null;
  const map: number[] = [];
  let norm = '';
  let space = false;
  for (let i = 0; i < content.length; i++) {
    const ch = content[i]!;
    if (/\s/.test(ch)) {
      if (!space && norm) { norm += ' '; map.push(i); }
      space = true;
      continue;
    }
    space = false;
    const f = fold(ch);
    norm += f;
    for (let k = 0; k < f.length; k++) map.push(i);
  }
  const q = fold(quote).replace(/\s+/g, ' ').trim().replace(/^[\s"'.…]+|[\s"'.…]+$/g, '');
  if (q.length < 8) return null;

  let at = norm.indexOf(q);
  let len = q.length;
  let partial = false;
  if (at < 0) {
    const words = q.split(' ');
    for (let k = words.length - 1; k >= 6; k--) {
      const sub = words.slice(0, k).join(' ');
      at = norm.indexOf(sub);
      if (at >= 0) { len = sub.length; partial = true; break; }
    }
  }
  if (at < 0) return null;
  const start = map[at]!;
  const end = map[at + len - 1]! + 1;
  return { before: content.slice(0, start), match: content.slice(start, end), after: content.slice(end), partial };
}
