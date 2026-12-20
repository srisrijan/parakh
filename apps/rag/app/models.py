"""Plain data shapes shared by the worker, retrieval and generation."""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np


@dataclass
class Job:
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


@dataclass
class ChunkRecord:
    """A chunk ready to be written to public.material_chunks."""

    chunk_index: int
    content: str
    token_count: int
    page_from: int | None
    page_to: int | None
    heading_path: list[str]
    source: str  # 'text' | 'ocr'
    content_hash: str
    embed_text: str
    vector: np.ndarray | None = None

    @property
    def section_heading(self) -> str | None:
        return " › ".join(self.heading_path) or None


@dataclass
class ChunkRow:
    """A chunk read back from the database (retrieval, generation)."""

    id: str
    material_id: str
    material_title: str | None
    chunk_index: int
    content: str
    page_from: int | None
    page_to: int | None
    section_heading: str | None
    heading_path: list[str] = field(default_factory=list)
    source: str = "text"
    token_count: int | None = None
    similarity: float | None = None
    dense_rank: int | None = None
    keyword_rank: int | None = None
    rrf_score: float | None = None
    vector: np.ndarray | None = None

    @property
    def pages(self) -> str | None:
        if not self.page_from:
            return None
        if self.page_to and self.page_to != self.page_from:
            return f"{self.page_from}–{self.page_to}"
        return str(self.page_from)


@dataclass
class Material:
    id: str
    title: str
    status: str
    chunk_count: int
