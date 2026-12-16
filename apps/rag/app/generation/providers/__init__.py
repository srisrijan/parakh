"""Pick the generation provider from LLM_PROVIDER (D-11 is still open)."""

from __future__ import annotations

from ...config import Settings
from .base import InvalidOutput, LLMProvider, LLMResult, LLMUsage, ProviderError

NOT_CONFIGURED = (
    "Question generation isn't set up yet. Choose a model provider: set LLM_PROVIDER in apps/rag/.env "
    "(anthropic, openai, or fake for an offline test) and restart the RAG service."
)


def get_provider(s: Settings) -> LLMProvider:
    if s.llm_provider == "anthropic":
        from .anthropic_provider import AnthropicProvider

        return AnthropicProvider(s)
    if s.llm_provider == "openai":
        from .openai_compat import OpenAICompatProvider

        return OpenAICompatProvider(s)
    if s.llm_provider == "fake":
        from .fake import FakeProvider

        return FakeProvider()
    raise ProviderError(NOT_CONFIGURED, kind="config")


__all__ = ["InvalidOutput", "LLMProvider", "LLMResult", "LLMUsage", "ProviderError", "get_provider", "NOT_CONFIGURED"]
