"""Claude through the official Anthropic SDK (LLM_PROVIDER=anthropic).

- Structured output: `messages.parse(output_format=GeneratedBatch)` constrains
  the reply to the schema and returns a validated Pydantic object.
- Effort: set explicitly (ANTHROPIC_EFFORT, default high). Thinking is adaptive
  by default on current models, so it is not configured here.
- Refusal fallback: on by default (ANTHROPIC_FALLBACKS). If the model declines
  for policy reasons, the API retries on its server-defined fallback model in
  the same call. Set ANTHROPIC_FALLBACKS=false to turn it off.
- Credentials: ANTHROPIC_API_KEY from apps/rag/.env, or, if empty, whatever the
  SDK finds on this laptop (ANTHROPIC_API_KEY env var or an `ant auth login`
  profile).
"""

from __future__ import annotations

import logging
from typing import TYPE_CHECKING

import anthropic
from pydantic import ValidationError

from ...config import Settings
from ..schemas import GeneratedBatch
from .base import InvalidOutput, LLMProvider, LLMResult, LLMUsage, ProviderError

if TYPE_CHECKING:
    from ..service import BatchTask

log = logging.getLogger("rag.llm.anthropic")

FALLBACK_BETA = "server-side-fallback-2026-07-01"


class AnthropicProvider(LLMProvider):
    name = "anthropic"

    def __init__(self, s: Settings):
        self.model = s.anthropic_model
        self.effort = s.anthropic_effort
        self.fallbacks = s.anthropic_fallbacks
        self.max_tokens = s.generation_max_tokens
        try:
            self.client = anthropic.AsyncAnthropic(
                api_key=s.anthropic_api_key or None,
                timeout=s.generation_timeout_seconds,
                max_retries=2,
            )
        except anthropic.AnthropicError as e:
            raise ProviderError(
                "No Anthropic credentials found. Set ANTHROPIC_API_KEY in apps/rag/.env, or run `ant auth login` on this laptop.",
                kind="config",
            ) from e

    async def generate(self, system: str, prompt: str, task: BatchTask) -> LLMResult:
        kwargs = dict(
            model=self.model,
            max_tokens=self.max_tokens,
            system=system,
            messages=[{"role": "user", "content": prompt}],
            output_format=GeneratedBatch,
            output_config={"effort": self.effort},
        )
        try:
            if self.fallbacks:
                resp = await self.client.beta.messages.parse(betas=[FALLBACK_BETA], fallbacks="default", **kwargs)
            else:
                resp = await self.client.messages.parse(**kwargs)
        except anthropic.AuthenticationError as e:
            raise ProviderError(
                "Your Anthropic API key was rejected. It may have been revoked. Update ANTHROPIC_API_KEY in apps/rag/.env.",
                kind="auth",
            ) from e
        except anthropic.PermissionDeniedError as e:
            raise ProviderError(f"Your Anthropic key does not have access to {self.model}.", kind="auth") from e
        except anthropic.NotFoundError as e:
            raise ProviderError(f"The model “{self.model}” was not found. Check ANTHROPIC_MODEL.", kind="config") from e
        except anthropic.PaymentRequiredError as e:
            raise ProviderError("Your Anthropic account has no remaining credit.", kind="quota") from e
        except anthropic.RateLimitError as e:
            raise ProviderError("Rate limited by Anthropic. Try again in a minute.", kind="rate_limit") from e
        except anthropic.BadRequestError as e:
            raise ProviderError(
                "Anthropic rejected the request. The service log has the details.", kind="bad_request", detail=e.message
            ) from e
        except anthropic.APITimeoutError as e:
            raise ProviderError("Anthropic took too long to answer. Try fewer questions.", kind="network", retryable=True) from e
        except anthropic.APIConnectionError as e:
            raise ProviderError("Could not reach Anthropic. Check this laptop's internet connection.", kind="network", retryable=True) from e
        except anthropic.APIStatusError as e:
            if e.status_code >= 500:
                raise ProviderError(
                    f"Anthropic is having trouble right now ({e.status_code}). Try again shortly.", kind="server", retryable=True
                ) from e
            raise ProviderError(f"Anthropic returned an error ({e.status_code}).", kind="bad_request", detail=e.message) from e
        except (ValidationError, ValueError) as e:
            raise InvalidOutput(str(e)[:500]) from e

        if resp.stop_reason == "refusal":
            raise ProviderError("The model declined to write questions from this material.", kind="refusal")
        if resp.stop_reason == "max_tokens":
            raise InvalidOutput("The reply was cut off before it finished (max_tokens). Write shorter explanations.")
        parsed = getattr(resp, "parsed_output", None)
        if parsed is None:
            raise InvalidOutput("No structured output came back.")

        u = resp.usage
        usage = LLMUsage(
            input_tokens=(u.input_tokens or 0)
            + (getattr(u, "cache_read_input_tokens", 0) or 0)
            + (getattr(u, "cache_creation_input_tokens", 0) or 0),
            output_tokens=u.output_tokens or 0,
        )
        notes = []
        if resp.model and resp.model != self.model:
            notes.append(f"served by fallback model {resp.model}")
            log.info("request served by fallback model %s (request id %s)", resp.model, getattr(resp, "_request_id", None))
        return LLMResult(batch=parsed, model=resp.model or self.model, usage=usage, notes=notes)
