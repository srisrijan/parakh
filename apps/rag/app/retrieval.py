"""Retrieval over a teacher's ready materials.

All calls here use the teacher's own token, so RLS and auth.uid() scope
everything to their materials. (Calling match_chunks* with the secret key
returns nothing, because auth.uid() is null. Build-plan §3 gotcha.)
"""

from __future__ import annotations

import asyncio
import logging
from dataclasses import dataclass

from .embedding import Embedder, to_pgvector
from .supa import Supabase, in_list

log = logging.getLogger("rag.retrieval")

CHUNK_COLUMNS = "id,material_id,chunk_index,content,page_from,page_to,section_heading,token_count"


@dataclass
class RetrievedChunk:
    id: str
    material_id: str
    chunk_index: int
    content: str
    page_from: int | None
    page_to: int | None
    section_heading: str | None
    material_title: str | None = None
    similarity: float | None = None
    dense_rank: int | None = None
    keyword_rank: int | None = None
    rrf_score: float | None = None
    token_count: int | None = None

    def embed_text(self) -> str:
        """Same text the worker embedded for this chunk (see ingest/chunk.py)."""
        if self.section_heading:
            last = self.section_heading.split(" › ")[-1]
            if not self.content.startswith(last):
                return f"{self.section_heading}\n\n{self.content}"
        return self.content

    @property
    def pages(self) -> str | None:
        if self.page_from is None:
            return None
        if self.page_to is None or self.page_to == self.page_from:
            return str(self.page_from)
        return f"{self.page_from}–{self.page_to}"

    def public(self) -> dict:
        return {
            "id": self.id,
            "material_id": self.material_id,
            "material_title": self.material_title,
            "chunk_index": self.chunk_index,
            "page_from": self.page_from,
            "page_to": self.page_to,
            "section_heading": self.section_heading,
            "similarity": None if self.similarity is None else round(self.similarity, 4),
            "dense_rank": self.dense_rank,
            "keyword_rank": self.keyword_rank,
            "rrf_score": None if self.rrf_score is None else round(self.rrf_score, 5),
            "content": self.content,
        }


async def hybrid_search(
    supa: Supabase,
    embedder: Embedder,
    token: str,
    query: str,
    material_ids: list[str] | None,
    k: int = 8,
    candidates: int = 40,
) -> list[RetrievedChunk]:
    vec = await asyncio.to_thread(embedder.embed_query, query)
    rows = await supa.rpc(
        "match_chunks_hybrid",
        {
            "p_query_embedding": to_pgvector(vec),
            "p_query_text": query,
            "p_material_ids": material_ids or None,
            "p_match_count": k,
            "p_candidates": candidates,
        },
        token=token,
    )
    return [
        RetrievedChunk(
            id=r["chunk_id"],
            material_id=r["material_id"],
            material_title=r.get("material_title"),
            chunk_index=r["chunk_index"],
            content=r["content"],
            page_from=r.get("page_from"),
            page_to=r.get("page_to"),
            section_heading=r.get("section_heading"),
            similarity=r.get("similarity"),
            dense_rank=r.get("dense_rank"),
            keyword_rank=r.get("keyword_rank"),
            rrf_score=r.get("rrf_score"),
        )
        for r in rows or []
    ]


async def list_chunk_index(supa: Supabase, token: str, material_ids: list[str]) -> list[dict]:
    """id / material / order / size of every chunk in the materials (no text)."""
    out: list[dict] = []
    page = 1000
    offset = 0
    while True:
        rows = await supa.select(
            "material_chunks",
            {
                "select": "id,material_id,chunk_index,token_count",
                "material_id": in_list(material_ids),
                "order": "material_id.asc,chunk_index.asc",
                "limit": str(page),
                "offset": str(offset),
            },
            token=token,
        )
        out.extend(rows)
        if len(rows) < page:
            return out
        offset += page


async def fetch_chunks(supa: Supabase, token: str, ids: list[str], titles: dict[str, str] | None = None) -> list[RetrievedChunk]:
    if not ids:
        return []
    rows = await supa.select("material_chunks", {"select": CHUNK_COLUMNS, "id": in_list(ids)}, token=token)
    by_id = {r["id"]: r for r in rows}
    out = []
    for i in ids:
        r = by_id.get(i)
        if r is None:
            continue
        out.append(
            RetrievedChunk(
                id=r["id"],
                material_id=r["material_id"],
                chunk_index=r["chunk_index"],
                content=r["content"],
                page_from=r.get("page_from"),
                page_to=r.get("page_to"),
                section_heading=r.get("section_heading"),
                token_count=r.get("token_count"),
                material_title=(titles or {}).get(r["material_id"]),
            )
        )
    return out


def spread(items: list, n: int) -> list:
    """Pick n items evenly spaced across the list (keeps document order)."""
    if n >= len(items):
        return list(items)
    if n <= 0:
        return []
    step = len(items) / n
    return [items[int(i * step + step / 2)] for i in range(n)]
