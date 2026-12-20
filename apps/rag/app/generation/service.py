"""Question generation, end to end.

prepare()  runs before the response starts, so problems come back as a plain
           HTTP error the web app shows as is: not a teacher, material not
           ready, nothing matches the topic, today's AI budget too small.
stream()   yields NDJSON events the web app already understands
           (apps/web/src/lib/rag.ts):
             run       once, with the plan
             warning   a batch failed, a question was dropped, budget ran out
             question  each saved question, with its grounding and source
             done      totals
Every question is saved as a hidden draft (review queue); nothing reaches the
question bank until the teacher accepts it. Every run is recorded in
generation_runs (model, prompt version, tokens, time, chunks used, result).
"""

from __future__ import annotations

import asyncio
import logging
import math
import time
from dataclasses import dataclass, field
from typing import AsyncIterator, Awaitable, Callable

import numpy as np
from fastapi import HTTPException
from rapidfuzz import fuzz

from ..embedding import QUERY
from ..models import ChunkRow
from ..retrieval import Slot, batches, mmr, plan, relevant, spread
from ..store import DatabaseError
from .convert import Converted, to_draft
from .grounding import grade, norm
from .llm import BudgetExhausted, LLMError, Usage
from .prompts import CHECK_SYSTEM, GENERATE_SYSTEM, PROMPT_VERSION, check_user, generate_user
from .schemas import CHECK_BATCH_SCHEMA, GEN_TYPES, QUESTION_BATCH_SCHEMA, CheckBatch, CheckResult, GenerateRequest, QuestionBatch

log = logging.getLogger(__name__)


@dataclass
class Prepared:
    req: GenerateRequest
    claims: dict
    slots: list[Slot]
    batches: list[list[Slot]]
    material_ids: list[str]
    folder_id: str | None
    avoid: list[str]
    existing: list[str]
    warnings: list[str] = field(default_factory=list)
    replace_id: str | None = None


class Generator:
    def __init__(self, settings, store, embedder, llm):
        self.s = settings
        self.store = store
        self.embedder = embedder
        self.llm = llm

    # ------------------------------------------------------------------ prepare

    async def prepare(self, req: GenerateRequest, claims: dict) -> Prepared:
        s = self.s
        if not s.llm_configured:
            raise HTTPException(503, "No AI model is set up for writing questions: add OPENROUTER_API_KEY to apps/rag/.env and restart.")
        if not self.embedder.ready:
            raise HTTPException(503, "The search model is still loading. Try again in a minute.")
        if not await self.store.is_teacher(claims):
            raise HTTPException(403, "Only teachers can generate questions.")

        count = min(req.count, s.gen_max_questions)
        types = [t for t in req.types if t in GEN_TYPES] or ["mcq_single"]
        warnings: list[str] = []
        folder_id = str(req.folder_id) if req.folder_id else None
        avoid: list[str] = []
        replace_id = None

        if req.replace_question_id:
            replace_id = str(req.replace_question_id)
            q = await self.store.load_question(claims, replace_id)
            if not q:
                raise HTTPException(404, "That question wasn't found.")
            chunks = await self.store.chunks_by_ids(claims, list(q["chunk_ids"] or []))
            if not chunks:
                raise HTTPException(409, "This question has no source passage to write a new version from.")
            qtype = q["type"] if q["type"] in GEN_TYPES else types[0]
            slots = [Slot(1, chunks[0], qtype, q["difficulty"] or "medium")]
            avoid = [q["stem"]]
            folder_id = q["folder_id"] or folder_id
            material_ids = [q["material_id"]] if q["material_id"] else []
        elif req.mode == "material":
            ids = list(dict.fromkeys(str(m) for m in req.material_ids))
            mats = {m.id: m for m in await self.store.materials(claims, ids)}
            missing = [i for i in ids if i not in mats]
            if missing:
                raise HTTPException(404, "One of the chosen materials wasn't found.")
            not_ready = [m.title for m in mats.values() if m.status != "ready"]
            if not_ready:
                raise HTTPException(409, f"“{not_ready[0]}” isn't processed yet. Wait until it says Ready.")
            all_chunks = await self.store.material_chunks(claims, ids)
            if not all_chunks:
                raise HTTPException(409, "The chosen material has no text passages to write questions from.")
            chosen = spread(all_chunks, count)
            slots = plan(chosen, count, types, req.difficulty, s.gen_max_per_chunk)
            material_ids = ids
        elif req.mode == "topic":
            ids = [str(m) for m in req.material_ids] or None
            chosen = await self._topic_chunks(claims, req.topic.strip(), ids, count, exclude=set())
            if not chosen:
                raise HTTPException(404, f"Nothing in your materials matches “{req.topic.strip()}”. Try other words, or upload material on it.")
            slots = plan(chosen, count, types, req.difficulty, s.gen_max_per_chunk)
            material_ids = sorted({c.material_id for c in chosen})
        else:  # syllabus
            ids = [str(m) for m in req.material_ids] or None
            alloc = [count // len(req.topics) + (1 if i < count % len(req.topics) else 0) for i in range(len(req.topics))]
            used: set[str] = set()
            slots = []
            for topic, n in zip(req.topics, alloc):
                chosen = await self._topic_chunks(claims, topic, ids, n, exclude=used)
                if not chosen:
                    warnings.append(f"Nothing in your materials matches the syllabus topic “{topic}”; it was skipped.")
                    continue
                used.update(c.id for c in chosen)
                slots.extend(plan(chosen, n, types, req.difficulty, s.gen_max_per_chunk))
            if not slots:
                raise HTTPException(404, "None of the syllabus topics matches anything in your materials.")
            for i, sl in enumerate(slots):
                sl.slot = i + 1
            material_ids = sorted({sl.chunk.material_id for sl in slots})

        if len(slots) < count and not replace_id:
            warnings.append(
                f"There's only enough matching material for {len(slots)} of the {count} questions "
                f"(at most {s.gen_max_per_chunk} per passage)."
            )

        # Vectors of the chosen passages, for the similarity shown to the teacher.
        vecs = await self.store.chunk_vectors(claims, list({sl.chunk.id for sl in slots}))
        for sl in slots:
            if sl.chunk.vector is None:
                sl.chunk.vector = vecs.get(sl.chunk.id)

        groups = batches(slots, s.gen_batch_size)
        needed = 2 * len(groups)  # one generation call + one check call per batch
        left = await self.llm.remaining()
        if left < needed:
            if left < 2:
                raise HTTPException(429, f"Today's AI limit ({s.llm_daily_request_limit} requests) is used up. It resets at midnight UTC.")
            fit = (left // 2) * s.gen_batch_size
            raise HTTPException(
                429,
                f"This needs {needed} AI requests but only {left} are left today. Ask for {fit} questions or fewer, or try again after midnight UTC.",
            )

        existing = await self.store.existing_stems(claims, material_ids or None)
        return Prepared(req, claims, slots, groups, material_ids, folder_id, avoid, existing, warnings, replace_id)

    async def _topic_chunks(self, claims: dict, topic: str, material_ids: list[str] | None, n: int, exclude: set[str]) -> list[ChunkRow]:
        s = self.s
        qv = (await asyncio.to_thread(self.embedder.embed, [topic], QUERY))[0]
        cands = await self.store.hybrid_search(claims, topic, qv, material_ids, s.retrieval_candidates, s.retrieval_candidates)
        cands = [c for c in relevant(cands, s.retrieval_min_similarity) if c.id not in exclude]
        if not cands:
            return []
        vecs = await self.store.chunk_vectors(claims, [c.id for c in cands])
        for c in cands:
            c.vector = vecs.get(c.id)
        k = min(len(cands), max(1, n))
        picked = mmr(cands, k, s.mmr_lambda)
        return sorted(picked, key=lambda c: (c.material_id, c.chunk_index))

    # ------------------------------------------------------------------ stream

    async def stream(self, p: Prepared, user_id: str, is_disconnected: Callable[[], Awaitable[bool]]) -> AsyncIterator[dict]:
        s = self.s
        t0 = time.monotonic()
        usage = Usage()
        planned = len(p.slots)
        saved = flagged = dropped = 0
        stop_reason: str | None = None
        errors: list[str] = []
        run_stems: list[str] = list(p.avoid)
        params = {
            **p.req.model_dump(mode="json"),
            "planned": planned,
            "batches": len(p.batches),
            "embedding_model": self.embedder.model_name,
        }
        run_id = await self.store.create_run(user_id, p.material_ids, params, self.llm.model, PROMPT_VERSION)
        status = "failed"
        try:
            yield {"type": "run", "run_id": run_id, "planned": planned, "batches": len(p.batches), "provider": "openrouter", "model": self.llm.model}
            for w in p.warnings:
                yield {"type": "warning", "message": w, "kind": "plan"}

            consecutive_failures = 0
            for bi, batch in enumerate(p.batches, start=1):
                if await is_disconnected():
                    stop_reason = "The page was closed; generation stopped."
                    break
                labels: dict[str, ChunkRow] = {}
                label_of: dict[str, str] = {}
                for sl in batch:
                    if sl.chunk.id not in label_of:
                        lab = f"P{len(labels) + 1}"
                        labels[lab] = sl.chunk
                        label_of[sl.chunk.id] = lab
                slot_specs = [{"slot": sl.slot, "passage": label_of[sl.chunk.id], "type": sl.type, "difficulty": sl.difficulty} for sl in batch]
                allowed = [t for t in p.req.types if t in GEN_TYPES]

                def build_user(with_schema: bool, _labels=labels, _slots=slot_specs) -> str:
                    return generate_user(
                        list(_labels.items()), _slots, allowed, run_stems, p.req.instructions,
                        QUESTION_BATCH_SCHEMA if with_schema else None,
                    )

                try:
                    out = await self.llm.complete(
                        system=GENERATE_SYSTEM, build_user=build_user, schema_name="question_batch",
                        schema=QUESTION_BATCH_SCHEMA, out=QuestionBatch, reasoning=s.llm_reasoning_generate, usage=usage,
                    )
                    consecutive_failures = 0
                except BudgetExhausted as e:
                    stop_reason = e.message
                    break
                except LLMError as e:
                    errors.append(e.message)
                    dropped += len(batch)
                    yield {"type": "warning", "message": f"Batch {bi} failed: {e.message}", "batch": bi, "kind": "batch"}
                    consecutive_failures += 1
                    if e.fatal or consecutive_failures >= 2:
                        stop_reason = e.message if e.fatal else "Two batches in a row failed, so generation stopped."
                        break
                    continue

                # Match answers to slots (by slot number, else in order).
                by_slot = {sl.slot: sl for sl in batch}
                taken: dict[int, object] = {}
                spare = []
                for gq in out.questions:
                    if gq.slot in by_slot and gq.slot not in taken:
                        taken[gq.slot] = gq
                    else:
                        spare.append(gq)
                for sl in batch:
                    if sl.slot not in taken and spare:
                        taken[sl.slot] = spare.pop(0)

                ready: list[tuple[Slot, object, Converted, ChunkRow, bool]] = []
                for sl in batch:
                    gq = taken.get(sl.slot)
                    if gq is None:
                        dropped += 1
                        yield {"type": "warning", "message": f"Question {sl.slot} wasn't written by the model.", "batch": bi, "kind": "dropped"}
                        continue
                    conv, why = to_draft(gq, p.folder_id)
                    if conv is None:
                        dropped += 1
                        yield {"type": "warning", "message": f"Question {sl.slot} was dropped: {why}.", "batch": bi, "kind": "dropped"}
                        continue
                    stem_n = norm(conv.draft["stem"])
                    if any(fuzz.ratio(stem_n, norm(x)) >= s.duplicate_ratio for x in run_stems):
                        dropped += 1
                        yield {"type": "warning", "message": f"Question {sl.slot} was dropped: it repeats another question.", "batch": bi, "kind": "dropped"}
                        continue
                    dup_bank = any(fuzz.ratio(stem_n, norm(x)) >= s.duplicate_ratio for x in p.existing)
                    chunk = labels.get(gq.passage.strip().upper().strip("[]")) or sl.chunk
                    run_stems.append(conv.draft["stem"])
                    ready.append((sl, gq, conv, chunk, dup_bank))
                if not ready:
                    continue

                # Answerability check: one call for the whole batch.
                checks: dict[int, CheckResult] = {}
                items = [
                    {
                        "slot": sl.slot,
                        "passage_text": chunk.content,
                        "stem": conv.draft["stem"],
                        "options": conv.options,
                        "expected": conv.expected,
                        "multi": conv.multi,
                    }
                    for sl, gq, conv, chunk, _ in ready
                ]
                try:
                    res = await self.llm.complete(
                        system=CHECK_SYSTEM,
                        build_user=lambda with_schema, _items=items: check_user(_items, CHECK_BATCH_SCHEMA if with_schema else None),
                        schema_name="check_batch", schema=CHECK_BATCH_SCHEMA, out=CheckBatch,
                        reasoning=s.llm_reasoning_check, usage=usage,
                    )
                    checks = {r.slot: r for r in res.results}
                except BudgetExhausted as e:
                    stop_reason = e.message
                except LLMError as e:
                    errors.append(e.message)
                    yield {"type": "warning", "message": f"Batch {bi}: the answers couldn't be double-checked ({e.message}). They are flagged for review.", "batch": bi, "kind": "check"}

                sims = await asyncio.to_thread(self.embedder.embed, [c.answer_text for _, _, c, _, _ in ready], QUERY)
                for (sl, gq, conv, chunk, dup_bank), sv in zip(ready, sims):
                    sim = float(np.dot(sv, chunk.vector)) if chunk.vector is not None else 0.0
                    g = grade(conv, gq.quote, chunk.content, checks.get(sl.slot), sim, s.quote_min_ratio)
                    if dup_bank:
                        g.reasons.append("Very similar to a question you already have.")
                        g.ok = False
                    needs_review = not g.ok
                    meta = {
                        "source_quote": gq.quote.strip(),
                        "best_chunk_id": chunk.id,
                        "source_pages": chunk.pages,
                        "grounding": g.as_dict(),
                        "check": {"verdict": g.answerable, "reason": checks[sl.slot].reason if sl.slot in checks else None},
                        "model": self.llm.model,
                        "prompt_version": PROMPT_VERSION,
                        "requested": {"type": sl.type, "difficulty": sl.difficulty},
                    }
                    try:
                        qid = await self.store.save_question(
                            p.claims, conv.draft, run_id, chunk.material_id, [chunk.id], needs_review, meta
                        )
                    except DatabaseError as e:
                        dropped += 1
                        errors.append(str(e)[:200])
                        log.warning("save failed: %s", e)
                        yield {"type": "warning", "message": f"Question {sl.slot} couldn't be saved.", "batch": bi, "kind": "save"}
                        continue
                    saved += 1
                    flagged += int(needs_review)
                    yield {"type": "question", "question": self._event_question(qid, conv, gq, g, chunk, needs_review)}
                if stop_reason:
                    break

            if stop_reason:
                yield {"type": "warning", "message": stop_reason, "kind": "stopped"}
            if p.replace_id and saved:
                try:
                    await self.store.reject_question(p.claims, p.replace_id)
                except Exception:
                    log.warning("couldn't mark the replaced question rejected", exc_info=True)
            status = "succeeded" if saved == planned else ("partial" if saved else "failed")
            yield {
                "type": "done", "run_id": run_id, "status": status, "planned": planned, "saved": saved,
                "flagged": flagged, "dropped": max(0, planned - saved), "seconds": round(time.monotonic() - t0, 1),
            }
        finally:
            if status == "failed" and saved:
                status = "partial"
            result = {"saved": saved, "flagged": flagged, "dropped": max(0, planned - saved), "llm_requests": usage.requests, "stop": stop_reason}
            await asyncio.shield(
                self.store.finish_run(
                    run_id, status, sorted({sl.chunk.id for sl in p.slots}), usage.input_tokens, usage.output_tokens,
                    int((time.monotonic() - t0) * 1000), (stop_reason or "; ".join(errors))[:1000] or None, result,
                )
            )

    @staticmethod
    def _event_question(qid: str, conv: Converted, gq, g, chunk: ChunkRow, needs_review: bool) -> dict:
        d = conv.draft
        correct = set(conv.correct)
        return {
            "id": qid,
            "type": d["type"],
            "stem": d["stem"],
            "difficulty": d["difficulty"],
            "bloom": d.get("bloom"),
            "topic": d.get("topic"),
            "options": [{"content": o, "correct": i in correct} for i, o in enumerate(conv.options)],
            "accepted_answers": d["key"].get("accepted_answers"),
            "numeric_value": d["key"].get("numeric_value"),
            "explanation": d.get("explanation"),
            "needs_review": needs_review,
            "grounding": g.as_dict(),
            "source": {
                "chunk_id": chunk.id,
                "material_id": chunk.material_id,
                "material_title": chunk.material_title,
                "pages": chunk.pages,
                "section": chunk.section_heading,
                "quote": gq.quote.strip(),
            },
        }
