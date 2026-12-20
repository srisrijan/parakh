# Parakh RAG service

FastAPI service on `127.0.0.1:5600`, running on the laptop next to the web app. It does two things:

1. **Ingestion:** a teacher uploads a PDF, DOCX or TXT/MD file. The worker extracts it, chunks it, embeds it locally and stores the chunks in Supabase (pgvector).
2. **Grounded question generation:** the teacher asks for questions. The service retrieves passages, has the LLM write questions from them, checks every answer against its passage, and saves the questions as hidden drafts in the review queue.

The web app talks to it only through its own `/api/rag/*` routes, which forward the teacher's Supabase session token.

## Quick start

```bash
pnpm --filter @parakh/rag run setup   # .venv (Python 3.12) + pinned packages + .env, once
# fill in apps/rag/.env: DATABASE_URL, SUPABASE_SECRET_KEY, OPENROUTER_API_KEY
pnpm dev:rag                          # API + worker on :5600
pnpm dev:all                          # web app and RAG together
pnpm test:rag                         # tests (no database, network or model needed)
```

The scripts work on Windows and macOS/Linux. `pnpm run setup` needs the word `run`, because plain `pnpm setup` is a built-in pnpm command.

The first start downloads the embedding model once (about 550 MB) into `apps/rag/.cache`. `GET /health` shows its progress, and the web app shows "The search model is loading" until it is ready. After that the model loads in about 6 s.

Speed on a laptop CPU: about 20–25 sentences per second. A 20-page typed note is ready in under a minute, and a long book chapter with no headings takes a few minutes, because every sentence in it is embedded once to find topic shifts.

Before the first run, apply the migration `supabase/migrations/0020_rag_rebuild.sql` to the database.

### Settings (`apps/rag/.env`)

| Setting | Where to find it |
|---|---|
| `DATABASE_URL` | Supabase dashboard → **Connect** → *Session pooler*: `postgresql://postgres.<ref>:<DB password>@aws-0-<region>.pooler.supabase.com:5432/postgres` |
| `SUPABASE_SECRET_KEY` | Project Settings → API Keys → *Secret keys* (`sb_secret_…`). Used only to download uploaded files from Storage. |
| `OPENROUTER_API_KEY` | https://openrouter.ai/settings/keys |

Everything else has a working default. See `.env.example`.

## How it works (decisions)

| Stage | What happens | Decided |
|---|---|---|
| Queue | A trigger adds a row to `ingestion_jobs` for each upload. The worker claims jobs with `FOR UPDATE SKIP LOCKED`, retries 3 times, and takes over jobs stuck for 15 minutes; a heartbeat keeps a running job alive. | Postgres queue, no Redis |
| Extract | **PDF:** `pymupdf4llm` produces Markdown with headings (from font sizes or the PDF's table of contents) and page numbers. **DOCX:** `python-docx`, with heading styles turned into `#` headings and tables into Markdown tables. **TXT/MD:** decoded with charset detection. | PDF, DOCX, TXT only (PPTX rejected) |
| Scanned pages | Only pages with no text layer are OCR'd (RapidOCR, local). A page is kept only if OCR reads it confidently: enough words, mean confidence ≥ 0.80 and ≥ 60 % real English words. Otherwise it is skipped, and the Library lists the skipped pages. | Handwritten or unclear pages rejected |
| Clean | Short lines repeated at the top or bottom of at least half the pages (running headers and footers) and page numbers are removed. | |
| Chunk | Page markers are added, then LangChain's `MarkdownHeaderTextSplitter` splits by headings, with the heading path kept. Within a section, `pysbd` splits sentences; tables, code and math are kept whole. **Semantic split** applies only to sections over 700 tokens: each sentence is embedded with its neighbours, and the section is cut where the distance is above the document's 95th percentile. **Size limits:** max 700 tokens (forced cuts carry 100 tokens of overlap), min 150 (smaller pieces merge into their most similar neighbour), and leftovers under 50 are dropped. | Semantic, 700 / 100 / 150, p95 |
| Embed | `nomic-embed-text-v1.5` (768-d) runs locally through `fastembed` (ONNX, CPU). The embedded text is the heading path plus the chunk text, with nomic's task prefixes (`search_document:`, `search_query:`, `clustering:`). Identical text is never embedded twice (`content_hash`). | Local, free, 768-d, locked |
| Store | `material_chunks`: text, heading path, page range, `source` (`text`/`ocr`), vector, and a full-text column (heading weight A, text weight B). The swap happens in one transaction. | pgvector in Supabase |
| Retrieve | **From material:** chunks are picked at even intervals across the material(s), so the questions cover everything. **By topic:** hybrid search (`match_chunks_hybrid`, vector + keyword, Reciprocal Rank Fusion k = 60), with weak vector-only matches dropped, then MMR so passages aren't near-duplicates. **Syllabus:** topic mode per line. | Hybrid + RRF, MMR, no reranker yet |
| Generate | OpenRouter, `nvidia/nemotron-3.5-super-vl:free`. Batches of ≤ 5 questions and ≤ 2 per passage. Strict JSON schema output (falls back to JSON mode if the provider refuses), validated by Pydantic, with one retry on invalid output. | OpenRouter free tier |
| Check | (a) The quote the model gave must appear in the passage. (b) A second LLM call answers each question from the passage alone, without the key. A mismatch, "not decided" or "ambiguous" flags the question. Near-duplicates of the teacher's existing questions are flagged too. Flagged questions are saved as `needs_review`, never dropped. | Quote + answerability |
| Save | `save_generated_question()` runs **as the teacher** (row-level security applies). Questions stay hidden until accepted in the review queue. Every run is logged in `generation_runs`. | |

### Security

- Teacher requests run in a transaction that switches to the `authenticated` role with the teacher's verified JWT claims (`SET LOCAL role` + `request.jwt.claims`), so Postgres applies the same row-level security as for the web app.
- Only the background worker and the audit/budget rows use the connection's own rights. The worker only touches the job it claimed.
- Logs redact tokens, keys and database passwords.

### LLM budget (free tier)

OpenRouter's free tier allows **50 requests per day (UTC) for the whole account**, 20 per minute, and failed requests count. Each batch of 5 questions costs 2 requests (generate + check), so 15 questions cost about 6.

- **Before a run:** the service refuses runs that won't fit and says how many questions still fit.
- **During a run:** if the budget runs out, it stops cleanly and keeps what was saved.
- **Counter:** usage is counted in `public.rag_llm_usage`. If you add credit to the account, raise `LLM_DAILY_REQUEST_LIMIT`.

## API

All routes except `/health` need `Authorization: Bearer <teacher's Supabase access token>`.

| Route | Purpose |
|---|---|
| `GET /health` | config, embedding model, LLM and worker state (no auth, no database) |
| `POST /generate` | `GenerateRequest` → NDJSON stream: `run`, `warning`, `question`, `done` |
| `POST /retrieve` | `{query, material_ids?, k?}` → hybrid search results (debugging) |
| `POST /ingest/wake` | ask the worker to check the queue now |

## Layout

```
app/
  main.py              routes, lifespan (model load, worker), request ids
  config.py            every setting (env var = upper-case field name)
  auth.py              Supabase JWT verification (JWKS, ES256)
  db.py                SQLAlchemy async engine; as_user() (RLS) and service() transactions
  store.py             every SQL statement
  embedding.py         local nomic model + task prefixes
  worker.py            queue loop (also: python -m app.worker)
  retrieval.py         spread, hybrid filter, MMR, slot planning
  ingest/              extract.py · ocr.py · clean.py · chunk.py · pipeline.py · storage.py
  generation/          schemas.py · prompts.py · llm.py · convert.py · grounding.py · service.py
tests/                 pytest; fakes.py = in-memory store, embedder and LLM
```

## Troubleshooting

| Symptom | Cause, fix |
|---|---|
| The web app says "isn't running" | Start it: `pnpm dev:rag`. |
| `/health` lists `DATABASE_URL` / `SUPABASE_SECRET_KEY` as missing | Fill them in `apps/rag/.env` and restart. |
| "prepared statement … does not exist" | You're using the transaction pooler (port 6543). Use the session pooler URL (port 5432). |
| Material stuck on Queued | The worker isn't running (`RUN_WORKER=true`, or run `pnpm --filter @parakh/rag run worker`). |
| "Today's AI limit is used up" | Free-tier 50 requests a day. It resets at midnight UTC. |
| "OpenRouter doesn't know the model" | Check `LLM_MODEL` against the live list at https://openrouter.ai/models. Free variants end in `:free`. |
| Scanned page skipped although it's printed | Low photo quality. Rescan it, or lower `OCR_MIN_CONFIDENCE` / `OCR_MIN_WORD_RATIO` slightly. |
| Changing the embedding model | Every chunk must be re-embedded (pgvector can't compare vectors from different models). Plan it; don't just change the setting. |
