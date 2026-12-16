"""Turn an uploaded file into an ordered list of text blocks.

Each Block is a heading or a paragraph-ish piece of text, with the page it
came from (PDF page / PPTX slide; None for DOCX, TXT, MD, which have no fixed
pages). Chunking (chunk.py) consumes this list; nothing here knows about
tokens or embeddings.

PDF headings come from font size: lines noticeably larger than the body
text, or short all-bold lines, are headings. Headers/footers that repeat on
most pages (running titles, "Page 3 of 40") are dropped so they do not
pollute every chunk.
"""

from __future__ import annotations

import io
import re
import unicodedata
from collections import Counter
from dataclasses import dataclass, field
from typing import Literal

BlockKind = Literal["heading", "text"]


class ExtractionError(Exception):
    """A file we cannot read. `user_message` is shown to the teacher as-is."""

    def __init__(self, user_message: str, permanent: bool = True):
        super().__init__(user_message)
        self.user_message = user_message
        self.permanent = permanent


@dataclass
class Block:
    text: str
    page: int | None
    kind: BlockKind = "text"
    level: int = 0  # heading level, 1 = top


@dataclass
class ExtractedDoc:
    blocks: list[Block]
    page_count: int | None
    stats: dict = field(default_factory=dict)


SUPPORTED = ("pdf", "docx", "pptx", "txt", "md")

# Below this many extractable characters per page, a PDF is treated as scanned.
SCANNED_CHARS_PER_PAGE = 25
SCANNED_MESSAGE = "This PDF appears to be scanned images with no extractable text."


def clean(text: str) -> str:
    text = unicodedata.normalize("NFKC", text)  # ligatures (ﬁ → fi), full-width forms
    text = text.replace("­", "")  # soft hyphen
    text = re.sub(r"[ \t ]+", " ", text)
    return text.strip()


def extract(data: bytes, source_type: str) -> ExtractedDoc:
    if source_type == "pdf":
        return extract_pdf(data)
    if source_type == "docx":
        return extract_docx(data)
    if source_type == "pptx":
        return extract_pptx(data)
    if source_type == "txt":
        return extract_text(data, markdown=False)
    if source_type == "md":
        return extract_text(data, markdown=True)
    raise ExtractionError(f"“{source_type}” materials cannot be processed yet. Upload a PDF, DOCX, PPTX, TXT or MD file.")


# ---------------------------------------------------------------------------
# PDF
# ---------------------------------------------------------------------------

_PAGE_NUMBER = re.compile(r"^\s*(page\s*)?\d{1,4}(\s*(of|/)\s*\d{1,4})?\s*$", re.I)


@dataclass
class _Line:
    text: str
    size: float
    bold: bool


@dataclass
class _RawBlock:
    page: int
    lines: list[_Line]

    @property
    def text(self) -> str:
        out = ""
        for ln in self.lines:
            t = ln.text
            if out.endswith("-") and t[:1].islower():
                out = out[:-1] + t  # re-join a hyphenated word
            elif out:
                out += " " + t
            else:
                out = t
        return clean(out)

    @property
    def max_size(self) -> float:
        return max(ln.size for ln in self.lines)

    @property
    def all_bold(self) -> bool:
        return all(ln.bold for ln in self.lines)


def _boilerplate_key(text: str) -> str:
    return re.sub(r"\d+", "#", text.lower()).strip()


def extract_pdf(data: bytes) -> ExtractedDoc:
    import pymupdf

    try:
        doc = pymupdf.open(stream=data, filetype="pdf")
    except Exception as e:
        raise ExtractionError("This file could not be opened as a PDF. It may be damaged; export it again and re-upload.") from e
    if doc.needs_pass:
        raise ExtractionError("This PDF is password-protected. Remove the password and upload it again.")

    page_count = doc.page_count
    if page_count == 0:
        raise ExtractionError("This PDF has no pages.")

    # The PDF's own bookmarks, when it has them, are the most reliable headings:
    # {page: {normalized title: level}}.
    toc: dict[int, dict[str, int]] = {}
    try:
        for level, title, pno in doc.get_toc(simple=True):
            key = _toc_key(title)
            if key and pno >= 1:
                toc.setdefault(pno, {})[key] = level
    except Exception:
        toc = {}

    flags = pymupdf.TEXTFLAGS_DICT & ~pymupdf.TEXT_PRESERVE_LIGATURES & ~pymupdf.TEXT_PRESERVE_IMAGES
    pages: list[list[_RawBlock]] = []
    size_chars: Counter[float] = Counter()
    total_chars = 0

    for pno, page in enumerate(doc, start=1):
        blocks: list[_RawBlock] = []
        for b in page.get_text("dict", flags=flags)["blocks"]:
            if b.get("type") != 0:
                continue
            lines: list[_Line] = []
            for ln in b.get("lines", []):
                spans = [s for s in ln.get("spans", []) if s.get("text", "").strip()]
                if not spans:
                    continue
                text = clean("".join(s["text"] for s in ln["spans"]))
                if not text:
                    continue
                size = max(s["size"] for s in spans)
                bold = all((s.get("flags", 0) & 16) or "bold" in s.get("font", "").lower() for s in spans)
                lines.append(_Line(text, size, bold))
                for s in spans:
                    n = len(s["text"].strip())
                    size_chars[round(s["size"] * 2) / 2] += n
                    total_chars += n
            if lines:
                blocks.append(_RawBlock(pno, lines))
        pages.append(blocks)
    doc.close()

    if total_chars < SCANNED_CHARS_PER_PAGE * page_count:
        raise ExtractionError(SCANNED_MESSAGE)

    # Running headers / footers: first or last block text repeated on ≥ 50% of pages.
    boilerplate: set[str] = set()
    if page_count >= 4:
        edge_counts: Counter[str] = Counter()
        for blocks in pages:
            seen = {_boilerplate_key(b.text) for b in (blocks[:1] + blocks[-1:])}
            edge_counts.update(seen)
        boilerplate = {k for k, n in edge_counts.items() if n >= max(3, page_count * 0.5) and len(k) < 160}

    body_size = size_chars.most_common(1)[0][0] if size_chars else 10.0

    def is_heading(b: _RawBlock) -> bool:
        text = b.text
        if len(text) > 150 or len(b.lines) > 3 or not re.search(r"[A-Za-z]", text):
            return False
        if text.endswith((".", ",", ";")) and len(text) > 40:
            return False
        if b.max_size >= body_size * 1.18:
            return True
        return b.all_bold and b.max_size >= body_size * 0.98 and len(text) <= 90

    out: list[Block] = []
    heading_sizes: set[float] = set()
    tagged: list[tuple[_RawBlock, bool]] = []
    dropped = 0
    for blocks in pages:
        for b in blocks:
            text = b.text
            if not text or _PAGE_NUMBER.match(text) or _boilerplate_key(text) in boilerplate:
                dropped += 1
                continue
            h = is_heading(b)
            if h and b.max_size >= body_size * 1.18:
                heading_sizes.add(round(b.max_size * 2) / 2)
            tagged.append((b, h))

    # Bigger font → higher level. Bold-at-body-size headings sit below all of them.
    size_rank = {sz: i + 1 for i, sz in enumerate(sorted(heading_sizes, reverse=True)[:3])}
    lowest = len(size_rank) + 1
    toc_hits = 0
    for b, h in tagged:
        toc_level = toc.get(b.page, {}).get(_toc_key(b.text)) if len(b.text) <= 150 else None
        if toc_level is not None:
            toc_hits += 1
            out.append(Block(b.text, b.page, "heading", min(toc_level, 4)))
        elif h:
            lvl = size_rank.get(round(b.max_size * 2) / 2, lowest)
            out.append(Block(b.text, b.page, "heading", min(lvl, 4)))
        else:
            out.append(Block(b.text, b.page, "text"))

    return ExtractedDoc(
        out,
        page_count,
        {
            "chars": total_chars,
            "body_font": body_size,
            "dropped_boilerplate": dropped,
            "headings": sum(1 for b in out if b.kind == "heading"),
            "toc_entries": sum(len(v) for v in toc.values()),
            "toc_headings": toc_hits,
        },
    )


def _toc_key(title: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", clean(title).lower()).strip()


# ---------------------------------------------------------------------------
# DOCX
# ---------------------------------------------------------------------------


def extract_docx(data: bytes) -> ExtractedDoc:
    import docx
    from docx.table import Table
    from docx.text.paragraph import Paragraph

    try:
        d = docx.Document(io.BytesIO(data))
    except Exception as e:
        raise ExtractionError("This file could not be opened as a Word document (.docx).") from e

    out: list[Block] = []
    for el in d.element.body.iterchildren():
        tag = el.tag.rsplit("}", 1)[-1]
        if tag == "p":
            p = Paragraph(el, d)
            text = clean(p.text)
            if not text:
                continue
            style = (p.style.name if p.style is not None else "") or ""
            m = re.match(r"Heading\s+(\d)", style)
            if style == "Title":
                out.append(Block(text, None, "heading", 1))
            elif m:
                out.append(Block(text, None, "heading", min(int(m.group(1)), 4)))
            elif "List" in style:
                out.append(Block("• " + text, None, "text"))
            else:
                out.append(Block(text, None, "text"))
        elif tag == "tbl":
            rows = []
            for row in Table(el, d).rows:
                cells: list[str] = []
                for c in row.cells:
                    t = clean(c.text)
                    if t and (not cells or cells[-1] != t):  # merged cells repeat
                        cells.append(t)
                if cells:
                    rows.append(" | ".join(cells))
            if rows:
                out.append(Block("\n".join(rows), None, "text"))

    if not any(b.text for b in out):
        raise ExtractionError("No readable text was found in this Word document.")
    return ExtractedDoc(out, None, {"blocks": len(out)})


# ---------------------------------------------------------------------------
# PPTX — one slide = one "page"; the slide title is a level-1 heading.
# ---------------------------------------------------------------------------


def _shape_texts(shape) -> list[str]:
    from pptx.enum.shapes import MSO_SHAPE_TYPE

    out: list[str] = []
    if shape.shape_type == MSO_SHAPE_TYPE.GROUP:
        for s in shape.shapes:
            out.extend(_shape_texts(s))
        return out
    if getattr(shape, "has_text_frame", False) and shape.has_text_frame:
        paras = shape.text_frame.paragraphs
        lines = []
        for para in paras:
            t = clean(para.text)
            if t:
                bullet = "• " if para.level or len(paras) > 1 else ""
                lines.append(("  " * para.level) + bullet + t)
        if lines:
            out.append("\n".join(lines))
    if getattr(shape, "has_table", False) and shape.has_table:
        rows = []
        for row in shape.table.rows:
            cells = [clean(c.text) for c in row.cells if clean(c.text)]
            if cells:
                rows.append(" | ".join(cells))
        if rows:
            out.append("\n".join(rows))
    return out


def extract_pptx(data: bytes) -> ExtractedDoc:
    from pptx import Presentation

    try:
        prs = Presentation(io.BytesIO(data))
    except Exception as e:
        raise ExtractionError("This file could not be opened as a PowerPoint presentation (.pptx).") from e

    out: list[Block] = []
    n = 0
    for i, slide in enumerate(prs.slides, start=1):
        n = i
        title_shape = slide.shapes.title
        title = clean(title_shape.text) if title_shape is not None and title_shape.has_text_frame else ""
        out.append(Block(title or f"Slide {i}", i, "heading", 1))
        shapes = sorted(
            (s for s in slide.shapes if title_shape is None or s.shape_id != title_shape.shape_id),
            key=lambda s: ((s.top or 0), (s.left or 0)),
        )
        for s in shapes:
            for t in _shape_texts(s):
                out.append(Block(t, i, "text"))
        if slide.has_notes_slide:
            notes = clean(slide.notes_slide.notes_text_frame.text if slide.notes_slide.notes_text_frame else "")
            if notes:
                out.append(Block(f"Speaker notes: {notes}", i, "text"))

    if not any(b.kind == "text" for b in out):
        raise ExtractionError("These slides have titles but no body text to generate questions from.")
    return ExtractedDoc(out, n, {"slides": n})


# ---------------------------------------------------------------------------
# TXT / MD
# ---------------------------------------------------------------------------


def _decode(data: bytes) -> str:
    for enc in ("utf-8-sig", "utf-16"):
        try:
            return data.decode(enc)
        except UnicodeDecodeError:
            continue
    return data.decode("latin-1")


def extract_text(data: bytes, markdown: bool) -> ExtractedDoc:
    text = _decode(data).replace("\r\n", "\n")
    out: list[Block] = []
    para: list[str] = []
    in_code = False

    def flush():
        if para:
            t = clean(" ".join(para)) if not in_code else "\n".join(para).strip()
            if t:
                out.append(Block(t, None, "text"))
            para.clear()

    for raw in text.split("\n"):
        line = raw.rstrip()
        if markdown and line.strip().startswith("```"):
            flush()
            in_code = not in_code
            continue
        if markdown and not in_code:
            m = re.match(r"^(#{1,6})\s+(.*)$", line)
            if m:
                flush()
                out.append(Block(clean(m.group(2).strip("# ")), None, "heading", min(len(m.group(1)), 4)))
                continue
        if not line.strip():
            flush()
            continue
        para.append(line if in_code else line.strip())
    flush()

    if not out:
        raise ExtractionError("This file is empty or has no readable text.")
    return ExtractedDoc(out, None, {"blocks": len(out)})
