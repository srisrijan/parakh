"""LLM question → QuestionDraft (the shape save_generated_question accepts).

Mirrors packages/core/src/questions.ts validateDraft and the database's
private.validate_question, plus stricter rules for generated content (an MCQ
needs ≥ 3 distinct options, mcq_multi can't mark every option correct...).
A question that fails is dropped with a reason.
"""

from __future__ import annotations

import math
import re
from dataclasses import dataclass, field

from .schemas import GenQuestion

BLANK = re.compile(r"_{3,}")
_TRUE = {"true", "t", "yes", "correct"}
_FALSE = {"false", "f", "no", "incorrect"}


@dataclass
class Converted:
    draft: dict
    answer_text: str  # the question with its answer in words (similarity score)
    options: list[str] = field(default_factory=list)
    correct: list[int] = field(default_factory=list)
    expected: str | None = None  # for questions without options (answerability check)
    multi: bool = False


def _clean_list(values: list[str], limit: int, max_len: int) -> list[str]:
    seen: set[str] = set()
    out: list[str] = []
    for v in values:
        t = " ".join(str(v).split()).strip()
        if t and t.lower() not in seen and len(t) <= max_len:
            seen.add(t.lower())
            out.append(t)
    return out[:limit]


def to_draft(q: GenQuestion, folder_id: str | None) -> tuple[Converted | None, str | None]:
    stem = " ".join(q.stem.split()).strip() if "\n" not in q.stem else q.stem.strip()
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
            return None, "a single-choice question must have exactly one correct option"
        if q.type == "mcq_multi" and len(correct) < 1:
            return None, "a multiple-choice question has no correct option"
        if q.type == "mcq_multi" and len(correct) == len(opts):
            return None, "a multiple-choice question marks every option correct"
        if any(re.fullmatch(r"(all|none|both) of the (above|options)\.?", t, re.I) for t, _ in opts):
            return None, "uses “all/none of the above”"
        texts = [t for t, _ in opts]
        draft["options"] = [{"content": t} for t in texts]
        draft["key"] = {"correct": correct}
        return Converted(draft, f"{stem} {'; '.join(texts[i] for i in correct)}", texts, correct, None, q.type == "mcq_multi"), None

    if q.type == "true_false":
        truth: bool | None = None
        for o in q.options:
            if o.correct:
                t = o.text.strip().lower().rstrip(".")
                truth = True if t in _TRUE else False if t in _FALSE else truth
        if truth is None:
            return None, "a true/false question must mark either True or False as correct"
        draft["options"] = [{"content": "True"}, {"content": "False"}]
        draft["key"] = {"correct": [0 if truth else 1]}
        return Converted(draft, f"{stem} — {'True' if truth else 'False'}", ["True", "False"], [0 if truth else 1]), None

    if q.type in ("fill_blank", "short_answer"):
        answers = _clean_list(q.accepted_answers, 10, 120)
        if not answers:
            return None, f"{q.type} has no accepted answers"
        if q.type == "fill_blank" and not BLANK.search(stem):
            return None, "the fill-in-the-blank question has no _____ blank"
        draft["key"] = {"accepted_answers": answers, "case_sensitive": False, "trim_whitespace": True}
        answer_text = BLANK.sub(answers[0], stem, count=1) if q.type == "fill_blank" else f"{stem} {answers[0]}"
        return Converted(draft, answer_text, expected=" / ".join(answers)), None

    if q.type == "numeric":
        v = q.numeric_value
        if v is None or not math.isfinite(v):
            return None, "the numeric question has no numeric value"
        tol = q.numeric_tolerance if q.numeric_tolerance is not None and math.isfinite(q.numeric_tolerance) else 0.0
        draft["key"] = {"numeric_value": v, "numeric_tolerance": max(0.0, tol)}
        return Converted(draft, f"{stem} {v:g}", expected=f"{v:g}" + (f" (± {tol:g})" if tol else "")), None

    return None, f"unsupported type {q.type}"
