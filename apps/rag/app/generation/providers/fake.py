"""Offline stand-in (LLM_PROVIDER=fake). Builds simple extractive questions
straight from the source sentences: no network, no key, deterministic.

It exists so the whole pipeline (retrieve → generate → validate → ground →
save → review queue) can be exercised and tested without an LLM. The
questions are mechanical; do not judge question quality by them.
"""

from __future__ import annotations

import re
from typing import TYPE_CHECKING

from ...ingest.chunk import split_sentences
from ..schemas import GeneratedBatch, GeneratedOption, GeneratedQuestion
from .base import LLMProvider, LLMResult, LLMUsage

if TYPE_CHECKING:
    from ..service import BatchTask

_STOP = set(
    "about above after again against because before being below between could doing during each further having "
    "itself might other ought ourselves should their theirs themselves there these those through under until which "
    "while would yours where when what with from that this have will been were they them then than into also such "
    "only same very just more most some many much does used using".split()
)
_WORD = re.compile(r"[A-Za-z][A-Za-z\-]{5,}")
_NUM = re.compile(r"(?<![\w.])(\d+(?:\.\d+)?)(?![\w.])")


def _keywords(sentence: str) -> list[str]:
    words = [w for w in _WORD.findall(sentence) if w.lower() not in _STOP]
    return sorted(set(words), key=lambda w: (-len(w), w))


class FakeProvider(LLMProvider):
    name = "fake"
    model = "fake-extractive-v1"

    async def generate(self, system: str, prompt: str, task: BatchTask) -> LLMResult:
        labels = list(task.labels.items())
        sentences: list[tuple[str, str]] = []  # (label, sentence)
        for label, chunk in labels:
            for s in split_sentences(chunk.content.replace("\n", " ")):
                if 8 <= len(s.split()) <= 60 and _keywords(s):
                    sentences.append((label, s))
        all_words = sorted({w for _, s in sentences for w in _keywords(s)})
        avoid = {a.lower() for a in task.avoid_stems}

        questions: list[GeneratedQuestion] = []
        cursor = 0
        for slot in task.slots:
            if not sentences:
                break
            for _ in range(len(sentences)):
                label, sent = sentences[cursor % len(sentences)]
                cursor += 1
                if sent.lower() not in avoid:
                    break
            key = _keywords(sent)[0]
            others = [w for w in all_words if w.lower() != key.lower() and w.lower() not in sent.lower()]
            topic = (task.labels[label].section_heading or "General").split(" › ")[-1][:40]
            common = dict(
                difficulty=slot.difficulty,
                bloom="remember",
                topic=topic,
                tags=[key.lower()],
                explanation=f"The material states: “{sent}”",
                source_ids=[label],
                source_quote=sent,
                numeric_value=None,
                numeric_tolerance=None,
            )
            blanked = re.sub(re.escape(key), "_____", sent, count=1)
            t = slot.type
            num = _NUM.search(sent)
            if t == "numeric" and not num:
                t = "fill_blank"
            if t in ("mcq_single", "mcq_multi") and len(others) < 3:
                t = "true_false"

            if t == "true_false":
                q = GeneratedQuestion(type="true_false", stem=sent, accepted_answers=[],
                                      options=[GeneratedOption(text="True", correct=True), GeneratedOption(text="False", correct=False)], **common)
            elif t == "mcq_single":
                opts = [GeneratedOption(text=key, correct=True)] + [GeneratedOption(text=w, correct=False) for w in others[:3]]
                rot = cursor % 4
                q = GeneratedQuestion(type="mcq_single", stem=f"{blanked}\nWhich term completes the statement?",
                                      options=opts[rot:] + opts[:rot], accepted_answers=[], **common)
            elif t == "mcq_multi":
                second = next((w for w in _keywords(sent)[1:] if w.lower() != key.lower()), None)
                opts = [GeneratedOption(text=key, correct=True)]
                if second:
                    opts.append(GeneratedOption(text=second, correct=True))
                opts += [GeneratedOption(text=w, correct=False) for w in others[:2]]
                q = GeneratedQuestion(type="mcq_multi", stem=f"Which of these words appear in: “{sent}”? Select all that apply.",
                                      options=opts, accepted_answers=[], **common)
            elif t == "numeric" and num:
                value = float(num.group(1))
                q = GeneratedQuestion(type="numeric", stem=_NUM.sub("_____", sent, count=1) + "\nWhat number goes in the blank?",
                                      options=[], accepted_answers=[], **{**common, "numeric_value": value, "numeric_tolerance": 0.0})
            elif t == "short_answer":
                q = GeneratedQuestion(type="short_answer", stem=f"{blanked}\nWhich term goes in the blank?",
                                      options=[], accepted_answers=[key], **common)
            else:
                q = GeneratedQuestion(type="fill_blank", stem=blanked, options=[], accepted_answers=[key], **common)
            questions.append(q)

        batch = GeneratedBatch(questions=questions)
        return LLMResult(
            batch=batch,
            model=self.model,
            usage=LLMUsage(input_tokens=len(system + prompt) // 4, output_tokens=len(batch.model_dump_json()) // 4),
        )
