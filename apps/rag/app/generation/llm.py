"""OpenRouter client (OpenAI-compatible) with the free-tier request budget.

Decided: nvidia/nemotron-3.5-super-vl on OpenRouter's free tier, which allows
50 requests per day (UTC) and 20 per minute for the whole account, and counts
failed requests too. So:
  * every request is counted in public.rag_llm_usage *before* it is sent;
    when the day's budget is used up we stop cleanly instead of calling;
  * 429s are retried with backoff, a couple of times at most;
  * invalid JSON is retried once, with the error, then given up.
Structured output: response_format json_schema plus provider
require_parameters, so OpenRouter only routes to providers that honour it.
If the model/provider refuses json_schema, we fall back to json_object with
the schema in the prompt, for the rest of the process.
"""

from __future__ import annotations

import asyncio
import json
import logging
import re
from dataclasses import dataclass
from typing import Callable, TypeVar

from pydantic import BaseModel, ValidationError

log = logging.getLogger(__name__)

T = TypeVar("T", bound=BaseModel)


class LLMError(Exception):
    def __init__(self, message: str, fatal: bool = False):
        super().__init__(message)
        self.message = message
        self.fatal = fatal  # stop the whole run (bad key, no credit, unknown model)


class BudgetExhausted(LLMError):
    def __init__(self, limit: int):
        super().__init__(f"Today's AI limit ({limit} requests) is used up. It resets at midnight UTC.", fatal=True)


class InvalidOutput(LLMError):
    pass


@dataclass
class Usage:
    requests: int = 0
    input_tokens: int = 0
    output_tokens: int = 0


_FENCE = re.compile(r"^```(?:json)?\s*|\s*```$", re.I)


def parse_json(text: str, model: type[T]) -> T:
    t = _FENCE.sub("", (text or "").strip())
    start, end = t.find("{"), t.rfind("}")
    if start < 0 or end <= start:
        raise ValueError("no JSON object in the reply")
    return model.model_validate(json.loads(t[start : end + 1]))


class LLMClient:
    def __init__(self, settings, store, client=None):
        self.s = settings
        self.store = store
        self.json_mode = settings.llm_json_mode
        if client is None:
            from openai import AsyncOpenAI

            client = AsyncOpenAI(
                api_key=settings.openrouter_api_key or "missing",
                base_url=settings.openrouter_base_url,
                timeout=settings.llm_timeout_seconds,
                max_retries=0,  # retries cost budget: we decide them ourselves
            )
        self.client = client

    @property
    def model(self) -> str:
        return self.s.llm_model

    async def remaining(self) -> int:
        return max(0, self.s.llm_daily_request_limit - await self.store.llm_requests_used())

    async def complete(
        self,
        *,
        system: str,
        build_user: Callable[[bool], str],
        schema_name: str,
        schema: dict,
        out: type[T],
        reasoning: str,
        usage: Usage,
    ) -> T:
        """One structured call (plus at most one retry on invalid output)."""
        messages = [{"role": "system", "content": system}, {"role": "user", "content": build_user(self.json_mode != "json_schema")}]
        last_error = ""
        for attempt in range(2):
            text = await self._call(messages, schema_name, schema, reasoning, usage)
            try:
                return parse_json(text, out)
            except (ValueError, ValidationError) as e:
                last_error = str(e)[:500]
                log.info("invalid %s output (attempt %d): %s", schema_name, attempt + 1, last_error)
                messages = messages[:2] + [
                    {"role": "assistant", "content": text[:6000]},
                    {"role": "user", "content": f"That reply was not valid ({last_error[:300]}). Reply again with the JSON object only, in the required shape."},
                ]
        raise InvalidOutput(f"The AI model's reply wasn't in the expected format ({last_error[:120]}).")

    async def _call(self, messages: list[dict], schema_name: str, schema: dict, reasoning: str, usage: Usage) -> str:
        import openai

        rate_retries = 0
        while True:
            if not await self.store.reserve_llm_request(self.s.llm_daily_request_limit):
                raise BudgetExhausted(self.s.llm_daily_request_limit)
            usage.requests += 1
            extra: dict = {}
            if self.json_mode == "json_schema":
                response_format = {"type": "json_schema", "json_schema": {"name": schema_name, "strict": True, "schema": schema}}
                extra["provider"] = {"require_parameters": True}
            else:
                response_format = {"type": "json_object"}
            if reasoning == "none":
                extra["reasoning"] = {"enabled": False}
            elif reasoning:
                extra["reasoning"] = {"effort": reasoning, "exclude": True}
            try:
                resp = await self.client.chat.completions.create(
                    model=self.s.llm_model,
                    messages=messages,
                    temperature=self.s.llm_temperature,
                    max_tokens=self.s.llm_max_output_tokens,
                    response_format=response_format,
                    extra_body=extra,
                )
            except openai.RateLimitError as e:
                if rate_retries >= self.s.llm_rate_limit_retries:
                    raise LLMError("OpenRouter's rate limit was hit (free tier: 20 requests a minute). Try again in a minute.") from e
                rate_retries += 1
                wait = _retry_after(e) or 15.0 * rate_retries
                log.info("rate limited, waiting %.0fs", wait)
                await asyncio.sleep(min(wait, 60.0))
                continue
            except openai.AuthenticationError as e:
                raise LLMError("OpenRouter rejected the API key. Check OPENROUTER_API_KEY in apps/rag/.env.", fatal=True) from e
            except openai.PermissionDeniedError as e:
                raise LLMError(f"OpenRouter refused the request: {_detail(e)}", fatal=True) from e
            except (openai.NotFoundError, openai.BadRequestError) as e:
                detail = _detail(e)
                if self.json_mode == "json_schema" and (isinstance(e, openai.NotFoundError) or re.search(r"response_format|schema|structured", detail, re.I)):
                    log.warning("json_schema not available for %s (%s); switching to json_object", self.s.llm_model, detail)
                    self.json_mode = "json_object"
                    if messages and "JSON Schema" not in messages[1]["content"]:
                        messages = [messages[0], {"role": "user", "content": messages[1]["content"] + "\n\nReply with a JSON object of this JSON Schema:\n" + json.dumps(schema)}] + messages[2:]
                    continue
                if isinstance(e, openai.NotFoundError):
                    raise LLMError(f"OpenRouter doesn't know the model “{self.s.llm_model}”. Check LLM_MODEL.", fatal=True) from e
                raise LLMError(f"OpenRouter rejected the request: {detail}") from e
            except openai.APIStatusError as e:
                if e.status_code == 402:
                    raise LLMError("OpenRouter says the account has no credit for this model. Use a :free model.", fatal=True) from e
                raise LLMError(f"OpenRouter error {e.status_code}: {_detail(e)}") from e
            except (openai.APITimeoutError, openai.APIConnectionError) as e:
                raise LLMError("Couldn't reach OpenRouter (network or timeout).") from e

            if getattr(resp, "usage", None):
                usage.input_tokens += resp.usage.prompt_tokens or 0
                usage.output_tokens += resp.usage.completion_tokens or 0
            if not resp.choices:
                raise LLMError("OpenRouter returned an empty reply.")
            content = resp.choices[0].message.content or ""
            if not content.strip():
                raise LLMError("The AI model returned an empty reply.")
            return content


def _retry_after(e) -> float | None:
    try:
        v = e.response.headers.get("retry-after")
        return float(v) if v else None
    except Exception:
        return None


def _detail(e) -> str:
    try:
        body = e.response.json()
        err = body.get("error", body)
        msg = err.get("message") if isinstance(err, dict) else str(err)
        return str(msg)[:300]
    except Exception:
        return str(e)[:300]
