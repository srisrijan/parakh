import time

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.auth import TokenVerifier
from app.db import _engine_url, parse_vector, vector_literal
from app.logging_setup import redact
from app.main import create_app
from app.services import Services

from .fakes import TEACHER, FakeEmbedder, FakeLLM, FakeStore

KEY = ec.generate_private_key(ec.SECP256R1())


class _Jwks:
    def __init__(self, key):
        self.key = key

    def get_signing_key_from_jwt(self, token):
        class K:
            pass

        k = K()
        k.key = self.key
        return k


def token(settings, **over):
    claims = {"sub": TEACHER, "role": "authenticated", "aud": "authenticated", "iss": settings.auth_url, "exp": int(time.time()) + 600}
    claims.update(over)
    return jwt.encode(claims, KEY, algorithm="ES256")


@pytest.fixture
def verifier(settings):
    v = TokenVerifier(settings)
    v._jwks = _Jwks(KEY.public_key())
    return v


def test_jwt_verification(settings, verifier):
    assert verifier.verify(token(settings))["sub"] == TEACHER
    for bad, why in [
        (token(settings, exp=int(time.time()) - 10), "expired"),
        (token(settings, aud="other"), "couldn't be verified"),
        (token(settings, iss="https://evil.example/auth/v1"), "couldn't be verified"),
        (jwt.encode({"sub": TEACHER, "aud": "authenticated", "iss": settings.auth_url, "exp": int(time.time()) + 60, "role": "authenticated"},
                    ec.generate_private_key(ec.SECP256R1()), algorithm="ES256"), "couldn't be verified"),
        (token(settings, role="anon"), "teacher"),
        (jwt.encode({"sub": TEACHER, "exp": int(time.time()) + 60}, "a-test-secret-that-is-32-bytes-long!", algorithm="HS256"), "isn't accepted"),
    ]:
        with pytest.raises(HTTPException) as e:
            verifier.verify(bad)
        assert why in e.value.detail and e.value.status_code == 401


@pytest.fixture
def client(settings, verifier, monkeypatch):
    import app.auth as auth
    from app.generation.llm import LLMClient
    from app.generation.service import Generator
    from app.worker import Worker

    monkeypatch.setattr(auth, "_verifier", verifier)
    store = FakeStore()
    store.mid = store.add_material(TEACHER, "OS.pdf", [
        "The Banker's algorithm avoids deadlock. It grants a request only if the system remains in a safe state.",
        "Paging divides physical memory into fixed-size frames. Logical memory is divided into pages of equal size.",
    ])
    emb = FakeEmbedder()
    gen = Generator(settings, store, emb, LLMClient(settings, store, client=FakeLLM()))
    worker = Worker(store, None, 1.0)
    svc = Services(settings, None, store, emb, worker, gen)
    with TestClient(create_app(svc)) as c:
        c.store = store
        yield c


def test_health_shape(client):
    h = client.get("/health").json()
    assert set(h) == {"status", "supabase", "embedding", "llm", "worker"}
    assert h["supabase"]["missing"] == ["DATABASE_URL", "SUPABASE_SECRET_KEY"]
    assert h["llm"] == {"provider": "openrouter", "model": "nvidia/nemotron-3.5-super-vl:free", "configured": True}
    assert h["embedding"]["ready"] is True and h["status"] == "degraded"


def test_generate_requires_auth_and_valid_body(client, settings):
    assert client.post("/generate", json={"mode": "material", "count": 2}).status_code == 401
    auth = {"authorization": f"Bearer {token(settings)}"}
    r = client.post("/generate", json={"mode": "material", "count": 2}, headers=auth)
    assert r.status_code == 422 and r.json()["detail"] == "Choose at least one material."
    r = client.post("/generate", json={"mode": "topic", "topic": "x", "count": 99}, headers=auth)
    assert r.status_code == 422


def test_generate_streams_ndjson(client, settings):
    import json

    auth = {"authorization": f"Bearer {token(settings)}"}
    r = client.post("/generate", json={"mode": "material", "material_ids": [client.store.mid], "count": 2, "types": ["true_false"]}, headers=auth)
    assert r.status_code == 200 and r.headers["content-type"].startswith("application/x-ndjson")
    events = [json.loads(line) for line in r.text.splitlines() if line]
    assert [e["type"] for e in events] == ["run", "question", "question", "done"]
    assert events[-1]["saved"] == 2


def test_wake_and_retrieve(client, settings):
    auth = {"authorization": f"Bearer {token(settings)}"}
    assert client.post("/ingest/wake", headers=auth).json() == {"woken": False}
    r = client.post("/retrieve", json={"query": "safe state deadlock", "k": 1}, headers=auth)
    assert r.status_code == 200
    top = r.json()["results"][0]
    assert "Banker" in top["content"] and top["keyword_rank"] == 1 and top["pages"] == "1"


def test_db_helpers_and_redaction():
    url, ssl = _engine_url("postgresql://postgres.abc:pw@aws-0.pooler.supabase.com:5432/postgres?sslmode=require")
    assert url.drivername == "postgresql+asyncpg" and "sslmode" not in url.query and ssl == "require"
    assert vector_literal([0.5, 1, -2]) == "[0.5,1,-2]"
    assert parse_vector("[0.5,1,-2]").tolist() == [0.5, 1.0, -2.0]
    s = redact("postgresql://postgres.abc:hunter2@host/db Bearer eyJhbGciOi.eyJzdWIiOiIx.c2lnbmF0dXJl sk-or-v1-abcdef123456 sb_secret_abcdefgh123")
    assert "hunter2" not in s and "sk-or-v1" not in s and "sb_secret_abcdefgh" not in s and "eyJzdWIiOiIx" not in s
