"""Choosing the passages questions are written from.

  material mode  spread the questions across the whole material: chunks are
                 picked at even intervals, in proportion to each material's
                 size. Coverage, not similarity, is what matters here.
  topic mode     hybrid search (pgvector cosine + Postgres full-text, fused
                 with Reciprocal Rank Fusion in match_chunks_hybrid), weak
                 dense-only matches dropped, then MMR so the chosen passages
                 aren't near-duplicates of each other.
  syllabus mode  topic mode per syllabus line, questions split evenly, a
                 passage used for one line isn't reused for another.
Then the planner assigns question slots (type, difficulty) to the passages,
at most gen_max_per_chunk per passage, and groups them into batches.
"""

from __future__ import annotations

import math
import random
from dataclasses import dataclass

import numpy as np

from .models import ChunkRow


def _largest_remainder(weights: list[float], total: int) -> list[int]:
    if not weights or total <= 0:
        return [0] * len(weights)
    s = sum(weights) or 1.0
    raw = [w / s * total for w in weights]
    out = [math.floor(r) for r in raw]
    for i in sorted(range(len(raw)), key=lambda i: raw[i] - out[i], reverse=True)[: total - sum(out)]:
        out[i] += 1
    return out


def spread(chunks: list[ChunkRow], n: int, min_tokens: int = 60) -> list[ChunkRow]:
    """Pick n chunks evenly across materials (proportional to their size)."""
    by_mat: dict[str, list[ChunkRow]] = {}
    for c in chunks:
        by_mat.setdefault(c.material_id, []).append(c)
    groups = []
    for cs in by_mat.values():
        cs = sorted(cs, key=lambda c: c.chunk_index)
        good = [c for c in cs if (c.token_count or 0) >= min_tokens] or cs
        groups.append(good)
    n = min(n, sum(len(g) for g in groups))
    alloc = _largest_remainder([sum((c.token_count or 1) for c in g) for g in groups], n)
    # Give every material at least one when there are enough slots.
    for i, g in enumerate(groups):
        if alloc[i] == 0 and n >= len(groups) and g:
            j = max(range(len(alloc)), key=lambda k: alloc[k])
            if alloc[j] > 1:
                alloc[j] -= 1
                alloc[i] = 1
    picked: list[ChunkRow] = []
    for g, k in zip(groups, alloc):
        k = min(k, len(g))
        if k <= 0:
            continue
        idx = sorted({min(len(g) - 1, int((i + 0.5) * len(g) / k)) for i in range(k)})
        picked.extend(g[i] for i in idx)
    return picked


def relevant(cands: list[ChunkRow], min_similarity: float) -> list[ChunkRow]:
    """Keep keyword hits and dense matches that are similar enough."""
    return [c for c in cands if c.keyword_rank is not None or (c.similarity or 0.0) >= min_similarity]


def mmr(cands: list[ChunkRow], k: int, lam: float) -> list[ChunkRow]:
    """Maximal Marginal Relevance: relevant, but not near-duplicates of each other."""
    if len(cands) <= k:
        return list(cands)
    rel = np.array([c.rrf_score or 0.0 for c in cands], dtype=np.float32)
    if rel.max() > 0:
        rel = rel / rel.max()
    vecs = [c.vector for c in cands]
    chosen: list[int] = []
    rest = list(range(len(cands)))
    while rest and len(chosen) < k:
        def score(i: int) -> float:
            if not chosen or vecs[i] is None:
                return float(rel[i])
            red = max(float(np.dot(vecs[i], vecs[j])) for j in chosen if vecs[j] is not None) if any(vecs[j] is not None for j in chosen) else 0.0
            return lam * float(rel[i]) - (1 - lam) * red

        best = max(rest, key=score)
        chosen.append(best)
        rest.remove(best)
    return [cands[i] for i in chosen]


# --------------------------------------------------------------------- planning


@dataclass
class Slot:
    slot: int
    chunk: ChunkRow
    type: str
    difficulty: str


def difficulty_list(mix: dict[str, float], n: int, seed: int = 7) -> list[str]:
    names = [d for d in ("easy", "medium", "hard") if mix.get(d, 0) > 0] or ["medium"]
    counts = _largest_remainder([mix.get(d, 0) for d in names], n)
    out = [d for d, c in zip(names, counts) for _ in range(c)]
    random.Random(seed).shuffle(out)
    return out


def plan(chunks: list[ChunkRow], count: int, types: list[str], mix: dict[str, float], max_per_chunk: int) -> list[Slot]:
    """Assign up to `count` question slots to chunks, round-robin, ≤ max_per_chunk each."""
    if not chunks:
        return []
    count = min(count, len(chunks) * max_per_chunk)
    per_chunk = [0] * len(chunks)
    order: list[int] = []
    while len(order) < count:
        for i in range(len(chunks)):
            if len(order) >= count:
                break
            if per_chunk[i] < max_per_chunk:
                per_chunk[i] += 1
                order.append(i)
    order.sort()  # keep a chunk's slots together (same batch, same passage)
    diffs = difficulty_list(mix, count)
    slots = []
    for n, ci in enumerate(order):
        slots.append(Slot(slot=n + 1, chunk=chunks[ci], type=types[n % len(types)], difficulty=diffs[n]))
    return slots


def batches(slots: list[Slot], size: int) -> list[list[Slot]]:
    out: list[list[Slot]] = []
    cur: list[Slot] = []
    for s in slots:
        if len(cur) >= size:
            out.append(cur)
            cur = []
        cur.append(s)
    if cur:
        out.append(cur)
    return out
