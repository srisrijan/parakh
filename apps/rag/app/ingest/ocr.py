"""OCR for scanned PDF pages, with a readability gate.

Decided: handwritten pages are rejected, not turned into questions. Nothing
tells us directly that a page is handwritten, so the rule is "reject
unreadable pages": OCR the page, then require
  * enough words (ocr_min_words),
  * a high mean OCR confidence (ocr_min_confidence),
  * most words to be real English words (ocr_min_word_ratio).
Handwriting fails these; so do blurry or dark phone photos, which we'd reject
anyway. Thresholds are settings, to be tuned on real sample pages.
"""

from __future__ import annotations

import logging
import re
import threading
from dataclasses import dataclass

import numpy as np

log = logging.getLogger(__name__)

_WORD = re.compile(r"[A-Za-z]+(?:'[A-Za-z]+)?")


@dataclass
class OcrResult:
    text: str
    n_words: int
    mean_confidence: float
    word_ratio: float
    readable: bool
    reason: str | None


def readability(lines: list[str], scores: list[float], known_words: set[str] | None, *, min_words: int, min_conf: float, min_ratio: float, spell=None) -> OcrResult:
    text = "\n".join(lines).strip()
    words = [w for w in _WORD.findall(text) if len(w) >= 2]
    n = len(words)
    conf = float(np.mean(scores)) if scores else 0.0
    if spell is not None and words:
        known = spell.known([w.lower() for w in words])
        ratio = sum(1 for w in words if w.lower() in known) / n
    elif known_words is not None and words:
        ratio = sum(1 for w in words if w.lower() in known_words) / n
    else:
        ratio = 0.0
    reason = None
    if n < min_words:
        reason = f"only {n} words found"
    elif conf < min_conf:
        reason = f"low OCR confidence ({conf:.2f})"
    elif ratio < min_ratio:
        reason = f"only {ratio:.0%} of words are recognisable English"
    return OcrResult(text=text, n_words=n, mean_confidence=conf, word_ratio=ratio, readable=reason is None, reason=reason)


class PageReader:
    """Lazily loads RapidOCR (bundled ONNX models, CPU) and the word list."""

    def __init__(self, dpi: int, min_words: int, min_conf: float, min_ratio: float):
        self.dpi = dpi
        self.min_words = min_words
        self.min_conf = min_conf
        self.min_ratio = min_ratio
        self._engine = None
        self._spell = None
        self._lock = threading.Lock()

    def _load(self):
        if self._engine is None:
            from rapidocr import RapidOCR
            from spellchecker import SpellChecker

            self._engine = RapidOCR(params={"Global.log_level": "warning"})
            self._spell = SpellChecker(language="en", distance=1)
        return self._engine

    def read(self, page) -> OcrResult:
        """page: a pymupdf.Page."""
        with self._lock:
            engine = self._load()
            pix = page.get_pixmap(dpi=self.dpi, alpha=False)
            img = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.h, pix.w, pix.n)
            out = engine(img)
        lines = list(out.txts or ())
        scores = [float(s) for s in (out.scores or ())]
        return readability(
            lines,
            scores,
            None,
            min_words=self.min_words,
            min_conf=self.min_conf,
            min_ratio=self.min_ratio,
            spell=self._spell,
        )
