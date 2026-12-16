"""Parakh RAG service — FastAPI app.

    GET  /health        no auth. What is loaded, configured and running.
    POST /generate      teacher. Streams NDJSON events while questions are written.
    POST /retrieve      teacher. Hybrid search debug view (dense + keyword ranks).
    POST /ingest/wake   teacher. Ask the worker to poll now instead of in ≤3 s.

Bound to 127.0.0.1:5600 by default. The browser never calls this directly:
Next.js route handlers (apps/web/src/app/api/rag/*) forward the request with
the teacher's session token.
"""

from __future__ import annotations

import asyncio
import json
import logging
import time
import uuid
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, StreamingResponse

from .auth import AuthedUser, TokenVerifier, require_user
from .config import get_settings
from .embedding import Embedder
from .generation.providers import NOT_CONFIGURED, ProviderError, get_provider
from .generation.schemas import GenerateRequest, RetrieveRequest
from .generation.service import GenerationService
from .logging_setup import correlation_id, log_data, setup_logging
from .retrieval import hybrid_search
from .supa import Supabase, SupabaseError
from .worker import IngestionWorker

log = logging.getLogger("rag.api")


@asynccontextmanager
async def lifespan(app: FastAPI):
    s = get_settings()
    setup_logging(s.log_level, s.log_json)
    supa = Supabase(s)
    embedder = Embedder(s)
    app.state.settings = s
    app.state.supa = supa
    app.state.embedder = embedder
    app.state.verifier = TokenVerifier(s)
    app.state.generation = GenerationService(s, supa, embedder)
    app.state.worker = None
    app.state.started_at = time.time()

    missing = s.missing_supabase()
    if missing:
        log.error("missing settings in apps/rag/.env: %s. Ingestion and generation are disabled.", ", ".join(missing))
    try:
        p = get_provider(s)
        log.info("generation provider: %s", p.describe())
    except ProviderError as e:
        log.warning("generation provider not ready: %s", e.user_message)

    stop = asyncio.Event()
    load = asyncio.create_task(asyncio.to_thread(embedder.load))
    load.add_done_callback(lambda t: t.cancelled() or not t.exception() or log.error("embedding model failed to load: %s", t.exception()))
    background: list[asyncio.Task] = []

    if s.run_worker and not missing:
        worker = IngestionWorker(s, supa, embedder)
        app.state.worker = worker

        async def run_worker() -> None:
            try:
                await load
            except Exception:
                log.error("ingestion worker not started: the embedding model did not load")
                return
            await worker.run_forever(stop)

        background.append(asyncio.create_task(run_worker()))

    log.info("RAG service listening on http://%s:%s", s.host, s.port)
    try:
        yield
    finally:
        stop.set()
        for t in background:
            try:
                await asyncio.wait_for(t, timeout=10)
            except (TimeoutError, asyncio.CancelledError):
                t.cancel()
        await supa.aclose()


app = FastAPI(title="Parakh RAG", version="0.1.0", lifespan=lifespan)


# ---------------------------------------------------------------------------
# Middleware & errors
# ---------------------------------------------------------------------------


@app.middleware("http")
async def request_context(request: Request, call_next):
    rid = request.headers.get("x-request-id") or uuid.uuid4().hex[:12]
    token = correlation_id.set(rid)
    started = time.perf_counter()
    try:
        response = await call_next(request)
    except Exception:
        log.exception("unhandled error on %s %s", request.method, request.url.path)
        response = JSONResponse({"detail": "The RAG service hit an unexpected error. Its log has details."}, status_code=500)
    response.headers["x-request-id"] = rid
    if request.url.path != "/health":
        log_data(log, logging.INFO, f"{request.method} {request.url.path} {response.status_code}",
                 ms=round((time.perf_counter() - started) * 1000))
    correlation_id.reset(token)
    return response


@app.exception_handler(RequestValidationError)
async def validation_error(_: Request, exc: RequestValidationError):
    first = exc.errors()[0] if exc.errors() else {}
    msg = str(first.get("msg", "Invalid request.")).removeprefix("Value error, ")
    loc = ".".join(str(p) for p in first.get("loc", []) if p != "body")
    return JSONResponse({"detail": f"{loc}: {msg}" if loc and "Value error" not in str(first.get("msg")) else msg}, status_code=422)


def _supabase_http(e: SupabaseError) -> HTTPException:
    if e.status in (401, 403):
        return HTTPException(401, "Your session expired or was rejected by the database. Refresh and try again.")
    log.error("supabase error: %s (details: %s)", e, e.details)
    return HTTPException(502, "The database request failed. The RAG service log has details.")


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------


@app.get("/health")
async def health(request: Request):
    s = request.app.state.settings
    emb: Embedder = request.app.state.embedder
    worker: IngestionWorker | None = request.app.state.worker
    try:
        provider = get_provider(s).describe() | {"configured": True}
    except ProviderError as e:
        provider = {"provider": s.llm_provider, "configured": False, "message": e.user_message}
    missing = s.missing_supabase()
    return {
        "status": "ok" if emb.ready and not missing else "starting" if not emb.load_error and not missing else "degraded",
        "uptime_s": round(time.time() - request.app.state.started_at),
        "supabase": {"url": s.supabase_url or None, "missing": missing},
        "embedding": {"model": emb.model_name, "dim": emb.dim, "ready": emb.ready, "error": emb.load_error},
        "llm": provider,
        "worker": worker.status() if worker else {"running": False, "disabled": not s.run_worker, "missing_settings": missing},
    }


@app.post("/generate")
async def generate(req: GenerateRequest, request: Request, user: AuthedUser = Depends(require_user)):
    svc: GenerationService = request.app.state.generation
    try:
        prep = await svc.prepare(req, user)
    except ProviderError as e:
        raise HTTPException(503 if e.kind == "config" else 502, e.user_message or NOT_CONFIGURED) from e
    except SupabaseError as e:
        raise _supabase_http(e) from e

    async def body():
        async for ev in svc.stream(prep, user):
            yield json.dumps(ev, ensure_ascii=False, default=str) + "\n"

    return StreamingResponse(
        body(),
        media_type="application/x-ndjson",
        headers={"Cache-Control": "no-store", "X-Run-Id": prep.run_id, "X-Accel-Buffering": "no"},
    )


@app.post("/retrieve")
async def retrieve(req: RetrieveRequest, request: Request, user: AuthedUser = Depends(require_user)):
    emb: Embedder = request.app.state.embedder
    if not emb.ready:
        raise HTTPException(503, "The embedding model is still loading.")
    try:
        hits = await hybrid_search(request.app.state.supa, emb, user.token, req.query,
                                   [str(m) for m in req.material_ids] or None, k=req.k)
    except SupabaseError as e:
        raise _supabase_http(e) from e
    return {"query": req.query, "count": len(hits), "chunks": [h.public() for h in hits]}


@app.post("/ingest/wake")
async def wake(request: Request, user: AuthedUser = Depends(require_user)):
    worker: IngestionWorker | None = request.app.state.worker
    if worker is None:
        return {"woken": False, "reason": "worker not running in this process"}
    worker.wake()
    return {"woken": True}
