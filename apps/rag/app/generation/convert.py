"""GeneratedQuestion (LLM output) → QuestionDraft (what save_question accepts).

Mirrors packages/core/src/questions.ts validateDraft and the database's
private.validate_question, plus a few stricter rules for generated content
(e.g. an MCQ needs ≥ 3 options). Anything that fails here is dropped with a
reason, and the batch asks the model for a replacement.
"""

from __future__ import annotations

import math
import re
from dataclasses import dataclass

from .schemas import GeneratedQuestion

BLANK = re.compile(r"_{3,}")
_TRUE = {"true", "t", "yes", "correct"}
_FALSE = {"false", "f", "no", "incorrect"}


@dataclass
class Converted:
    draft: dict
    answer_text: str  # the correct answer in words, for the grounding check


def _clean_list(values: list[str], limit: int, max_len: int) -> list[str]:
    seen: set[str] = set()
    out: list[str] = []
    for v in values:
        t = " ".join(v.split()).strip()
        if t and t.lower() not in seen and len(t) <= max_len:
            seen.add(t.lower())
            out.append(t)
    return out[:limit]


def to_draft(q: GeneratedQuestion, folder_id: str | None) -> tuple[Converted | None, str | None]:
    """Return (converted, None) or (None, reason)."""
    stem = q.stem.strip()
    if len(stem) < 8:
        return None, "the question text is empty or too short"

    draft: dict = {
        "type": q.type,
        "stem": stem,
        "difficulty": q.difficulty,
        "bloom": q.bloom,
        "topic": (q.topic or "").strip()[:120] or None,
        "tags": _clean_list([t.lower() for t in q.tags], 5, 40),
        "explanation": (q.explanation or "").strip() or None,
        "folder_id": folder_id,
        "default_marks": 1,
    }

    if q.type in ("mcq_single", "mcq_multi"):
        opts: list[tuple[str, bool]] = []
        seen: set[str] = set()
        for o in q.options:
            t = " ".join(o.text.split()).strip()
            if t and t.lower() not in seen:
                seen.add(t.lower())
                opts.append((t, o.correct))
        correct = [i for i, (_, c) in enumerate(opts) if c]
        if len(opts) < 3:
            return None, f"{q.type} needs at least 3 distinct options"
        if len(opts) > 6:
            return None, f"{q.type} has more than 6 options"
        if q.type == "mcq_single" and len(correct) != 1:
            return None, "mcq_single must have exactly one correct option"
        if q.type == "mcq_multi" and not correct:
            return None, "mcq_multi has no correct option"
        if q.type == "mcq_multi" and len(correct) == len(opts):
            return None, "mcq_multi marks every option correct"
        draft["options"] = [{"content": t} for t, _ in opts]
        draft["key"] = {"correct": correct}
        # Question + answer: a bare option ("avoidance") embeds far from any passage.
        return Converted(draft, f"{stem} {'; '.join(opts[i][0] for i in correct)}"), None

    if q.type == "true_false":
        truth: bool | None = None
        for o in q.options:
            if o.correct:
                t = o.text.strip().lower().rstrip(".")
                if t in _TRUE:
                    truth = True
                elif t in _FALSE:
                    truth = False
        if truth is None:
            return None, "true_false must mark either True or False as correct"
        draft["options"] = [{"content": "True"}, {"content": "False"}]
        draft["key"] = {"correct": [0 if truth else 1]}
        return Converted(draft, f"{stem} — {'True' if truth else 'False'}"), None

    if q.type in ("fill_blank", "short_answer"):
        answers = _clean_list(q.accepted_answers, 10, 120)
        if not answers:
            return None, f"{q.type} has no accepted answers"
        if q.type == "fill_blank" and not BLANK.search(stem):
            return None, "fill_blank stem has no _____ blank"
        draft["key"] = {"accepted_answers": answers, "case_sensitive": False, "trim_whitespace": True}
        answer_text = BLANK.sub(answers[0], stem, count=1) if q.type == "fill_blank" else f"{stem} {answers[0]}"
        return Converted(draft, answer_text), None

    if q.type == "numeric":
        v = q.numeric_value
        if v is None or not math.isfinite(v):
            return None, "numeric question has no numeric_value"
        tol = q.numeric_tolerance if q.numeric_tolerance is not None and math.isfinite(q.numeric_tolerance) else 0.0
        draft["key"] = {"numeric_value": v, "numeric_tolerance": max(0.0, tol)}
        return Converted(draft, f"{stem} {v:g}"), None

    return None, f"unsupported type {q.type}"
