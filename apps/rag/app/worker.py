"""Ingestion worker: polls public.ingestion_jobs and processes one job at a time.

Runs inside the API process by default (RUN_WORKER=true), or on its own:

    .venv/bin/python -m app.worker

Only outgoing connections to Supabase are needed, so it works on a laptop
behind NAT with no open port. While the laptop is off, uploads simply stay
'queued' and are picked up on the next start.
"""

from __future__ import annotations

import asyncio
import logging
import signal
from datetime import UTC, datetime

from .config import Settings, get_settings
from .embedding import Embedder
from .ingest.pipeline import ClaimedJob, IngestionPipeline
from .logging_setup import setup_logging
from .supa import Supabase, SupabaseError

log = logging.getLogger("rag.worker")


class IngestionWorker:
    def __init__(self, settings: Settings, supa: Supabase, embedder: Embedder):
        self.s = settings
        self.supa = supa
        self.pipeline = IngestionPipeline(settings, supa, embedder)
        self.running = False
        self.last_poll: datetime | None = None
        self.last_error: str | None = None
        self.current_job: str | None = None
        self.processed = 0
        self._wake = asyncio.Event()

    def wake(self) -> None:
        """Skip the rest of the poll interval (e.g. right after an upload)."""
        self._wake.set()

    def status(self) -> dict:
        return {
            "running": self.running,
            "worker_id": self.s.worker_id,
            "last_poll": self.last_poll.isoformat() if self.last_poll else None,
            "current_job": self.current_job,
            "processed": self.processed,
            "last_error": self.last_error,
        }

    async def claim(self) -> ClaimedJob | None:
        rows = await self.supa.rpc(
            "claim_ingestion_job",
            {"p_worker_id": self.s.worker_id, "p_stale_after": f"{self.s.worker_stale_minutes} minutes"},
        )
        return ClaimedJob.from_row(rows[0]) if rows else None

    async def run_forever(self, stop: asyncio.Event) -> None:
        self.running = True
        backoff = self.s.worker_poll_seconds
        log.info("ingestion worker %s started (poll every %.0fs)", self.s.worker_id, self.s.worker_poll_seconds)
        try:
            while not stop.is_set():
                self.last_poll = datetime.now(UTC)
                try:
                    job = await self.claim()
                    self.last_error = None
                    backoff = self.s.worker_poll_seconds
                except SupabaseError as e:
                    self.last_error = str(e)
                    if e.status in (401, 403):
                        log.error("cannot claim jobs: %s. Check SUPABASE_SECRET_KEY in apps/rag/.env", e)
                    else:
                        log.warning("claim failed: %s", e)
                    job = None
                    backoff = min(backoff * 2, 60)
                except Exception as e:  # network down, DNS, …
                    self.last_error = f"{type(e).__name__}: {e}"
                    log.warning("claim failed: %s", self.last_error)
                    job = None
                    backoff = min(backoff * 2, 60)

                if job is not None:
                    self.current_job = job.job_id
                    try:
                        await self.pipeline.run(job)
                        self.processed += 1
                    finally:
                        self.current_job = None
                    continue  # there may be more queued work: claim again right away

                self._wake.clear()
                try:
                    await asyncio.wait_for(self._wait_any(stop), timeout=backoff)
                except TimeoutError:
                    pass
        finally:
            self.running = False
            log.info("ingestion worker stopped")

    async def _wait_any(self, stop: asyncio.Event) -> None:
        stop_task = asyncio.create_task(stop.wait())
        wake_task = asyncio.create_task(self._wake.wait())
        try:
            await asyncio.wait({stop_task, wake_task}, return_when=asyncio.FIRST_COMPLETED)
        finally:
            for t in (stop_task, wake_task):
                t.cancel()


async def _main() -> None:
    s = get_settings()
    setup_logging(s.log_level, s.log_json)
    missing = s.missing_supabase()
    if missing:
        raise SystemExit(f"Missing in apps/rag/.env: {', '.join(missing)}")
    supa = Supabase(s)
    embedder = Embedder(s)
    await asyncio.to_thread(embedder.load)
    stop = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        loop.add_signal_handler(sig, stop.set)
    try:
        await IngestionWorker(s, supa, embedder).run_forever(stop)
    finally:
        await supa.aclose()


if __name__ == "__main__":
    asyncio.run(_main())
