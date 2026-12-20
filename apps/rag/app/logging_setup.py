"""Logging: one line per record, request id attached, secrets redacted."""

from __future__ import annotations

import contextvars
import json
import logging
import re
import sys

request_id: contextvars.ContextVar[str] = contextvars.ContextVar("request_id", default="-")

# Bearer tokens, JWTs, OpenRouter keys, Supabase secret keys, passwords in URLs.
_SECRETS = [
    (re.compile(r"(?i)bearer\s+[a-z0-9._\-]+"), "Bearer [redacted]"),
    (re.compile(r"eyJ[a-zA-Z0-9_\-]{8,}\.[a-zA-Z0-9_\-]{8,}\.[a-zA-Z0-9_\-]{8,}"), "[jwt]"),
    (re.compile(r"sk-or-[a-zA-Z0-9\-_]{8,}"), "[openrouter-key]"),
    (re.compile(r"sb_secret_[a-zA-Z0-9\-_]{8,}"), "[supabase-secret]"),
    (re.compile(r"(postgres(?:ql)?(?:\+\w+)?://[^:/\s]+:)[^@\s]+@"), r"\1[password]@"),
]


def redact(text: str) -> str:
    for pattern, repl in _SECRETS:
        text = pattern.sub(repl, text)
    return text


class _Formatter(logging.Formatter):
    def __init__(self, as_json: bool):
        super().__init__()
        self.as_json = as_json

    def format(self, record: logging.LogRecord) -> str:
        msg = redact(record.getMessage())
        if record.exc_info:
            msg += "\n" + redact(self.formatException(record.exc_info))
        if self.as_json:
            return json.dumps(
                {
                    "t": self.formatTime(record, "%Y-%m-%dT%H:%M:%S"),
                    "level": record.levelname,
                    "logger": record.name,
                    "rid": request_id.get(),
                    "msg": msg,
                }
            )
        return f"{self.formatTime(record, '%H:%M:%S')} {record.levelname:<7} {record.name} [{request_id.get()}] {msg}"


def setup_logging(level: str = "INFO", as_json: bool = False) -> None:
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(_Formatter(as_json))
    root = logging.getLogger()
    root.handlers[:] = [handler]
    root.setLevel(level.upper())
    for noisy in ("httpx", "httpx2", "httpcore", "httpcore2", "openai", "RapidOCR", "asyncio", "fastembed"):
        logging.getLogger(noisy).setLevel(logging.WARNING)
