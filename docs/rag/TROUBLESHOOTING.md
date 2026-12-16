# RAG pipeline: troubleshooting

Symptom → likely cause → fix. Start every investigation with:

```bash
curl -s localhost:5600/health | python3 -m json.tool
```

and the terminal running `pnpm dev:rag`. Log lines carry the request id (`x-request-id`) or the generation `run` id. How each stage works: [STEPS.md](STEPS.md).

---

## The service

### "The question generator isn't running" (Library / Generate pages)
The web app couldn't reach `RAG_URL` (default `http://127.0.0.1:5600`).
- Start it: `pnpm dev:rag`, or `pnpm dev:all` for web + RAG together.
- `apps/rag/.venv missing` → `pnpm --filter @parakh/rag setup`.
- Running on another port or machine → set `RAG_URL` in `apps/web/.env.local` and restart `pnpm dev`.
- Uploads made while it was off are **not lost**: they wait in `ingestion_jobs` and are processed when the service starts.

### Port 5600 already in use
`ERROR: [Errno 98] address already in use`. Another copy is running: `ss -ltnp | grep 5600` shows the PID. Stop it, or set `PORT=5601` in `apps/rag/.env` and `RAG_URL=http://127.0.0.1:5601` in `apps/web/.env.local`.

### "missing its database keys" / `/health` → `supabase.missing` is not empty
`apps/rag/.env` needs `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` (the anon key, same as the web app's) and `SUPABASE_SECRET_KEY`. Get the secret key from Supabase dashboard → Project Settings → API Keys → Secret keys (`sb_secret_…`). A legacy `service_role` JWT also works. Restart after editing `.env`. **Never commit `.env`** (it is git-ignored); never put the secret key in `apps/web` (CI fails on it).

### The search model is loading / won't load
- The first start downloads `nomic-ai/nomic-embed-text-v1.5` (~550 MB) into `apps/rag/.cache/fastembed`. `/health → embedding.ready` turns `true` when done; uploads wait until then.
- `embedding.error` mentions a network or HTTP error: you're offline on first start. Connect once; after that it works offline.
- A corrupt cache after an interrupted download: delete `apps/rag/.cache/fastembed` and restart.
- Too slow or too much RAM on a small laptop: set `EMBEDDING_THREADS=4`. Embedding a 200-page PDF takes about 1–3 minutes on CPU.

### Python / packages
- Installed into `apps/rag/.venv` with plain `pip` from `requirements.lock.txt` (pinned). Installing `uv` system-wide was blocked in this session; if you install uv yourself, `uv venv && uv pip install -r requirements.lock.txt` works the same.
- Python 3.12+ is required (this laptop has 3.14).
- After changing dependencies in `pyproject.toml`: `.venv/bin/pip install -e . && .venv/bin/pip freeze --exclude-editable > requirements.lock.txt`.

---

## Ingestion (Library status)

### Stuck on "Waiting to be processed"
1. Is the service running, and does `/health → worker.running` show `true`? If it says `missing_settings`, the secret key is missing (the worker needs it; the API alone can run without it).
2. `worker.last_error` mentions 401/403: the secret key is wrong or from another project.
3. `RUN_WORKER=false` in `.env`? Then run the worker separately: `pnpm --filter @parakh/rag worker`.
4. Is there a job at all? `select * from ingestion_jobs where material_id = '<id>';` Materials uploaded before migration 0019 were backfilled by it. A row inserted with another status needs a job: see the re-process SQL in STEPS.md.

### Stuck on "Reading the file" / "Indexing" for a long time
The laptop slept or the process was killed mid-job. The job stays claimed until it is 15 minutes stale, then `claim_ingestion_job` takes it back automatically (as a new attempt). To retry immediately, reset it with the SQL in STEPS.md, or restart the service and wait 15 minutes.

### "Couldn't process": the error message tells you which case
| Message | Cause | Fix |
|---|---|---|
| *This PDF appears to be scanned images with no extractable text.* | No text layer (fewer than 25 chars/page). There is no OCR. | Run OCR first (e.g. `ocrmypdf in.pdf out.pdf`) and upload the result. |
| *This file could not be opened as a PDF / Word document / PowerPoint presentation.* | Corrupt file or wrong extension. | Re-export from the original app. |
| *This PDF is password-protected…* | Encrypted PDF. | Remove the password and upload again. |
| *No readable text was found…* / *These slides have titles but no body text…* | Nothing to generate from. | Use the file with the actual content. |
| *The uploaded file is missing from storage. Upload it again.* | Storage object deleted or the path is wrong. | Delete the material and upload again. |
| *This file is larger than 50 MB.* | `MAX_FILE_MB`. | Split the file. |
| *Could not download the file (5xx).* | Supabase Storage hiccup; retried automatically. | Nothing, unless it ends in failed. |
| *Attempt N failed, retrying: …* (still queued) | Network or Supabase hiccup; retried automatically up to 3 attempts. | Nothing, unless it ends in failed. |
| *…cannot be processed yet* | `url`/`video` source types aren't implemented. | — |

**Try again** in the Library calls `retry_material_ingestion`, which starts a fresh job with 3 new attempts.

### Headings or pages look wrong in the review queue
Check what the extractor saw with the snippet in STEPS.md step 4. PDFs with bookmarks use those as headings, which is the most reliable source. Otherwise headings are guessed from font size (≥ 1.18 × body text, in `extract_pdf` of `extract.py`) or short all-bold lines. Slides (PPTX) use slide numbers as page numbers. Word documents have no page numbers at all.

### Chunks are too big or too small
`CHUNK_TARGET_TOKENS` (800), `CHUNK_MAX_TOKENS` (1000), `CHUNK_MIN_TOKENS` (250) and `CHUNK_OVERLAP_RATIO` (0.15) in `.env`. They apply to newly processed files; press **Try again** on a material to re-chunk it.

---

## Generation

### "No AI model is set up for writing questions" / 503 `LLM_PROVIDER`
D-11 isn't decided yet, so generation is off by default. In `apps/rag/.env`:
- **Claude:** `LLM_PROVIDER=anthropic`. Credentials: run `ant auth login` on this laptop (browser sign-in, no key to paste), or set `ANTHROPIC_API_KEY`. Model `claude-opus-5-5` by default (`ANTHROPIC_MODEL`); `ANTHROPIC_EFFORT=high`.
- **OpenAI-compatible** (OpenAI, Gemini, Groq, OpenRouter, local Ollama): `LLM_PROVIDER=openai` + `OPENAI_API_KEY`, `OPENAI_MODEL`, and `OPENAI_BASE_URL` (examples in `.env.example`). If the provider rejects `json_schema`, set `OPENAI_JSON_MODE=json_object`.
- **Offline demo:** `LLM_PROVIDER=fake` writes simple questions straight from the text, with no network and no cost.

Restart the service after changing `.env`.

### Provider errors (shown as a warning in the stream; logged with detail)
| Teacher sees | Meaning |
|---|---|
| *Your Anthropic API key was rejected…* (or the OpenAI-compatible equivalent) | Wrong or revoked API key, or the `ant auth login` session expired → sign in again. |
| *…no remaining credit…* | Billing on the provider account. |
| *…rate limited…* | Too many requests; wait a minute, or lower `GENERATION_CONCURRENCY` (default 3). |
| *…model … not found…* | Typo in `ANTHROPIC_MODEL` / `OPENAI_MODEL`, or the account has no access. |
| *…took too long…* | `GENERATION_TIMEOUT_SECONDS` (180); a slow local model may need more. |
| *…declined to write…* | The model refused (with Claude, server-side fallback is on unless `ANTHROPIC_FALLBACKS=false`). |

Work is never lost mid-run: questions already saved stay in the review queue, and the run is `partial`.

### "Questions were discarded as unusable" (`done.dropped` > 0)
The model returned questions that failed the shape rules (an MCQ with 2 options, two correct answers on single choice, a fill-blank without `___`…). The reasons are listed in `generation_runs.params.result.dropped`. A few is normal; many usually means a weak model: try a stronger one, or `OPENAI_JSON_MODE=json_schema`.

### Topic search finds nothing / the wrong passages
- Retrieval only searches the **signed-in teacher's own `ready` materials**. Material owned by another account is invisible by design (RLS).
- `POST /retrieve {"query": "...", "k": 8}` with a teacher token (or the SQL in STEPS.md) shows exactly what was found, with `dense_rank` / `keyword_rank`.
- Called `match_chunks_hybrid` with the **secret key** and got nothing? Expected: `auth.uid()` is null without a user token, so the owner filter matches nothing. Retrieval must use the teacher's JWT.

### Grounding flags too much / too little
Two checks, both required (`app/generation/grounding.py`):
- **Quote check** (`GROUNDING_MIN_QUOTE_RATIO=0.80`): is the quoted sentence really in the passage? This catches made-up quotes. Rarely needs tuning.
- **Similarity** (`GROUNDING_MIN_SIMILARITY=0.65`): is *question + answer* about the cited passage? Calibration on 2026-12-06 with nomic-embed-text-v1.5:
  - a grounded question about the Banker's algorithm scored **> 0.70** against its passage;
  - an unrelated question from the *same subject* (CPU scheduling vs. a deadlock passage) scored **0.61**;
  - an off-topic question (quicksort) with a real quote stapled on scored well below.

  So 0.65 sits between "same field" and "this passage". Raise it if wrong answers get through; lower it (0.60) if good questions get flagged. Re-run `pnpm test:rag`: `tests/test_grounding.py` encodes these cases.

### Session expired mid-generation
The teacher's access token lives about an hour; a long run that crosses the expiry gets *"Your session expired during generation"*. Refresh the page (the app refreshes the session) and generate again. Saved questions are kept.

---

## Database

### `different vector dimensions 768 and 1536` / embedding insert fails
The column must be `vector(768)` (migration 0019). Check it: `select format_type(atttypid, atttypmod) from pg_attribute where attrelid = 'public.material_chunks'::regclass and attname = 'embedding';` → `extensions.vector(768)`.

### Changing the embedding model (D-10)
Don't, unless you're prepared to re-embed everything. pgvector can't compare vectors of different sizes, and vectors from two different models of the same size are meaningless together. The procedure:
1. Choose the model and its dimension.
2. Migration: `delete from material_chunks; alter column embedding type extensions.vector(<dim>)`, then recreate the HNSW index and update `match_chunks` / `match_chunks_hybrid` signatures.
3. Set `EMBEDDING_MODEL` and `EMBEDDING_DIM`, re-queue every material, and update the ADR.

### `operator does not exist: extensions.vector <=> extensions.vector`
Inside functions with `set search_path = ''` write `operator(extensions.<=>)`. Migration 0019 does this already.

### Migrations 0013–0015 aren't in the repo
These were applied to the live project before this repo existed (`save_question`, `publish_test`, column grants…). This is a known gap from Phase 1, unrelated to RAG. `supabase db reset` on a fresh project won't reproduce production until they're recovered (e.g. `supabase db dump` of those functions).

---

## Deployed web app, RAG on my laptop

The proxy runs **on the web server**, so a deployed web app can't reach `127.0.0.1` on your laptop. Options:
1. **Tunnel** (simplest): `cloudflared tunnel --url http://127.0.0.1:5600` (or ngrok/Tailscale Funnel), then set `RAG_URL=https://<tunnel-host>` in the deployment's env. Every request still needs a valid teacher JWT, but the service is now on the internet, so keep it updated and turn the tunnel off when you aren't using it.
2. Run the web app locally too (`pnpm dev:all`). Nothing leaves the laptop except calls to Supabase and the LLM.

The **ingestion worker needs no tunnel**: it only makes outgoing connections to Supabase, so it processes uploads made on the deployed site as long as it's running somewhere.
