# Parakh — build progress

Living log of what is built, what is verified, and what is still open. Newest session first.
Scope of the current push: **Phase 0 → Phase 2** of `build-plan.md`.

---

## Status at a glance (2026-12-06)

| Phase | State | Notes |
|---|---|---|
| 0 — Foundation | ✅ Built and verified | Monorepo, auth (login / signup with role / reset), role routing, Graphite UI, seed |
| 1 — Teacher core | ✅ Built and verified | Folders, uploads, question bank + editor (7 types), Aiken/GIFT/CSV import, test builder, scheduling preview, audiences, accommodations, proctoring profiles, publish gate |
| 2 — Delivery | ✅ Built and verified | Student dashboard, pre-flight, runner (palette, autosave, offline queue, timer, proctoring), grading, manual marking, regrade, results, analytics, live monitor, CSV, sweeper |
| 3 — RAG | 🟡 Rebuilt, verified offline | New `apps/rag` (2026-12-17): local nomic embeddings, semantic chunking, OCR with handwriting rejection, hybrid retrieval, OpenRouter (Nemotron, free tier) with answer checks. Migration `0020_rag_rebuild.sql` applied to the live DB (2026-12-20). Needs a working `DATABASE_URL` in `apps/rag/.env` for the live test. Details: `apps/rag/README.md` |
| 4+ | ⬜ Not started | Live quiz, landing, entitlements, mesh |

**Try it:** `pnpm install && pnpm dev`, open http://localhost:3000
- Teacher: `teacher@parakh.test` / `Parakh@2026`
- Students: `student01…40@parakh.test` / `Parakh@2026`
- Teacher signup invite code: `PARAKH-DEMO` · class codes `OS-A26`, `DS-B26`

## Session 2026-12-06 — Phase 3 RAG pipeline (demo; service and docs removed 2026-12-17, still in git history)
- Separate Python service `apps/rag` (FastAPI, `127.0.0.1:5600`, runs on the laptop): `pnpm dev:rag`, or `pnpm dev:all` with the web app.
- Migration `0019_rag_pipeline.sql` applied live (embeddings → 768-d, hybrid search, DB job queue, hidden AI drafts).
- New screens: live processing status in Library, `/teacher/questions/generate`, `/teacher/questions/review`.
- Full log, verification and open items: **`docs/rag/PROGRESS.md`** · step-by-step: `docs/rag/STEPS.md` · fixes: `docs/rag/TROUBLESHOOTING.md` · decisions: `docs/adr/0001-rag-service.md`.

## Fix 2026-10-12 — auth pages: elements disappeared on hover
- **Symptom:** on `/login` and `/signup`, hovering a button or link made the heading, labels and inputs vanish (reported by Srijan; reproduced in Chrome, day and night).
- **Cause:** the decorative aside animated `stroke-dashoffset` on 72 SVG paths every frame, forcing continuous full repaints; with a `-z-10` blob in a column that had no stacking context, Chrome dropped raster tiles of the form on each hover repaint.
- **Fix:** paths are drawn once and the whole SVG drifts with a `transform` animation (compositor-only, no repaints); both columns are `isolate`d, the aside has `contain: paint`, and the blob uses `z-0` under `z-10` content. Applies to every page using `AuthShell` (login, signup, forgot/reset password).
- **Verified:** hovered every interactive element twice on login and signup in both themes — nothing disappears.

## Session 2026-10-12

### Starting point
- The earlier Vite/mock-API scaffold had been removed in commit `0ad1f61 new init`; this rebuild follows `build-plan.md` (Next.js App Router + Supabase) from scratch.
- Supabase project `dvlobhsgwsyuumndhpwo` already had migrations 0001–0015 applied, and **zero users/data**.
  - 0013 (signup hardening, teacher invites, `join_section`), 0014 (Phase 1 write RPCs: `save_question`, `publish_test`, reorder, import commit, column privileges on `tests`), 0015 (API-surface hardening) were live but **not in the repo**.

### Done
**Monorepo (0.1)**
- pnpm + Turborepo workspace: `apps/web`, `packages/core`, `packages/ui`.
- CI guard scripts in `scripts/` (run with `pnpm ci`):
  - `check-secrets` — fails on any `SERVICE_ROLE` under `apps/web`.
  - `check-core-globals` — fails on `window`/`document`/`localStorage`/`next/*`/`react` imports in `packages/core`.
  - `check-tokens` — fails on hard-coded hex/oklch/rgb outside `globals.css`, and on Inter / Space Grotesk / Instrument Serif.

**`packages/core` (platform-free domain)** — 25 Vitest tests, all passing
- `errors.ts` — central RPC-exception → copy map (§5.2), incl. the calm `DEADLINE_PASSED` kind.
- `palette.ts` — five palette states, derivation, summary.
- `timer.ts` — skew-corrected countdown, T−5/T−1 phases (tested with the OS clock 20 min fast).
- `schedule.ts` — plain-English scheduling preview (1.8), edge cases tested.
- `scoring.ts` — mirror of `grade_attempt` (negative marking, order-independent multi-select).
- `questions.ts` — draft shape for `save_question`, client validation mirroring the server, D-04 fork rule.
- `import/` — Aiken, GIFT (subset), CSV parsers with line-numbered errors + fix hints. Test: 100-question Aiken file with 5 deliberate errors → 95 imported, 5 reported.
- `sync.ts` — `AnswerSyncQueue`: persist-before-send, newest-write-per-question, backoff, calm stop on `DEADLINE_PASSED`. Tests: offline 20 answers → flush on reconnect; replay twice → no change.
- `proctoring.ts` — `ProctoringAdapter` interface (for the Phase 6 RN client), honest focus descriptions.
- `types/database.types.ts` generated from the live schema.

**Database**
- `supabase/migrations/` holds 0001–0012 (copied from `schema/`) and the new **0016_delivery.sql — applied to the live project**.
- 0016 fixes four holes found while building:
  - **H5** students could read their own `attempts.score` before results were released (bypassing `results_visibility`). Students now read attempts only via gated RPCs.
  - **H6** `save_response` never wrote `response_events`; it now takes `p_packet_id`, logs first, and is a no-op on duplicate delivery.
  - **H7** `question_performance` counted preview attempts (filter was on a LEFT JOIN).
  - **H8** re-running `grade_attempt` (regrade) wiped manual grades.
  - Also fixed: a teacher's second preview collided on `attempt_number`.
- New RPCs: `get_test_preflight`, `list_my_tests`, `get_attempt_result` (server-side results gate), refresh-safe `get_attempt_paper` (saved answers, palette, `max_seq`), `record_heartbeat`, `log_proctor_events` (warn + escalate, never auto-submit — D-09), `acknowledge_warning`, `grade_response_manual`, `grading_workspace`, `regrade_test`, `correct_answer_key`, `test_gradebook`, `test_monitor`, `issue_warning`, `question_discrimination`, `test_score_distribution`.
- **Auto-submit sweeper** runs in Postgres via `pg_cron` every minute (`private.sweep_expired_attempts`, 2-minute slack).
- `supabase/seed.sql` — **run against the live project**:
  - teacher `teacher@parakh.test`, students `student01…40@parakh.test`, all password `Parakh@2026`
  - teacher invite code `PARAKH-DEMO` (50 uses); class codes `OS-A26`, `DS-B26`
  - published test "Unit 2 — CPU Scheduling": 20 mixed questions, 25 marks, 30 min, 2 attempts, assigned to OS Section A.

**`packages/ui`** — Graphite primitives: Button, Input, Textarea, Select, Field, Checkbox, Switch, Card, Badge, EmptyState, Placeholder (no shimmer), PageHeader, Notice, Dialog/Sheet (native `<dialog>`), Tabs, Table, Toast.

**`apps/web` (Next.js 15)**
- `globals.css` exactly per §5.7 (day/night tokens, both night blocks, exam zero-motion selector), `font-display` utility with `SOFT 100`.
- Fonts: Fraunces / IBM Plex Sans / IBM Plex Mono via `next/font`; `next-themes` with `data-theme`, system default, no transition.
- Supabase clients: `lib/supabase/client.ts` (browser), `server.ts` (RSC), `middleware.ts` (session refresh). No admin client exists in the web app.
- `middleware.ts` refreshes the session and redirects signed-out users away from `/teacher`, `/student`, `/exam`.
- `getSessionProfile()` / `requireRole()` server guards; `/go` sends each role home.
- **Auth pages** (`/login`, `/signup`, `/forgot-password`, `/reset-password`, `/auth/callback`): split-screen layout adapted from the 21st.dev "Auth Page" template (efferd), redrawn on Graphite tokens. Signup collects the role; teacher signup requires an invite code, pre-checked with `check_teacher_invite` before the auth user is created.
- Teacher shell (sidebar + mobile drawer) and student shell (header), both with theme toggle and sign-out.

### Verified
- `/teacher` signed-out → 307 to `/login?next=/teacher`.
- Teacher login → `/teacher`; student01 opening `/teacher` → bounced to `/student` (server-side).
- Auth pages screenshotted at 1280 px (day + night) and 360 px.

### Decisions recorded
- **D-01** RPC-first, direct to Supabase (as recommended). **Amendment:** the Phase 2 service-role jobs (sweeper, manual grading, regrade) run in Postgres (`pg_cron` + `SECURITY DEFINER` with ownership checks) instead of NestJS. NestJS is first needed in Phase 3 (Redis queue + signed tokens for FastAPI).
- **D-02** Self-signup for students; teachers by invite code (enforced in the `handle_new_user` trigger, 0013).
- **D-04** fork-on-edit lives in `save_question` (0014); key *corrections* on a published paper edit in place and trigger a regrade (`correct_answer_key`, 0016).
- **D-07** keep `attempts_single_active`; `start_attempt` resumes the live attempt.
- **D-09** fullscreen exit / tab switches warn and escalate; never auto-submit.

### Deviations from the plan (flagged)
- 0016 was applied straight to the live project without a local `supabase db reset` first: the Supabase CLI isn't installed here and the database had no real data. Run `supabase db reset` locally before the next migration.
- 0013–0015 SQL still needs to be committed to `supabase/migrations/` (it can be read back from `supabase_migrations.schema_migrations`).

### Phase 1 — built
- **Library** (`/teacher/library`): folder tree (create / rename / nest / move by drag or “Move to…” / delete), cycle attempts rejected **inline on the drop target**; uploads go browser → signed URL → Storage at `materials/{uid}/{material_id}/{file}` with a real progress bar, 50 MB + type checks client-side, SHA-256 dedupe, honest “Uploaded · AI processing not yet enabled”.
- **Question bank** (`/teacher/questions`): search, filters (type, difficulty, Bloom, topic, source, folder), paging, bulk add-to-test / move / archive, drag questions onto folders.
- **Editor**: mcq_single, mcq_multi, true_false, fill_blank, numeric, short_answer, long_answer. Keys go to `question_keys` via `save_question`; editing a question on a published paper forks a new version (D-04) and says so. `match` and `coding` editors are not built yet (the server also rejects them for now).
- **Import** (`/teacher/questions/import`): auto-detected Aiken / GIFT / CSV, live parse preview, the per-line error table (line, offending text, problem, fix) as the centrepiece, recent imports.
- **Test builder** (`/teacher/tests/[id]`): Paper (sections, grouped questions, drag-to-reorder + keyboard up/down via the single-transaction `reorder_test_questions`, inline marks / negative marks), Settings (timing, navigation, shuffle, scoring, results visibility, password via `set_test_password`, proctoring profile; D-05 locking after publish) with the live **plain-English scheduling preview**, Who can take it (scope, sections, per-student accommodations, share link), Publish (server-side gate, unpublish while no attempts), Preview as student.
- **Classes**, **Proctoring profiles** (with honest “what a browser can’t see” copy), **Settings** (profile, theme; admins mint invite codes), **Overview** dashboard. Live quiz page is a Phase 4 placeholder.

### Phase 2 — built
- **Student**: dashboard (open / coming up / closed, resume, attempts used, gated scores), join class by code, results review (topic breakdown, answers, key/explanations only if the test allows).
- **Exam surface** (`/exam/*`, `data-surface="exam"`, own layout, no toasts, zero motion):
  - Pre-flight: facts, rules, readiness check (connection, storage, full screen, clock skew), password, one primary action “Start attempt N of M”.
  - Runner: skew-corrected server timer (mono, weight change + non-modal notice at T−5 / T−1, no red), five-state palette told apart by fill and shape with a legend, mark for review, clear answer, autosave (800 ms debounce for typing, immediate otherwise), honest save strip, IndexedDB offline queue with `client_seq` + `packet_id`, refresh-safe, auto-submit at T−0, calm full-screen `DEADLINE_PASSED`, offline-at-submit screen that retries on reconnect, heartbeats, presence/focus proctoring with escalating warnings (never auto-submits, D-09), full-screen prompt, unmistakable preview banner, phone layout with a one-handed bottom bar and palette bottom sheet.
- **Teacher results** (`/teacher/tests/[id]/results`): Summary (submitted, live, mean, median, range, time, score histogram with table view), Questions (facility, discrimination, plain-English flags, **Correct key → regrade**), Gradebook (+ CSV export, focus column), Marking (grade one question across the class), Live (Realtime subscription on `attempts` + `proctor_warnings`, message a student).

### Migrations added this session (all applied to the live project)
- `0016_delivery` — see above.
- `0017_enum_case_casts` — **H9**: `submit_attempt()` had never worked (`CASE` of string literals is `text`, not `attempt_status`). Found by the first end-to-end submit.
- `0018_discrimination_fix` — `ntile(100)` left the top group empty for classes under 100; now `percent_rank()`.

### Phase 2 acceptance checklist — results
| Check | Result | How |
|---|---|---|
| Start → answer → submit → graded result < 5 s server time | ✅ ~3 s click-to-result in the browser | Playwright |
| Hard refresh mid-exam: same order, answers, remaining time | ✅ | Playwright (timer 29:51 → 29:47, palette + answers restored) |
| OS clock 20 min fast → timer still correct | ✅ 29:57 shown | Playwright with `Date.now` shifted +20 min |
| 60 s offline: queue locally, flush on reconnect, nothing lost | ✅ even with a reload *while offline* | Playwright `setOffline`; 5/5 answers on the server |
| Replay the queue twice → no duplicates | ✅ 800 duplicate packets rejected | `e2e/load-40.mjs` + unit tests |
| Save 1 s after deadline accepted; 60 s after → `DEADLINE_PASSED`, calm screen | ✅ | `e2e/timing.mjs` + Playwright |
| Closed browser → sweeper auto-submits within 3 min | ✅ 173 s after deadline | `e2e/timing.mjs` |
| 25 % accommodation → deadline 25 % later | ✅ 60 s → 75 s | `e2e/timing.mjs` |
| Multi-select graded regardless of order | ✅ | unit test + `arrays_equal_unordered` |
| Negative marking matches hand computation | ✅ 1 − 4×0.25 = 0 in the browser; unit test 7/16 | |
| Teacher preview absent from analytics | ✅ | `e2e/preview-regrade.mjs` |
| 40 students concurrently, no errors | ✅ 40/40 (auth sign-ins staggered: Supabase rate-limits logins from one IP) | `e2e/load-40.mjs` |
| Usable one-handed at 360 px | ✅ screenshots day + night | |
| No motion inside `[data-surface="exam"]` | ✅ by the global selector; no Framer Motion anywhere | |
| Regrade after a key correction updates all grades | ✅ 32/42 scores moved, and back | `e2e/preview-regrade.mjs` |

### Phase 1 acceptance checklist — results
- ✅ Folders nested, moved, renamed; cycle rejected inline · ✅ upload lands at the policy path with status `queued` · ✅ keys land in `question_keys` · ✅ Aiken 100 with 5 errors → 95 imported, 5 listed with line numbers · ✅ 20 questions over 2 sections, 10 reorders, no constraint error · ✅ `total_marks` follows the paper · ✅ publish gate blocks with specific messages.
- ⬜ Not separately exercised: a 30 MB upload (tested 3 MB), the cross-user storage denial, and every one of the six gate states.

### How to re-run the checks
```bash
pnpm ci                                                   # guards + typecheck + unit tests + build
cd apps/web
node --experimental-websocket e2e/load-40.mjs             # 40 concurrent students (Node 20 needs the flag)
node --experimental-websocket e2e/timing.mjs              # deadline, grace, accommodation, sweeper (~4 min)
node --experimental-websocket e2e/preview-regrade.mjs     # preview exclusion + key correction
```
Each run adds attempts to the live demo test; `load-40` uses up students' attempts (max 2 each).

### Known gaps / next
- **Commit `0013`–`0015` SQL to `supabase/migrations/`** (live only; readable from `supabase_migrations.schema_migrations`). Until then `supabase db reset` from the repo won't reproduce production.
- Install the Supabase CLI and run `supabase db reset` locally before the next migration (0016–0018 went straight to the live project).
- Turn on **Leaked password protection** in Supabase Auth (security advisor warning).
- `match` / `coding` question editors; ESLint `no-restricted-globals` (a grep guard exists instead); dev-only RLS debug panel; Lighthouse ≥ 95 on `/login` not measured; the e2e scripts are not yet a `@playwright/test` suite in CI.
- Material processing stays `queued` until the Phase 3 worker exists (by design).
