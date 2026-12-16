"""Question generation: plan → retrieve → generate → validate → ground → save.

    prepare()  — everything that can fail fast, before the stream starts, so the
                 browser gets a plain HTTP error: provider configured? teacher?
                 materials ready? anything retrieved? Creates the
                 generation_runs row (= correlation id for the whole run).
    stream()   — runs batches of ≤ GENERATION_BATCH_SIZE questions concurrently
                 (each batch sees different passages, so questions spread
                 across the material) and yields one NDJSON event per saved
                 question as soon as it is written.

Event types: run · warning · question · done   (see docs/rag/STEPS.md)

Every question is saved through save_generated_question() with the
teacher's own token: same validation as the editor, owner = the teacher,
is_active = false until accepted in the review queue.
"""

from __future__ import annotations

import asyncio
import logging
import math
import time
from collections.abc import AsyncIterator
from dataclasses import dataclass, field, replace
from datetime import UTC, datetime

from fastapi import HTTPException

from ..auth import AuthedUser
from ..config import Settings
from ..embedding import Embedder
from ..ingest.chunk import estimate_tokens
from ..logging_setup import correlation_id, log_data
from ..retrieval import RetrievedChunk, fetch_chunks, hybrid_search, list_chunk_index, spread
from ..supa import Supabase, SupabaseError, in_list
from . import grounding
from .convert import Converted, to_draft
from .prompts import PROMPT_VERSION, SYSTEM_PROMPT, render_batch_prompt
from .providers import InvalidOutput, LLMProvider, LLMUsage, ProviderError, get_provider
from .schemas import DEFAULT_DIFFICULTY, GENERATABLE_TYPES, GeneratedQuestion, GenerateRequest

log = logging.getLogger("rag.generate")

MAX_CHUNKS_PER_BATCH = 6
MAX_SOURCE_TOKENS_PER_BATCH = 5000

_background: set[asyncio.Task] = set()


# ---------------------------------------------------------------------------
# Planning
# ---------------------------------------------------------------------------


@dataclass
class Slot:
    type: str
    difficulty: str


@dataclass
class BatchTask:
    index: int
    slots: list[Slot]
    labels: dict[str, RetrievedChunk]  # "C1" → chunk
    topic: str | None = None
    bloom: list[str] | None = None
    instructions: str | None = None
    avoid_stems: list[str] = field(default_factory=list)


@dataclass
class PreparedRun:
    run_id: str
    provider: LLMProvider
    tasks: list[BatchTask]
    planned: int
    material_ids: list[str]
    folder_id: str | None
    params: dict
    warnings: list[str] = field(default_factory=list)
    replace: dict | None = None  # the question being regenerated


def allocate_difficulty(count: int, weights: dict[str, float] | None) -> list[str]:
    """Spread difficulties so every prefix of the list keeps the requested mix."""
    w = {k: v for k, v in (weights or DEFAULT_DIFFICULTY).items() if v > 0}
    total = sum(w.values())
    shares = {k: v / total for k, v in w.items()}
    assigned = dict.fromkeys(shares, 0)
    out: list[str] = []
    for i in range(count):
        k = max(shares, key=lambda d: (shares[d] * (i + 1) - assigned[d], shares[d]))
        assigned[k] += 1
        out.append(k)
    return out


def plan_slots(count: int, types: list[str], weights: dict[str, float] | None) -> list[Slot]:
    diffs = allocate_difficulty(count, weights)
    return [Slot(types[i % len(types)], diffs[i]) for i in range(count)]


def group(slots: list[Slot], size: int) -> list[list[Slot]]:
    return [slots[i : i + size] for i in range(0, len(slots), size)]


def cap_sources(chunks: list[RetrievedChunk]) -> list[RetrievedChunk]:
    out: list[RetrievedChunk] = []
    total = 0
    seen: set[str] = set()
    for c in chunks:
        if c.id in seen:
            continue
        t = c.token_count or estimate_tokens(c.content)
        if out and (total + t > MAX_SOURCE_TOKENS_PER_BATCH or len(out) >= MAX_CHUNKS_PER_BATCH):
            break
        out.append(c)
        seen.add(c.id)
        total += t
    return out


def label_chunks(chunks: list[RetrievedChunk]) -> dict[str, RetrievedChunk]:
    return {f"C{i}": c for i, c in enumerate(chunks, start=1)}


def round_robin(hits: list[RetrievedChunk], n: int) -> list[list[RetrievedChunk]]:
    buckets: list[list[RetrievedChunk]] = [[] for _ in range(n)]
    for i, h in enumerate(hits):
        buckets[i % n].append(h)
    # Too few hits for every batch: an empty batch reuses the best ones
    # (avoid_stems keeps the questions from repeating).
    return [b if b else hits[:MAX_CHUNKS_PER_BATCH] for b in buckets]


# ---------------------------------------------------------------------------
# Service
# ---------------------------------------------------------------------------


class GenerationService:
    def __init__(self, settings: Settings, supa: Supabase, embedder: Embedder):
        self.s = settings
        self.supa = supa
        self.embedder = embedder

    # -- prepare ------------------------------------------------------------
    async def prepare(self, req: GenerateRequest, user: AuthedUser) -> PreparedRun:
        provider = get_provider(self.s)  # ProviderError(kind=config) → 503
        if not self.embedder.ready:
            raise HTTPException(503, "The embedding model is still loading (the first start downloads ~520 MB). Try again in a minute.")
        if not await self.supa.rpc("is_teacher", {}, token=user.token):
            raise HTTPException(403, "Only teacher accounts can generate questions.")

        bs = max(1, self.s.generation_batch_size)
        warnings: list[str] = []
        replacing: dict | None = None
        folder_id = str(req.folder_id) if req.folder_id else None
        material_ids = [str(m) for m in req.material_ids]
        bloom = list(req.bloom) if req.bloom else None

        if req.replace_question_id:
            tasks, replacing, material_ids = await self._plan_regenerate(req, user)
            folder_id = replacing.get("folder_id")
            planned = 1
        else:
            count = min(req.count, self.s.generation_max_count)
            slots = plan_slots(count, list(req.types), req.difficulty)
            titles = await self._ready_materials(user, material_ids, required=req.mode == "material")
            if not material_ids:
                material_ids = list(titles)
            planned = count
            tasks = []

            if req.mode == "syllabus":
                per_topic = [count // len(req.topics) + (1 if i < count % len(req.topics) else 0) for i in range(len(req.topics))]
                cursor = 0
                for topic, n in zip(req.topics, per_topic, strict=True):
                    topic_slots = slots[cursor : cursor + n]
                    cursor += n
                    if not topic_slots:
                        continue
                    groups = group(topic_slots, bs)
                    hits = await hybrid_search(self.supa, self.embedder, user.token, topic, material_ids,
                                               k=min(MAX_CHUNKS_PER_BATCH * len(groups), 30))
                    if not hits:
                        warnings.append(f"Nothing in your materials matched “{topic}”, so its {n} question(s) were skipped.")
                        planned -= n
                        continue
                    for g, chunks in zip(groups, round_robin(hits, len(groups)), strict=True):
                        tasks.append(BatchTask(len(tasks), g, label_chunks(cap_sources(chunks)), topic, bloom, req.instructions))
                if not tasks:
                    raise HTTPException(400, "None of the syllabus topics matched anything in your materials.")

            elif req.mode == "topic" or req.topic:
                topic = req.topic or ""
                groups = group(slots, bs)
                hits = await hybrid_search(self.supa, self.embedder, user.token, topic, material_ids,
                                           k=min(MAX_CHUNKS_PER_BATCH * len(groups), 30))
                if not hits:
                    raise HTTPException(400, f"Nothing in your processed materials matches “{topic}”.")
                for g, chunks in zip(groups, round_robin(hits, len(groups)), strict=True):
                    tasks.append(BatchTask(len(tasks), g, label_chunks(cap_sources(chunks)), topic, bloom, req.instructions))

            else:  # material mode: spread batches across the whole document(s)
                index = await list_chunk_index(self.supa, user.token, material_ids)
                if not index:
                    raise HTTPException(400, "These materials have no processed text yet.")
                groups = group(slots, bs)
                n = len(groups)
                picks: list[list[str]] = []
                for i, g in enumerate(groups):
                    seg = index[math.floor(i * len(index) / n) : math.floor((i + 1) * len(index) / n)] or index
                    picks.append([r["id"] for r in spread(seg, min(MAX_CHUNKS_PER_BATCH, len(g) + 1))])
                fetched = {c.id: c for c in await fetch_chunks(self.supa, user.token, sorted({i for p in picks for i in p}), titles)}
                for g, ids in zip(groups, picks, strict=True):
                    chunks = [fetched[i] for i in ids if i in fetched]
                    tasks.append(BatchTask(len(tasks), g, label_chunks(cap_sources(chunks)), None, bloom, req.instructions))

        params = {
            "request": req.model_dump(mode="json"),
            "provider": provider.describe(),
            "plan": [
                {"batch": t.index, "slots": [f"{s.type}/{s.difficulty}" for s in t.slots], "chunks": [c.id for c in t.labels.values()]}
                for t in tasks
            ],
        }
        all_chunks = list(dict.fromkeys(c.id for t in tasks for c in t.labels.values()))
        rows = await self.supa.insert(
            "generation_runs",
            {
                "requested_by": user.id,
                "kind": "question_generation",
                "material_ids": material_ids,
                "retrieved_chunk_ids": all_chunks,
                "params": params,
                "model": provider.model,
                "prompt_version": PROMPT_VERSION,
                "status": "running",
            },
            returning=True,
        )
        run_id = rows[0]["id"]
        log_data(log, logging.INFO, "generation run created", run=run_id, planned=planned, batches=len(tasks),
                 provider=provider.name, model=provider.model, mode=req.mode)
        return PreparedRun(run_id, provider, tasks, planned, material_ids, folder_id, params, warnings, replacing)

    async def _ready_materials(self, user: AuthedUser, ids: list[str], required: bool) -> dict[str, str]:
        """{material_id: title} of the requested (or all) ready materials owned by the teacher."""
        params = {"select": "id,title,status", "owner_id": f"eq.{user.id}"}
        if ids:
            params["id"] = in_list(ids)
        rows = await self.supa.select("materials", params, token=user.token)
        found = {r["id"]: r for r in rows}
        if ids:
            missing = [i for i in ids if i not in found]
            if missing:
                raise HTTPException(404, "Some of the chosen materials no longer exist.")
            not_ready = [r for r in rows if r["status"] != "ready"]
            if not_ready:
                r = not_ready[0]
                state = "failed to process" if r["status"] == "failed" else f"is still being processed ({r['status']})"
                raise HTTPException(409, f"“{r['title']}” {state}. Generate once it shows Ready in the library.")
            return {r["id"]: r["title"] for r in rows}
        ready = {r["id"]: r["title"] for r in rows if r["status"] == "ready"}
        if not ready:
            raise HTTPException(409, "You have no processed materials yet. Upload one in the library and wait until it shows Ready.")
        if required:
            raise HTTPException(400, "Choose at least one material.")
        return ready

    async def _plan_regenerate(self, req: GenerateRequest, user: AuthedUser) -> tuple[list[BatchTask], dict, list[str]]:
        rows = await self.supa.select(
            "questions",
            {
                "select": "id,type,difficulty,bloom,topic,stem,folder_id,material_id,grounding_chunk_ids,source,review_status,is_active,ai_meta",
                "id": f"eq.{req.replace_question_id}",
            },
            token=user.token,
        )
        if not rows:
            raise HTTPException(404, "That question no longer exists.")
        old = rows[0]
        if old["source"] != "ai_generated" or old["is_active"] or old["review_status"] not in ("draft", "needs_review"):
            raise HTTPException(409, "Only AI drafts that are still waiting for review can be regenerated.")
        if old["type"] not in GENERATABLE_TYPES:
            raise HTTPException(409, f"{old['type']} questions cannot be regenerated.")

        chunks = await fetch_chunks(self.supa, user.token, list(old.get("grounding_chunk_ids") or []))
        if not chunks:
            chunks = await hybrid_search(self.supa, self.embedder, user.token, old.get("topic") or old["stem"],
                                         [old["material_id"]] if old.get("material_id") else None, k=4)
        if not chunks:
            raise HTTPException(409, "The passage this question came from is gone (the material was reprocessed or deleted).")
        titles = {}
        mids = sorted({c.material_id for c in chunks})
        for r in await self.supa.select("materials", {"select": "id,title", "id": in_list(mids)}, token=user.token):
            titles[r["id"]] = r["title"]
        for c in chunks:
            c.material_title = c.material_title or titles.get(c.material_id)
        task = BatchTask(
            0,
            [Slot(old["type"], old["difficulty"])],
            label_chunks(cap_sources(chunks)),
            old.get("topic"),
            [old["bloom"]] if old.get("bloom") else None,
            req.instructions,
            avoid_stems=[old["stem"]],
        )
        return [task], old, mids

    # -- stream ---------------------------------------------------------------
    async def stream(self, prep: PreparedRun, user: AuthedUser) -> AsyncIterator[dict]:
        cid = correlation_id.set(prep.run_id)
        started = time.perf_counter()
        queue: asyncio.Queue = asyncio.Queue()
        stats = {"saved": 0, "flagged": 0}
        usage = LLMUsage()
        models: set[str] = set()
        problems: list[str] = []
        errors: list[str] = []
        sem = asyncio.Semaphore(max(1, self.s.generation_concurrency))
        DONE = object()

        async def run_one(task: BatchTask) -> None:
            async with sem:
                try:
                    async for ev in self._run_batch(prep, task, user, usage, models, problems):
                        await queue.put(ev)
                except ProviderError as e:
                    log_data(log, logging.WARNING, "batch failed", batch=task.index, kind=e.kind, detail=e.detail)
                    await queue.put({"type": "warning", "batch": task.index, "kind": e.kind, "message": e.user_message})
                except Exception:
                    log.exception("batch %s crashed", task.index)
                    await queue.put({"type": "warning", "batch": task.index, "kind": "internal",
                                     "message": "Something went wrong while writing some questions. The RAG service log has details."})

        workers = [asyncio.create_task(run_one(t)) for t in prep.tasks]

        async def close_when_done() -> None:
            await asyncio.gather(*workers, return_exceptions=True)
            await queue.put(DONE)

        closer = asyncio.create_task(close_when_done())
        finished = False
        try:
            yield {"type": "run", "run_id": prep.run_id, "planned": prep.planned, "batches": len(prep.tasks), **prep.provider.describe()}
            for w in prep.warnings:
                yield {"type": "warning", "message": w}
            while True:
                ev = await queue.get()
                if ev is DONE:
                    break
                if ev["type"] == "question":
                    stats["saved"] += 1
                    stats["flagged"] += int(ev["question"]["needs_review"])
                elif ev["type"] == "warning":
                    errors.append(ev["message"])
                yield ev

            status = "succeeded" if stats["saved"] >= prep.planned else ("partial" if stats["saved"] else "failed")
            if prep.replace and stats["saved"]:
                await self._retire_replaced(prep, user)
            await self._finish(prep, status, usage, models, stats, problems, errors, started)
            finished = True
            yield {"type": "done", "run_id": prep.run_id, "status": status, "planned": prep.planned, **stats,
                   "dropped": len(problems), "seconds": round(time.perf_counter() - started, 1)}
        finally:
            if not finished:
                # Browser went away (or we crashed). Stop spending tokens, keep what
                # was saved, and record the run. Runs detached: this generator may
                # already be cancelled.
                for w in workers:
                    w.cancel()
                closer.cancel()
                status = "partial" if stats["saved"] else "failed"
                errors.append("Stopped early: the connection to the browser closed.")
                t = asyncio.get_running_loop().create_task(
                    self._finish(prep, status, usage, models, stats, problems, errors, started)
                )
                _background.add(t)
                t.add_done_callback(_background.discard)
            try:
                correlation_id.reset(cid)
            except ValueError:
                pass

    async def _run_batch(
        self,
        prep: PreparedRun,
        task: BatchTask,
        user: AuthedUser,
        usage: LLMUsage,
        models: set[str],
        problems: list[str],
    ) -> AsyncIterator[dict]:
        if not task.labels:
            raise ProviderError("No passages were found for some questions.", kind="no_sources")

        accepted: list[tuple[GeneratedQuestion, Converted, str]] = []
        remaining = list(task.slots)
        feedback: str | None = None
        for attempt in (1, 2):
            if not remaining:
                break
            sub = replace(task, slots=remaining, avoid_stems=task.avoid_stems + [c.draft["stem"] for _, c, _ in accepted])
            prompt = render_batch_prompt(sub, feedback)
            t0 = time.perf_counter()
            try:
                result = await asyncio.wait_for(
                    prep.provider.generate(SYSTEM_PROMPT, prompt, sub), timeout=self.s.generation_timeout_seconds + 30
                )
            except InvalidOutput as e:
                log_data(log, logging.WARNING, "invalid model output", batch=task.index, attempt=attempt, detail=e.detail)
                problems.append(f"batch {task.index}: unusable output ({(e.detail or '')[:120]})")
                feedback = (f"Your previous reply could not be used: {(e.detail or 'invalid format')[:300]}. "
                            "Reply again with exactly the questions in the plan, following the schema.")
                continue
            except TimeoutError as e:
                raise ProviderError("The model took too long to answer. Try fewer questions.", kind="network") from e
            except ProviderError as e:
                if e.retryable and attempt == 1:
                    log_data(log, logging.WARNING, "retrying batch", batch=task.index, kind=e.kind)
                    continue
                raise

            usage.add(result.usage)
            models.add(result.model)
            log_data(log, logging.INFO, "batch answered", batch=task.index, attempt=attempt, returned=len(result.batch.questions),
                     wanted=len(remaining), seconds=round(time.perf_counter() - t0, 1), model=result.model,
                     in_tokens=result.usage.input_tokens, out_tokens=result.usage.output_tokens)
            round_problems: list[str] = []
            for q in result.batch.questions:
                if not remaining:
                    break
                conv, problem = to_draft(q, prep.folder_id)
                if problem:
                    round_problems.append(problem)
                    continue
                # Fill the slot of the same type if there is one, else the next slot.
                idx = next((i for i, s in enumerate(remaining) if s.type == q.type), 0)
                remaining.pop(idx)
                accepted.append((q, conv, result.model))
            if round_problems:
                problems.extend(f"batch {task.index}: {p}" for p in round_problems)
            if remaining:
                why = "; ".join(dict.fromkeys(round_problems)) or "too few questions returned"
                feedback = f"{len(remaining)} of the questions in your last reply were missing or unusable ({why[:300]}). Write them again."

        if remaining:
            problems.append(f"batch {task.index}: {len(remaining)} of {len(task.slots)} question(s) could not be generated")
        if not accepted:
            raise ProviderError("The model did not return any usable questions for part of this request.", kind="invalid_output")

        # Grounding: embed cited passages (document side) and answers (query side).
        labels = list(task.labels)
        doc_vecs = await asyncio.to_thread(self.embedder.embed_documents, [task.labels[l].embed_text() for l in labels])
        vec_by_label = dict(zip(labels, doc_vecs, strict=True))
        ans_vecs = await asyncio.to_thread(self.embedder.embed_queries, [c.answer_text for _, c, _ in accepted])

        for (q, conv, model), ans_vec in zip(accepted, ans_vecs, strict=True):
            ids = [s.strip().upper() for s in q.source_ids if s.strip()]
            cited = [l for l in dict.fromkeys(ids) if l in task.labels]
            unknown = [l for l in dict.fromkeys(ids) if l not in task.labels]
            pool = cited or labels  # nothing cited: still find the closest passage to show
            g = grounding.check(
                answer_vec=ans_vec,
                cited={l: (task.labels[l].content, vec_by_label[l]) for l in pool},
                quote=q.source_quote,
                unknown_labels=unknown,
                min_similarity=self.s.grounding_min_similarity,
                min_quote_ratio=self.s.grounding_min_quote_ratio,
            )
            if not cited:
                g.ok = False
                g.reasons.insert(0, "did not say which passage it used")
            best = task.labels[g.best_label] if g.best_label else next(iter(task.labels.values()))
            chunk_ids = [task.labels[l].id for l in cited] or [best.id]
            meta = {
                "source_quote": q.source_quote[:600],
                "grounding": g.as_meta(),
                "source_labels": cited,
                "best_chunk_id": best.id,  # the passage the review queue shows first
                "source_pages": best.pages,  # "12" / "12–13" / None, for the queue list
                "model": model,
                "prompt_version": PROMPT_VERSION,
                "batch": task.index,
                "topic_focus": task.topic,
            }
            try:
                qid = await self.supa.rpc(
                    "save_generated_question",
                    {
                        "p_draft": conv.draft,
                        "p_run_id": prep.run_id,
                        "p_material_id": best.material_id,
                        "p_chunk_ids": chunk_ids,
                        "p_needs_review": not g.ok,
                        "p_ai_meta": meta,
                    },
                    token=user.token,
                )
            except SupabaseError as e:
                if "INVALID_QUESTION" in e.message:
                    problems.append(f"batch {task.index}: rejected by the database ({e.message.split(':', 1)[-1].strip()})")
                    continue
                if e.status == 401:
                    raise ProviderError("Your session expired during generation. Refresh and try again.", kind="auth") from e
                raise
            key = conv.draft.get("key", {})
            correct = set(key.get("correct", []))
            yield {
                "type": "question",
                "question": {
                    "id": qid,
                    "type": conv.draft["type"],
                    "stem": conv.draft["stem"],
                    "difficulty": conv.draft["difficulty"],
                    "bloom": conv.draft.get("bloom"),
                    "topic": conv.draft.get("topic"),
                    "options": [{"content": o["content"], "correct": i in correct} for i, o in enumerate(conv.draft.get("options", []))],
                    "accepted_answers": key.get("accepted_answers"),
                    "numeric_value": key.get("numeric_value"),
                    "explanation": conv.draft.get("explanation"),
                    "needs_review": not g.ok,
                    "grounding": g.as_meta(),
                    "source": {
                        "chunk_id": best.id,
                        "material_id": best.material_id,
                        "material_title": best.material_title,
                        "pages": best.pages,
                        "section": best.section_heading,
                        "quote": q.source_quote,
                    },
                },
            }

    async def _retire_replaced(self, prep: PreparedRun, user: AuthedUser) -> None:
        old = prep.replace or {}
        meta = dict(old.get("ai_meta") or {})
        meta["replaced_by_run"] = prep.run_id
        try:
            await self.supa.update("questions", {"id": f"eq.{old['id']}"}, {"review_status": "rejected", "ai_meta": meta}, token=user.token)
        except SupabaseError:
            log.exception("could not mark the regenerated question %s as rejected", old.get("id"))

    async def _finish(self, prep, status, usage, models, stats, problems, errors, started) -> None:
        params = dict(prep.params)
        params["result"] = {**stats, "planned": prep.planned, "dropped": problems[:30]}
        values = {
            "status": status,
            "input_tokens": usage.input_tokens,
            "output_tokens": usage.output_tokens,
            "latency_ms": int((time.perf_counter() - started) * 1000),
            "finished_at": datetime.now(UTC).isoformat(),
            "error_message": "; ".join(dict.fromkeys(errors))[:2000] or None,
            "params": params,
        }
        if models:
            values["model"] = ", ".join(sorted(models))
        try:
            await self.supa.update("generation_runs", {"id": f"eq.{prep.run_id}"}, values)
        except SupabaseError:
            log.exception("could not finalize generation run %s", prep.run_id)
        log_data(log, logging.INFO, "generation run finished", run=prep.run_id, status=status, **stats,
                 dropped=len(problems), in_tokens=usage.input_tokens, out_tokens=usage.output_tokens,
                 seconds=round(time.perf_counter() - started, 1))
