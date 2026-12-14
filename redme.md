# Parakh
 
**परख** — *to assess, to appraise.*
 
An educator-first assessment platform. Teachers upload their own course material, generate questions grounded in it, deliver real exams with server-authoritative timing and proctoring, and run those exams even in halls with no internet.
 
> **Status: in active development.** The database schema is complete and applied; the application is being built phase by phase. See [Current state](#current-state) for what actually works today. Nothing here claims to be finished.
 
---
 
## The problem
 
A lecturer sets four assessments a semester. Each one means re-reading the unit, writing twenty questions by hand, formatting a paper, printing it, invigilating, and then marking sixty scripts. The part that requires their expertise — deciding what to test and judging what students understood — is a fraction of the time. The rest is clerical.
 
Existing tools help with some of that and create new problems. Generic AI question generators produce plausible questions about the topic rather than questions about *the material actually taught*, so every one has to be checked from scratch. Online exam platforms assume reliable campus Wi-Fi, which many institutions don't have.
 
Parakh targets exactly those two gaps.
 
---
 
## Three pillars
 
### 1. Grounded question generation
 
A teacher uploads a PDF, DOCX or PPTX. It's extracted, chunked with heading and page structure preserved, embedded, and stored as searchable vectors. When they ask for questions, retrieval pulls the relevant passages and the model generates from those.
 
Every generated question carries the chunk it came from and the page number it appeared on. The review screen shows the question next to its source, so a teacher can verify in seconds rather than re-reading the unit. Retrieval is hybrid — dense vectors plus keyword search — because pure vector search fails badly on exactly what teachers type: section numbers, algorithm names, formula names.
 
Nothing enters the question bank without a teacher accepting it.
 
### 2. Exam delivery that behaves like a real exam
 
- **Server-authoritative timing.** The deadline is computed and stamped server-side, adjusted for any accommodations, and clamped to the test's close time. A student with a wrong system clock gets neither extra time nor less.
- **Frozen randomisation.** Question and option order is fixed when the attempt starts. Refresh, network drop or device change — same paper.
- **Moodle-style question palette** with mark-for-review, and configurable navigation, shuffling and pagination.
- **Answers saved continuously**, never only at submission. Lose the network mid-exam and answers queue locally, then flush on reconnect.
- **Proctoring signals** — fullscreen, tab focus, visibility, copy/paste, heartbeat gaps — recorded honestly as *presence and focus* evidence. A browser cannot see a second monitor or a phone under the desk, and the product says so rather than pretending otherwise.
- **Automatic grading** for objective types, with a manual queue and a regrade path for when a teacher discovers a wrong answer key after publishing results.
### 3. Offline exams over a Bluetooth mesh
 
For halls with no usable internet. Each student device is simultaneously an exam client, a BLE relay and a temporary packet store, forming a self-organising mesh that routes answers toward a hall-local exam server hop by hop.
 
Routing is a distance-vector protocol that costs links by signal quality, packet loss, latency and ACK success rate rather than hop count alone — the shortest path through a weak link is worse than a longer path through strong ones.
 
The design commitment that matters: **the mesh only carries results; the exam runs locally regardless.** If every radio in the room fails, answers are still on every device. Reconciliation afterwards is idempotent by construction, and produces an audit of every packet — accepted, duplicate, superseded, or rejected with a reason. An exam that reports twelve rejected packets is a result a teacher can act on; one that silently drops them is not.
 
Also included: live classroom quizzes with room codes and a real-time leaderboard, folder-organised test libraries, bulk import from Aiken/GIFT/CSV, and per-question analytics that tell a teacher which of *their* questions was badly written.
 
---
 
## Security decisions worth knowing
 
The schema is built so that the important guarantees are structural rather than dependent on application code behaving correctly.
 
**Answer keys live in a separate table.** `question_options` has no `is_correct` column. Correctness is in `question_keys`, which no student role can read under any condition. Postgres row-level security is row-level, not column-level — and because clients talk to PostgREST directly, "the frontend won't request that column" is not a control. Splitting the table makes the guarantee hold regardless of what any client sends.
 
**Students never read the questions table.** There is no student policy on `questions`, `question_options` or `test_questions`. Paper delivery goes through a single `SECURITY DEFINER` function that assembles the paper, applies the attempt's frozen order, and returns only sample test cases for coding problems. One code path to audit instead of a policy matrix to keep correct.
 
**Every answer write is idempotent.** Writes land in an append-only event log keyed by a globally unique packet ID, and update the current-answer projection only when the sequence number is newer. Duplicate delivery is a no-op. Out-of-order arrival is safe. Replaying a batch twice cannot corrupt anything — which matters, because at some point a batch will be replayed twice.
 
**Teacher preview attempts are first-class.** A teacher walking their own paper gets the full experience, and is excluded from every analytics view and index. Previewing doesn't move the class average.
 
---
 
## Tech stack
 
| Layer | Choice |
|---|---|
| Web app | Next.js (App Router), React, TypeScript, Tailwind |
| Data, auth, storage, realtime | Supabase — PostgreSQL 15, RLS, pgvector, Realtime |
| Service-role orchestration | NestJS |
| RAG pipeline | FastAPI, Python 3.12 |
| Queue | Redis Streams |
| Mesh routing core | Rust, shared across platforms |
| Mobile exam client | React Native *(planned)* |
| Monorepo | Turborepo, pnpm |
 
**52 tables, 14 functions, 11 analytics views, RLS on everything.**
 
The web app talks to Supabase directly for most operations, with row-level security and `SECURITY DEFINER` RPCs as the API layer. NestJS handles only what genuinely needs the service role — grading, queue dispatch, mesh batch import, and scheduled jobs.
 
Business logic lives in a platform-agnostic `packages/core` with zero browser or React Native globals, so the exam runner's scoring, palette and timer logic is shared rather than reimplemented per platform.
 
---
 
## Current state
 
| Phase | Scope | Status |
|---|---|---|
| Schema | 12 migrations, 52 tables, RLS, RPCs | ✅ Applied |
| Design system | Graphite day/night tokens, Fraunces · IBM Plex, exam-surface rules | ✅ Locked (spec only, not yet in code) |
| 0 — Foundation | Monorepo, auth, role routing, UI primitives | 🔨 In progress |
| 1 — Teacher core | Folders, materials, question bank, test builder | ⬜ Not started |
| 2 — Delivery | Attempts, runner, proctoring, grading, analytics | ⬜ Not started |
| 3 — RAG | Ingestion, retrieval, generation, review queue | ⬜ Not started |
| 4 — Live quiz | Sessions, realtime, leaderboard | ⬜ Not started |
| 5 — Landing | Public marketing page | ⬜ Not started |
| 5.5 — Entitlements | Plans, quotas, bring-your-own API key | ⬜ Not started |
| 6 — BLE mesh | Rust routing core, mobile client, reconciliation | ⬜ Research track |
 
Delivery is deliberately sequenced *before* the AI pipeline. Shipping generation first would produce an impressive demo of something that can't run an exam.
 
Full phase breakdown, acceptance criteria and open decisions: [`docs/PARAKH_BUILD_PLAN.md`](docs/PARAKH_BUILD_PLAN.md).
 
---
 
## Getting started
 
> Setup is not yet stable. These instructions will firm up as Phase 0 completes.
 
**Prerequisites:** Node 20+, pnpm, Python 3.12, Docker, the Supabase CLI.
 
```bash
git clone https://github.com/<your-org>/parakh.git
cd parakh
pnpm install
 
# Start local Postgres, Storage, Auth and Realtime
supabase start
 
# Apply the schema from zero, then load demo data
supabase db reset
 
# Generate TypeScript types from the live schema
pnpm db:types
 
# Run the web app
pnpm dev
```
 
The seed script creates one institution, two courses, a teacher and forty enrolled students (`student01@parakh.test` and up) so you have something to test delivery against without hand-creating accounts.
 
### Environment
 
```bash
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
 
# Server-side services only. Never expose these to the browser.
SUPABASE_SERVICE_ROLE_KEY=
REDIS_URL=
LLM_API_KEY=
INTER_SERVICE_SIGNING_KEY=
```
 
The service-role key bypasses every row-level security policy. In a `NEXT_PUBLIC_` variable it would compromise every exam on the platform. CI fails the build if it appears anywhere under `apps/web`.
 
---
 
## Repository layout
 
```
parakh/
├── apps/
│   ├── web/          Next.js — teacher console + exam runner
│   ├── core/         NestJS — service-role orchestration
│   ├── rag/          FastAPI — ingestion, retrieval, generation
│   └── mobile/       React Native — offline exam client (planned)
├── packages/
│   ├── core/         Platform-agnostic domain logic. No browser globals.
│   ├── ui/           Design-system primitives
│   └── config/       Shared lint, tsconfig, Tailwind preset
├── supabase/
│   ├── migrations/   Numbered, applied in order
│   └── seed.sql
└── docs/
```
 
---
 
## Contributing
 
The schema is the contract. **No schema change happens outside a numbered migration file**, and every migration runs clean against a freshly reset local database before it goes anywhere else.
 
1. Fork and branch: `git checkout -b feature/your-feature`
2. `supabase db reset` and confirm the suite passes
3. Open a PR describing what changed and why
For anything architectural, open an issue first — several decisions are recorded in `docs/adr/` with their reasoning, and it's worth reading the relevant one before proposing a change to it.
 
---
 
## License
 
MIT. See [`LICENSE`](LICENSE).
 
---
 
*Parakh — grounded assessment, anywhere.*
