"""Structure-aware chunking (build-plan §3.2.4).

Rules, in priority order:
  1. Never cut mid-paragraph unless a paragraph alone is bigger than the
     target; then cut at sentence ends (and only as a last resort mid-sentence).
  2. Prefer to start a new chunk at a heading, once the current chunk holds
     at least `min_tokens` of real text. Smaller sections (one slide, one
     short sub-section) are merged forward instead of becoming fragments.
  3. Close a chunk before it passes `target` tokens.
  4. A chunk closed for size carries ~`overlap_ratio` of its tail into the
     next one (sentences, same section only). A chunk closed at a heading
     carries nothing: overlap across a topic change only adds noise.

Every chunk records page_from / page_to (what makes a generated question
auditable: "page 34") and section_heading, a breadcrumb such as
"Unit 2 › Deadlocks › Banker's Algorithm".

Token counts are estimates (≈ 4 characters per token). They only size the
chunks; nothing bills by them.
"""

from __future__ import annotations

import math
import re
from dataclasses import dataclass, field

from .extract import Block

BREADCRUMB_SEP = " › "


def estimate_tokens(text: str) -> int:
    return max(1, math.ceil(len(text) / 4))


_SENTENCE_END = re.compile(r"(?<=[.!?])\s+(?=[A-Z0-9“\"'(\[•])")


def split_sentences(text: str) -> list[str]:
    return [s for s in (p.strip() for p in _SENTENCE_END.split(text)) if s]


def split_long(text: str, limit: int) -> list[str]:
    """Split text into pieces of at most `limit` tokens, at sentence ends when possible."""
    if estimate_tokens(text) <= limit:
        return [text]
    pieces: list[str] = []
    buf = ""
    for sent in split_sentences(text):
        if estimate_tokens(sent) > limit:  # one enormous "sentence" (tables, lists without full stops)
            if buf:
                pieces.append(buf)
                buf = ""
            words = sent.split()
            part = ""
            for w in words:
                cand = f"{part} {w}" if part else w
                if estimate_tokens(cand) > limit and part:
                    pieces.append(part)
                    part = w
                else:
                    part = cand
            if part:
                pieces.append(part)
            continue
        cand = f"{buf} {sent}" if buf else sent
        if estimate_tokens(cand) > limit and buf:
            pieces.append(buf)
            buf = sent
        else:
            buf = cand
    if buf:
        pieces.append(buf)
    return pieces


@dataclass
class Chunk:
    index: int
    content: str
    token_count: int
    page_from: int | None
    page_to: int | None
    section_heading: str | None
    headings: list[str] = field(default_factory=list)
    overlap_tokens: int = 0

    def embed_text(self) -> str:
        """Text sent to the embedding model: the section breadcrumb gives a
        continuation chunk ("…and therefore the system is safe") its topic."""
        if self.section_heading:
            last = self.section_heading.split(BREADCRUMB_SEP)[-1]
            if not self.content.startswith(last):
                return f"{self.section_heading}\n\n{self.content}"
        return self.content


@dataclass
class _Unit:
    text: str
    page: int | None
    tokens: int
    heading: bool = False
    overlap: bool = False


class _Builder:
    def __init__(self, target: int, max_tokens: int, min_tokens: int, overlap_ratio: float):
        self.target = target
        self.max_tokens = max_tokens
        self.min_tokens = min_tokens
        self.overlap_budget = int(target * overlap_ratio)
        self.stack: list[tuple[int, str]] = []
        self.units: list[_Unit] = []
        self.section: str | None = None
        self.headings: list[str] = []
        self.out: list[tuple[list[_Unit], str | None, list[str]]] = []

    # -- state helpers -------------------------------------------------
    def breadcrumb(self) -> str | None:
        crumb = BREADCRUMB_SEP.join(t for _, t in self.stack)
        return crumb[:300] or None

    def real_tokens(self) -> int:
        return sum(u.tokens for u in self.units if not u.overlap and not u.heading)

    def all_tokens(self) -> int:
        return sum(u.tokens for u in self.units)

    def _tail_overlap(self, units: list[_Unit]) -> list[_Unit]:
        budget = self.overlap_budget
        carried: list[_Unit] = []
        for u in reversed([u for u in units if not u.heading]):
            if budget <= 0:
                break
            if u.tokens <= budget:
                carried.insert(0, _Unit(u.text, u.page, u.tokens, overlap=True))
                budget -= u.tokens
                continue
            # Take whole trailing sentences that fit.
            tail: list[str] = []
            for sent in reversed(split_sentences(u.text)):
                t = estimate_tokens(sent)
                if t > budget:
                    break
                tail.insert(0, sent)
                budget -= t
            if tail:
                text = " ".join(tail)
                carried.insert(0, _Unit(text, u.page, estimate_tokens(text), overlap=True))
            break
        return carried

    def flush(self, carry: bool) -> None:
        if self.real_tokens() == 0:
            return  # headings / overlap only: keep accumulating
        self.out.append((self.units, self.section, self.headings))
        self.units = self._tail_overlap(self.units) if carry else []
        self.section = None
        self.headings = []

    def _note_section(self) -> None:
        if self.section is None:
            self.section = self.breadcrumb()

    # -- input ---------------------------------------------------------
    def add_heading(self, text: str, level: int, page: int | None) -> None:
        if self.real_tokens() >= self.min_tokens:
            self.flush(carry=False)
        elif self.real_tokens() == 0:
            self.units = [u for u in self.units if not u.overlap]  # no overlap across a topic change
        level = max(level, 1)
        while self.stack and self.stack[-1][0] >= level:
            self.stack.pop()
        self.stack.append((level, text))
        self.units.append(_Unit(text, page, estimate_tokens(text), heading=True))
        self.headings.append(text)
        # section_heading is fixed by the first *text* unit (see add_text), so
        # "Unit 2" directly followed by "Deadlocks" yields "Unit 2 › Deadlocks".

    def add_text(self, text: str, page: int | None) -> None:
        for piece in split_long(text, self.target):
            t = estimate_tokens(piece)
            if self.all_tokens() + t > self.target and self.real_tokens() > 0:
                self.flush(carry=True)
            self.units.append(_Unit(piece, page, t))
            self._note_section()

    def finish(self) -> list[Chunk]:
        # A tiny tail is folded into the previous chunk instead of standing alone.
        if self.out and 0 < self.real_tokens() < self.min_tokens // 2:
            prev_units, prev_section, prev_headings = self.out[-1]
            extra = [u for u in self.units if not u.overlap]
            if sum(u.tokens for u in prev_units) + sum(u.tokens for u in extra) <= self.max_tokens:
                self.out[-1] = (prev_units + extra, prev_section, prev_headings + self.headings)
                self.units = []
        self.flush(carry=False)

        chunks: list[Chunk] = []
        for units, section, headings in self.out:
            content = "\n\n".join(u.text for u in units)
            pages = [u.page for u in units if u.page is not None]
            chunks.append(
                Chunk(
                    index=len(chunks),
                    content=content,
                    token_count=estimate_tokens(content),
                    page_from=min(pages) if pages else None,
                    page_to=max(pages) if pages else None,
                    section_heading=section,
                    headings=headings,
                    overlap_tokens=sum(u.tokens for u in units if u.overlap),
                )
            )
        return chunks


def chunk_blocks(
    blocks: list[Block],
    *,
    target: int = 800,
    max_tokens: int = 1000,
    min_tokens: int = 250,
    overlap_ratio: float = 0.15,
) -> list[Chunk]:
    b = _Builder(target, max_tokens, min_tokens, overlap_ratio)
    for blk in blocks:
        text = blk.text.strip()
        if not text:
            continue
        if blk.kind == "heading":
            b.add_heading(text, blk.level, blk.page)
        else:
            b.add_text(text, blk.page)
    return b.finish()
