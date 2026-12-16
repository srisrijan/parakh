"""Verify the teacher's Supabase access token.

This is verification, not a second auth system: the token is issued by
Supabase Auth, and we only check its signature against the project's public
keys (JWKS, ES256), its audience and expiry. The same token is then passed to
PostgREST, so RLS sees the real teacher (auth.uid()).

Deviation from build-plan §3.2.2 (NestJS-minted HS256 tokens): there is no
NestJS service yet. See docs/adr/0001-rag-service.md.
"""

from __future__ import annotations

import asyncio
import logging
import time
from dataclasses import dataclass

import jwt
from fastapi import Header, HTTPException, Request

from .config import Settings

log = logging.getLogger("rag.auth")


@dataclass(frozen=True)
class AuthedUser:
    id: str
    email: str | None
    token: str


class TokenVerifier:
    def __init__(self, settings: Settings):
        self.s = settings
        self._jwks: jwt.PyJWKClient | None = None
        if settings.supabase_url:
            self._jwks = jwt.PyJWKClient(
                f"{settings.auth_url}/.well-known/jwks.json", cache_keys=True, lifespan=600, timeout=10
            )

    def verify(self, token: str) -> AuthedUser:
        try:
            header = jwt.get_unverified_header(token)
        except jwt.PyJWTError as e:
            raise HTTPException(401, "Your session token is malformed. Sign in again.") from e

        alg = header.get("alg", "")
        try:
            if alg == "HS256":
                if not self.s.supabase_jwt_secret:
                    raise HTTPException(401, "This project signs tokens with HS256 but SUPABASE_JWT_SECRET is not set.")
                key: object = self.s.supabase_jwt_secret
            else:
                if self._jwks is None:
                    raise HTTPException(500, "SUPABASE_URL is not set in apps/rag/.env")
                key = self._jwks.get_signing_key_from_jwt(token).key
            claims = jwt.decode(
                token,
                key,
                algorithms=["ES256", "RS256", "HS256"],
                audience="authenticated",
                issuer=self.s.auth_url,
                leeway=30,
            )
        except HTTPException:
            raise
        except jwt.ExpiredSignatureError as e:
            raise HTTPException(401, "Your session expired. Refresh the page and try again.") from e
        except jwt.PyJWKClientError as e:
            log.warning("JWKS lookup failed: %s", e)
            raise HTTPException(401, "Could not verify your session (signing key not found).") from e
        except jwt.PyJWTError as e:
            raise HTTPException(401, "Your session token is not valid. Sign in again.") from e

        sub = claims.get("sub")
        if not sub:
            raise HTTPException(401, "Your session token has no user.")
        return AuthedUser(id=sub, email=claims.get("email"), token=token)


async def require_user(request: Request, authorization: str | None = Header(default=None)) -> AuthedUser:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(401, "Sign in first: no session token was sent.")
    token = authorization.split(" ", 1)[1].strip()
    verifier: TokenVerifier = request.app.state.verifier
    started = time.perf_counter()
    # PyJWKClient fetches keys with blocking I/O on a cache miss.
    user = await asyncio.to_thread(verifier.verify, token)
    log.debug("token verified in %.1f ms", (time.perf_counter() - started) * 1000)
    return user
