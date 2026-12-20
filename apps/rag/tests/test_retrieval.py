import numpy as np

from app.models import ChunkRow
from app.retrieval import batches, difficulty_list, mmr, plan, relevant, spread


def row(i, mat="m1", tokens=300, **kw):
    return ChunkRow(id=f"c{mat}{i}", material_id=mat, material_title=mat, chunk_index=i, content=f"text {i}",
                    page_from=i + 1, page_to=i + 1, section_heading=None, token_count=tokens, **kw)


def test_spread_is_even_and_proportional():
    chunks = [row(i, "big") for i in range(40)] + [row(i, "small") for i in range(10)]
    picked = spread(chunks, 10)
    assert len(picked) == 10
    big = [c.chunk_index for c in picked if c.material_id == "big"]
    assert len(big) == 8 and big == sorted(big) and big[0] < 5 and big[-1] > 35
    assert len([c for c in picked if c.material_id == "small"]) == 2


def test_spread_skips_tiny_chunks_and_caps():
    chunks = [row(0, tokens=20), row(1), row(2)]
    assert [c.chunk_index for c in spread(chunks, 5)] == [1, 2]


def test_relevant_keeps_keyword_hits_and_good_dense():
    cands = [row(0, similarity=0.9), row(1, similarity=0.2, keyword_rank=1), row(2, similarity=0.2)]
    assert [c.chunk_index for c in relevant(cands, 0.45)] == [0, 1]


def test_mmr_avoids_near_duplicates():
    a = np.array([1.0, 0, 0], np.float32)
    b = np.array([0.99, 0.14, 0], np.float32)
    b /= np.linalg.norm(b)
    c = np.array([0, 1.0, 0], np.float32)
    cands = [row(0, rrf_score=0.03, vector=a), row(1, rrf_score=0.029, vector=b), row(2, rrf_score=0.02, vector=c)]
    assert [x.chunk_index for x in mmr(cands, 2, 0.7)] == [0, 2]


def test_plan_types_difficulty_and_per_chunk_cap():
    chunks = [row(i) for i in range(3)]
    slots = plan(chunks, 10, ["mcq_single", "true_false"], {"easy": 0.5, "hard": 0.5}, 2)
    assert len(slots) == 6  # 3 chunks × 2
    per = {}
    for s in slots:
        per[s.chunk.id] = per.get(s.chunk.id, 0) + 1
    assert set(per.values()) == {2}
    assert [s.slot for s in slots] == list(range(1, 7))
    assert {s.type for s in slots} == {"mcq_single", "true_false"}
    assert sorted(s.difficulty for s in slots) == ["easy"] * 3 + ["hard"] * 3
    assert [len(b) for b in batches(slots, 5)] == [5, 1]


def test_difficulty_mix_counts():
    d = difficulty_list({"easy": 0.3, "medium": 0.5, "hard": 0.2}, 10)
    assert (d.count("easy"), d.count("medium"), d.count("hard")) == (3, 5, 2)
