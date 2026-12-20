"""Chunking: headings first, then semantic splits, then size limits.

Decided design:
  1. Pages are joined into one Markdown text with a marker line at the start
     of each page (⟦PAGE 12 text⟧). LangChain's MarkdownHeaderTextSplitter
     cuts it into sections and records each section's heading path.
  2. Each section is parsed into units: sentences (pysbd, not a naive
     regex) and whole blocks that must never be cut (tables, code, $$ math $$).
     Page markers are consumed here, so every unit knows its page and whether
     it came from OCR. Markers never reach any embedding.
  3. Semantic split, only in sections longer than the maximum: each unit is
     embedded on its own (buffer 0, "clustering:" prefix) and the
     section is cut where the distance between consecutive units is above the
     95th percentile of all such distances in the document (LangChain
     SemanticChunker's "percentile" rule, applied per section so headings
     always stay boundaries).
  4. Size limits: pieces over 700 tokens are split at sentence boundaries with
     100 tokens of overlap (only on these forced cuts); pieces under 150 are
     merged into their most similar neighbour; leftovers under 50 are dropped.
     Small neighbouring sections under the same parent heading are merged.
  5. The embedded text is "heading path + chunk text"; the stored text is the
     chunk alone.
"""

from __future__ import annotations

import hashlib
import os
import re
from dataclasses import dataclass, field

import numpy as np

from ..models import ChunkRecord
from .extract import Page

_MARK = re.compile(r"^⟦PAGE (\d+|-) (text|ocr)⟧$")
_LIST = re.compile(r"^\s*([-*+•]|\d{1,3}[.)])\s+")
_FENCE = re.compile(r"^\s*(```|~~~)")
_CODE_BLOCK = re.compile(r"^[ \t]*(```|~~~)[^\n]*\n.*?^[ \t]*\1[ \t]*$", re.M | re.S)
_CODE_REF = re.compile(r"^⟦CODE (\d+)⟧$")
_HEADERS = [("#", "h1"), ("##", "h2"), ("###", "h3"), ("####", "h4"), ("#####", "h5"), ("######", "h6")]
_ENCODING = "cl100k_base"  # token counting only (sizes), not the embedding model's tokenizer


@dataclass(eq=False)
class Unit:
    text: str
    kind: str  # 'sentence' | 'block'
    para: int
    list_item: bool
    page: int | None
    source: str
    tokens: int = 0
    vector: np.ndarray | None = None


@dataclass
class Draft:
    path: list[str]
    units: list[Unit] = field(default_factory=list)

    @property
    def tokens(self) -> int:
        return sum(u.tokens for u in self.units)


@dataclass
class _State:
    page: int | None = None
    source: str = "text"
    para: int = 0


class Tokens:
    def __init__(self, cache_dir: str | None = None):
        if cache_dir:
            os.environ.setdefault("TIKTOKEN_CACHE_DIR", os.path.join(cache_dir, "tiktoken"))
        import tiktoken

        self.enc = tiktoken.get_encoding(_ENCODING)

    def count(self, text: str) -> int:
        return len(self.enc.encode(text, disallowed_special=()))


def _dedupe(units: list[Unit]) -> list[Unit]:
    seen: set[int] = set()
    out = []
    for u in units:
        if id(u) not in seen:
            seen.add(id(u))
            out.append(u)
    return out


def _common_prefix(a: list[str], b: list[str]) -> list[str]:
    out = []
    for x, y in zip(a, b):
        if x != y:
            break
        out.append(x)
    return out


def render(units: list[Unit]) -> str:
    parts: list[str] = []
    prev: Unit | None = None
    for u in units:
        if prev is None:
            parts.append(u.text)
        elif u.kind == "sentence" and prev.kind == "sentence" and u.para == prev.para:
            parts.append(" " + u.text)
        elif u.list_item and prev.list_item:
            parts.append("\n" + u.text)
        else:
            parts.append("\n\n" + u.text)
        prev = u
    return "".join(parts).strip()


class Chunker:
    def __init__(self, settings, embedder=None, tokens: Tokens | None = None):
        self.s = settings
        self.embedder = embedder
        self.tok = tokens or Tokens(str(settings.cache_dir))
        import pysbd
        from langchain_text_splitters import MarkdownHeaderTextSplitter

        self._seg = pysbd.Segmenter(language="en", clean=False)
        self._headers = MarkdownHeaderTextSplitter(_HEADERS, strip_headers=True)
        self.last_stats: dict = {}

    # ------------------------------------------------------------------ public

    def chunk(self, pages: list[Page]) -> list[ChunkRecord]:
        sections = self._sections(pages)
        threshold, n_dist = self._semantic_prepare(sections)
        drafts: list[Draft] = []
        for sec in sections:
            pieces = self._semantic_pieces(sec, threshold)
            fitted: list[list[Unit]] = []
            for p in pieces:
                fitted.extend(self._fit(p))
            fitted = self._merge_small(fitted)
            drafts.extend(Draft(list(sec.path), p) for p in fitted)
        drafts = self._merge_sections(drafts)
        if len(drafts) > 1:
            drafts = [d for d in drafts if d.tokens >= self.s.chunk_drop_below_tokens]
        records = [self._record(i, d) for i, d in enumerate(drafts)]
        self.last_stats = {
            "sections": len(sections),
            "semantic_distances": n_dist,
            "semantic_threshold": None if threshold == float("inf") else round(threshold, 4),
            "chunks": len(records),
        }
        return records

    # ------------------------------------------------------------------ 1 + 2: sections and units

    def _sections(self, pages: list[Page]) -> list[Draft]:
        marked = "\n\n".join(
            f"⟦PAGE {p.number if p.number is not None else '-'} {p.source}⟧\n{p.markdown}" for p in pages
        )
        # MarkdownHeaderTextSplitter strips every line, which would destroy code
        # indentation: park code blocks behind placeholders and restore them in _units.
        self._code: list[str] = []

        def park(m: re.Match) -> str:
            self._code.append(m.group(0).strip("\n"))
            return f"\n⟦CODE {len(self._code) - 1}⟧\n"

        marked = _CODE_BLOCK.sub(park, marked)
        state = _State()
        out: list[Draft] = []
        for doc in self._headers.split_text(marked):
            path = [doc.metadata[k] for _, k in _HEADERS if doc.metadata.get(k)]
            units = self._units(doc.page_content, state)
            if units:
                out.append(Draft(path, units))
        return out

    def _units(self, content: str, st: _State) -> list[Unit]:
        units: list[Unit] = []
        buf: list[str] = []
        buf_list = False

        def add(text: str, kind: str, list_item: bool = False, new_para: bool = True) -> None:
            if new_para:
                st.para += 1
            units.append(Unit(text, kind, st.para, list_item, st.page, st.source, self.tok.count(text)))

        def flush() -> None:
            nonlocal buf, buf_list
            text = " ".join(x.strip() for x in buf).strip()
            if text:
                st.para += 1
                for s in self._seg.segment(text):
                    s = s.strip()
                    if s:
                        add(s, "sentence", buf_list, new_para=False)
            buf, buf_list = [], False

        lines = content.split("\n")
        i = 0
        while i < len(lines):
            raw = lines[i]
            line = raw.rstrip()
            ends_para = raw.endswith("  ")  # MarkdownHeaderTextSplitter marks paragraph ends this way
            stripped = line.strip()
            m = _MARK.match(stripped)
            if m:
                flush()
                st.page = None if m.group(1) == "-" else int(m.group(1))
                st.source = m.group(2)
                i += 1
                continue
            c = _CODE_REF.match(stripped)
            if c:
                flush()
                add(self._code[int(c.group(1))], "block")
                i += 1
                continue
            if _FENCE.match(line):
                flush()
                block = [line]
                i += 1
                while i < len(lines):
                    block.append(lines[i].rstrip())
                    i += 1
                    if _FENCE.match(block[-1]):
                        break
                add("\n".join(block).strip(), "block")
                continue
            if stripped.startswith("|"):
                flush()
                block = []
                while i < len(lines) and lines[i].strip().startswith("|"):
                    block.append(lines[i].strip())
                    i += 1
                add("\n".join(block), "block")
                continue
            if stripped.startswith("$$"):
                flush()
                block = [stripped]
                i += 1
                if not (len(stripped) > 2 and stripped.endswith("$$")):
                    while i < len(lines):
                        block.append(lines[i].strip())
                        i += 1
                        if block[-1].endswith("$$"):
                            break
                add("\n".join(block), "block")
                continue
            if not stripped:
                flush()
            elif _LIST.match(line):
                flush()
                buf, buf_list = [stripped], True
            else:
                buf.append(stripped)
            if ends_para:
                flush()
            i += 1
        flush()
        return units

    # ------------------------------------------------------------------ 3: semantic boundaries

    def _semantic_prepare(self, sections: list[Draft]) -> tuple[float, int]:
        """Embed units of long sections; return the document-wide percentile threshold."""
        long = [s for s in sections if s.tokens > self.s.chunk_max_tokens and len(s.units) > 2]
        if self.embedder is None or not long:
            return float("inf"), 0
        b = self.s.semantic_buffer
        texts: list[str] = []
        owners: list[Unit] = []
        for s in long:
            us = s.units
            for i, u in enumerate(us):
                combined = " ".join(x.text for x in us[max(0, i - b) : i + b + 1])
                texts.append(combined[:4000])
                owners.append(u)
        from ..embedding import CLUSTERING

        vecs = self.embedder.embed(texts, CLUSTERING)
        for u, v in zip(owners, vecs):
            u.vector = v
        all_d: list[float] = []
        for s in long:
            all_d.extend(self._distances(s.units))
        if not all_d:
            return float("inf"), 0
        return float(np.percentile(all_d, self.s.semantic_percentile)), len(all_d)

    @staticmethod
    def _distances(units: list[Unit]) -> list[float]:
        return [
            float(1.0 - np.dot(a.vector, b.vector))
            for a, b in zip(units, units[1:])
            if a.vector is not None and b.vector is not None
        ]

    def _semantic_pieces(self, sec: Draft, threshold: float) -> list[list[Unit]]:
        units = sec.units
        if threshold == float("inf") or sec.tokens <= self.s.chunk_max_tokens or any(u.vector is None for u in units):
            return [units]
        pieces, cur = [], [units[0]]
        for a, b in zip(units, units[1:]):
            if float(1.0 - np.dot(a.vector, b.vector)) > threshold:
                pieces.append(cur)
                cur = []
            cur.append(b)
        pieces.append(cur)
        return pieces

    # ------------------------------------------------------------------ 4: size limits

    def _fit(self, units: list[Unit]) -> list[list[Unit]]:
        mx, ov = self.s.chunk_max_tokens, self.s.chunk_overlap_tokens
        if sum(u.tokens for u in units) <= mx:
            return [units]
        windows: list[list[Unit]] = []
        cur: list[Unit] = []
        cur_t = 0
        for u in units:
            if u.tokens > mx:
                if cur:
                    windows.append(cur)
                    cur, cur_t = [], 0
                windows.extend([[p] for p in self._split_big(u)])
                continue
            if cur and cur_t + u.tokens > mx:
                windows.append(cur)
                tail: list[Unit] = []
                t = 0
                for x in reversed(cur):  # forced cut: carry ~100 tokens of whole sentences over
                    if x.kind != "sentence" or t + x.tokens > ov:
                        break
                    tail.insert(0, x)
                    t += x.tokens
                if t + u.tokens > mx:
                    tail, t = [], 0
                cur, cur_t = tail, t
            cur.append(u)
            cur_t += u.tokens
        if cur:
            windows.append(cur)
        return windows

    def _split_big(self, u: Unit) -> list[Unit]:
        mx = self.s.chunk_max_tokens
        lines = u.text.split("\n")
        if u.kind == "block" and lines[0].startswith("|"):
            head = lines[:2] if len(lines) > 1 and set(lines[1].replace("|", "").strip()) <= set("-: ") else lines[:1]
            body = lines[len(head) :]
            head_t = self.tok.count("\n".join(head))
            parts, cur, t = [], [], head_t
            for row in body:
                rt = self.tok.count(row) + 1
                if cur and t + rt > mx:
                    parts.append(head + cur)
                    cur, t = [], head_t
                cur.append(row)
                t += rt
            if cur:
                parts.append(head + cur)
            texts = ["\n".join(p) for p in parts]
        else:
            from langchain_text_splitters import RecursiveCharacterTextSplitter

            splitter = RecursiveCharacterTextSplitter.from_tiktoken_encoder(
                encoding_name=_ENCODING, chunk_size=mx, chunk_overlap=self.s.chunk_overlap_tokens
            )
            texts = splitter.split_text(u.text)
        return [Unit(t, u.kind, u.para, False, u.page, u.source, self.tok.count(t), u.vector) for t in texts if t.strip()]

    @staticmethod
    def _piece_vector(units: list[Unit]) -> np.ndarray | None:
        vs = [u.vector for u in units if u.vector is not None]
        if not vs:
            return None
        v = np.mean(vs, axis=0)
        n = np.linalg.norm(v)
        return v / n if n else v

    def _merge_small(self, pieces: list[list[Unit]]) -> list[list[Unit]]:
        mn, mx = self.s.chunk_min_tokens, self.s.chunk_max_tokens
        pieces = [p for p in pieces if p]

        def tokens(p: list[Unit]) -> int:
            return sum(u.tokens for u in _dedupe(p))

        changed = True
        while changed and len(pieces) > 1:
            changed = False
            for i, p in enumerate(pieces):
                if tokens(p) >= mn:
                    continue
                options = [j for j in (i - 1, i + 1) if 0 <= j < len(pieces) and tokens(p + pieces[j]) <= mx]
                if not options:
                    continue
                pv = self._piece_vector(p)
                if pv is not None and len(options) > 1:
                    def sim(j: int) -> float:
                        qv = self._piece_vector(pieces[j])
                        return float(np.dot(pv, qv)) if qv is not None else -1.0

                    j = max(options, key=sim)
                else:
                    j = options[0]
                a, b = sorted((i, j))
                pieces[a : b + 1] = [_dedupe(pieces[a] + pieces[b])]
                changed = True
                break
        return pieces

    def _heading_unit(self, path: list[str], like: Unit) -> Unit:
        text = " › ".join(path)
        return Unit(text, "block", -1, False, like.page, like.source, self.tok.count(text))

    def _merge_sections(self, drafts: list[Draft]) -> list[Draft]:
        mn, mx = self.s.chunk_min_tokens, self.s.chunk_max_tokens
        out: list[Draft] = []
        for d in drafts:
            if out:
                prev = out[-1]
                small = d.tokens < mn or prev.tokens < mn
                fits = prev.tokens + d.tokens <= mx
                common = _common_prefix(prev.path, d.path)
                related = bool(common) or not prev.path or not d.path
                if small and fits and related:
                    if prev.path == d.path:
                        out[-1] = Draft(prev.path, _dedupe(prev.units + d.units))
                        continue
                    if not prev.path or not d.path:
                        path = prev.path or d.path
                        rest_prev, rest_d = [], []
                    else:
                        path = common
                        rest_prev, rest_d = prev.path[len(common) :], d.path[len(common) :]
                    head_prev = [self._heading_unit(rest_prev, prev.units[0])] if rest_prev and not prev.units[0].para == -1 else []
                    head_d = [self._heading_unit(rest_d, d.units[0])] if rest_d else []
                    merged = Draft(path, _dedupe(head_prev + prev.units + head_d + d.units))
                    if merged.tokens <= mx:
                        out[-1] = merged
                        continue
            out.append(d)
        return out

    # ------------------------------------------------------------------ 5: records

    def _record(self, index: int, d: Draft) -> ChunkRecord:
        content = render(d.units)
        pages = [u.page for u in d.units if u.page is not None]
        heading = " › ".join(d.path)
        embed_text = f"{heading}\n\n{content}" if heading else content
        digest = hashlib.sha256(f"{getattr(self.embedder, 'model_name', '')}\n{embed_text}".encode()).hexdigest()
        return ChunkRecord(
            chunk_index=index,
            content=content,
            token_count=self.tok.count(content),
            page_from=min(pages) if pages else None,
            page_to=max(pages) if pages else None,
            heading_path=list(d.path),
            source="ocr" if any(u.source == "ocr" for u in d.units) else "text",
            content_hash=digest,
            embed_text=embed_text,
        )
