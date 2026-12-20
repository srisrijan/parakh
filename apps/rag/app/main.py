"""FastAPI app. Routes match what the web app's /api/rag/* proxies expect.

  GET  /health        service state for the web app's status notices (no auth, no DB)
  POST /generate      GenerateRequest → NDJSON stream (run, warning, question, done)
  POST /retrieve      {query, material_ids?, k?} → hybrid search results (debugging)
  POST /ingest/wake   ask the worker to look at the queue now
"""

from __future__ import annotations

import asyncio
import json
import logging
import uuid
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field

from .auth import require_user
from .config import get_settings
from .embedding import QUERY
from .generation.schemas import GenerateRequest
from .logging_setup import request_id, setup_logging
from .services import Services, build_services

log = logging.getLogger("app")


class RetrieveRequest(BaseModel):  # module level: FastAPI resolves string annotations from module globals
    query: str = Field(min_length=1, max_length=500)
    material_ids: list[uuid.UUID] = Field(default_factory=list)
    k: int = Field(default=8, ge=1, le=50)


def create_app(services: Services | None = None) -> FastAPI:
    settings = services.settings if services else get_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        setup_logging(settings.log_level, settings.log_json)
        svc = services or build_services(settings)
        app.state.svc = svc
        if services is None:
            # Load the embedding model in the background; /health reports progress.
            app.state.loader = asyncio.create_task(asyncio.to_thread(_safe_load, svc))
            if svc.worker and settings.run_worker:
                svc.worker.start()
        missing = settings.missing_supabase()
        if missing:
            log.warning("missing settings: %s (ingestion and generation are off)", ", ".join(missing))
        if not settings.llm_configured:
            log.warning("OPENROUTER_API_KEY is not set: question generation is off")
        yield
        await svc.close()

    app = FastAPI(title="Parakh RAG", version="0.2.0", lifespan=lifespan)

    @app.middleware("http")
    async def _request_id(request: Request, call_next):
        token = request_id.set(request.headers.get("x-request-id") or uuid.uuid4().hex[:8])
        try:
            return await call_next(request)
        finally:
            request_id.reset(token)

    @app.exception_handler(RequestValidationError)
    async def _validation(_: Request, exc: RequestValidationError):
        first = exc.errors()[0] if exc.errors() else {}
        msg = str(first.get("msg", "Invalid request.")).removeprefix("Value error, ")
        where = ".".join(str(x) for x in first.get("loc", [])[1:])
        return JSONResponse({"detail": f"{msg} ({where})" if where and not msg.endswith(".") else msg}, status_code=422)

    def svc(request: Request) -> Services:
        return request.app.state.svc

    def need_db(s: Services) -> None:
        if s.store is None:
            raise HTTPException(503, "The question generator is missing its database settings: " + ", ".join(settings.missing_supabase()))

    @app.get("/health")
    async def health(request: Request):
        s = svc(request)
        missing = settings.missing_supabase()
        w = s.worker
        llm = {"provider": "openrouter", "model": settings.llm_model, "configured": settings.llm_configured}
        if not settings.llm_configured:
            llm["message"] = "Add OPENROUTER_API_KEY to apps/rag/.env."
        ok = not missing and s.embedder.ready and settings.llm_configured
        return {
            "status": "ok" if ok else ("starting" if not s.embedder.ready and not s.embedder.error else "degraded"),
            "supabase": {"missing": missing},
            "embedding": {"model": settings.embedding_model, "ready": s.embedder.ready, "error": s.embedder.error},
            "llm": llm,
            "worker": {
                "running": bool(w and w.running),
                "current_job": w.current_job if w else None,
                "processed": w.processed if w else 0,
                "last_error": w.last_error if w else None,
                "disabled": not settings.run_worker,
                "missing_settings": missing,
            },
        }

    @app.post("/generate")
    async def generate(body: GenerateRequest, request: Request, claims: dict = Depends(require_user)):
        s = svc(request)
        need_db(s)
        prepared = await s.generator.prepare(body, claims)

        async def lines():
            async for event in s.generator.stream(prepared, claims["sub"], request.is_disconnected):
                yield json.dumps(event, ensure_ascii=False) + "\n"

        return StreamingResponse(lines(), media_type="application/x-ndjson", headers={"cache-control": "no-store", "x-accel-buffering": "no"})

    @app.post("/retrieve")
    async def retrieve(body: RetrieveRequest, request: Request, claims: dict = Depends(require_user)):
        s = svc(request)
        need_db(s)
        if not s.embedder.ready:
            raise HTTPException(503, "The search model is still loading.")
        qv = (await asyncio.to_thread(s.embedder.embed, [body.query], QUERY))[0]
        rows = await s.store.hybrid_search(
            claims, body.query, qv, [str(m) for m in body.material_ids] or None, body.k, settings.retrieval_candidates
        )
        return {
            "results": [
                {
                    "chunk_id": r.id, "material_id": r.material_id, "material_title": r.material_title,
                    "pages": r.pages, "section": r.section_heading, "source": r.source,
                    "similarity": r.similarity, "dense_rank": r.dense_rank, "keyword_rank": r.keyword_rank,
                    "rrf_score": r.rrf_score, "content": r.content,
                }
                for r in rows
            ]
        }

    @app.post("/ingest/wake")
    async def wake(request: Request, _: dict = Depends(require_user)):
        s = svc(request)
        if s.worker:
            s.worker.wake()
        return {"woken": bool(s.worker and s.worker.running)}

    return app


def _safe_load(svc: Services) -> None:
    try:
        svc.embedder.load()
    except Exception:
        pass  # error kept on the embedder, shown on /health


app = create_app()
