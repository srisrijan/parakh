// Phase 2 acceptance: teacher preview never reaches analytics; correcting a key regrades every attempt.
//   node --experimental-websocket e2e/preview-regrade.mjs
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
const env = Object.fromEntries(readFileSync(new URL('../.env.local', import.meta.url), 'utf8').split('\n').filter((l) => l.includes('=')).map((l) => l.split('=').map((s) => s.trim())));
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
await sb.auth.signInWithPassword({ email: 'teacher@parakh.test', password: 'Parakh@2026' });
const must = (r, w) => { if (r.error) throw new Error(`${w}: ${r.error.message}`); return r.data; };
const check = (ok, msg) => { console.log(`${ok ? '✓' : '✗'} ${msg}`); if (!ok) process.exitCode = 1; };

const test = must(await sb.from('tests').select('id').eq('title', 'Unit 2 — CPU Scheduling').single(), 'test');
const before = must(await sb.from('test_analytics').select('submissions, avg_percentage').eq('test_id', test.id).single(), 'analytics');

// Preview: answer everything correctly-ish and submit.
const a = must(await sb.rpc('start_attempt', { p_test_id: test.id, p_preview: true }), 'preview');
const paper = must(await sb.rpc('get_attempt_paper', { p_attempt_id: a.id }), 'paper');
let seq = 0;
for (const q of paper.questions) if (q.options.length) must(await sb.rpc('save_response', { p_attempt_id: a.id, p_test_question_id: q.test_question_id, p_selected_options: [q.options[0].id], p_client_seq: ++seq, p_packet_id: crypto.randomUUID() }), 'save');
const sub = must(await sb.rpc('submit_attempt', { p_attempt_id: a.id }), 'submit');
check(sub.is_preview && sub.status === 'submitted', `preview submitted (score ${sub.score})`);
const after = must(await sb.from('test_analytics').select('submissions, avg_percentage').eq('test_id', test.id).single(), 'analytics');
check(after.submissions === before.submissions && after.avg_percentage === before.avg_percentage, `analytics unchanged by preview (${before.submissions} → ${after.submissions} submissions)`);
const items = must(await sb.from('question_performance').select('graded_count').eq('test_id', test.id).eq('position', 1).single(), 'items');
check(items.graded_count === before.submissions, `item analysis excludes preview grades (${items.graded_count} graded)`);

// Regrade: make option A of Q1 wrong (key → B), check scores move, then restore the real key.
const tq = must(await sb.from('test_questions').select('id, question_id, question_options:questions(question_options(id, position), question_keys(correct_option_ids))').eq('test_id', test.id).eq('position', 1).single(), 'tq');
const opts = tq.question_options.question_options.sort((x, y) => x.position - y.position);
const original = tq.question_options.question_keys.correct_option_ids ?? tq.question_options.question_keys[0].correct_option_ids;
const r1 = must(await sb.rpc('correct_answer_key', { p_test_id: test.id, p_test_question_id: tq.id, p_key: { correct_option_ids: [opts[1].id] }, p_reason: 'e2e: deliberate wrong key' }), 'regrade 1');
check(r1.changed > 0, `regrade with a different key changed ${r1.changed} of ${r1.attempts} scores`);
const r2 = must(await sb.rpc('correct_answer_key', { p_test_id: test.id, p_test_question_id: tq.id, p_key: { correct_option_ids: original }, p_reason: 'e2e: restore key' }), 'regrade 2');
check(r2.changed === r1.changed, `restoring the key changed the same ${r2.changed} back`);
const restored = must(await sb.from('test_analytics').select('avg_percentage').eq('test_id', test.id).single(), 'analytics');
check(restored.avg_percentage === before.avg_percentage, `class average back to ${restored.avg_percentage}%`);
