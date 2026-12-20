import os
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
os.environ.setdefault("TIKTOKEN_CACHE_DIR", str(ROOT / ".cache" / "tiktoken"))

from app.config import Settings  # noqa: E402


@pytest.fixture
def settings(tmp_path):
    return Settings(
        _env_file=None,
        database_url="",
        supabase_secret_key="",
        openrouter_api_key="test-key",
        cache_dir=ROOT / ".cache",
    )


@pytest.fixture(scope="session")
def tokens():
    from app.ingest.chunk import Tokens

    return Tokens(str(ROOT / ".cache"))
