"""Any OpenAI-compatible chat API (LLM_PROVIDER=openai): OpenAI, Google Gemini,
Groq, OpenRouter, a local Ollama, LM Studio, vLLM, …

For Claude use LLM_PROVIDER=anthropic (native SDK), not an OpenAI-compatible
endpoint.

OPENAI_JSON_MODE:
  json_schema → strict schema via chat.completions.parse (best; most hosted APIs)
  json_object → plain JSON mode + the schema in the prompt, validated here
                (for servers that reject json_schema)
"""

from __future__ import annotations

import json
import re
from typing import TYPE_CHECKING
from urllib.parse import urlparse

import openai
from pydantic import ValidationError

from ...config import Settings
from ..schemas import GeneratedBatch
from .base import InvalidOutput, LLMProvider, LLMResult, LLMUsage, ProviderError

if TYPE_CHECKING:
    from ..service import BatchTask

_FENCE = re.compile(r"^```(?:json)?\s*|\s*```$", re.S)


class OpenAICompatProvider(LLMProvider):
    name = "openai"

    def __init__(self, s: Settings):
        if not s.openai_model:
            raise ProviderError("OPENAI_MODEL is not set in apps/rag/.env.", kind="config")
        self.model = s.openai_model
        self.mode = s.openai_json_mode
        self.host = urlparse(s.openai_base_url).netloc if s.openai_base_url else "api.openai.com"
        self.client = openai.AsyncOpenAI(
            api_key=s.openai_api_key or "not-needed",
            base_url=s.openai_base_url or None,
            timeout=s.generation_timeout_seconds,
            max_retries=2,
        )

    def describe(self) -> dict:
        return {"provider": self.name, "model": self.model, "host": self.host, "json_mode": self.mode}

    async def generate(self, system: str, prompt: str, task: BatchTask) -> LLMResult:
        messages = [{"role": "system", "content": system}, {"role": "user", "content": prompt}]
        try:
            if self.mode == "json_schema":
                resp = await self.client.chat.completions.parse(
                    model=self.model, messages=messages, response_format=GeneratedBatch
                )
                msg = resp.choices[0].message
                if getattr(msg, "refusal", None):
                    raise ProviderError("The model declined to write questions from this material.", kind="refusal")
                parsed = msg.parsed
                if parsed is None:
                    raise InvalidOutput("No structured output came back.")
            else:
                schema = json.dumps(GeneratedBatch.model_json_schema())
                messages[0]["content"] += (
                    "\n\nReply with a single JSON object that matches this JSON Schema, and nothing else:\n" + schema
                )
                resp = await self.client.chat.completions.create(
                    model=self.model, messages=messages, response_format={"type": "json_object"}
                )
                choice = resp.choices[0]
                if choice.finish_reason == "length":
                    raise InvalidOutput("The reply was cut off before it finished.")
                text = _FENCE.sub("", (choice.message.content or "").strip())
                parsed = GeneratedBatch.model_validate_json(text)
        except ProviderError:
            raise
        except openai.LengthFinishReasonError as e:
            raise InvalidOutput("The reply was cut off before it finished.") from e
        except openai.AuthenticationError as e:
            raise ProviderError(f"Your API key for {self.host} was rejected. Update OPENAI_API_KEY.", kind="auth") from e
        except openai.PermissionDeniedError as e:
            raise ProviderError(f"Your key for {self.host} has no access to {self.model}.", kind="auth") from e
        except openai.NotFoundError as e:
            raise ProviderError(f"The model “{self.model}” was not found on {self.host}. Check OPENAI_MODEL.", kind="config") from e
        except openai.RateLimitError as e:
            raise ProviderError(
                f"Rate limited (or out of quota) on {self.host}. Try again in a minute, or check your plan.", kind="rate_limit"
            ) from e
        except openai.BadRequestError as e:
            hint = " If this provider does not support json_schema, set OPENAI_JSON_MODE=json_object." if self.mode == "json_schema" else ""
            raise ProviderError(f"{self.host} rejected the request.{hint}", kind="bad_request", detail=str(e)[:500]) from e
        except openai.APITimeoutError as e:
            raise ProviderError(f"{self.host} took too long to answer. Try fewer questions.", kind="network", retryable=True) from e
        except openai.APIConnectionError as e:
            raise ProviderError(f"Could not reach {self.host}. Is it running / is the laptop online?", kind="network", retryable=True) from e
        except openai.APIStatusError as e:
            if e.status_code >= 500:
                raise ProviderError(f"{self.host} is having trouble ({e.status_code}).", kind="server", retryable=True) from e
            raise ProviderError(f"{self.host} returned an error ({e.status_code}).", kind="bad_request", detail=str(e)[:500]) from e
        except (ValidationError, ValueError) as e:
            raise InvalidOutput(str(e)[:500]) from e

        u = getattr(resp, "usage", None)
        usage = LLMUsage(
            input_tokens=getattr(u, "prompt_tokens", 0) or 0, output_tokens=getattr(u, "completion_tokens", 0) or 0
        )
        return LLMResult(batch=parsed, model=getattr(resp, "model", None) or self.model, usage=usage)
