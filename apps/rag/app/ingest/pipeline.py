"""One ingestion job: download → extract → clean → chunk → embed → write.

Stages are written to the material as they happen (queued → extracting →
chunking → embedding → ready / failed), and the web app shows them live.
The final write swaps all of the material's chunks and marks it ready in one
transaction, so a material is never half-updated.
"""

from __future__ import annotations

import asyncio
import logging
import time

import numpy as np

from ..config import Settings
from ..embedding import DOCUMENT
from ..models import Job
from . import IngestError, PermanentError, RetryableError
from .clean import remove_running_lines
from .extract import SUPPORTED, extract
from .storage import download

log = logging.getLogger(__name__)


def _pages_note(skipped: list[int]) -> str | None:
    if not skipped:
        return None
    if len(skipped) == 1:
        return f"Page {skipped[0]} was skipped: it couldn't be read (handwritten or unclear scan)."
    shown = ", ".join(str(p) for p in skipped[:15]) + ("…" if len(skipped) > 15 else "")
    return f"{len(skipped)} pages were skipped ({shown}): they couldn't be read (handwritten or unclear scan)."


class Pipeline:
    def __init__(self, settings: Settings, store, embedder, chunker, page_reader, fetch=None):
        self.s = settings
        self.store = store
        self.embedder = embedder
        self.chunker = chunker
        self.page_reader = page_reader
        self._fetch = fetch or (lambda job: download(settings, job.storage_bucket, job.storage_path))

    async def run(self, job: Job) -> dict:
        """Process one claimed job. Never raises: failures are written to the job."""
        t0 = time.monotonic()
        try:
            stats = await self._run(job)
            stats["seconds"] = round(time.monotonic() - t0, 1)
            log.info("material %s ready: %s", job.material_id, stats)
            return stats
        except IngestError as e:
            status = await self.store.set_job_status(job.job_id, "failed", e.message, e.retryable)
            log.warning("material %s %s: %s", job.material_id, "requeued" if status == "queued" else "failed", e.message)
            return {"error": e.message}
        except Exception as e:  # bug or unexpected outage: retry, the teacher sees a short note
            log.exception("material %s: unexpected error", job.material_id)
            msg = f"Something went wrong while processing ({type(e).__name__})."
            try:
                await self.store.set_job_status(job.job_id, "failed", msg, True)
            except Exception:
                log.exception("couldn't record the failure for job %s", job.job_id)
            return {"error": msg}

    async def _run(self, job: Job) -> dict:
        kind = (job.source_type or "").lower()
        if kind not in SUPPORTED:
            extract(b"", kind, self.s)  # raises the readable PermanentError for this type
        if not job.storage_path:
            raise PermanentError("This material has no uploaded file.")
        if job.size_bytes and job.size_bytes > self.s.max_file_mb * 1024 * 1024:
            raise PermanentError(f"The file is larger than {self.s.max_file_mb} MB.")

        data = await self._fetch(job)
        extracted = await asyncio.to_thread(extract, data, kind, self.s, self.page_reader)
        pages = remove_running_lines(extracted.pages) if kind == "pdf" else extracted.pages
        if not pages:
            raise PermanentError("No text was left after removing headers and footers.")

        await self.store.set_job_status(job.job_id, "chunking")
        chunks = await asyncio.to_thread(self.chunker.chunk, pages)
        if not chunks:
            raise PermanentError("The file has too little text to make questions from.")

        await self.store.set_job_status(job.job_id, "embedding")
        model = self.embedder.model_name
        try:
            cached = await self.store.cached_vectors(job.owner_id, [c.content_hash for c in chunks], model)
        except Exception:
            log.warning("embedding cache lookup failed; embedding everything", exc_info=True)
            cached = {}
        todo = [c for c in chunks if c.content_hash not in cached]
        if todo:
            vecs = await asyncio.to_thread(self.embedder.embed, [c.embed_text for c in todo], DOCUMENT)
            for c, v in zip(todo, vecs):
                c.vector = v
        for c in chunks:
            if c.vector is None:
                c.vector = cached[c.content_hash]
            if c.vector is None or len(c.vector) != self.s.embedding_dim or not np.all(np.isfinite(c.vector)):
                raise RetryableError("An embedding came out invalid.")

        try:
            await self.store.replace_chunks(job, chunks, model, extracted.page_count, _pages_note(extracted.skipped_pages))
        except Exception as e:
            if "foreign key" in str(e).lower():
                raise PermanentError("The material was deleted while it was being processed.") from e
            raise RetryableError("Couldn't save the processed material. It will be retried.") from e

        return {
            "pages": extracted.page_count,
            "skipped_pages": extracted.skipped_pages,
            "ocr_pages": sum(1 for p in pages if p.source == "ocr"),
            "chunks": len(chunks),
            "embedded": len(todo),
            "from_cache": len(chunks) - len(todo),
            **getattr(self.chunker, "last_stats", {}),
        }
