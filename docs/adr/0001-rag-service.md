# ADR 0001: RAG service architecture (Phase 3)

- **Status:** accepted, 2026-12-06
- **Supersedes:** parts of build-plan §3.1 (Redis/NestJS topology) and §3.2.2 (inter-service auth)

## Context
Phase 3 adds ingestion (extract → chunk → embed) and grounded question generation. The plan assumed NestJS + Redis Streams + a cloud FastAPI worker. The actual setup is a student project where the RAG service runs **on the developer's laptop** (port 5600), the database is hosted Supabase, and there is no NestJS app yet.

## Decisions

### 1. The queue is a Postgres table, not Redis
`ingestion_jobs` already existed. A trigger enqueues on upload, and the worker claims with `FOR UPDATE SKIP LOCKED` via `claim_ingestion_job()`. Stale jobs (> 15 min in a processing state) are taken back, with 3 attempts maximum.
- **Why:** no extra infrastructure; jobs survive the laptop being off; the worker needs **only outgoing** connections (works behind NAT, no tunnel); state is visible with SQL.
- **Cost:** polling (3 s idle; `/ingest/wake` shortcuts it). Fine at this scale. Revisit if job volume reaches thousands per minute.

### 2. Auth: verify the teacher's Supabase JWT and forward it; no NestJS-minted tokens
The web app's route handler forwards the session access token. FastAPI verifies it against the project JWKS (ES256, `aud = authenticated`, `iss = {url}/auth/v1`) and uses the **same token** for every database call it makes on the teacher's behalf (retrieval, saving drafts, reading materials).
- **Why:** RLS and `auth.uid()` apply unchanged; no second auth system; the plan's rule *"do not re-implement Supabase auth inside FastAPI"* still holds, since we only verify.
- The **secret key** is used only where no teacher is involved (the ingestion worker) and for the `generation_runs` audit row (teachers can read but not write it).
- **Cost:** a long generation can outlive the token (about 1 h). Handled with a clear message; saved work is kept.

### 3. D-10: embeddings are `nomic-ai/nomic-embed-text-v1.5`, 768 dimensions, run locally (fastembed / ONNX, CPU)
Column migrated `vector(1536)` → `vector(768)` (0019) while the corpus was empty.
- **Why:** free, private (material never leaves the laptop for embedding), good English retrieval quality, 8k context, and the task prefixes (`search_document:` / `search_query:`) are applied consistently.
- **Locked.** Changing it means re-embedding everything (see TROUBLESHOOTING → "Changing the embedding model"). Platform-owned embeddings also fit the BYO-key rule (§3.2.11: teachers never bring embedding keys).

### 4. D-11: the generation provider is pluggable, and the choice is still open
`LLM_PROVIDER` = `anthropic` (official SDK, structured output via Pydantic, effort control, server-side refusal fallback) | `openai` (any OpenAI-compatible endpoint) | `fake` (offline, extractive) | `none` (default; generation reports "not set up").
- **Why:** the decision was deferred, so nothing should block on it. `model` and `prompt_version` are logged on every run and every question, so a switch is traceable.
- Per the plan's D-15 advice, pick **one** for real use and keep the others for development.

### 5. D-12: regenerate creates a new row; the old one becomes `rejected` (kept)
Rejected drafts stay in `questions` with `ai_meta.replaced_by_run`, as a signal for prompt tuning.

### 6. AI drafts live in `questions`, hidden
`save_generated_question()` reuses `private.insert_question` (same validation as the editor) and sets `is_active = false`, with `review_status` `draft` (grounded) or `needs_review` (flagged). The bank and the test builder already filter `is_active = true`, so **nothing reaches a paper without passing review**, and no new table or second validator is needed. Accept = `is_active = true, review_status = 'approved'`.

### 7. Retrieval is an exact scan over the teacher's own chunks, fused with keyword search
`match_chunks_hybrid()` materialises the teacher's ready chunks, then ranks dense (cosine) and full-text (OR of lexemes) results and fuses them with RRF (k = 60).
- **Why:** an HNSW index plus a per-owner filter can silently return fewer rows than asked for (post-filtering). A single teacher's corpus (thousands of chunks) scans in milliseconds. Keyword search fixes the identifiers (algorithm names, section numbers) that dense search handles worst.
- **Revisit** when one teacher has > ~100k chunks: partial indexes or a per-tenant ANN index.

### 8. Grounding = quote containment AND semantic similarity
A question passes only if its verbatim `source_quote` is found in the cited passage (trigram containment ≥ 0.80) **and** *question + answer* is similar to that passage (cosine ≥ 0.65, calibrated 2026-12-06: grounded > 0.70, same-subject-but-unrelated 0.61). The plan's "embed the answer" alone failed calibration: short answers ("avoidance") embed far from everything, and a real quote can be stapled onto an unrelated answer. Failures are **kept and flagged**, never silently dropped.

## Consequences
- One Python process on the laptop does everything. Splitting the worker out is a setting (`RUN_WORKER=false` + `python -m app.worker`).
- A deployed web app needs a tunnel to reach the laptop for generation. Ingestion doesn't.
- NestJS is still not needed. Redis is not needed for Phase 3.
