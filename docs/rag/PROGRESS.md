# RAG pipeline: progress log

Phase 3 of `build-plan.md`. Newest entry first. How it works: [STEPS.md](STEPS.md) · when it breaks: [TROUBLESHOOTING.md](TROUBLESHOOTING.md) · why it's built this way: [ADR 0001](../adr/0001-rag-service.md).

## Status at a glance (2026-12-06)

| Build-plan item | State | Notes |
|---|---|---|
| 3.1 Topology | ✅ | DB queue (`ingestion_jobs`) instead of Redis; FastAPI service on the laptop, port 5600 |
| 3.2.1 FastAPI scaffold | ✅ | `/health`, `/generate` (NDJSON stream), `/retrieve`, `/ingest/wake`; request-id logging with redaction. `/explain`, `/feedback` not built |
| 3.2.2 Inter-service auth | ✅ (changed) | Teacher's Supabase JWT verified via JWKS and forwarded, so RLS applies. No NestJS (ADR 0001) |
| 3.2.3 Extraction | ✅ | PDF (pages, headings, TOC, boilerplate removal, scanned detection), DOCX, PPTX, TXT/MD |
| 3.2.4 Chunking | ✅ | Structure-aware, ~800 tokens, 15 % overlap within a section, page range and heading breadcrumb on every chunk |
| 3.2.5 Embedding | ✅ | `nomic-embed-text-v1.5`, 768-d, local CPU (D-10 locked). Column migrated 1536 → 768 |
| 3.2.6 Hybrid retrieval | ✅ | `match_chunks_hybrid` (dense + FTS, RRF k=60) |
| 3.2.7 Generation | ✅ | 3 modes, 6 question types, Pydantic structured output, batches ≤ 5, every run in `generation_runs` |
| 3.2.8 Grounding | ✅ | Quote containment ≥ 0.80 **and** cosine ≥ 0.65; failures kept as `needs_review` |
| 3.2.9 Review queue | ✅ | Side by side with the page number; accept / edit / regenerate / reject, bulk, keyboard, undo |
| 3.2.10 Explanations & feedback | ⬜ | Not started |
| 3.2.11 Bring-your-own key | ⬜ | Not started (needs D-14: Vault vs pgcrypto) |
| D-11 LLM provider | ⏳ Open | Anthropic, OpenAI-compatible and fake providers all built; `LLM_PROVIDER=none` until you pick |
| D-13 Per-teacher quota | ⬜ | Not built. Only the 30-questions-per-request cap exists |

## Session 2026-12-06: first build

### What you need to do before it works end to end
1. **Add the secret key** to `apps/rag/.env` → `SUPABASE_SECRET_KEY=sb_secret_…` (Supabase dashboard → Project Settings → API Keys). The URL and the public key are already filled in; `.env` is git-ignored.
2. **Pick a generator** (D-11): set `LLM_PROVIDER` in the same file (`anthropic`, `openai`, or `fake` for a free offline test). See TROUBLESHOOTING → "No AI model is set up".
3. `pnpm dev:all` → open http://localhost:3000 → Library. The 2 PDFs already uploaded are queued and get processed on first start.

### Built
**Database: `supabase/migrations/0019_rag_pipeline.sql` (applied to the live project)**
- `material_chunks.embedding` → `vector(768)` + HNSW index rebuilt (guarded: refuses to run if any embeddings exist).
- `content_tsv` generated column + GIN index; `match_chunks_hybrid()` (SECURITY DEFINER, owner-scoped via `auth.uid()`).
- Queue: trigger `materials_enqueue_ingestion` (+ backfill), `claim_ingestion_job` (SKIP LOCKED, stale takeover after 15 minutes, 3 attempts), `update_ingestion_job` (stage, retry, fail), `retry_material_ingestion` (teacher button).
- `questions.ai_meta jsonb`, review-queue index, `save_generated_question()` (validates via `private.insert_question`, saves hidden: `is_active = false`).
- `materials` added to `supabase_realtime`.

**RAG service: `apps/rag/` (Python 3.14 venv, FastAPI)**
- Worker in-process (or `python -m app.worker`), polling the DB queue; outgoing connections only.
- Extract → chunk → embed → write, with a stage update at each step and retryable vs permanent errors.
- Generation service: planning, coverage spread, hybrid retrieval, provider abstraction (Anthropic SDK with structured output, effort and refusal fallback; OpenAI-compatible; fake), shape validation, grounding, saving as the teacher, NDJSON streaming, run audit, disconnect handling, regenerate (D-12: new row, old one rejected).
- `/health` reports exactly what is missing; logs redact keys and tokens.

**Web app**
- `/api/rag/generate` (streaming proxy, forwards the session token), `/api/rag/health`, `/api/rag/wake`. `RAG_URL` server env (default `http://127.0.0.1:5600`).
- Library: live status per stage (Realtime + polling fallback), error text, **Try again**, **Generate questions** link, a service-status notice.
- `/teacher/questions/generate`: 3 modes, material picker, count, types, difficulty mix, target folder, instructions; questions stream in with page and quote; link to review that run.
- `/teacher/questions/review`: queue list, question and source side by side with a big page number and the quote highlighted, Open file at that page, grounding reasons, A/E/R/X/J/K shortcuts, bulk accept, 10 s undo.
- The editor returns to the review queue when editing an AI draft; sidebar entry "Review queue"; "Generate from material" on the bank.
- `packages/core/types/database.types.ts` regenerated from the live schema.

**Tooling**
- `pnpm dev:rag`, `pnpm dev:all`, `pnpm test:rag`, `pnpm --filter @parakh/rag setup | worker`.
- `apps/rag/requirements.lock.txt` (pinned). The package has no `build`/`test`/`typecheck` scripts, so turbo/CI doesn't need Python.

### Verified
- **pytest: 50 passed** (`pnpm test:rag`): extraction for PDF/DOCX/PPTX/MD (headings, pages, boilerplate, scanned and corrupt files), chunking rules, draft conversion for every type, grounding with the real model (grounded passes; hallucinated, stapled-quote and unknown-citation all flagged), the ingestion pipeline end to end against an in-memory Supabase, generation end to end (material and topic modes, retry on invalid output, not-a-teacher, not-ready, not-configured), JWT verification (expired, wrong audience or issuer, forged, HS256 without secret), HTTP routes (401, 503 with instructions, readable 422s).
- **Live database, in transactions rolled back (no data left):** the trigger enqueues; claim takes the oldest job and sets stages; retryable failure → queued with an "Attempt 1 failed" note; out of attempts → failed; teacher retry → new job; ready → chunk/page counts set. `match_chunks_hybrid` ranks a keyword-only match first (dense rank 2, keyword rank 1) as the teacher, and **another user gets 0 rows**. `save_generated_question` saves a hidden `needs_review` question with key and options; an invalid draft is rejected; a teacher calling `claim_ingestion_job` → permission denied; another user's `retry_material_ingestion` → `MATERIAL_NOT_FOUND`.
- **Web:** `tsc --noEmit` clean, `next build` passes (3 API routes and 2 new pages), `check:secrets` and `check:tokens` pass, quote highlighter tested (line breaks, curly quotes, partial match, no match).
- **Service smoke test:** `python -m app` starts on :5600, loads the model from cache, `/health` lists the missing keys, and `/generate` without a token → 401.

### Not verified yet (needs your keys)
- The worker processing a real upload against the live project (needs `SUPABASE_SECRET_KEY`).
- A real LLM run (needs D-11 and a key or `ant auth login`). Use `LLM_PROVIDER=fake` to see the full UI flow for free first.
- The new screens rendered in a browser, in day and night themes (no login was available in this session). Check them with `teacher@parakh.test`.

### Known gaps / next steps
1. Decide **D-11** (provider and model) and **D-13** (a soft daily cap per teacher).
2. `/explain` and `/feedback` (3.2.10), and BYO keys (3.2.11, needs D-14 first).
3. OCR for scanned PDFs (currently fails with a clear message).
4. Recover migrations 0013–0015 into the repo (pre-existing gap).
5. If the web app is deployed while RAG stays on the laptop: a tunnel and `RAG_URL` (TROUBLESHOOTING, last section).
6. Scaling levers when needed: `halfvec`, an ANN index per large teacher corpus, and a separate worker process (`RUN_WORKER=false`).
