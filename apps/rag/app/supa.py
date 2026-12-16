"""Thin async client for Supabase PostgREST + Storage.

Two identities, chosen per call:
  token=<teacher JWT>  → publishable key + the teacher's bearer token.
                         RLS applies; auth.uid() is the teacher. Used for every
                         read/write made on a teacher's behalf.
  token=None           → the secret (service-role) key. Bypasses RLS. Used only
                         by the ingestion worker and for generation_runs rows.

Why not supabase-py: this is ~150 lines, has no hidden retries, and makes
the identity of every request explicit, which is the thing that matters
when debugging "retrieval returns nothing" (see docs/rag/TROUBLESHOOTING.md).
"""

from __future__ import annotations

import logging
from typing import Any
from urllib.parse import quote

import httpx

from .config import Settings

log = logging.getLogger("rag.supa")


class SupabaseError(Exception):
    def __init__(self, status: int, message: str, code: str | None = None, details: Any = None):
        super().__init__(f"[{status}{' ' + code if code else ''}] {message}")
        self.status = status
        self.message = message
        self.code = code
        self.details = details


def _is_jwt(key: str) -> bool:
    return key.count(".") == 2 and key.startswith("eyJ")


class Supabase:
    def __init__(self, settings: Settings, client: httpx.AsyncClient | None = None):
        self.s = settings
        self.http = client or httpx.AsyncClient(timeout=httpx.Timeout(60.0, connect=10.0))

    async def aclose(self) -> None:
        await self.http.aclose()

    # ------------------------------------------------------------------
    def _headers(self, token: str | None, extra: dict[str, str] | None = None) -> dict[str, str]:
        if token is None:
            key = self.s.supabase_secret_key
            if not key:
                raise SupabaseError(500, "SUPABASE_SECRET_KEY is not set in apps/rag/.env")
            headers = {"apikey": key}
            # Legacy service_role keys are JWTs and also go in Authorization.
            # New sb_secret_ keys must not: the gateway swaps them itself.
            if _is_jwt(key):
                headers["Authorization"] = f"Bearer {key}"
        else:
            headers = {"apikey": self.s.supabase_publishable_key, "Authorization": f"Bearer {token}"}
        if extra:
            headers.update(extra)
        return headers

    @staticmethod
    def _raise_for(resp: httpx.Response) -> None:
        if resp.is_success:
            return
        try:
            body = resp.json()
        except ValueError:
            body = {"message": resp.text[:500]}
        if not isinstance(body, dict):
            body = {"message": str(body)[:500]}
        msg = body.get("message") or body.get("error_description") or body.get("error") or resp.reason_phrase
        raise SupabaseError(resp.status_code, str(msg), body.get("code"), body.get("details") or body.get("hint"))

    # ------------------------------------------------------------------
    async def rpc(self, fn: str, args: dict[str, Any], *, token: str | None = None) -> Any:
        resp = await self.http.post(f"{self.s.rest_url}/rpc/{fn}", json=args, headers=self._headers(token))
        self._raise_for(resp)
        return resp.json() if resp.content else None

    async def select(self, table: str, params: dict[str, str], *, token: str | None = None) -> list[dict]:
        resp = await self.http.get(f"{self.s.rest_url}/{table}", params=params, headers=self._headers(token))
        self._raise_for(resp)
        return resp.json()

    async def insert(
        self, table: str, rows: list[dict] | dict, *, token: str | None = None, returning: bool = False
    ) -> list[dict]:
        prefer = "return=representation" if returning else "return=minimal"
        resp = await self.http.post(
            f"{self.s.rest_url}/{table}", json=rows, headers=self._headers(token, {"Prefer": prefer})
        )
        self._raise_for(resp)
        return resp.json() if returning and resp.content else []

    async def update(
        self, table: str, filters: dict[str, str], values: dict[str, Any], *, token: str | None = None
    ) -> None:
        if not filters:
            raise ValueError("update() without filters would touch every row")
        resp = await self.http.patch(
            f"{self.s.rest_url}/{table}",
            params=filters,
            json=values,
            headers=self._headers(token, {"Prefer": "return=minimal"}),
        )
        self._raise_for(resp)

    async def delete(self, table: str, filters: dict[str, str], *, token: str | None = None) -> None:
        if not filters:
            raise ValueError("delete() without filters would touch every row")
        resp = await self.http.delete(
            f"{self.s.rest_url}/{table}", params=filters, headers=self._headers(token, {"Prefer": "return=minimal"})
        )
        self._raise_for(resp)

    async def download(self, bucket: str, path: str) -> bytes:
        """Download a Storage object with the secret key (worker only)."""
        url = f"{self.s.storage_url}/object/{quote(bucket)}/{quote(path)}"
        resp = await self.http.get(url, headers=self._headers(None), timeout=httpx.Timeout(120.0, connect=10.0))
        self._raise_for(resp)
        return resp.content


def in_list(values: list[str]) -> str:
    """PostgREST `in.(...)` filter value."""
    return "in.(" + ",".join(values) + ")"
