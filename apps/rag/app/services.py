"""Builds the service objects once (API process or standalone worker)."""

from __future__ import annotations

from dataclasses import dataclass

from .config import Settings
from .db import Database, create_engine
from .embedding import LocalEmbedder
from .generation.llm import LLMClient
from .generation.service import Generator
from .ingest.chunk import Chunker
from .ingest.ocr import PageReader
from .ingest.pipeline import Pipeline
from .store import Store
from .worker import Worker


@dataclass
class Services:
    settings: Settings
    db: Database | None
    store: Store | None
    embedder: LocalEmbedder
    worker: Worker | None
    generator: Generator | None

    async def close(self) -> None:
        if self.worker:
            await self.worker.stop()
        if self.db:
            await self.db.close()


def build_services(s: Settings) -> Services:
    s.cache_dir.mkdir(parents=True, exist_ok=True)
    embedder = LocalEmbedder(s.embedding_model, s.embedding_dim, str(s.cache_dir), s.embedding_threads, s.embedding_batch_size)
    if not s.database_url.strip():
        return Services(s, None, None, embedder, None, None)
    db = Database(create_engine(s.database_url))
    store = Store(db)
    chunker = Chunker(s, embedder)
    reader = PageReader(s.ocr_dpi, s.ocr_min_words, s.ocr_min_confidence, s.ocr_min_word_ratio)
    pipeline = Pipeline(s, store, embedder, chunker, reader)
    worker = Worker(store, pipeline, s.worker_poll_seconds, embedder)
    generator = Generator(s, store, embedder, LLMClient(s, store))
    return Services(s, db, store, embedder, worker, generator)
