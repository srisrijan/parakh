"""Local embeddings: nomic-embed-text-v1.5 (768-d) through fastembed (ONNX, CPU).

Decided: one local model for both jobs, semantic boundary detection while
chunking and the stored chunk vectors. Free, offline after the first download,
no rate limits.

nomic needs a task prefix on every input. Forgetting it quietly hurts
retrieval, so the prefixes live only here:
  search_document: stored chunks      search_query: what a teacher searches for
  clustering:      sentence comparison while chunking
"""

from __future__ import annotations

import logging
import threading
from typing import Protocol, Sequence

import numpy as np

log = logging.getLogger(__name__)

DOCUMENT = "search_document: "
QUERY = "search_query: "
CLUSTERING = "clustering: "


class Embedder(Protocol):
    model_name: str
    dim: int

    def embed(self, texts: Sequence[str], prefix: str) -> np.ndarray: ...


def normalize(m: np.ndarray) -> np.ndarray:
    m = np.asarray(m, dtype=np.float32)
    if m.ndim == 1:
        n = np.linalg.norm(m)
        return m / n if n else m
    norms = np.linalg.norm(m, axis=1, keepdims=True)
    norms[norms == 0] = 1.0
    return m / norms


class LocalEmbedder:
    """Thread-safe, lazily loaded fastembed model. Call load() once at start-up."""

    def __init__(self, model_name: str, dim: int, cache_dir: str, threads: int | None = None, batch_size: int = 16):
        self.model_name = model_name
        self.dim = dim
        self.cache_dir = cache_dir
        self.threads = threads
        self.batch_size = batch_size
        self._model = None
        self._lock = threading.Lock()
        self.error: str | None = None

    @property
    def ready(self) -> bool:
        return self._model is not None

    def load(self) -> None:
        with self._lock:
            if self._model is not None:
                return
            try:
                from fastembed import TextEmbedding

                log.info("loading embedding model %s (first start downloads it, ~550 MB)", self.model_name)
                self._model = TextEmbedding(self.model_name, cache_dir=self.cache_dir, threads=self.threads)
                probe = next(iter(self._model.embed([QUERY + "probe"])))
                if len(probe) != self.dim:
                    raise RuntimeError(f"{self.model_name} returns {len(probe)} dims, the database expects {self.dim}")
                self.error = None
                log.info("embedding model ready")
            except Exception as e:  # surfaced on /health
                self._model = None
                self.error = f"Couldn't load the embedding model: {e}"
                log.exception("embedding model failed to load")
                raise

    def embed(self, texts: Sequence[str], prefix: str) -> np.ndarray:
        if not texts:
            return np.zeros((0, self.dim), dtype=np.float32)
        if self._model is None:
            self.load()
        with self._lock:  # onnxruntime sessions are not re-entrant across our threads
            vecs = list(self._model.embed([prefix + t for t in texts], batch_size=self.batch_size))
        return normalize(np.vstack(vecs))
