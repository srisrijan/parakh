# RAG pipeline: how it works, step by step

Read this when you need to understand or debug one stage. Each step says **what happens**, **where the code is**, **what it writes**, and **how to check it**. For symptoms → fixes, see [TROUBLESHOOTING.md](TROUBLESHOOTING.md). For what's done and what isn't, see [PROGRESS.md](PROGRESS.md).

```
 Browser (teacher)                 Supabase (cloud)                     RAG service (your laptop, :5600)
 ─────────────────                 ────────────────                     ────────────────────────────────
 1 upload file  ───────────────►  Storage: materials/{uid}/{id}/file
                ───────────────►  materials row (status=queued)
                                    │ trigger
                                    ▼
                                  ingestion_jobs row (queued)  ◄────── 2 worker polls: claim_ingestion_job()
                                                                        3 download file (secret key)
                                                                        4 extract text + headings + pages
                                  materials.status = chunking  ◄──────  5 chunk (~800 tokens, breadcrumbs)
                                  materials.status = embedding ◄──────  6 embed (nomic, 768-d, local CPU)
                                  material_chunks rows         ◄──────  7 write chunks
                                  materials.status = ready     ◄──────
 library updates live (Realtime) ◄─┘

 8 "Generate questions" ── /api/rag/generate (Next.js) ── Bearer <teacher JWT> ──► POST /generate
                                                                        9  plan: how many, which types, which passages
                                  match_chunks_hybrid()       ◄──────  10 retrieve (dense + keyword, RRF) as the teacher
                                                                        11 LLM writes questions (structured output)
                                                                        12 validate shape, check grounding
                                  save_generated_question()   ◄──────  13 save as hidden draft, as the teacher
 questions stream in (NDJSON)  ◄──────────────────────────────────────  14 one event per saved question
 15 review queue: accept / edit / regenerate / reject (direct to Supabase, RLS)
```

**Two keys, two jobs.** The worker (steps 2–7) has no teacher in the loop, so it uses the **secret key** (`SUPABASE_SECRET_KEY`). Everything a teacher triggers (steps 8–14) uses the **teacher's own login token**, so RLS decides what they can read and `auth.uid()` is set inside the RPCs. The only exception is the `generation_runs` audit row, which is written with the secret key (teachers can read their own runs but not write them).

---

## Running it

```bash
# one-time (already done on this laptop): venv + pinned packages + .env from the example
pnpm --filter @parakh/rag setup

# fill in apps/rag/.env → SUPABASE_SECRET_KEY (and LLM_PROVIDER when you choose one)

pnpm dev:rag          # RAG service only (FastAPI on 127.0.0.1:5600, worker inside)
pnpm dev              # web app only (localhost:3000)
pnpm dev:all          # both, in one terminal
pnpm test:rag         # 50 Python tests (extract, chunk, embed, grounding, generation, auth, API)

curl -s localhost:5600/health | python3 -m json.tool   # what is configured / missing / running
```

`/health` is the first thing to look at. It reports `supabase.missing`, `embedding.ready`, `llm.configured` and the worker's `last_poll`, `current_job`, `processed` and `last_error`. The web app shows the same information as a notice on the Library and Generate pages.

Logs go to the terminal running `pnpm dev:rag`. Every HTTP request gets an `x-request-id` (returned in the response header, printed on every log line for that request), and generation lines carry the `run` id, which is `generation_runs.id`. Secrets and tokens are redacted from logs automatically (`app/logging_setup.py`). Set `LOG_LEVEL=DEBUG` in `.env` for more detail, or `LOG_JSON=true` for machine-readable lines.

---

## Ingestion (steps 1–7)

### 1. Upload
- **Code:** `apps/web/src/app/(teacher)/teacher/library/upload.ts`, `library-view.tsx`
- The browser uploads straight to Storage (`materials/{uid}/{material_id}/{file}`), then inserts the `materials` row with `status = 'queued'`. After the upload it calls `/api/rag/wake` so the worker starts immediately instead of at its next poll.
- **Writes:** `storage.objects`, `materials`.
- **Trigger:** `materials_enqueue_ingestion` (migration 0019) inserts an `ingestion_jobs` row for every new queued material.
- **Check:** `select status, attempts, last_error from ingestion_jobs where material_id = '<id>';`

### 2. Claim a job
- **Code:** `apps/rag/app/worker.py` → `IngestionWorker.run_forever` / `claim`
- SQL: `public.claim_ingestion_job(p_worker_id, p_stale_after)` (0019). It takes the oldest queued job with `FOR UPDATE SKIP LOCKED`, so two workers never take the same job. It also takes back jobs that have been stuck in a processing state for over 15 minutes (a crashed laptop, for example), and fails stuck jobs that have already used all 3 attempts.
- Sets the job to `extracting` (attempts + 1, `worker_id = hostname:pid`) and the material to `extracting`.
- The worker polls every 3 s when idle (`WORKER_POLL_SECONDS`) and backs off up to 60 s after errors. It only makes **outgoing** connections, so it works behind home Wi-Fi or NAT with no port forwarding.
- Only the secret key may call it (`grant … to service_role`).

### 3. Download
- **Code:** `app/ingest/pipeline.py` → `IngestionPipeline.run`, `app/supa.py` → `download`
- Uses the secret key to read the file from Storage. A 404 is a permanent failure ("file is missing"); a 5xx or network error is retryable.

### 4. Extract
- **Code:** `app/ingest/extract.py` → `extract(data, source_type)` returns `ExtractedDoc(blocks, page_count, stats)`
- **PDF (PyMuPDF):** keeps the page number on every block. Headings are detected by font size (≥ 1.18× body text) or bold short lines, and **PDF bookmarks (TOC) win when present**. Running headers and footers that repeat on ≥ 50 % of pages are removed, along with page numbers ("Page 3 of 5"). Hyphenated line breaks are rejoined.
- **Scanned PDFs:** fewer than 25 characters per page on average → fails with *"This PDF appears to be scanned images with no extractable text."* (permanent, no retry). There is no OCR.
- **DOCX:** Heading 1–n / Title styles, lists (`• …`), tables (`cell | cell`). No page numbers (Word has no fixed pages).
- **PPTX:** each slide is a "page"; the slide title becomes a heading, then shapes top-to-bottom, tables and speaker notes.
- **TXT / MD:** markdown `#` headings, code fences kept together.
- **Check one file by hand:**
  ```bash
  cd apps/rag && .venv/bin/python -c "
  from app.ingest.extract import extract; d = extract(open('/path/file.pdf','rb').read(), 'pdf')
  print(d.page_count, d.stats); [print(b.kind, b.level, b.page, b.text[:70]) for b in d.blocks[:40]]"
  ```

### 5. Chunk
- **Code:** `app/ingest/chunk.py` → `chunk_blocks(blocks, target=800, max_tokens=1000, min_tokens=250, overlap_ratio=0.15)`
- Never cuts mid-paragraph unless one paragraph is bigger than the target; then it cuts at sentence ends.
- Starts a new chunk at a heading once the current chunk has at least 250 tokens of text. Smaller sections (one slide, a short subsection) merge forward instead of becoming fragments.
- A chunk closed for size carries about 15 % of its tail into the next chunk (same section only). A chunk closed at a heading carries nothing.
- Every chunk records `page_from`/`page_to` and `section_heading`, a breadcrumb like `Unit 2 › Deadlocks › Banker's Algorithm`.
- Token counts are estimates (characters ÷ 4). They only size chunks; nothing bills by them.
- `materials.status → chunking`, `page_count` set.
- **Check:** same snippet as above, then `from app.ingest.chunk import chunk_blocks; cs = chunk_blocks(d.blocks)` and print `c.page_from, c.section_heading, c.token_count`.

### 6. Embed
- **Code:** `app/embedding.py` → `Embedder` (fastembed / ONNX on CPU)
- Model **`nomic-ai/nomic-embed-text-v1.5`, 768 dimensions, locked (D-10)**. Downloaded once to `apps/rag/.cache/fastembed` (~550 MB), loaded in the background at startup.
- Documents are embedded as `"search_document: " + breadcrumb + text`, queries as `"search_query: " + text`. The prefixes are part of how this model was trained: leaving them off silently hurts retrieval. Vectors are L2-normalised.
- `materials.status → embedding`.

### 7. Write chunks
- Deletes the material's old chunks first, so re-processing never duplicates, then inserts them in batches of 50 (`material_chunks`: content, pages, heading, `embedding`, `embedding_model`, `metadata {headings, overlap_tokens}`).
- `update_ingestion_job(job, 'ready', chunk_count, page_count)` → `materials.status = ready`, `chunk_count`, `page_count`, error cleared.
- **On failure:** `update_ingestion_job(job, 'failed', error, retryable)`. A retryable failure with attempts left goes back to `queued`, and the material shows *"Attempt N failed, retrying: …"*. A permanent failure, or the 3rd attempt, sets the material to `failed` with the message. The teacher can press **Try again** in the Library, which calls `retry_material_ingestion(material_id)` (owner-checked, and a no-op if a job is already live).
- **Live UI:** materials is in the `supabase_realtime` publication (0019). The Library subscribes to updates and also re-polls every 5 s while anything is in flight.

---

## Generation (steps 8–14)

### 8. Request
- **UI:** `/teacher/questions/generate` (`generate-view.tsx`). There are three modes: **From material** (questions spread across the chosen files), **On a topic**, and **From a syllabus** (one topic per line, questions shared out evenly).
- **Proxy:** `apps/web/src/app/api/rag/generate/route.ts`. It reads the teacher's session from cookies, validates it with Supabase Auth (`getUser`), and forwards the body to `RAG_URL/generate` with `Authorization: Bearer <access token>`. If the RAG service is down, it returns a 503 with the start command. Closing the tab aborts the upstream request.
- **RAG auth:** `app/auth.py`. The token is verified against the project's JWKS (`{SUPABASE_URL}/auth/v1/.well-known/jwks.json`, ES256, audience `authenticated`, issuer `{SUPABASE_URL}/auth/v1`). An expired or forged token gets a 401 with a readable message.
- **Request body** (`app/generation/schemas.py → GenerateRequest`): `mode`, `material_ids` (≤ 20), `topic`, `topics` (≤ 20), `count` (1–30), `types`, `difficulty` (mix, e.g. `{easy: .3, medium: .5, hard: .2}`), `bloom`, `folder_id`, `instructions` (≤ 1000 chars), `replace_question_id` (regenerate one).

### 9. Plan
- **Code:** `app/generation/service.py` → `GenerationService.prepare`
- Checks, in order: a provider is configured (503 otherwise), the embedding model is ready (503), the user is a teacher (`is_teacher()`, 403), and the materials exist and are `ready` (404/409 with the reason).
- `plan_slots` assigns each question a type (rotating through the chosen types) and a difficulty (largest-remainder rounding of the mix). The slots are split into batches of ≤ 5 questions, and each batch gets ≤ 6 passages (≤ 5000 tokens).
- **From material:** passages are spread evenly across each file in reading order (`spread`), so 10 questions don't all come from chapter 1.
- Inserts a `generation_runs` row (`status = running`, model, prompt_version, params, retrieved_chunk_ids) with the secret key.

### 10. Retrieve (topic and syllabus modes)
- **Code:** `app/retrieval.py` → `hybrid_search`; SQL `public.match_chunks_hybrid` (0019)
- Two searches over **only this teacher's ready chunks** (`m.owner_id = auth.uid()`, so it must run with the teacher's token), fused with Reciprocal Rank Fusion (k = 60):
  - dense: cosine distance on the 768-d embeddings, as an exact scan (no ANN index on the per-teacher subset, so filtered search can't silently miss rows);
  - keyword: `content_tsv` full-text, with query words OR-ed. This is what finds "Banker's Algorithm" when the embedding alone ranks a similar-looking passage higher.
- **Try it:** `POST /retrieve {"query": "...", "material_ids": [...], "k": 8}` with a teacher token returns the chunks with `similarity`, `dense_rank`, `keyword_rank` and `rrf_score`.

### 11. Write (LLM)
- **Code:** `app/generation/providers/` (chosen by `LLM_PROVIDER`):
  - `anthropic` → `anthropic_provider.py`: Claude via the official SDK. Uses structured output (`messages.parse` with the `GeneratedBatch` Pydantic model), effort `high` by default, and server-side refusal fallback on.
  - `openai` → `openai_compat.py`: any OpenAI-compatible endpoint (OpenAI, Gemini, Groq, OpenRouter, Ollama) with JSON schema output, or JSON mode plus the schema in the prompt.
  - `fake` → `fake.py`: no network. It builds simple extractive questions from the passages, for demos and tests.
  - `none` → generation answers *"isn't set up yet"*.
- **Prompt:** `app/generation/prompts.py` (`PROMPT_VERSION`, stored on every run and question). Passages are sent as `<source id="C1" material=… pages=… section=…>` blocks and treated as data, not instructions. Every question must cite `source_ids` and copy a verbatim `source_quote` that proves the answer.
- Batches run with concurrency 3. An invalid response is retried once, with the validation error fed back to the model. Provider errors become teacher-readable messages (bad key, no credit, rate limited, timeout) in `ProviderError`.

### 12. Validate and ground
- **Shape:** `app/generation/convert.py → to_draft`. It turns each LLM question into the exact `save_question` draft shape and drops broken ones. Rules: MCQ needs 3–6 distinct options, exactly one correct for single choice, and not all correct for multiple choice; true/false is normalised to True/False; fill-blank needs `___` and answers; numeric needs a finite value. Dropped questions count in `done.dropped` and are listed in `generation_runs.params.result.dropped`.
- **Grounding:** `app/generation/grounding.py → check`. A question passes only if **both** checks hold:
  1. its `source_quote` really appears in the cited passages (trigram containment ≥ 0.80, which tolerates curly quotes, case and line breaks but not paraphrase);
  2. *question + answer* (embedded as a query) is similar to the cited passage (cosine ≥ 0.65).

  A failing question is **kept** and marked `needs_review`, shown as "Flagged" with the reasons. Thresholds are `GROUNDING_MIN_QUOTE_RATIO` and `GROUNDING_MIN_SIMILARITY`; see TROUBLESHOOTING → "Grounding flags too much / too little".

### 13. Save
- SQL: `public.save_generated_question(p_draft, p_run_id, p_material_id, p_chunk_ids, p_needs_review, p_ai_meta)` (0019), called **with the teacher's token**.
- Reuses `private.insert_question` (the same validation as the editor), then sets `is_active = false` (**hidden from the bank and the test builder**), `review_status = 'draft'` (grounded) or `'needs_review'` (flagged), `generation_run_id`, `material_id`, `grounding_chunk_ids`, and `ai_meta` (`source_quote`, `grounding`, `best_chunk_id`, `source_pages`, `model`, `prompt_version`).

### 14. Stream
`POST /generate` returns `application/x-ndjson`, one JSON object per line:

| `type` | When | Fields |
|---|---|---|
| `run` | first | `run_id`, `planned`, `batches`, `provider`, `model` |
| `warning` | any time | `message` (e.g. a syllabus topic with no matching passages, or a batch that failed), `batch?`, `kind?` |
| `question` | each saved question | `question {id, type, stem, difficulty, bloom, topic, options[{content, correct}], accepted_answers, numeric_value, explanation, needs_review, grounding{ok, similarity, quote_ratio, reasons}, source{chunk_id, material_id, material_title, pages, section, quote}}` |
| `done` | last | `run_id`, `status` (`succeeded` / `partial` / `failed`), `planned`, `saved`, `flagged`, `dropped`, `seconds` |

The `generation_runs` row is finalised either way (status, tokens, latency, errors, `params.result`). If the browser disconnects, remaining batches are cancelled, saved questions are kept, and the run is recorded as `partial`.

### 15. Review
- **UI:** `/teacher/questions/review` (`review-view.tsx`). The question is on the left; on the right is **the source passage, with a large page number**, the section breadcrumb, and the quoted sentence highlighted (`highlight.ts`). **Open file** opens the PDF at that page (`#page=N`).
- **Accept** (`A`): `is_active = true, review_status = 'approved'`. The question is now in the bank.
- **Edit** (`E`): the normal editor. Saving keeps it in the queue, then returns you to it.
- **Regenerate** (`R`): `POST /generate {replace_question_id}`. A new question is written from the same passages, and the old one becomes `rejected` (kept: D-12).
- **Reject** (`X`): `review_status = 'rejected'` (kept for prompt tuning).
- **Bulk:** select with checkboxes → Accept/Reject selected, or "Accept all N that matched" (asks first). Every action has a 10-second **Undo**.
- `J`/`K` or `↓`/`↑` move through the queue. The **Flagged** tab shows only `needs_review`. `?run=<id>` shows one generation run (linked from the Generate page).

---

## Useful SQL (Supabase SQL editor)

```sql
-- Ingestion queue, newest first
select m.title, m.status as material, j.status as job, j.attempts, j.max_attempts, j.worker_id,
       coalesce(j.last_error, m.error_message) as error, j.updated_at
from ingestion_jobs j join materials m on m.id = j.material_id
order by j.created_at desc limit 20;

-- What a material was split into
select chunk_index, page_from, page_to, section_heading, token_count, left(content, 90)
from material_chunks where material_id = '<material id>' order by chunk_index;

-- Recent generation runs (what happened, what it cost, what was dropped)
select created_at, status, model, prompt_version, input_tokens, output_tokens, latency_ms,
       params -> 'result' as result, error_message
from generation_runs order by created_at desc limit 10;

-- The review queue with grounding scores
select left(stem, 70), review_status, ai_meta -> 'grounding' ->> 'similarity' as sim,
       ai_meta -> 'grounding' ->> 'quote_ratio' as quote, ai_meta -> 'grounding' -> 'reasons' as reasons
from questions
where source = 'ai_generated' and not is_active and review_status in ('draft', 'needs_review')
order by created_at desc;

-- Re-process one material (as its owner, or just reset the job with the SQL editor)
update ingestion_jobs set status = 'queued', attempts = 0, last_error = null where material_id = '<id>';
update materials set status = 'queued', error_message = null where id = '<id>';
```

## File map

| Path | What |
|---|---|
| `supabase/migrations/0019_rag_pipeline.sql` | vector(768), FTS column, hybrid search, queue trigger + claim/update/retry RPCs, `save_generated_question`, `ai_meta`, realtime |
| `apps/rag/app/main.py` | FastAPI app, routes, lifespan (model load, worker task) |
| `apps/rag/app/config.py` | every setting, with defaults (env names = upper-case field names) |
| `apps/rag/app/worker.py` | ingestion loop (in-process, or `python -m app.worker`) |
| `apps/rag/app/ingest/` | `extract.py`, `chunk.py`, `pipeline.py` |
| `apps/rag/app/embedding.py` | local embedding model |
| `apps/rag/app/retrieval.py` | hybrid search, chunk fetch |
| `apps/rag/app/generation/` | `service.py` (orchestration), `prompts.py`, `schemas.py`, `convert.py`, `grounding.py`, `providers/` |
| `apps/rag/app/auth.py`, `supa.py`, `logging_setup.py` | token verification, Supabase REST client, redacting logs |
| `apps/rag/tests/` | pytest suite (`fakes.py` = in-memory Supabase) |
| `apps/web/src/app/api/rag/*` | Next.js proxy: `generate` (stream), `health`, `wake` |
| `apps/web/src/lib/rag.ts`, `rag-server.ts` | client stream reader + health hook; server proxy helpers |
| `apps/web/src/app/(teacher)/teacher/library/library-view.tsx` | live status, Try again, Generate link |
| `apps/web/src/app/(teacher)/teacher/questions/generate/` | Generate page |
| `apps/web/src/app/(teacher)/teacher/questions/review/` | Review queue |
