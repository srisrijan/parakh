// Phase 2 timing acceptance, against the live RPCs:
//  - deadline = start + duration, computed by the server
//  - 25% accommodation → deadline 25% later, no client involvement
//  - a save 1 s after the deadline is accepted (grace 30 s); 60 s after → DEADLINE_PASSED
//  - an abandoned attempt is auto-submitted by the pg_cron sweeper
//   node --experimental-websocket e2e/timing.mjs
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';

const env = Object.fromEntries(readFileSync(new URL('../.env.local', import.meta.url), 'utf8').split('\n').filter((l) => l.includes('=')).map((l) => l.split('=').map((s) => s.trim())));
const mk = async (email) => {
  const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { error } = await sb.auth.signInWithPassword({ email, password: 'Parakh@2026' });
  if (error) throw error;
  return sb;
};
const must = (r, what) => { if (r.error) throw new Error(`${what}: ${r.error.message}`); return r.data; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (ok, msg) => { console.log(`${ok ? '✓' : '✗'} ${msg}`); if (!ok) process.exitCode = 1; };

const teacher = await mk('teacher@parakh.test');
const uid = (await teacher.auth.getUser()).data.user.id;
const me = must(await teacher.from('profiles').select('institution_id').eq('id', uid).single(), 'profile');
const section = must(await teacher.from('class_sections').select('id').eq('join_code', 'OS-A26').single(), 'section');
const id = crypto.randomUUID();
must(await teacher.from('tests').insert({ id, owner_id: uid, institution_id: me.institution_id, title: `Timing check ${new Date().toISOString().slice(11, 19)}`, duration_seconds: 60, submit_grace_sec: 30, max_attempts: 1, results_visibility: 'immediate' }), 'create test');
const qs = must(await teacher.from('questions').select('id').eq('owner_id', uid).eq('type', 'mcq_single').eq('source', 'manual').limit(3), 'questions');
must(await teacher.rpc('add_questions_to_test', { p_test_id: id, p_question_ids: qs.map((q) => q.id) }), 'add questions');
must(await teacher.from('test_audiences').insert({ test_id: id, section_id: section.id }), 'audience');
const s03 = must(await teacher.from('profiles').select('id').eq('roll_number', '22CS003').single(), 'student03');
must(await teacher.from('test_accommodations').insert({ test_id: id, student_id: s03.id, time_multiplier: 1.25, created_by: uid }), 'accommodation');
const pub = must(await teacher.rpc('publish_test', { p_test_id: id }), 'publish');
check(pub.published, `test published (${id})`);

const [s2, s3, s4] = await Promise.all(['student02', 'student03', 'student04'].map((s) => mk(`${s}@parakh.test`)));
const a2 = must(await s2.rpc('start_attempt', { p_test_id: id }), 'start s2');
const a3 = must(await s3.rpc('start_attempt', { p_test_id: id }), 'start s3');
const a4 = must(await s4.rpc('start_attempt', { p_test_id: id }), 'start s4');
const dur = (a) => (Date.parse(a.server_deadline_at) - Date.parse(a.server_started_at)) / 1000;
check(Math.abs(dur(a2) - 60) < 1, `deadline is start + 60 s (got ${dur(a2)} s)`);
check(Math.abs(dur(a3) - 75) < 1, `25% accommodation gives start + 75 s (got ${dur(a3)} s)`);

const paper = must(await s2.rpc('get_attempt_paper', { p_attempt_id: a2.id }), 'paper');
const save = (seq) => s2.rpc('save_response', { p_attempt_id: a2.id, p_test_question_id: paper.questions[0].test_question_id, p_selected_options: [paper.questions[0].options[0].id], p_client_seq: seq, p_packet_id: crypto.randomUUID() });
const at = (sec) => sleep(Math.max(0, Date.parse(a2.server_started_at) + sec * 1000 - Date.now()));

await at(61);
const late = await save(1);
check(!late.error, `save 1 s after the deadline accepted within grace${late.error ? ': ' + late.error.message : ''}`);
await at(120);
const tooLate = await save(2);
check(tooLate.error?.message === 'DEADLINE_PASSED', `save 60 s after the deadline → ${tooLate.error?.message ?? 'accepted (wrong)'}`);

console.log('student04 abandoned attempt', a4.id, '— waiting for the sweeper (deadline + 2 min, runs every minute)…');
for (let k = 0; k < 30; k++) {
  const row = must(await teacher.from('attempts').select('status, grading_status').eq('id', a4.id).single(), 'poll');
  if (row.status !== 'in_progress') { check(row.status === 'auto_submitted' && row.grading_status === 'auto_graded', `sweeper auto-submitted and graded it after ${Math.round((Date.now() - Date.parse(a4.server_deadline_at)) / 1000)} s past the deadline`); break; }
  if (k === 29) check(false, 'sweeper did not submit within the wait');
  await sleep(10_000);
}
