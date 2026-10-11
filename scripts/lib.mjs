import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';

const SKIP = new Set(['node_modules', '.next', 'dist', '.turbo', 'coverage']);

export function walk(dir, exts) {
  const out = [];
  let entries;
  try { entries = readdirSync(dir); } catch { return out; }
  for (const name of entries) {
    if (SKIP.has(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p, exts));
    else if (!exts || exts.includes(extname(p))) out.push(p);
  }
  return out;
}

export function scan(files, patterns, { allow = () => false } = {}) {
  const hits = [];
  for (const f of files) {
    if (allow(f)) continue;
    readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) return; // comments don't ship
      for (const re of patterns) if (re.test(line)) hits.push(`${f}:${i + 1}: ${line.trim()}`);
    });
  }
  return hits;
}

export function report(name, hits) {
  if (hits.length) {
    console.error(`✗ ${name}\n` + hits.map((h) => '  ' + h).join('\n'));
    process.exit(1);
  }
  console.log(`✓ ${name}`);
}
