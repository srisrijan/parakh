# Parakhs — Supabase schema

52 tables, 11 views, 14 functions, RLS on everything. Apply the migrations in order.

```bash
supabase db push          # or: supabase migration up
```

If you'd rather paste into the SQL editor, run the files in numeric order — later files depend on enums, tables and helper functions defined in earlier ones.

---

## File map

| File | Contents |
|---|---|
| `0001_extensions_enums.sql` | pgvector, pgcrypto, pg_trgm; all enums; `touch_updated_at()` |
| `0002_identity_org.sql` | institutions, profiles, courses, sections, enrollments, RLS helper functions |
| `0003_content_rag.sql` | folder tree, materials, chunks + embeddings, ingestion jobs, generation provenance |
| `0004_question_bank.sql` | questions, options, **separate answer keys**, imports + per-line errors, coding problems, item stats |
| `0005_tests_scheduling.sql` | tests, sections, test_questions, windows/passwords, audiences, accommodations, proctoring profiles |
| `0006_attempts_grading.sql` | attempts, palette states, responses, append-only event log, grades, manual queue, regrades |
| `0007_live_sessions.sql` | live quiz sessions, participants, answers, leaderboard |
| `0008_proctoring.sql` | proctor events, heartbeats, warnings, integrity reports, invigilator monitor |
| `0009_offline_mesh.sql` | exam server nodes, devices, batch reconciliation, packet dedup log, link metrics, simulation runs |
| `0010_functions.sql` | `start_attempt`, `get_attempt_paper`, `save_response`, `grade_attempt`, `submit_attempt`, `ingest_mesh_packet`, `match_chunks` |
| `0011_rls.sql` | RLS enable + every policy |
| `0012_analytics_realtime.sql` | analytics views, realtime publication, storage buckets |

---

## Six decisions worth knowing before you build against this

### 1. Answer keys are a separate table

`question_options` has no `is_correct` column. Correctness lives in `question_keys`, which no student role can select from under any condition.

Postgres RLS is row-level, not column-level. If correctness sat on the options row, any student who could read the options could read the answers — and with Supabase the client talks to PostgREST directly, so "the frontend won't request that column" is not a control. Splitting the table makes the guarantee structural.

### 2. Students never read `questions` directly

There is no student policy on `questions`, `question_options`, or `test_questions`. Paper delivery goes through `get_attempt_paper(attempt_id)`, a `SECURITY DEFINER` function that assembles the paper, applies the attempt's frozen shuffle order, and returns only sample coding test cases. One code path to audit instead of a policy matrix to keep correct.

### 3. Timers are server-stamped and non-negotiable

`start_attempt()` computes `server_started_at` and `server_deadline_at` — applying accommodations, clamping to `closes_at`, and enforcing the late-entry cutoff. `save_response()` rejects writes past `server_deadline_at + submit_grace_sec`. The client counts down against values it received; it never supplies them.

`get_attempt_paper()` returns `server_now` alongside the deadline so the frontend can compute clock skew once and correct for it.

### 4. `responses` is a projection of `response_events`

Every answer write — HTTP, WebSocket, or mesh-delivered — lands in `response_events` keyed by a globally unique `packet_id`, and updates `responses` only if its `client_seq` is newer.

This gives you three things the mesh design doc asks for: duplicate delivery is a no-op (unique constraint on `packet_id`), out-of-order arrival is safe (`where excluded.client_seq > r.client_seq`), and missing-sequence recovery works off `attempt_sync_state.last_confirmed_seq`. It also means replaying a batch twice can't corrupt anything — which matters, because you will replay a batch twice at some point.

### 5. Mesh tables are a reconciliation log, not the live path

Nothing here is reachable during an offline exam. The hall-local Rust service owns its own store; after the exam it uploads a `mesh_sync_batch`, and the batch processor calls `ingest_mesh_packet()` per packet with the service role.

`mesh_packets` keeps rejected packets too, with a reason. An exam where reconciliation shows 12 rejected packets and 3 unreachable attempts is a result you can act on; one that silently drops them is not.

### 6. Preview attempts are first-class

`attempts.is_preview` is set by `start_attempt(..., p_preview => true)` for teachers. Every analytics view filters on `not is_preview`, and the partial index `attempts_test_idx` excludes them too. A teacher walking their own paper doesn't move the class average.

---

## Embedding dimension

`material_chunks.embedding` is `vector(1536)` — matches `text-embedding-3-small` and `voyage-3-lite`. pgvector cannot compare vectors of different dimensions, so if you switch models you must alter the column and rebuild the HNSW index. Decide this before you ingest anything real.

At scale, `halfvec(1536)` halves storage and index size with negligible recall loss. Worth switching to if the corpus passes a few hundred thousand chunks.

The FTS index on `material_chunks.content` is there so you can do hybrid retrieval (dense + keyword) rather than pure vector search. Pure vector search underperforms badly on queries containing exact identifiers — section numbers, formula names, code symbols — which is most of what a teacher types.

---

## Who writes what

| Actor | Access |
|---|---|
| `anon` | nothing |
| `authenticated` (student) | own profile, own attempts/responses/results, live quiz participation, proctor event inserts |
| `authenticated` (teacher) | full CRUD on owned content; read on attempts for owned tests |
| `service_role` | bypasses RLS — used by the FastAPI AI worker, the mesh batch importer, and the code judge |

`ingest_mesh_packet` and `grade_attempt` have `EXECUTE` revoked from `anon` and `authenticated`. They are service-role only.

---

## Not included, deliberately

- **Partitioning.** `proctor_events` and `response_events` grow fastest. Partition by month once you have real volume; doing it now is guesswork.
- **Soft deletes.** Tests and questions use `is_active` / `status` flags; everything else hard-deletes via cascade. Add an audit table if your project requires retention.
- **`pgvector` index tuning.** `m=16, ef_construction=64` are defaults. Tune `ef_search` at query time once you can measure recall on your own corpus.
- **Question versioning enforcement.** `questions.version` / `root_question_id` / `is_latest` are in place, but the "editing a question used in a published test forks a new version" rule is application logic, not a trigger. Decide where you want that to live.

---

## Two things to verify first

1. **`attempts_single_active`** — a partial unique index allowing one `in_progress` attempt per student per test. Confirm this matches your resume semantics; if you want a student to be able to hold two live attempts on different devices, drop it.
2. **`test_questions` unique on `(test_id, position)`** is `DEFERRABLE INITIALLY DEFERRED` so drag-to-reorder works in one transaction. Your reorder mutation must run inside a transaction or it will fail on the first swap.
