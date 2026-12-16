"""One ingestion job: download → extract → chunk → embed → write chunks.

Status moves queued → extracting → chunking → embedding → ready (or failed)
through update_ingestion_job(), which updates the job and the material in
one transaction, so the library page always shows the real stage.

Errors:
  ExtractionError / IngestError(permanent=True) → failed now, message shown
      to the teacher as written (scanned PDF, wrong file type, …).
  anything else → retried (max_attempts = 3 on the job) with a short note.
"""

from __future__ import annotations

import asyncio
import logging
import time
from dataclasses import dataclass

from ..config import Settings
from ..embedding import Embedder, to_pgvector
from ..logging_setup import correlation_id, log_data
from ..supa import Supabase, SupabaseError
from .chunk import Chunk, chunk_blocks
from .extract import SUPPORTED, ExtractionError, extract

log = logging.getLogger("rag.ingest")


class IngestError(Exception):
    def __init__(self, user_message: str, permanent: bool):
        super().__init__(user_message)
        self.user_message = user_message
        self.permanent = permanent


@dataclass
class ClaimedJob:
    job_id: str
    material_id: str
    attempt: int
    owner_id: str
    title: str
    source_type: str
    storage_bucket: str
    storage_path: str | None
    mime_type: str | None
    size_bytes: int | None

    @classmethod
    def from_row(cls, row: dict) -> ClaimedJob:
        return cls(**{k: row.get(k) for k in cls.__dataclass_fields__})


class IngestionPipeline:
    def __init__(self, settings: Settings, supa: Supabase, embedder: Embedder):
        self.s = settings
        self.supa = supa
        self.embedder = embedder

    async def _stage(self, job: ClaimedJob, status: str, **kw) -> str:
        args = {"p_job_id": job.job_id, "p_status": status}
        args.update({f"p_{k}": v for k, v in kw.items()})
        return await self.supa.rpc("update_ingestion_job", args)

    async def run(self, job: ClaimedJob) -> str:
        """Process one claimed job. Returns the final status written."""
        token = correlation_id.set(f"job:{job.job_id}")
        started = time.perf_counter()
        log_data(log, logging.INFO, "ingestion started", material=job.material_id, title=job.title,
                 type=job.source_type, attempt=job.attempt)
        try:
            chunks, page_count = await self._process(job)
            status = await self._stage(job, "ready", chunk_count=len(chunks), page_count=page_count)
            log_data(log, logging.INFO, "ingestion finished", material=job.material_id, chunks=len(chunks),
                     pages=page_count, seconds=round(time.perf_counter() - started, 1))
            return status
        except (ExtractionError, IngestError) as e:
            permanent = getattr(e, "permanent", True)
            log_data(log, logging.WARNING, "ingestion failed", material=job.material_id, reason=e.user_message,
                     permanent=permanent)
            return await self._stage(job, "failed", error=e.user_message, retryable=not permanent)
        except Exception as e:
            log.exception("ingestion crashed for material %s", job.material_id)
            note = f"Unexpected error ({type(e).__name__}). The service log has details."
            try:
                return await self._stage(job, "failed", error=note, retryable=True)
            except Exception:
                log.exception("could not record the failure; the job will be retried once it goes stale")
                return "failed"
        finally:
            correlation_id.reset(token)

    async def _process(self, job: ClaimedJob) -> tuple[list[Chunk], int | None]:
        if job.source_type not in SUPPORTED:
            raise IngestError(
                f"“{job.source_type}” materials cannot be processed yet. Upload a PDF, DOCX, PPTX, TXT or MD file.",
                permanent=True,
            )
        if not job.storage_path:
            raise IngestError("This material has no uploaded file to process.", permanent=True)
        if job.size_bytes and job.size_bytes > self.s.max_file_mb * 1024 * 1024:
            raise IngestError(f"This file is larger than {self.s.max_file_mb} MB.", permanent=True)

        # 1. Download
        try:
            data = await self.supa.download(job.storage_bucket or "materials", job.storage_path)
        except SupabaseError as e:
            if e.status in (400, 404):
                raise IngestError("The uploaded file is missing from storage. Upload it again.", permanent=True) from e
            raise IngestError(f"Could not download the file ({e.status}).", permanent=False) from e

        # 2. Extract (CPU-bound → thread)
        doc = await asyncio.to_thread(extract, data, job.source_type)
        log_data(log, logging.INFO, "extracted", blocks=len(doc.blocks), pages=doc.page_count, **doc.stats)

        # 3. Chunk
        await self._stage(job, "chunking", page_count=doc.page_count)
        chunks = chunk_blocks(
            doc.blocks,
            target=self.s.chunk_target_tokens,
            max_tokens=self.s.chunk_max_tokens,
            min_tokens=self.s.chunk_min_tokens,
            overlap_ratio=self.s.chunk_overlap_ratio,
        )
        if not chunks:
            raise IngestError("No readable text was found in this file.", permanent=True)
        log_data(log, logging.INFO, "chunked", chunks=len(chunks),
                 avg_tokens=round(sum(c.token_count for c in chunks) / len(chunks)),
                 with_heading=sum(1 for c in chunks if c.section_heading))

        # 4. Embed (CPU-bound → thread)
        await self._stage(job, "embedding")
        t0 = time.perf_counter()
        vectors = await asyncio.to_thread(self.embedder.embed_documents, [c.embed_text() for c in chunks])
        log_data(log, logging.INFO, "embedded", chunks=len(chunks), seconds=round(time.perf_counter() - t0, 1))

        # 5. Write: replace any chunks from an earlier run of this material.
        #    Retrieval ignores materials that are not 'ready', so a half-written
        #    set is never visible.
        await self.supa.delete("material_chunks", {"material_id": f"eq.{job.material_id}"})
        rows = [
            {
                "material_id": job.material_id,
                "chunk_index": c.index,
                "content": c.content,
                "token_count": c.token_count,
                "page_from": c.page_from,
                "page_to": c.page_to,
                "section_heading": c.section_heading,
                "embedding": to_pgvector(v),
                "embedding_model": self.embedder.model_name,
                "metadata": {"headings": c.headings[:20], "overlap_tokens": c.overlap_tokens},
            }
            for c, v in zip(chunks, vectors, strict=True)
        ]
        size = self.s.insert_batch_size
        for i in range(0, len(rows), size):
            await self.supa.insert("material_chunks", rows[i : i + size])
        return chunks, doc.page_count
