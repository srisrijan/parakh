"""Shapes for generation: the API request, and the structured output the LLM
must return (validated by Pydantic: malformed output fails, never regex).

The LLM output is deliberately one flat question shape for every type, so
the same JSON schema works for Claude structured outputs and for OpenAI
strict json_schema. app/generation/convert.py turns it into the exact
QuestionDraft that save_question / private.validate_question accept.
"""

from __future__ import annotations

from typing import Annotated, Literal, get_args
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

QuestionType = Literal["mcq_single", "mcq_multi", "true_false", "fill_blank", "numeric", "short_answer"]
GENERATABLE_TYPES: tuple[str, ...] = get_args(QuestionType)
Difficulty = Literal["easy", "medium", "hard"]
Bloom = Literal["remember", "understand", "apply", "analyze", "evaluate", "create"]

DEFAULT_TYPES: list[str] = ["mcq_single", "mcq_multi", "true_false", "fill_blank", "short_answer"]
DEFAULT_DIFFICULTY: dict[str, float] = {"easy": 0.3, "medium": 0.5, "hard": 0.2}


# ---------------------------------------------------------------------------
# LLM output
# ---------------------------------------------------------------------------


class GeneratedOption(BaseModel):
    model_config = ConfigDict(extra="forbid")
    text: str = Field(description="Option text, as a student would see it.")
    correct: bool = Field(description="True if this option is a correct answer.")


class GeneratedQuestion(BaseModel):
    model_config = ConfigDict(extra="forbid")
    type: QuestionType
    stem: str = Field(description="The question as it appears in the exam. Self-contained; never mentions 'the passage'.")
    options: list[GeneratedOption] = Field(description="Choices for mcq_single, mcq_multi, true_false. Empty list for other types.")
    accepted_answers: list[str] = Field(description="Acceptable answers for fill_blank and short_answer. Empty list for other types.")
    numeric_value: float | None = Field(description="Correct value for numeric questions, otherwise null.")
    numeric_tolerance: float | None = Field(description="Allowed ± error for numeric questions (0 = exact), otherwise null.")
    difficulty: Difficulty
    bloom: Bloom
    topic: str = Field(description="1-4 words naming the concept tested.")
    tags: list[str] = Field(description="1-3 short lowercase keywords.")
    explanation: str = Field(description="1-3 sentences on why the answer is right, based on the source.")
    source_ids: list[str] = Field(description="Ids of the source passages used, e.g. ['C2'].")
    source_quote: str = Field(description="Exact sentence copied verbatim from a cited passage that supports the answer.")


class GeneratedBatch(BaseModel):
    model_config = ConfigDict(extra="forbid")
    questions: list[GeneratedQuestion]


# ---------------------------------------------------------------------------
# API request
# ---------------------------------------------------------------------------

TopicStr = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]


class GenerateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    mode: Literal["material", "topic", "syllabus"] = "material"
    material_ids: list[UUID] = Field(default_factory=list, max_length=20)
    topic: Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)] | None = None
    topics: list[TopicStr] = Field(default_factory=list, max_length=20)
    count: int = Field(10, ge=1, le=30)
    types: list[QuestionType] = Field(default_factory=lambda: list(DEFAULT_TYPES), min_length=1)
    difficulty: dict[Difficulty, Annotated[float, Field(ge=0)]] | None = None
    bloom: list[Bloom] | None = None
    folder_id: UUID | None = None
    instructions: Annotated[str, StringConstraints(strip_whitespace=True, max_length=1000)] | None = None
    # "Regenerate this one" from the review queue (D-12: new row, old one rejected).
    replace_question_id: UUID | None = None

    @model_validator(mode="after")
    def _check(self) -> GenerateRequest:
        if self.replace_question_id:
            return self
        if self.mode == "material" and not self.material_ids:
            raise ValueError("Choose at least one material.")
        if self.mode == "topic" and not self.topic:
            raise ValueError("Enter a topic.")
        if self.mode == "syllabus" and not self.topics:
            raise ValueError("Add at least one syllabus topic.")
        if self.mode == "syllabus" and len(self.topics) > self.count:
            raise ValueError("Ask for at least one question per syllabus topic.")
        if self.difficulty is not None and sum(self.difficulty.values()) <= 0:
            raise ValueError("The difficulty mix needs at least one non-zero share.")
        self.types = list(dict.fromkeys(self.types))
        return self


class RetrieveRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    query: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]
    material_ids: list[UUID] = Field(default_factory=list, max_length=20)
    k: int = Field(8, ge=1, le=30)
