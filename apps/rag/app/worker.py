"""Ingestion worker: claims jobs from public.ingestion_jobs and processes them.

The queue lives in Postgres (no Redis): a trigger adds a job for every new
material; claim_ingestion_job() hands out the oldest one with
FOR UPDATE SKIP LOCKED, retries up to 3 times and takes over jobs a crashed
worker left behind (untouched for 15 minutes). While a job runs, a heartbeat
keeps it from looking abandoned.

Runs inside the API process by default (RUN_WORKER=true, one copy of the
embedding model in memory) or on its own: `python -m app.worker`.
"""

from __future__ import annotations

import asyncio
import logging
import os
import socket

log = logging.getLogger(__name__)


class Worker:
    def __init__(self, store, pipeline, poll_seconds: float = 3.0, embedder=None):
        self.store = store
        self.pipeline = pipeline
        self.poll_seconds = poll_seconds
        self.embedder = embedder
        self.worker_id = f"{socket.gethostname()}:{os.getpid()}"
        self._wake = asyncio.Event()
        self._task: asyncio.Task | None = None
        self.running = False
        self.current_job: str | None = None
        self.processed = 0
        self.last_error: str | None = None

    def wake(self) -> None:
        self._wake.set()

    def start(self) -> None:
        self._task = asyncio.create_task(self.run_forever(), name="ingestion-worker")

    async def stop(self) -> None:
        if self._task:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass

    async def _heartbeat(self, job_id: str) -> None:
        while True:
            await asyncio.sleep(60)
            try:
                await self.store.touch_job(job_id)
            except Exception:
                log.warning("heartbeat failed for job %s", job_id, exc_info=True)

    async def run_once(self) -> bool:
        """Claim and process one job. True if there was one."""
        job = await self.store.claim_job(self.worker_id)
        if job is None:
            return False
        self.current_job = job.material_id
        log.info("processing material %s (%s, attempt %d)", job.material_id, job.title, job.attempt)
        beat = asyncio.create_task(self._heartbeat(job.job_id))
        try:
            result = await self.pipeline.run(job)
            self.last_error = result.get("error")
            self.processed += 1
        finally:
            beat.cancel()
            self.current_job = None
        return True

    async def run_forever(self) -> None:
        self.running = True
        try:
            if self.embedder is not None and not self.embedder.ready:
                await asyncio.to_thread(self.embedder.load)
            while True:
                try:
                    while await self.run_once():
                        pass
                except asyncio.CancelledError:
                    raise
                except Exception as e:  # database unreachable etc.: wait and try again
                    self.last_error = f"{type(e).__name__}: {e}"[:300]
                    log.warning("worker loop error: %s", self.last_error)
                self._wake.clear()
                try:
                    await asyncio.wait_for(self._wake.wait(), timeout=self.poll_seconds)
                except asyncio.TimeoutError:
                    pass
        finally:
            self.running = False


async def _main() -> None:
    from .config import get_settings
    from .logging_setup import setup_logging
    from .services import build_services

    s = get_settings()
    setup_logging(s.log_level, s.log_json)
    missing = s.missing_supabase()
    if missing:
        raise SystemExit(f"Missing settings in apps/rag/.env: {', '.join(missing)}")
    services = build_services(s)
    worker = services.worker
    try:
        await worker.run_forever()
    finally:
        await services.close()


if __name__ == "__main__":
    asyncio.run(_main())
