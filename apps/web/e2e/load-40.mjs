// Phase 2 acceptance: 40 seeded students sit the same test concurrently.
// Every answer is sent twice (same packet_id) to prove replay is a no-op.
//   node e2e/load-40.mjs [testTitle]
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';

const env = Object.fromEntries(readFileSync(new URL('../.env.local', import.meta.url), 'utf8').split('\n').filter((l) => l.includes('=')).map((l) => l.split('=').map((s) => s.trim())));
const URL_ = env.NEXT_PUBLIC_SUPABASE_URL, KEY = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const TITLE = process.argv[2] ?? 'Unit 2 — CPU Scheduling';
const N = Number(process.env.N ?? 40);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Sign-ins are sequential: Supabase Auth rate-limits bursts of logins from one IP.
// That limit is about the harness (40 logins from one machine), not the exam path.
async function signIn(i) {
  const sb = createClient(URL_, KEY, { auth: { persistSession: false } });
  const email = `student${String(i).padStart(2, '0')}@parakh.test`;
  for (let k = 0; ; k++) {
    const { error } = await sb.auth.signInWithPassword({ email, password: 'Parakh@2026' });
    if (!error) return { sb, email, i };
    if (k > 8 || !/rate limit/i.test(error.message)) throw new Error(`${email}: ${error.message}`);
    await sleep(5000 * (k + 1));
  }
}

async function student({ sb, email, i }) {
  const tests = (await sb.rpc('list_my_tests')).data ?? [];
  const t = tests.find((x) => x.title === TITLE);
  if (!t) throw new Error(`${email}: test not visible`);
  const t0 = Date.now();
  const a = await sb.rpc('start_attempt', { p_test_id: t.test_id });
  if (a.error) throw new Error(`${email}: start ${a.error.message}`);
  const paper = (await sb.rpc('get_attempt_paper', { p_attempt_id: a.data.id })).data;
  let seq = paper.max_seq;
  // Stronger students (higher i) pick the right-looking option more often: gives the item analysis something to say.
  for (const q of paper.questions) {
    const packet = crypto.randomUUID();
    const args = { p_attempt_id: a.data.id, p_test_question_id: q.test_question_id, p_client_seq: ++seq, p_packet_id: packet, p_palette_state: 'answered' };
    if (q.options.length) {
      const k = Math.random() < i / 45 ? 0 : Math.floor(Math.random() * q.options.length);
      args.p_selected_options = [q.options[k % q.options.length].id];
    } else if (q.type === 'numeric') args.p_numeric_answer = Math.random() < i / 45 ? 17 : 3;
    else args.p_answer_text = Math.random() < i / 45 ? 'context' : 'response';
    for (let rep = 0; rep < 2; rep++) {
      const r = await sb.rpc('save_response', args);
      if (r.error) throw new Error(`${email}: save ${r.error.message}`);
    }
  }
  const s = await sb.rpc('submit_attempt', { p_attempt_id: a.data.id });
  if (s.error) throw new Error(`${email}: submit ${s.error.message}`);
  // Double submit must be a no-op.
  const s2 = await sb.rpc('submit_attempt', { p_attempt_id: a.data.id });
  if (s2.error || s2.data.score !== s.data.score) throw new Error(`${email}: resubmit changed the result`);
  return { email, ms: Date.now() - t0, score: s.data.score, attempt: a.data.id };
}

const only = process.env.ONLY ? process.env.ONLY.split(',').map(Number) : Array.from({ length: N }, (_, k) => k + 1);
const sessions = [];
for (const i of only) { sessions.push(await signIn(i)); await sleep(400); }
console.log(`${sessions.length} signed in; starting the exam for all of them at once`);
const started = Date.now();
const results = await Promise.allSettled(sessions.map(student));
const ok = results.filter((r) => r.status === 'fulfilled').map((r) => r.value);
const bad = results.filter((r) => r.status === 'rejected').map((r) => String(r.reason));
console.log(`${ok.length}/${only.length} students submitted in ${((Date.now() - started) / 1000).toFixed(1)} s wall time`);
if (ok.length) console.log(`per-student: median ${ok.map((r) => r.ms).sort((a, b) => a - b)[ok.length >> 1]} ms, max ${Math.max(...ok.map((r) => r.ms))} ms`);
if (bad.length) { console.log('failures:\n' + bad.join('\n')); process.exit(1); }
