"""Local embeddings with fastembed (ONNX, CPU). D-10: nomic-embed-text-v1.5, 768 dims.

nomic models need a task prefix: "search_document: " for chunks and
"search_query: " for queries. Mixing them up does not error, it just makes
retrieval quietly worse, so both live here and nowhere else.
"""

from __future__ import annotations

import logging
import threading
import time
from collections.abc import Sequence

import numpy as np

from .config import Settings

log = logging.getLogger("rag.embed")

DOC_PREFIX = "search_document: "
QUERY_PREFIX = "search_query: "


class Embedder:
    def __init__(self, settings: Settings):
        self.s = settings
        self.model_name = settings.embedding_model
        self.dim = settings.embedding_dim
        self._model = None
        self._lock = threading.Lock()
        self.load_error: str | None = None

    @property
    def ready(self) -> bool:
        return self._model is not None

    def load(self):
        """Load (and on first run download, ~520 MB) the model. Thread-safe."""
        if self._model is not None:
            return self._model
        with self._lock:
            if self._model is None:
                from fastembed import TextEmbedding  # heavy import, keep lazy

                started = time.perf_counter()
                self.s.embedding_cache_dir.mkdir(parents=True, exist_ok=True)
                try:
                    model = TextEmbedding(
                        self.model_name,
                        cache_dir=str(self.s.embedding_cache_dir),
                        threads=self.s.embedding_threads,
                    )
                except Exception as e:  # surfaced by /health
                    self.load_error = f"{type(e).__name__}: {e}"
                    raise
                probe = next(iter(model.embed([DOC_PREFIX + "probe"])))
                if len(probe) != self.dim:
                    raise RuntimeError(
                        f"{self.model_name} returns {len(probe)} dims but EMBEDDING_DIM={self.dim}. "
                        "The database column is vector(768); see docs/rag/TROUBLESHOOTING.md."
                    )
                self._model = model
                self.load_error = None
                log.info("embedding model %s loaded in %.1fs", self.model_name, time.perf_counter() - started)
        return self._model

    @staticmethod
    def _normalize(vectors: np.ndarray) -> np.ndarray:
        norms = np.linalg.norm(vectors, axis=1, keepdims=True)
        norms[norms == 0] = 1.0
        return vectors / norms

    def _embed(self, texts: Sequence[str]) -> np.ndarray:
        model = self.load()
        out = np.array(list(model.embed(list(texts), batch_size=self.s.embedding_batch_size)), dtype=np.float32)
        return self._normalize(out)

    def embed_documents(self, texts: Sequence[str]) -> np.ndarray:
        if not texts:
            return np.zeros((0, self.dim), dtype=np.float32)
        return self._embed([DOC_PREFIX + t for t in texts])

    def embed_queries(self, texts: Sequence[str]) -> np.ndarray:
        if not texts:
            return np.zeros((0, self.dim), dtype=np.float32)
        return self._embed([QUERY_PREFIX + t for t in texts])

    def embed_query(self, text: str) -> np.ndarray:
        return self.embed_queries([text])[0]


def to_pgvector(vec: np.ndarray) -> str:
    """pgvector text literal: '[0.1,0.2,...]'. PostgREST casts it to vector."""
    return "[" + ",".join(f"{x:.6f}" for x in vec.tolist()) + "]"
