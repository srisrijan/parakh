"""In-memory stand-in for app.supa.Supabase: records every call and answers
the handful of queries the pipeline and generation service make."""

from __future__ import annotations

import uuid

from app.supa import SupabaseError


def _ids(param: str) -> list[str]:
    assert param.startswith("in.("), param
    return param[4:-1].split(",") if param != "in.()" else []


class FakeSupa:
    def __init__(self, *, materials=None, chunks=None, teacher=True, file_bytes=b"", download_error=None):
        self.materials = materials or []
        self.chunks = chunks or []
        self.teacher = teacher
        self.file_bytes = file_bytes
        self.download_error = download_error
        self.calls: list[tuple] = []
        self.saved: list[dict] = []
        self.inserted: dict[str, list] = {}
        self.updates: list[tuple] = []
        self.stages: list[dict] = []

    async def aclose(self):
        pass

    async def rpc(self, fn, args, *, token=None):
        self.calls.append(("rpc", fn, token))
        if fn == "is_teacher":
            return self.teacher
        if fn == "save_generated_question":
            assert token, "drafts must be saved with the teacher's token"
            self.saved.append(args)
            return str(uuid.uuid4())
        if fn == "update_ingestion_job":
            assert token is None, "worker RPCs use the secret key"
            self.stages.append(args)
            if args["p_status"] == "failed" and args.get("p_retryable"):
                return "queued"
            return args["p_status"]
        if fn == "match_chunks_hybrid":
            mids = args.get("p_material_ids")
            rows = [c for c in self.chunks if not mids or c["material_id"] in mids]
            return [
                {**{k: c[k] for k in ("material_id", "chunk_index", "content", "page_from", "page_to", "section_heading")},
                 "chunk_id": c["id"], "material_title": "OS Unit 2", "similarity": 0.8, "dense_rank": i + 1,
                 "keyword_rank": None, "rrf_score": 1 / (61 + i)}
                for i, c in enumerate(rows[: args.get("p_match_count", 8)])
            ]
        raise AssertionError(f"unexpected rpc {fn}")

    async def select(self, table, params, *, token=None):
        self.calls.append(("select", table, token))
        if table == "materials":
            rows = self.materials
            if "id" in params:
                wanted = _ids(params["id"])
                rows = [m for m in rows if m["id"] in wanted]
            return rows
        if table == "material_chunks":
            rows = self.chunks
            if "material_id" in params:
                wanted = _ids(params["material_id"])
                rows = sorted((c for c in rows if c["material_id"] in wanted), key=lambda c: (c["material_id"], c["chunk_index"]))
                offset = int(params.get("offset", 0))
                rows = rows[offset : offset + int(params.get("limit", 1000))]
            if "id" in params:
                wanted = _ids(params["id"])
                rows = [c for c in rows if c["id"] in wanted]
            return [dict(r) for r in rows]
        raise AssertionError(f"unexpected select on {table}")

    async def insert(self, table, rows, *, token=None, returning=False):
        self.calls.append(("insert", table, token))
        self.inserted.setdefault(table, []).extend(rows if isinstance(rows, list) else [rows])
        if table == "generation_runs":
            assert token is None, "audit rows are written with the secret key"
            return [{"id": "run-1"}]
        return []

    async def update(self, table, filters, values, *, token=None):
        self.updates.append((table, filters, values, token))

    async def delete(self, table, filters, *, token=None):
        self.calls.append(("delete", table, filters))

    async def download(self, bucket, path):
        if self.download_error:
            raise self.download_error
        return self.file_bytes


def chunk_rows(material_id: str, texts: list[str]) -> list[dict]:
    return [
        {
            "id": str(uuid.uuid4()),
            "material_id": material_id,
            "chunk_index": i,
            "content": t,
            "page_from": i + 1,
            "page_to": i + 1,
            "section_heading": "Deadlocks › Banker's Algorithm" if i % 2 == 0 else "Memory › Paging",
            "token_count": len(t) // 4,
        }
        for i, t in enumerate(texts)
    ]


__all__ = ["FakeSupa", "SupabaseError", "chunk_rows"]
