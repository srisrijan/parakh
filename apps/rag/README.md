# Parakh RAG service

FastAPI service on `127.0.0.1:5600`. It processes uploaded material (extract → chunk → embed into Supabase) and writes grounded questions from it for the teacher's review queue.

- How it works, step by step: [`docs/rag/STEPS.md`](../../docs/rag/STEPS.md)
- When something breaks: [`docs/rag/TROUBLESHOOTING.md`](../../docs/rag/TROUBLESHOOTING.md)
- What's done / open: [`docs/rag/PROGRESS.md`](../../docs/rag/PROGRESS.md)
- Why it's built this way: [`docs/adr/0001-rag-service.md`](../../docs/adr/0001-rag-service.md)

## Quick start

```bash
pnpm --filter @parakh/rag setup   # .venv + pinned packages + .env (once)
# edit apps/rag/.env: SUPABASE_SECRET_KEY, and LLM_PROVIDER when you choose one
pnpm dev:rag                      # or: cd apps/rag && .venv/bin/python -m app
curl -s localhost:5600/health | python3 -m json.tool
```

`pnpm dev:all` runs this and the web app together. Tests: `pnpm test:rag`.

For Claude (`LLM_PROVIDER=anthropic`), sign in once on this laptop:

```bash
ant auth login   # or set ANTHROPIC_API_KEY in .env
```

## API

All routes except `/health` need `Authorization: Bearer <teacher's Supabase access token>`. The web app's `/api/rag/*` routes add it.

| Route | Purpose |
|---|---|
| `GET /health` | config, model, LLM and worker state (no auth, no DB) |
| `POST /generate` | `GenerateRequest` → NDJSON stream: `run`, `warning`, `question`, `done` |
| `POST /retrieve` | `{query, material_ids?, k?}` → hybrid search results (debugging) |
| `POST /ingest/wake` | poke the worker to check the queue now |

## Layout

```
app/
  main.py            routes, lifespan (model load, worker task), request-id logging
  config.py          all settings (env var = upper-case field name)
  auth.py            Supabase JWT verification (JWKS)
  supa.py            minimal PostgREST/Storage client (teacher token or secret key)
  embedding.py       nomic-embed-text-v1.5 via fastembed (768-d, local)
  retrieval.py       match_chunks_hybrid wrapper
  worker.py          ingestion queue loop
  ingest/            extract.py · chunk.py · pipeline.py
  generation/        service.py · prompts.py · schemas.py · convert.py · grounding.py · providers/
tests/               pytest (fakes.py = in-memory Supabase)
```
