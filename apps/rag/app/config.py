"""All settings in one place. Each field is read from the environment variable
with the same name in upper case (e.g. `chunk_max_tokens` ← CHUNK_MAX_TOKENS),
or from apps/rag/.env."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parent.parent  # apps/rag


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ROOT / ".env", env_file_encoding="utf-8", extra="ignore")

    # --- Supabase -----------------------------------------------------------
    supabase_url: str = "https://dvlobhsgwsyuumndhpwo.supabase.co"
    # Postgres connection string (Supabase dashboard → Connect → Session pooler).
    database_url: str = ""
    # Secret key, used only to download uploaded files from Storage.
    supabase_secret_key: str = ""
    # Only for projects that still sign tokens with HS256 (this one uses ES256 + JWKS).
    supabase_jwt_secret: str = ""

    # --- Server -------------------------------------------------------------
    host: str = "127.0.0.1"
    port: int = 5600
    run_worker: bool = True  # run the ingestion worker inside the API process
    worker_poll_seconds: float = 3.0
    log_level: str = "INFO"
    log_json: bool = False

    # --- Embeddings (local, decided: nomic-embed-text-v1.5, 768-d) ------------
    embedding_model: str = "nomic-ai/nomic-embed-text-v1.5"
    embedding_dim: int = 768
    embedding_batch_size: int = 16
    embedding_threads: int | None = None
    cache_dir: Path = ROOT / ".cache"

    # --- Extraction -----------------------------------------------------------
    max_file_mb: int = 50
    max_pages: int = 600
    text_page_min_chars: int = 40  # fewer extractable characters → treat the page as scanned
    ocr_enabled: bool = True
    ocr_dpi: int = 200
    ocr_min_confidence: float = 0.80  # mean RapidOCR confidence for a readable page
    ocr_min_word_ratio: float = 0.60  # share of OCR words that are real English words
    ocr_min_words: int = 15

    # --- Chunking (decided: semantic, max 700 / overlap 100 / min ~150, p95) ---
    chunk_max_tokens: int = 700
    chunk_overlap_tokens: int = 100
    chunk_min_tokens: int = 150
    chunk_drop_below_tokens: int = 50
    semantic_percentile: float = 95.0
    semantic_buffer: int = 0  # neighbours on each side combined with a sentence before embedding (0 found topic shifts best with nomic)

    # --- LLM (decided: OpenRouter, nvidia/nemotron-3.5-super-vl, free tier) ---
    openrouter_api_key: str = ""
    openrouter_base_url: str = "https://openrouter.ai/api/v1"
    llm_model: str = "nvidia/nemotron-3.5-super-vl:free"
    llm_json_mode: str = "json_schema"  # json_schema | json_object
    llm_reasoning_generate: str = "medium"  # none | low | medium | high
    llm_reasoning_check: str = "low"
    llm_temperature: float = 0.4
    llm_timeout_seconds: float = 180.0
    llm_max_output_tokens: int = 6000
    llm_daily_request_limit: int = 50  # OpenRouter free tier: 50/day for the whole account
    llm_rate_limit_retries: int = 2

    # --- Generation -----------------------------------------------------------
    gen_max_questions: int = 30
    gen_batch_size: int = 5
    gen_max_per_chunk: int = 2
    retrieval_candidates: int = 40
    retrieval_min_similarity: float = 0.45  # dense-only matches below this are ignored (topic modes)
    mmr_lambda: float = 0.7
    quote_min_ratio: float = 0.85
    duplicate_ratio: float = 90.0  # rapidfuzz ratio (0-100) above which two stems count as duplicates

    @property
    def auth_url(self) -> str:
        return self.supabase_url.rstrip("/") + "/auth/v1"

    @property
    def llm_configured(self) -> bool:
        return bool(self.openrouter_api_key.strip())

    def missing_supabase(self) -> list[str]:
        missing = []
        if not self.database_url.strip():
            missing.append("DATABASE_URL")
        if not self.supabase_secret_key.strip():
            missing.append("SUPABASE_SECRET_KEY")
        return missing


@lru_cache
def get_settings() -> Settings:
    return Settings()
