"""Grounding: is each question really supported by its passage?

Decided: two checks. A question that fails either is saved as
"needs_review" (flagged in the review queue), never silently dropped.
  (a) Quote check: the supporting quote the model gave must appear in the
      passage (fuzzy, to tolerate PDF hyphenation and curly quotes).
      Catches invented quotes.
  (b) Answerability check: a second, cheap LLM call answers the question
      from the passage alone, without seeing the key. If its answer differs
      from the key, or it says the passage doesn't decide, or that several
      options could be right, the question is flagged. Catches wrong answer
      keys and ambiguous questions, the worst errors in an exam.
The cosine similarity between "question + answer" and the passage is shown to
the teacher as extra information only.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field

from rapidfuzz import fuzz

from .convert import Converted
from .prompts import LETTERS
from .schemas import CheckResult

_QUOTES = str.maketrans({"‘": "'", "’": "'", "“": '"', "”": '"', "–": "-", "—": "-", "‐": "-", "­": ""})


def norm(s: str) -> str:
    s = (s or "").translate(_QUOTES).lower()
    s = re.sub(r"-\s*\n\s*", "", s)  # hyphenated line breaks
    s = re.sub(r"[*_`#|>]+", " ", s)
    return " ".join(s.split())


def quote_ratio(quote: str, passage: str) -> float:
    q, p = norm(quote), norm(passage)
    if len(q) < 15 or not p:
        return 0.0
    if q in p:
        return 1.0
    return fuzz.partial_ratio(q, p) / 100.0


@dataclass
class Grounding:
    ok: bool
    similarity: float
    quote_ratio: float
    reasons: list[str] = field(default_factory=list)
    answerable: str | None = None  # the checker's verdict

    def as_dict(self) -> dict:
        return {
            "ok": self.ok,
            "similarity": round(self.similarity, 3),
            "quote_ratio": round(self.quote_ratio, 3),
            "reasons": self.reasons,
            "answerable": self.answerable,
        }


def letters_to_indexes(letters: list[str], n: int) -> set[int]:
    out = set()
    for x in letters:
        x = str(x).strip().upper().rstrip(".)")[:1]
        if x and x in LETTERS[:n]:
            out.add(LETTERS.index(x))
    return out


def grade(conv: Converted, quote: str, passage: str, check: CheckResult | None, similarity: float, min_quote: float) -> Grounding:
    reasons: list[str] = []
    qr = quote_ratio(quote, passage)
    if qr < min_quote:
        reasons.append("The supporting quote wasn't found word for word in the passage.")

    verdict = check.verdict if check else None
    if check is None:
        reasons.append("The answer couldn't be double-checked against the passage.")
    elif conv.options:
        chosen = letters_to_indexes(check.chosen, len(conv.options))
        if check.verdict == "ambiguous":
            reasons.append("More than one option could be correct according to the passage.")
        elif check.verdict == "not_supported":
            reasons.append("The passage doesn't clearly decide the answer.")
        elif chosen != set(conv.correct):
            got = ", ".join(conv.options[i] for i in sorted(chosen)) or "nothing"
            reasons.append(f"Checked against the passage, the answer came out as: {got}.")
    elif check.verdict != "supported":
        reasons.append("The passage doesn't clearly support the expected answer.")

    return Grounding(ok=not reasons, similarity=similarity, quote_ratio=qr, reasons=reasons, answerable=verdict)
