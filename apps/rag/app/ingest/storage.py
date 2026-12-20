"""Download an uploaded file from Supabase Storage with the secret key."""

from __future__ import annotations

from urllib.parse import quote

import httpx

from ..config import Settings
from . import PermanentError, RetryableError


async def download(settings: Settings, bucket: str, path: str) -> bytes:
    key = settings.supabase_secret_key.strip()
    headers = {"apikey": key}
    if key.startswith("eyJ"):  # legacy service_role keys are JWTs and also go in Authorization
        headers["Authorization"] = f"Bearer {key}"
    url = f"{settings.supabase_url.rstrip('/')}/storage/v1/object/{quote(bucket)}/{quote(path)}"
    limit = settings.max_file_mb * 1024 * 1024
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(60.0, connect=10.0)) as client:
            async with client.stream("GET", url, headers=headers) as r:
                if r.status_code in (400, 404):
                    raise PermanentError("The uploaded file is missing from storage. Upload it again.")
                if r.status_code in (401, 403):
                    raise RetryableError("The question generator couldn't open the file (storage key rejected).")
                if r.status_code >= 400:
                    raise RetryableError(f"Storage answered {r.status_code} while downloading the file.")
                chunks: list[bytes] = []
                size = 0
                async for part in r.aiter_bytes():
                    size += len(part)
                    if size > limit:
                        raise PermanentError(f"The file is larger than {settings.max_file_mb} MB.")
                    chunks.append(part)
                return b"".join(chunks)
    except httpx.HTTPError as e:
        raise RetryableError(f"Couldn't download the file ({type(e).__name__}).") from e
