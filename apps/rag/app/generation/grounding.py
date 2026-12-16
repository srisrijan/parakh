"""Grounding check (build-plan §3.2.8): is the stated answer supported by the
passage the model says it came from?

Two independent signals, both must pass:
  1. quote_ratio: the model copies a "source_quote" sentence. We look for it
     in the cited passages (word-trigram containment, so whitespace /
     punctuation / casing differences do not matter but paraphrase does).
     A quote that is not in the passage is the classic hallucination tell.
  2. similarity: cosine between "question + correct answer" (as a query
     embedding) and the cited passages (document embeddings). Catches a real
     quote stapled to an answer about something else.

A failed check never deletes a question: it is saved as review_status =
'needs_review' with the reasons, and the review queue shows them.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field

import numpy as np

_NORMALIZE = str.maketrans({"“": '"', "”": '"', "‘": "'", "’": "'", "–": "-", "—": "-", " ": " "})
_WORDS = re.compile(r"[a-z0-9]+")


def _words(text: str) -> list[str]:
    return _WORDS.findall(text.translate(_NORMALIZE).lower())


def quote_ratio(quote: str, passages: list[str]) -> float:
    """Share of the quote's word trigrams (or words, for very short quotes)
    found in the best-matching passage. 1.0 = verbatim."""
    q = _words(quote)
    if not q:
        return 0.0
    n = 3 if len(q) >= 5 else 1
    q_grams = [tuple(q[i : i + n]) for i in range(len(q) - n + 1)]
    best = 0.0
    for p in passages:
        w = _words(p)
        grams = {tuple(w[i : i + n]) for i in range(len(w) - n + 1)}
        if not grams:
            continue
        hit = sum(1 for g in q_grams if g in grams) / len(q_grams)
        best = max(best, hit)
        if best == 1.0:
            break
    return best


@dataclass
class GroundingResult:
    ok: bool
    similarity: float
    quote_ratio: float
    best_label: str | None
    reasons: list[str] = field(default_factory=list)

    def as_meta(self) -> dict:
        return {
            "ok": self.ok,
            "similarity": round(self.similarity, 4),
            "quote_ratio": round(self.quote_ratio, 4),
            "best_source": self.best_label,
            "reasons": self.reasons,
        }


def check(
    *,
    answer_vec: np.ndarray,
    cited: dict[str, tuple[str, np.ndarray]],  # label → (passage text, document vector)
    quote: str,
    unknown_labels: list[str],
    min_similarity: float,
    min_quote_ratio: float,
) -> GroundingResult:
    reasons: list[str] = []
    if not cited:
        return GroundingResult(False, 0.0, 0.0, None, ["cites no passage that was provided"])

    sims = {label: float(np.dot(answer_vec, vec)) for label, (_, vec) in cited.items()}
    best_label = max(sims, key=sims.get)
    similarity = sims[best_label]
    qr = quote_ratio(quote, [text for text, _ in cited.values()])

    if unknown_labels:
        reasons.append(f"cites passages that were not provided: {', '.join(unknown_labels)}")
    if qr < min_quote_ratio:
        reasons.append("the supporting quote was not found in the cited passage" if qr < 0.3
                       else f"the supporting quote only partly matches the passage ({qr:.0%})")
    if similarity < min_similarity:
        reasons.append(f"the answer is only weakly related to the cited passage (similarity {similarity:.2f})")
    return GroundingResult(not reasons, similarity, qr, best_label, reasons)
