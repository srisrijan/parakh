"""Remove running headers, footers and page numbers from PDF pages.

A line near the top or bottom of a page (first/last EDGE lines) that repeats
on at least half the pages (and at least 3), and is short (≤ 80 characters),
is a running header or footer:
college name, course code, watermark. Lines that look like page numbers
("Page 3 of 40", "- 3 -", "12") at the edges go too. Body lines are never
touched, so a repeated "Example:" in the middle of pages stays.
"""

from __future__ import annotations

import math
import re
from collections import Counter

from .extract import Page

EDGE = 3
MAX_RUNNING_LEN = 80
_PAGE_NUM = re.compile(r"^(page\s*)?\d{1,4}(\s*(of|/)\s*\d{1,4})?$|^[-–—]\s*\d{1,4}\s*[-–—]$", re.I)


def _norm(line: str) -> str:
    s = re.sub(r"[#*_`>]+", " ", line)
    return " ".join(s.split()).lower()


def _edge_indexes(lines: list[str]) -> set[int]:
    nonblank = [i for i, ln in enumerate(lines) if ln.strip()]
    return set(nonblank[:EDGE]) | set(nonblank[-EDGE:])


def remove_running_lines(pages: list[Page]) -> list[Page]:
    text_pages = [p for p in pages if p.source == "text"]
    split = {id(p): p.markdown.split("\n") for p in text_pages}

    repeated: set[str] = set()
    if len(text_pages) >= 3:
        counts: Counter[str] = Counter()
        for p in text_pages:
            lines = split[id(p)]
            counts.update({_norm(lines[i]) for i in _edge_indexes(lines)} - {""})
        need = max(3, math.ceil(0.5 * len(text_pages)))
        # Running headers/footers are short; long repeated lines are body text.
        repeated = {k for k, c in counts.items() if c >= need and len(k) <= MAX_RUNNING_LEN}

    out: list[Page] = []
    for p in pages:
        if p.source != "text":
            out.append(p)
            continue
        lines = split[id(p)]
        edges = _edge_indexes(lines)
        kept = [
            ln
            for i, ln in enumerate(lines)
            if not (i in edges and (_norm(ln) in repeated or _PAGE_NUM.match(_norm(ln) or "x")))
        ]
        md = "\n".join(kept).strip()
        if md:
            out.append(Page(number=p.number, markdown=md, source=p.source))
    return out
