"""Database access: SQLAlchemy 2 (async) over asyncpg, to Supabase Postgres.

Two kinds of transaction:

* as_user(claims): for anything a teacher asks for. The transaction switches to
  the `authenticated` role and carries the teacher's verified JWT claims, so
  Postgres applies the same row-level security as for the web app. A bug in our
  Python code cannot leak another teacher's material.
* service(): for the background worker and for audit/budget rows. Runs as the
  connection's own role (bypasses RLS), so every query in it must be scoped
  explicitly (the worker only touches the job it claimed).
"""

from __future__ import annotations

import json
import uuid
from contextlib import asynccontextmanager
from typing import AsyncIterator, Sequence

import numpy as np
from sqlalchemy import text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncEngine, create_async_engine


def _engine_url(raw: str):
    url = make_url(raw.strip())
    if url.drivername in ("postgres", "postgresql", "postgresql+psycopg2", "postgresql+psycopg"):
        url = url.set(drivername="postgresql+asyncpg")
    # asyncpg takes `ssl`, not libpq's `sslmode`.
    sslmode = url.query.get("sslmode")
    url = url.difference_update_query(["sslmode"])
    return url, sslmode


def create_engine(database_url: str) -> AsyncEngine:
    url, sslmode = _engine_url(database_url)
    local = url.host in (None, "localhost", "127.0.0.1")
    ssl = sslmode if isinstance(sslmode, str) and sslmode in ("disable", "require", "verify-full") else None
    connect_args: dict = {
        # Supabase's pooler (Supavisor) can hand a different server connection to
        # each transaction: prepared-statement caching must be off and names unique.
        "statement_cache_size": 0,
        "prepared_statement_name_func": lambda: f"__asyncpg_{uuid.uuid4().hex}__",
        "server_settings": {"application_name": "parakh-rag"},
    }
    if ssl != "disable" and not local:
        connect_args["ssl"] = "require"
    return create_async_engine(
        url,
        connect_args=connect_args,
        pool_size=5,
        max_overflow=5,
        pool_pre_ping=True,
        pool_recycle=1800,
    )


class Database:
    def __init__(self, engine: AsyncEngine):
        self.engine = engine

    @asynccontextmanager
    async def service(self) -> AsyncIterator[AsyncConnection]:
        async with self.engine.begin() as conn:
            yield conn

    @asynccontextmanager
    async def as_user(self, claims: dict) -> AsyncIterator[AsyncConnection]:
        async with self.engine.begin() as conn:
            await conn.execute(text("set local role authenticated"))
            await conn.execute(
                text(
                    "select set_config('request.jwt.claims', :claims, true),"
                    " set_config('request.jwt.claim.sub', :sub, true),"
                    " set_config('request.jwt.claim.role', 'authenticated', true)"
                ),
                {"claims": json.dumps(claims), "sub": str(claims["sub"])},
            )
            yield conn

    async def close(self) -> None:
        await self.engine.dispose()


# --- pgvector helpers (vectors travel as text: '[0.1,0.2,...]') -------------


def vector_literal(vec: Sequence[float] | np.ndarray) -> str:
    return "[" + ",".join(f"{float(x):.7g}" for x in vec) + "]"


def parse_vector(value) -> np.ndarray | None:
    if value is None:
        return None
    if isinstance(value, str):
        return np.asarray(json.loads(value), dtype=np.float32)
    return np.asarray(value, dtype=np.float32)
