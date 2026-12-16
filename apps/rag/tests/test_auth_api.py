"""Token verification and the HTTP surface."""

import time
from types import SimpleNamespace

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.auth import AuthedUser, TokenVerifier, require_user
from app.config import Settings

URL = "https://example.supabase.co"
KEY = ec.generate_private_key(ec.SECP256R1())


def token(**over) -> str:
    claims = {"sub": "t1", "email": "t@x", "aud": "authenticated", "iss": f"{URL}/auth/v1",
              "exp": int(time.time()) + 600, "role": "authenticated"}
    claims.update(over)
    return jwt.encode(claims, KEY, algorithm="ES256", headers={"kid": "k1"})


@pytest.fixture
def verifier():
    v = TokenVerifier(Settings(_env_file=None, supabase_url=URL))
    v._jwks = SimpleNamespace(get_signing_key_from_jwt=lambda _t: SimpleNamespace(key=KEY.public_key()))
    return v


def test_valid_token(verifier):
    u = verifier.verify(token())
    assert u.id == "t1" and u.email == "t@x"


@pytest.mark.parametrize(
    "bad, msg",
    [
        ({"exp": int(time.time()) - 3600}, "expired"),
        ({"aud": "anon"}, "not valid"),
        ({"iss": "https://evil.example/auth/v1"}, "not valid"),
    ],
)
def test_rejected_tokens(verifier, bad, msg):
    with pytest.raises(HTTPException) as e:
        verifier.verify(token(**bad))
    assert e.value.status_code == 401 and msg in e.value.detail


def test_garbage_and_wrong_key(verifier):
    with pytest.raises(HTTPException):
        verifier.verify("not-a-token")
    other = ec.generate_private_key(ec.SECP256R1())
    forged = jwt.encode({"sub": "t1", "aud": "authenticated", "iss": f"{URL}/auth/v1", "exp": int(time.time()) + 60},
                        other, algorithm="ES256")
    with pytest.raises(HTTPException):
        verifier.verify(forged)


def test_hs256_without_secret(verifier):
    t = jwt.encode({"sub": "t1", "aud": "authenticated"}, "s" * 32, algorithm="HS256")
    with pytest.raises(HTTPException, match="SUPABASE_JWT_SECRET"):
        verifier.verify(t)


# --- HTTP ------------------------------------------------------------------


@pytest.fixture
def client(monkeypatch):
    import app.main as main

    s = Settings(_env_file=None, supabase_url=URL, llm_provider="none")  # no keys → worker stays off
    monkeypatch.setattr(main, "get_settings", lambda: s)
    with TestClient(main.app) as c:
        yield c
    main.app.dependency_overrides.clear()


def test_health_reports_config(client):
    body = client.get("/health").json()
    assert body["llm"]["configured"] is False
    assert set(body["supabase"]["missing"]) == {"SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY"}
    assert body["embedding"]["model"] == "nomic-ai/nomic-embed-text-v1.5"
    assert body["worker"]["running"] is False


def test_generate_requires_login(client):
    r = client.post("/generate", json={"material_ids": ["11111111-1111-4111-8111-111111111111"]})
    assert r.status_code == 401 and "Sign in" in r.json()["detail"]


def test_generate_without_provider_is_503_with_instructions(client):
    import app.main as main

    main.app.dependency_overrides[require_user] = lambda: AuthedUser("t1", None, "jwt")
    r = client.post("/generate", json={"material_ids": ["11111111-1111-4111-8111-111111111111"], "count": 3})
    assert r.status_code == 503 and "LLM_PROVIDER" in r.json()["detail"]


def test_validation_errors_are_readable(client):
    import app.main as main

    main.app.dependency_overrides[require_user] = lambda: AuthedUser("t1", None, "jwt")
    r = client.post("/generate", json={"mode": "material", "count": 3})
    assert r.status_code == 422 and r.json()["detail"] == "Choose at least one material."
    r = client.post("/generate", json={"material_ids": ["11111111-1111-4111-8111-111111111111"], "count": 99})
    assert r.status_code == 422 and "count" in r.json()["detail"]
