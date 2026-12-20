"""Every SQL statement the service runs, behind one class.

Teacher-facing methods take the caller's JWT claims and run in
Database.as_user (row-level security applies). Worker, budget and audit
methods run in Database.service and are scoped explicitly.
Tests swap this class for an in-memory fake (tests/fakes.py).
"""

from __future__ import annotations

import json
from typing import Any

import numpy as np
from sqlalchemy import text

from .db import Database, parse_vector, vector_literal
from .models import ChunkRecord, ChunkRow, Job, Material

_CHUNK_COLS = (
    "c.id::text as id, c.material_id::text as material_id, m.title as material_title, c.chunk_index, c.content,"
    " c.page_from, c.page_to, c.section_heading, c.heading_path, c.source, c.token_count"
)


def _row_to_chunk(r: Any) -> ChunkRow:
    m = r._mapping
    return ChunkRow(
        id=str(m["id"] if "id" in m else m["chunk_id"]),
        material_id=str(m["material_id"]),
        material_title=m.get("material_title"),
        chunk_index=m["chunk_index"],
        content=m["content"],
        page_from=m.get("page_from"),
        page_to=m.get("page_to"),
        section_heading=m.get("section_heading"),
        heading_path=list(m.get("heading_path") or []),
        source=m.get("source") or "text",
        token_count=m.get("token_count"),
        similarity=m.get("similarity"),
        dense_rank=m.get("dense_rank"),
        keyword_rank=m.get("keyword_rank"),
        rrf_score=m.get("rrf_score"),
    )


class DatabaseError(Exception):
    """A database function refused (e.g. FORBIDDEN, MATERIAL_NOT_FOUND)."""


class Store:
    def __init__(self, db: Database):
        self.db = db

    # ------------------------------------------------------------------ worker

    async def claim_job(self, worker_id: str) -> Job | None:
        async with self.db.service() as c:
            r = (await c.execute(text("select * from public.claim_ingestion_job(:w)"), {"w": worker_id})).first()
        if r is None:
            return None
        m = r._mapping
        return Job(
            job_id=str(m["job_id"]),
            material_id=str(m["material_id"]),
            attempt=m["attempt"],
            owner_id=str(m["owner_id"]),
            title=m["title"],
            source_type=m["source_type"],
            storage_bucket=m["storage_bucket"],
            storage_path=m["storage_path"],
            mime_type=m["mime_type"],
            size_bytes=m["size_bytes"],
        )

    async def set_job_status(self, job_id: str, status: str, error: str | None = None, retryable: bool = False) -> str:
        async with self.db.service() as c:
            r = await c.execute(
                text(
                    "select public.update_ingestion_job(CAST(:j AS uuid), CAST(:s AS public.ingest_status), :e, :r)::text"
                ),
                {"j": job_id, "s": status, "e": error, "r": retryable},
            )
            return r.scalar_one()

    async def touch_job(self, job_id: str) -> None:
        async with self.db.service() as c:
            await c.execute(text("update public.ingestion_jobs set updated_at = now() where id = CAST(:j AS uuid)"), {"j": job_id})

    async def cached_vectors(self, owner_id: str, hashes: list[str], model: str) -> dict[str, np.ndarray]:
        """Vectors already computed for identical chunk text (same teacher, same model)."""
        if not hashes:
            return {}
        async with self.db.service() as c:
            rows = await c.execute(
                text(
                    "select distinct on (c.content_hash) c.content_hash, c.embedding::text as v"
                    " from public.material_chunks c join public.materials m on m.id = c.material_id"
                    " where m.owner_id = CAST(:o AS uuid) and c.embedding_model = :model"
                    " and c.embedding is not null and c.content_hash = any(CAST(:h AS text[]))"
                ),
                {"o": owner_id, "model": model, "h": hashes},
            )
            return {r.content_hash: parse_vector(r.v) for r in rows}

    async def replace_chunks(
        self, job: Job, chunks: list[ChunkRecord], model: str, page_count: int | None, note: str | None
    ) -> None:
        """Swap the material's chunks and mark it ready, all in one transaction."""
        async with self.db.service() as c:
            await c.execute(text("delete from public.material_chunks where material_id = CAST(:m AS uuid)"), {"m": job.material_id})
            if chunks:
                await c.execute(
                    text(
                        "insert into public.material_chunks (material_id, chunk_index, content, token_count, page_from,"
                        " page_to, section_heading, heading_path, source, content_hash, embedding, embedding_model, metadata)"
                        " values (CAST(:material_id AS uuid), :chunk_index, :content, :token_count, :page_from, :page_to,"
                        " :section_heading, CAST(:heading_path AS text[]), :source, :content_hash,"
                        " CAST(:embedding AS extensions.vector), :model, CAST(:metadata AS jsonb))"
                    ),
                    [
                        {
                            "material_id": job.material_id,
                            "chunk_index": ch.chunk_index,
                            "content": ch.content,
                            "token_count": ch.token_count,
                            "page_from": ch.page_from,
                            "page_to": ch.page_to,
                            "section_heading": ch.section_heading,
                            "heading_path": ch.heading_path,
                            "source": ch.source,
                            "content_hash": ch.content_hash,
                            "embedding": vector_literal(ch.vector),
                            "model": model,
                            "metadata": json.dumps({"chunker": "semantic-v1"}),
                        }
                        for ch in chunks
                    ],
                )
            await c.execute(
                text(
                    "select public.update_ingestion_job(CAST(:j AS uuid), 'ready'::public.ingest_status,"
                    " null, false, :n, :p)"
                ),
                {"j": job.job_id, "n": len(chunks), "p": page_count},
            )
            if note:
                await c.execute(
                    text("update public.materials set error_message = :note where id = CAST(:m AS uuid)"),
                    {"note": note, "m": job.material_id},
                )

    # ------------------------------------------------------------------ budget

    async def llm_requests_used(self) -> int:
        async with self.db.service() as c:
            r = await c.execute(
                text("select requests from public.rag_llm_usage where day = (now() at time zone 'utc')::date")
            )
            return r.scalar_one_or_none() or 0

    async def reserve_llm_request(self, limit: int) -> bool:
        """Count one LLM request against today's (UTC) limit. False when it's used up."""
        async with self.db.service() as c:
            r = await c.execute(
                text(
                    "insert into public.rag_llm_usage as u (day, requests) values ((now() at time zone 'utc')::date, 1)"
                    " on conflict (day) do update set requests = u.requests + 1, updated_at = now()"
                    " where u.requests + 1 <= :limit returning u.requests"
                ),
                {"limit": limit},
            )
            return r.first() is not None

    # ------------------------------------------------------------------ runs (audit)

    async def create_run(self, user_id: str, material_ids: list[str], params: dict, model: str, prompt_version: str) -> str:
        async with self.db.service() as c:
            r = await c.execute(
                text(
                    "insert into public.generation_runs (requested_by, kind, material_ids, params, model, prompt_version, status)"
                    " values (CAST(:u AS uuid), 'question_generation', CAST(:m AS uuid[]), CAST(:p AS jsonb), :model, :pv, 'running')"
                    " returning id::text"
                ),
                {"u": user_id, "m": material_ids, "p": json.dumps(params), "model": model, "pv": prompt_version},
            )
            return r.scalar_one()

    async def finish_run(
        self,
        run_id: str,
        status: str,
        retrieved_chunk_ids: list[str],
        input_tokens: int,
        output_tokens: int,
        latency_ms: int,
        error: str | None,
        result: dict,
    ) -> None:
        async with self.db.service() as c:
            await c.execute(
                text(
                    "update public.generation_runs set status = :s, retrieved_chunk_ids = CAST(:ids AS uuid[]),"
                    " input_tokens = :it, output_tokens = :ot, latency_ms = :ms, error_message = :e, finished_at = now(),"
                    " params = params || jsonb_build_object('result', CAST(:res AS jsonb))"
                    " where id = CAST(:r AS uuid)"
                ),
                {
                    "s": status,
                    "ids": retrieved_chunk_ids,
                    "it": input_tokens,
                    "ot": output_tokens,
                    "ms": latency_ms,
                    "e": error,
                    "res": json.dumps(result),
                    "r": run_id,
                },
            )

    # ------------------------------------------------------------------ teacher-scoped (RLS)

    async def is_teacher(self, claims: dict) -> bool:
        async with self.db.as_user(claims) as c:
            return bool((await c.execute(text("select public.is_teacher()"))).scalar_one())

    async def materials(self, claims: dict, ids: list[str]) -> list[Material]:
        async with self.db.as_user(claims) as c:
            rows = await c.execute(
                text(
                    "select id::text, title, status::text, chunk_count from public.materials"
                    " where id = any(CAST(:ids AS uuid[]))"
                ),
                {"ids": ids},
            )
            return [Material(id=r.id, title=r.title, status=r.status, chunk_count=r.chunk_count) for r in rows]

    async def material_chunks(self, claims: dict, material_ids: list[str]) -> list[ChunkRow]:
        async with self.db.as_user(claims) as c:
            rows = await c.execute(
                text(
                    f"select {_CHUNK_COLS} from public.material_chunks c join public.materials m on m.id = c.material_id"
                    " where c.material_id = any(CAST(:ids AS uuid[])) and m.status = 'ready'"
                    " order by c.material_id, c.chunk_index"
                ),
                {"ids": material_ids},
            )
            return [_row_to_chunk(r) for r in rows]

    async def chunks_by_ids(self, claims: dict, ids: list[str]) -> list[ChunkRow]:
        if not ids:
            return []
        async with self.db.as_user(claims) as c:
            rows = await c.execute(
                text(
                    f"select {_CHUNK_COLS} from public.material_chunks c join public.materials m on m.id = c.material_id"
                    " where c.id = any(CAST(:ids AS uuid[]))"
                ),
                {"ids": ids},
            )
            by_id = {r.id: _row_to_chunk(r) for r in rows}
            return [by_id[i] for i in ids if i in by_id]

    async def hybrid_search(
        self,
        claims: dict,
        query_text: str,
        query_vec: np.ndarray,
        material_ids: list[str] | None,
        k: int,
        candidates: int,
    ) -> list[ChunkRow]:
        async with self.db.as_user(claims) as c:
            rows = await c.execute(
                text(
                    "select * from public.match_chunks_hybrid(CAST(:v AS extensions.vector), :q,"
                    " CAST(:ids AS uuid[]), :k, :cand, 60)"
                ),
                {"v": vector_literal(query_vec), "q": query_text, "ids": material_ids or None, "k": k, "cand": candidates},
            )
            return [_row_to_chunk(r) for r in rows]

    async def chunk_vectors(self, claims: dict, ids: list[str]) -> dict[str, np.ndarray]:
        if not ids:
            return {}
        async with self.db.as_user(claims) as c:
            rows = await c.execute(
                text("select id::text, embedding::text as v from public.material_chunks where id = any(CAST(:ids AS uuid[]))"),
                {"ids": ids},
            )
            return {r.id: parse_vector(r.v) for r in rows if r.v is not None}

    async def existing_stems(self, claims: dict, material_ids: list[str] | None) -> list[str]:
        """Recent question texts of this teacher, for the duplicate check."""
        async with self.db.as_user(claims) as c:
            rows = await c.execute(
                text(
                    "select stem from public.questions where owner_id = auth.uid() and is_latest"
                    " and coalesce(review_status::text, '') <> 'rejected'"
                    " and (CAST(:ids AS uuid[]) is null or material_id = any(CAST(:ids AS uuid[])))"
                    " order by created_at desc limit 500"
                ),
                {"ids": material_ids or None},
            )
            return [r.stem for r in rows]

    async def load_question(self, claims: dict, question_id: str) -> dict | None:
        async with self.db.as_user(claims) as c:
            r = (
                await c.execute(
                    text(
                        "select id::text, type::text, difficulty::text, stem, material_id::text, folder_id::text,"
                        " coalesce(grounding_chunk_ids, '{}')::text[] as chunk_ids, source::text"
                        " from public.questions where id = CAST(:id AS uuid)"
                    ),
                    {"id": question_id},
                )
            ).first()
            return dict(r._mapping) if r else None

    async def save_question(
        self,
        claims: dict,
        draft: dict,
        run_id: str,
        material_id: str | None,
        chunk_ids: list[str],
        needs_review: bool,
        ai_meta: dict,
    ) -> str:
        try:
            async with self.db.as_user(claims) as c:
                r = await c.execute(
                    text(
                        "select public.save_generated_question(CAST(:d AS jsonb), CAST(:r AS uuid), CAST(:m AS uuid),"
                        " CAST(:c AS uuid[]), :n, CAST(:meta AS jsonb))::text"
                    ),
                    {
                        "d": json.dumps(draft),
                        "r": run_id,
                        "m": material_id,
                        "c": chunk_ids,
                        "n": needs_review,
                        "meta": json.dumps(ai_meta),
                    },
                )
                return r.scalar_one()
        except Exception as e:  # raise exception 'X' in plpgsql arrives as a driver error
            raise DatabaseError(str(getattr(e, "orig", e))) from e

    async def reject_question(self, claims: dict, question_id: str) -> None:
        async with self.db.as_user(claims) as c:
            await c.execute(
                text(
                    "update public.questions set review_status = 'rejected'"
                    " where id = CAST(:id AS uuid) and source = 'ai_generated' and not is_active"
                ),
                {"id": question_id},
            )
