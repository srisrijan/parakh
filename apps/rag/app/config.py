"""Settings, read from apps/rag/.env (see .env.example for every key)."""

from __future__ import annotations

import os
import socket
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import AliasChoices, Field
from pydantic_settings import BaseSettings, SettingsConfigDict

RAG_ROOT = Path(__file__).resolve().parent.parent

LLMProviderName = Literal["none", "anthropic", "openai", "fake"]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=RAG_ROOT / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
        populate_by_name=True,
    )

    # --- Supabase -------------------------------------------------------
    supabase_url: str = ""
    supabase_publishable_key: str = Field(
        "", validation_alias=AliasChoices("SUPABASE_PUBLISHABLE_KEY", "SUPABASE_ANON_KEY")
    )
    supabase_secret_key: str = Field(
        "", validation_alias=AliasChoices("SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY")
    )
    supabase_jwt_secret: str = ""

    # --- Server ---------------------------------------------------------
    host: str = "127.0.0.1"
    port: int = 5600
    run_worker: bool = True
    log_level: str = "INFO"
    log_json: bool = False

    # --- Embeddings (D-10) ----------------------------------------------
    embedding_model: str = "nomic-ai/nomic-embed-text-v1.5"
    embedding_dim: int = 768
    embedding_cache_dir: Path = RAG_ROOT / ".cache" / "fastembed"
    embedding_batch_size: int = 16
    embedding_threads: int | None = None

    # --- Chunking -------------------------------------------------------
    chunk_target_tokens: int = 800
    chunk_max_tokens: int = 1000
    chunk_min_tokens: int = 250
    chunk_overlap_ratio: float = 0.15

    # --- Ingestion worker -----------------------------------------------
    worker_id: str = Field(default_factory=lambda: f"{socket.gethostname()}:{os.getpid()}")
    worker_poll_seconds: float = 3.0
    worker_stale_minutes: int = 15
    max_file_mb: int = 50
    insert_batch_size: int = 50

    # --- Generation (D-11) ----------------------------------------------
    llm_provider: LLMProviderName = "none"
    anthropic_api_key: str | None = None
    anthropic_model: str = "claude-opus-5-5"
    anthropic_effort: Literal["low", "medium", "high", "xhigh", "max"] = "high"
    anthropic_fallbacks: bool = True
    openai_api_key: str | None = None
    openai_base_url: str | None = None
    openai_model: str | None = None
    openai_json_mode: Literal["json_schema", "json_object"] = "json_schema"

    generation_max_count: int = 30
    generation_batch_size: int = 5
    generation_concurrency: int = 3
    generation_timeout_seconds: float = 180.0
    generation_max_tokens: int = 16000
    # Grounding check thresholds (see app/generation/grounding.py).
    # Calibrated 2026-12-06 on nomic-embed-text-v1.5: grounded question+answer vs
    # its passage scored 0.73–0.92; unrelated questions 0.41–0.61 (same-subject
    # ones at the top of that range). 0.65 sits in the gap.
    grounding_min_similarity: float = 0.65
    grounding_min_quote_ratio: float = 0.80

    # ----------------------------------------------------------------------
    @property
    def rest_url(self) -> str:
        return f"{self.supabase_url.rstrip('/')}/rest/v1"

    @property
    def storage_url(self) -> str:
        return f"{self.supabase_url.rstrip('/')}/storage/v1"

    @property
    def auth_url(self) -> str:
        return f"{self.supabase_url.rstrip('/')}/auth/v1"

    def missing_supabase(self) -> list[str]:
        """Names of required Supabase settings that are empty."""
        out = []
        if not self.supabase_url:
            out.append("SUPABASE_URL")
        if not self.supabase_publishable_key:
            out.append("SUPABASE_PUBLISHABLE_KEY")
        if not self.supabase_secret_key:
            out.append("SUPABASE_SECRET_KEY")
        return out


@lru_cache
def get_settings() -> Settings:
    return Settings()
