"""In-memory stand-ins: an embedder, the Store (with owner scoping like RLS)
and an OpenAI-compatible client that writes and checks questions from the
passage text. No database, network or model download needed."""

from __future__ import annotations

import hashlib
import json
import re
import uuid
from types import SimpleNamespace

import numpy as np

from app.embedding import normalize
from app.models import ChunkRow, Job, Material

STOP = {"the", "and", "for", "that", "this", "with", "are", "was", "from", "which", "when", "into", "its", "can", "will", "has", "have", "not", "but"}


class FakeEmbedder:
    """Bag-of-words hashed into 768 dims: texts sharing words are similar."""

    model_name = "fake-embed"
    dim = 768
    ready = True
    error = None

    def __init__(self):
        self.calls = 0

    def load(self):
        pass

    def embed(self, texts, prefix):
        self.calls += 1
        rows = []
        for t in texts:
            v = np.zeros(self.dim, np.float32)
            for w in re.findall(r"[a-z]+", t.lower()):
                if len(w) > 2 and w not in STOP:
                    v[int(hashlib.md5(w.encode()).hexdigest(), 16) % self.dim] += 1.0
            if not v.any():
                v[0] = 1.0
            rows.append(v)
        return normalize(np.vstack(rows)) if rows else np.zeros((0, self.dim), np.float32)


TEACHER = "11111111-1111-1111-1111-111111111111"
OTHER = "22222222-2222-2222-2222-222222222222"


def claims(sub=TEACHER):
    return {"sub": sub, "role": "authenticated"}


class FakeStore:
    def __init__(self, embedder=None, teachers=(TEACHER, OTHER)):
        self.embedder = embedder or FakeEmbedder()
        self.teachers = set(teachers)
        self.materials_: dict[str, dict] = {}
        self.chunks: dict[str, dict] = {}
        self.jobs: list[dict] = []
        self.job_status: dict[str, list] = {}
        self.questions: dict[str, dict] = {}
        self.runs: dict[str, dict] = {}
        self.llm_used = 0
        self.replaced: list = []

    # ---- setup helpers
    def add_material(self, owner, title, texts, status="ready", source_type="pdf", heading=None):
        mid = str(uuid.uuid4())
        self.materials_[mid] = {"id": mid, "owner": owner, "title": title, "status": status, "source_type": source_type}
        vecs = self.embedder.embed(texts, "search_document: ")
        for i, (t, v) in enumerate(zip(texts, vecs)):
            cid = str(uuid.uuid4())
            self.chunks[cid] = {
                "id": cid, "material_id": mid, "chunk_index": i, "content": t, "page_from": i + 1, "page_to": i + 1,
                "section_heading": heading, "heading_path": [heading] if heading else [], "source": "text",
                "token_count": max(80, len(t.split())), "vector": v,
            }
        return mid

    def _row(self, c, **extra):
        m = self.materials_[c["material_id"]]
        return ChunkRow(
            id=c["id"], material_id=c["material_id"], material_title=m["title"], chunk_index=c["chunk_index"],
            content=c["content"], page_from=c["page_from"], page_to=c["page_to"], section_heading=c["section_heading"],
            heading_path=c["heading_path"], source=c["source"], token_count=c["token_count"], **extra,
        )

    def _mine(self, cl):
        return {k: m for k, m in self.materials_.items() if m["owner"] == cl["sub"]}

    # ---- worker
    async def claim_job(self, worker_id):
        for j in self.jobs:
            if j["status"] == "queued":
                j["status"] = "extracting"
                m = self.materials_[j["material_id"]]
                return Job(j["id"], j["material_id"], 1, m["owner"], m["title"], m["source_type"], "materials", "x/file", None, 1000)
        return None

    async def set_job_status(self, job_id, status, error=None, retryable=False):
        final = "queued" if status == "failed" and retryable else status
        self.job_status.setdefault(job_id, []).append((status, error, retryable))
        for j in self.jobs:
            if j["id"] == job_id:
                j["status"] = final
        return final

    async def touch_job(self, job_id):
        pass

    async def cached_vectors(self, owner_id, hashes, model):
        return {}

    async def replace_chunks(self, job, chunks, model, page_count, note):
        self.replaced.append((job, chunks, model, page_count, note))
        await self.set_job_status(job.job_id, "ready")

    # ---- budget
    async def llm_requests_used(self):
        return self.llm_used

    async def reserve_llm_request(self, limit):
        if self.llm_used + 1 > limit:
            return False
        self.llm_used += 1
        return True

    # ---- runs
    async def create_run(self, user_id, material_ids, params, model, prompt_version):
        rid = str(uuid.uuid4())
        self.runs[rid] = {"user": user_id, "materials": material_ids, "params": params, "model": model, "status": "running"}
        return rid

    async def finish_run(self, run_id, status, retrieved_chunk_ids, input_tokens, output_tokens, latency_ms, error, result):
        self.runs[run_id].update(status=status, chunks=retrieved_chunk_ids, tokens=(input_tokens, output_tokens), error=error, result=result)

    # ---- teacher-scoped
    async def is_teacher(self, cl):
        return cl["sub"] in self.teachers

    async def materials(self, cl, ids):
        mine = self._mine(cl)
        return [Material(i, mine[i]["title"], mine[i]["status"], 0) for i in ids if i in mine]

    async def material_chunks(self, cl, ids):
        mine = self._mine(cl)
        rows = [self._row(c) for c in self.chunks.values() if c["material_id"] in ids and c["material_id"] in mine and mine[c["material_id"]]["status"] == "ready"]
        return sorted(rows, key=lambda r: (r.material_id, r.chunk_index))

    async def chunks_by_ids(self, cl, ids):
        mine = self._mine(cl)
        return [self._row(self.chunks[i]) for i in ids if i in self.chunks and self.chunks[i]["material_id"] in mine]

    async def hybrid_search(self, cl, query_text, query_vec, material_ids, k, candidates):
        mine = self._mine(cl)
        pool = [c for c in self.chunks.values() if c["material_id"] in mine and mine[c["material_id"]]["status"] == "ready"
                and (not material_ids or c["material_id"] in material_ids)]
        dense = sorted(pool, key=lambda c: -float(np.dot(c["vector"], query_vec)))[:candidates]
        words = {w for w in re.findall(r"[a-z]+", query_text.lower()) if len(w) > 2}
        kw = [c for c in pool if words & set(re.findall(r"[a-z]+", c["content"].lower()))][:candidates]
        scores = {}
        for r, c in enumerate(dense, 1):
            scores.setdefault(c["id"], [0.0, None, None])[0] += 1 / (60 + r)
            scores[c["id"]][1] = r
        for r, c in enumerate(kw, 1):
            scores.setdefault(c["id"], [0.0, None, None])[0] += 1 / (60 + r)
            scores[c["id"]][2] = r
        out = []
        for cid, (sc, dr, kr) in sorted(scores.items(), key=lambda x: -x[1][0])[:k]:
            c = self.chunks[cid]
            out.append(self._row(c, similarity=float(np.dot(c["vector"], query_vec)), dense_rank=dr, keyword_rank=kr, rrf_score=sc))
        return out

    async def chunk_vectors(self, cl, ids):
        mine = self._mine(cl)
        return {i: self.chunks[i]["vector"] for i in ids if i in self.chunks and self.chunks[i]["material_id"] in mine}

    async def existing_stems(self, cl, material_ids):
        return [q["draft"]["stem"] for q in self.questions.values() if q["owner"] == cl["sub"] and q.get("status") != "rejected"]

    async def load_question(self, cl, qid):
        q = self.questions.get(qid)
        if not q or q["owner"] != cl["sub"]:
            return None
        return {"id": qid, "type": q["draft"]["type"], "difficulty": q["draft"]["difficulty"], "stem": q["draft"]["stem"],
                "material_id": q["material_id"], "folder_id": None, "chunk_ids": q["chunk_ids"], "source": "ai_generated"}

    async def save_question(self, cl, draft, run_id, material_id, chunk_ids, needs_review, ai_meta):
        from app.store import DatabaseError

        if cl["sub"] not in self.teachers:
            raise DatabaseError("FORBIDDEN")
        qid = str(uuid.uuid4())
        self.questions[qid] = {"owner": cl["sub"], "draft": draft, "run": run_id, "material_id": material_id, "chunk_ids": chunk_ids,
                               "needs_review": needs_review, "meta": ai_meta, "status": "needs_review" if needs_review else "draft"}
        return qid

    async def reject_question(self, cl, qid):
        self.questions[qid]["status"] = "rejected"


# --------------------------------------------------------------------- fake OpenRouter

_SLOT = re.compile(r"- slot (\d+): from (P\d+), type (\w+), difficulty (\w+)")
_PASSAGE = re.compile(r"\[(P\d+)\][^\n]*\n<<<\n(.*?)\n>>>", re.S)


def _sentences(text):
    return [s.strip() for s in re.split(r"(?<=[.!?])\s+", text) if len(s.strip()) > 20]


def _keyword(text):
    words = [w for w in re.findall(r"[A-Za-z]{6,}", text)]
    return words[len(words) // 2] if words else "concept"


class FakeLLM:
    """Writes questions from the passages; answers check calls from the passage.

    knobs: wrong_key (mark a wrong option correct), bad_quote, invalid_first
    (first reply isn't JSON), fail_with (exception to raise), drop_slots.
    """

    def __init__(self, **knobs):
        self.knobs = knobs
        self.calls: list[dict] = []
        self.chat = SimpleNamespace(completions=SimpleNamespace(create=self.create))

    async def create(self, **kw):
        self.calls.append(kw)
        if self.knobs.get("fail_with"):
            raise self.knobs["fail_with"]
        if self.knobs.get("invalid_first") and len(self.calls) == 1:
            return self._resp("Sure! Here are your questions.")
        user = kw["messages"][1]["content"]
        if "Question slot" in user:
            return self._resp(json.dumps(self._check(user)))
        return self._resp(json.dumps(self._generate(user)))

    @staticmethod
    def _resp(content):
        return SimpleNamespace(
            choices=[SimpleNamespace(message=SimpleNamespace(content=content), finish_reason="stop")],
            usage=SimpleNamespace(prompt_tokens=100, completion_tokens=50),
        )

    def _generate(self, user):
        passages = dict(_PASSAGE.findall(user))
        written = user.split("Already written", 1)[1] if "Already written" in user else ""
        out = []
        for slot, label, qtype, diff in _SLOT.findall(user):
            if int(slot) in self.knobs.get("drop_slots", ()):
                continue
            text = passages[label]
            sents = _sentences(text) or [text]
            quote = sents[int(slot) % len(sents)]
            if quote in written and len(sents) > 1:  # like a real model: don't repeat what's already written
                quote = sents[(int(slot) + 1) % len(sents)]
            kw = _keyword(quote)
            q = {"slot": int(slot), "type": qtype, "stem": "", "options": [], "accepted_answers": [], "numeric_value": None,
                 "numeric_tolerance": None, "explanation": f"The passage says: {quote}", "difficulty": diff, "bloom": "remember",
                 "topic": kw.lower(), "tags": [kw.lower()], "passage": label,
                 "quote": "This sentence is not in the passage at all, honestly." if self.knobs.get("bad_quote") else quote}
            if qtype in ("mcq_single", "mcq_multi"):
                q["type"] = "mcq_single"
                q["stem"] = f"Which term completes this statement (slot {slot}): {quote.replace(kw, '_____')}"
                opts = [kw, "Zebracorn", "Quaxolite", "Flimbergast"]
                q["options"] = [{"text": o, "correct": (o != kw) if (self.knobs.get("wrong_key") and o == "Zebracorn") else o == kw} for o in opts]
                if self.knobs.get("wrong_key"):
                    q["options"] = [{"text": o, "correct": o == "Zebracorn"} for o in opts]
            elif qtype == "true_false":
                q["stem"] = f"True or false (slot {slot}): {quote}"
                q["options"] = [{"text": "True", "correct": True}, {"text": "False", "correct": False}]
            else:
                q["type"] = "fill_blank"
                q["stem"] = f"Fill in (slot {slot}): {quote.replace(kw, '_____', 1)}"
                q["accepted_answers"] = [kw]
            out.append(q)
        return {"questions": out}

    def _check(self, user):
        results = []
        for block in user.split("\n\n---\n\n"):
            m = re.search(r"Question slot (\d+)", block)
            if not m:
                continue
            passage = re.search(r"<<<\n(.*?)\n>>>", block, re.S).group(1).lower()
            letters = re.findall(r"^([A-Z])\. (.+)$", block, re.M)
            if letters:
                stem = re.search(r"Question: (.+)", block).group(1)
                if letters[0][1] == "True":
                    chosen = ["A"] if stem.split(": ", 1)[1].lower() in passage else ["B"]
                else:
                    chosen = [L for L, t in letters if t.lower() in passage]
                results.append({"slot": int(m.group(1)), "chosen": chosen, "verdict": "supported" if chosen else "not_supported", "reason": "fake"})
            else:
                exp = re.search(r"Expected answer: (.+)", block).group(1).split(" / ")[0].lower()
                results.append({"slot": int(m.group(1)), "chosen": [], "verdict": "supported" if exp in passage else "not_supported", "reason": "fake"})
        return {"results": results}
