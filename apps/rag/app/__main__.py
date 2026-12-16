"""Start the RAG service:  .venv/bin/python -m app   (from apps/rag)."""

import uvicorn

from .config import get_settings
from .logging_setup import setup_logging


def main() -> None:
    s = get_settings()
    setup_logging(s.log_level, s.log_json)
    uvicorn.run("app.main:app", host=s.host, port=s.port, log_config=None, access_log=False, proxy_headers=False)


if __name__ == "__main__":
    main()
