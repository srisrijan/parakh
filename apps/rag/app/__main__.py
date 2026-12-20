"""`python -m app` starts the API (and the in-process worker) on HOST:PORT."""

import uvicorn

from .config import get_settings

if __name__ == "__main__":
    s = get_settings()
    uvicorn.run("app.main:app", host=s.host, port=s.port, log_config=None, access_log=False, proxy_headers=False)
