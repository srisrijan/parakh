"""Supabase JWT verification.

The web app forwards the teacher's Supabase access token. We verify it against
Supabase's public keys (JWKS, ES256/RS256) or, for old HS256 projects, the
JWT secret. The verified claims are then handed to the database (see db.py),
so row-level security decides what the teacher can read and write.
"""

from __future__ import annotations

import asyncio
import logging

import jwt
from fastapi import Header, HTTPException

from .config import Settings, get_settings

log = logging.getLogger(__name__)


class TokenVerifier:
    def __init__(self, settings: Settings):
        self.s = settings
        self._jwks = jwt.PyJWKClient(
            f"{settings.auth_url}/.well-known/jwks.json", cache_keys=True, lifespan=600, timeout=10
        )

    def verify(self, token: str) -> dict:
        """Return the claims, or raise HTTPException(401)."""
        try:
            alg = jwt.get_unverified_header(token).get("alg", "")
            if alg == "HS256":
                if not self.s.supabase_jwt_secret:
                    raise HTTPException(401, "This sign-in token type isn't accepted. Sign in again.")
                key = self.s.supabase_jwt_secret
            else:
                key = self._jwks.get_signing_key_from_jwt(token).key
            claims = jwt.decode(
                token,
                key,
                algorithms=["ES256", "RS256", "HS256"],
                audience="authenticated",
                issuer=self.s.auth_url,
                options={"require": ["exp", "sub"]},
            )
        except HTTPException:
            raise
        except jwt.ExpiredSignatureError:
            raise HTTPException(401, "Your session has expired. Sign in again.") from None
        except jwt.PyJWKClientError as e:
            log.warning("JWKS lookup failed: %s", e)
            raise HTTPException(503, "Couldn't reach Supabase to check your sign-in. Try again.") from None
        except jwt.InvalidTokenError as e:
            log.info("rejected token: %s", e)
            raise HTTPException(401, "Your sign-in couldn't be verified. Sign in again.") from None
        if claims.get("role") != "authenticated":
            raise HTTPException(401, "Sign in as a teacher to use this.")
        return claims


_verifier: TokenVerifier | None = None


def get_verifier() -> TokenVerifier:
    global _verifier
    if _verifier is None:
        _verifier = TokenVerifier(get_settings())
    return _verifier


async def require_user(authorization: str | None = Header(default=None)) -> dict:
    """FastAPI dependency: the verified JWT claims of the caller."""
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(401, "Sign in again.")
    token = authorization.split(" ", 1)[1].strip()
    # PyJWKClient does blocking HTTP on a cache miss.
    return await asyncio.to_thread(get_verifier().verify, token)
