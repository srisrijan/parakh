"""Extraction: PDF, DOCX and TXT/MD → Markdown pages.

Every format ends up as Markdown so the chunker sees one format:
  PDF   pymupdf4llm (headings from font sizes or the PDF's table of contents),
        page numbers kept; pages with no text layer are OCR'd and gated.
  DOCX  python-docx; Word heading styles become #, ##...; tables become
        Markdown tables. Word has no fixed pages, so the location is the
        heading path only.
  TXT   decoded (charset detection); .md keeps its headings.
"""

from __future__ import annotations

import io
import logging
import re
from dataclasses import dataclass, field

from . import PermanentError

log = logging.getLogger(__name__)


@dataclass
class Page:
    number: int | None  # 1-based PDF page; None for DOCX/TXT
    markdown: str
    source: str = "text"  # 'text' | 'ocr'


@dataclass
class Extracted:
    pages: list[Page]
    page_count: int | None
    skipped_pages: list[int] = field(default_factory=list)  # unreadable scanned pages (1-based)


SUPPORTED = ("pdf", "docx", "txt", "md")


def extract(data: bytes, source_type: str, settings, page_reader=None) -> Extracted:
    kind = (source_type or "").lower()
    if kind == "pdf":
        return extract_pdf(data, settings, page_reader)
    if kind == "docx":
        return extract_docx(data)
    if kind in ("txt", "md"):
        return extract_text(data)
    if kind == "pptx":
        raise PermanentError("PowerPoint files aren't supported. Save the slides as PDF and upload that.")
    raise PermanentError(f"“{source_type}” material can't be processed. Upload a PDF, Word (.docx) or text file.")


# --------------------------------------------------------------------- PDF


def extract_pdf(data: bytes, settings, page_reader=None) -> Extracted:
    import pymupdf
    import pymupdf4llm

    # The legacy (non-layout) engine: deterministic, fast on CPU, no automatic
    # OCR. We decide per page what to OCR ourselves.
    pymupdf4llm.use_layout(False)

    try:
        doc = pymupdf.open(stream=data, filetype="pdf")
    except Exception as e:
        raise PermanentError("This PDF couldn't be opened. It may be damaged; try exporting it again.") from e
    if doc.needs_pass:
        raise PermanentError("This PDF is password-protected. Remove the password and upload it again.")
    n = doc.page_count
    if n == 0:
        raise PermanentError("This PDF has no pages.")
    if n > settings.max_pages:
        raise PermanentError(f"This PDF has {n} pages; the limit is {settings.max_pages}. Split it into parts.")

    text_pages: list[int] = []
    scan_pages: list[int] = []
    for i in range(n):
        page = doc[i]
        chars = len(page.get_text("text").strip())
        if chars >= settings.text_page_min_chars:
            text_pages.append(i)
        elif page.get_images(full=False):
            scan_pages.append(i)  # an image with (almost) no text layer: a scan or photo
        elif chars:
            text_pages.append(i)  # a short typed page (title page, "Thank you")
        # else: blank page, ignored

    pages: list[Page] = []
    if text_pages:
        toc = doc.get_toc()
        hdr = pymupdf4llm.TocHeaders(doc) if len(toc) >= 3 else pymupdf4llm.IdentifyHeaders(doc, pages=text_pages)
        parts = pymupdf4llm.to_markdown(
            doc,
            pages=text_pages,
            page_chunks=True,
            hdr_info=hdr,
            ignore_images=True,
            force_text=True,
            show_progress=False,
        )
        for part in parts:
            md = (part.get("text") or "").strip()
            if md:
                pages.append(Page(number=int(part["metadata"]["page"]), markdown=md, source="text"))

    skipped: list[int] = []
    for i in scan_pages:
        if not settings.ocr_enabled or page_reader is None:
            skipped.append(i + 1)
            continue
        res = page_reader.read(doc[i])
        if res.readable:
            pages.append(Page(number=i + 1, markdown=res.text, source="ocr"))
        else:
            log.info("page %d skipped: %s", i + 1, res.reason)
            skipped.append(i + 1)

    pages.sort(key=lambda p: p.number or 0)
    if not pages:
        if skipped:
            raise PermanentError(
                "No page could be read: they look handwritten or too unclear. Upload a typed or clearly printed copy."
            )
        raise PermanentError("This PDF has no text that can be read.")
    return Extracted(pages=pages, page_count=n, skipped_pages=skipped)


# --------------------------------------------------------------------- DOCX

_HEADING_STYLE = re.compile(r"heading\s*(\d)", re.I)


def _md_cell(text: str) -> str:
    return " ".join(text.split()).replace("|", "\\|")


def extract_docx(data: bytes) -> Extracted:
    import docx
    from docx.table import Table
    from docx.text.paragraph import Paragraph

    try:
        document = docx.Document(io.BytesIO(data))
    except Exception as e:
        raise PermanentError("This Word file couldn't be opened. Save it again as .docx and re-upload.") from e

    out: list[str] = []
    for block in document.iter_inner_content():
        if isinstance(block, Paragraph):
            text = block.text.strip()
            if not text:
                continue
            style = (block.style.name if block.style is not None else "") or ""
            m = _HEADING_STYLE.match(style)
            if style.lower() == "title":
                out.append(f"# {text}")
            elif m:
                out.append("#" * min(int(m.group(1)), 6) + " " + text)
            elif "list" in style.lower():
                out.append(f"- {text}")
            else:
                out.append(text)
            out.append("")
        elif isinstance(block, Table):
            rows = [[_md_cell(c.text) for c in row.cells] for row in block.rows]
            rows = [r for r in rows if any(r)]
            if not rows:
                continue
            width = max(len(r) for r in rows)
            rows = [r + [""] * (width - len(r)) for r in rows]
            out.append("| " + " | ".join(rows[0]) + " |")
            out.append("|" + "---|" * width)
            out.extend("| " + " | ".join(r) + " |" for r in rows[1:])
            out.append("")
    md = "\n".join(out).strip()
    if not md:
        raise PermanentError("This Word file has no text.")
    return Extracted(pages=[Page(number=None, markdown=md)], page_count=None)


# --------------------------------------------------------------------- TXT / MD


def decode_text(data: bytes) -> str:
    if b"\x00" in data[:4096]:
        raise PermanentError("This doesn't look like a text file.")
    try:
        return data.decode("utf-8-sig")
    except UnicodeDecodeError:
        pass
    from charset_normalizer import from_bytes

    best = from_bytes(data).best()
    if best is None:
        raise PermanentError("The text file's encoding couldn't be recognised. Save it as UTF-8 and upload again.")
    return str(best)


def extract_text(data: bytes) -> Extracted:
    text = decode_text(data).replace("\r\n", "\n").replace("\r", "\n").strip()
    if not text:
        raise PermanentError("This text file is empty.")
    return Extracted(pages=[Page(number=None, markdown=text)], page_count=None)
