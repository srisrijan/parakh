"""Provider interface. Every provider returns a validated GeneratedBatch or
raises ProviderError with a message a teacher can act on (build-plan
§3.2.11: never pass raw provider errors through)."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import TYPE_CHECKING

from ..schemas import GeneratedBatch

if TYPE_CHECKING:
    from ..service import BatchTask


class ProviderError(Exception):
    """kind: config | auth | quota | rate_limit | refusal | network | server | invalid_output | bad_request"""

    def __init__(self, user_message: str, *, kind: str = "provider", retryable: bool = False, detail: str | None = None):
        super().__init__(user_message)
        self.user_message = user_message
        self.kind = kind
        self.retryable = retryable
        self.detail = detail


class InvalidOutput(ProviderError):
    """The model answered, but not with a usable batch. The service retries once
    and tells the model what was wrong."""

    def __init__(self, detail: str):
        super().__init__("The model returned questions in an unusable format.", kind="invalid_output", retryable=True, detail=detail)


@dataclass
class LLMUsage:
    input_tokens: int = 0
    output_tokens: int = 0

    def add(self, other: LLMUsage) -> None:
        self.input_tokens += other.input_tokens
        self.output_tokens += other.output_tokens


@dataclass
class LLMResult:
    batch: GeneratedBatch
    model: str
    usage: LLMUsage = field(default_factory=LLMUsage)
    notes: list[str] = field(default_factory=list)


class LLMProvider(ABC):
    name: str = "base"
    model: str = ""

    @abstractmethod
    async def generate(self, system: str, prompt: str, task: BatchTask) -> LLMResult:
        """`task` carries the structured plan + sources; real providers only need
        the rendered prompt, the fake provider builds questions from `task`."""

    def describe(self) -> dict:
        return {"provider": self.name, "model": self.model}
