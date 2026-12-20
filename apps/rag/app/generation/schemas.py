"""Request shape, LLM output shapes (Pydantic) and their JSON schemas.

The JSON schemas are written by hand, not generated: strict structured-output
modes want every property listed in `required`, `additionalProperties: false`
and no $ref, which Pydantic's generated schemas don't guarantee across
providers. The Pydantic models below validate the same shape.
"""

from __future__ import annotations

from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator, model_validator

QuestionType = Literal["mcq_single", "mcq_multi", "true_false", "fill_blank", "short_answer", "numeric"]
GEN_TYPES: tuple[str, ...] = ("mcq_single", "mcq_multi", "true_false", "fill_blank", "short_answer", "numeric")
Difficulty = Literal["easy", "medium", "hard"]
Bloom = Literal["remember", "understand", "apply", "analyze", "evaluate", "create"]
BLOOMS = ("remember", "understand", "apply", "analyze", "evaluate", "create")


# ---------------------------------------------------------------- request


class GenerateRequest(BaseModel):
    mode: Literal["material", "topic", "syllabus"] = "material"
    material_ids: list[UUID] = Field(default_factory=list, max_length=50)
    topic: str | None = Field(default=None, max_length=300)
    topics: list[str] = Field(default_factory=list, max_length=20)
    count: int = Field(default=10, ge=1, le=30)
    types: list[QuestionType] = Field(default_factory=lambda: ["mcq_single", "mcq_multi", "true_false", "fill_blank", "short_answer"])
    difficulty: dict[Difficulty, float] = Field(default_factory=lambda: {"easy": 0.3, "medium": 0.5, "hard": 0.2})
    folder_id: UUID | None = None
    instructions: str | None = Field(default=None, max_length=1000)
    replace_question_id: UUID | None = None

    @field_validator("topics")
    @classmethod
    def _clean_topics(cls, v: list[str]) -> list[str]:
        out = [" ".join(t.split())[:300] for t in v if t and t.strip()]
        return list(dict.fromkeys(out))

    @field_validator("types")
    @classmethod
    def _types(cls, v: list[str]) -> list[str]:
        v = list(dict.fromkeys(v))
        if not v:
            raise ValueError("Choose at least one question type.")
        return v

    @field_validator("difficulty")
    @classmethod
    def _mix(cls, v: dict[str, float]) -> dict[str, float]:
        v = {k: float(x) for k, x in v.items() if x and x > 0}
        total = sum(v.values())
        if total <= 0:
            return {"medium": 1.0}
        return {k: x / total for k, x in v.items()}

    @model_validator(mode="after")
    def _mode_inputs(self) -> GenerateRequest:
        if self.replace_question_id:
            return self
        if self.mode == "material" and not self.material_ids:
            raise ValueError("Choose at least one material.")
        if self.mode == "topic" and not (self.topic or "").strip():
            raise ValueError("Enter a topic.")
        if self.mode == "syllabus":
            if not self.topics:
                raise ValueError("Add at least one syllabus topic, one per line.")
            if len(self.topics) > self.count:
                raise ValueError("Ask for at least one question per syllabus topic.")
        return self


# ---------------------------------------------------------------- LLM output: questions


class GenOption(BaseModel):
    text: str
    correct: bool


class GenQuestion(BaseModel):
    slot: int
    type: QuestionType
    stem: str
    options: list[GenOption] = Field(default_factory=list)
    accepted_answers: list[str] = Field(default_factory=list)
    numeric_value: float | None = None
    numeric_tolerance: float | None = None
    explanation: str = ""
    difficulty: Difficulty = "medium"
    bloom: Bloom = "understand"
    topic: str = ""
    tags: list[str] = Field(default_factory=list)
    passage: str = ""
    quote: str = ""

    @field_validator("type", "difficulty", mode="before")
    @classmethod
    def _lower(cls, v):
        return str(v or "").strip().lower().replace("-", "_").replace(" ", "_")

    @field_validator("bloom", mode="before")
    @classmethod
    def _bloom(cls, v):
        v = str(v or "").strip().lower()
        v = {"analyse": "analyze", "analysis": "analyze", "remembering": "remember"}.get(v, v)
        return v if v in BLOOMS else "understand"


class QuestionBatch(BaseModel):
    questions: list[GenQuestion]


# ---------------------------------------------------------------- LLM output: answerability check


class CheckResult(BaseModel):
    slot: int
    chosen: list[str] = Field(default_factory=list)  # option letters, for questions with options
    verdict: Literal["supported", "not_supported", "ambiguous"]
    reason: str = ""

    @field_validator("verdict", mode="before")
    @classmethod
    def _verdict(cls, v):
        v = str(v or "").strip().lower().replace(" ", "_").replace("-", "_")
        return v if v in ("supported", "not_supported", "ambiguous") else "not_supported"


class CheckBatch(BaseModel):
    results: list[CheckResult]


# ---------------------------------------------------------------- JSON schemas for response_format


def _obj(props: dict, required: list[str] | None = None) -> dict:
    return {"type": "object", "additionalProperties": False, "required": required or list(props), "properties": props}


QUESTION_BATCH_SCHEMA = _obj(
    {
        "questions": {
            "type": "array",
            "items": _obj(
                {
                    "slot": {"type": "integer"},
                    "type": {"type": "string", "enum": list(GEN_TYPES)},
                    "stem": {"type": "string"},
                    "options": {"type": "array", "items": _obj({"text": {"type": "string"}, "correct": {"type": "boolean"}})},
                    "accepted_answers": {"type": "array", "items": {"type": "string"}},
                    "numeric_value": {"type": ["number", "null"]},
                    "numeric_tolerance": {"type": ["number", "null"]},
                    "explanation": {"type": "string"},
                    "difficulty": {"type": "string", "enum": ["easy", "medium", "hard"]},
                    "bloom": {"type": "string", "enum": list(BLOOMS)},
                    "topic": {"type": "string"},
                    "tags": {"type": "array", "items": {"type": "string"}},
                    "passage": {"type": "string"},
                    "quote": {"type": "string"},
                }
            ),
        }
    }
)

CHECK_BATCH_SCHEMA = _obj(
    {
        "results": {
            "type": "array",
            "items": _obj(
                {
                    "slot": {"type": "integer"},
                    "chosen": {"type": "array", "items": {"type": "string"}},
                    "verdict": {"type": "string", "enum": ["supported", "not_supported", "ambiguous"]},
                    "reason": {"type": "string"},
                }
            ),
        }
    }
)
