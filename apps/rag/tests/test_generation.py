"""Generation end to end (plan → retrieve → fake LLM → validate → ground →
save → events) against a fake Supabase and the real embedding model."""

import pytest
from fastapi import HTTPException

from app.auth import AuthedUser
from app.generation.providers import ProviderError
from app.generation.schemas import GenerateRequest
from app.generation.service import GenerationService, allocate_difficulty, plan_slots, round_robin

from .fakes import FakeSupa, chunk_rows

M1 = "11111111-1111-4111-8111-111111111111"
USER = AuthedUser(id="t1", email="t@x", token="teacher-jwt")

TEXTS = [
    "The Banker's algorithm is a deadlock avoidance algorithm. Before granting a request, the system checks "
    "whether the resulting state is safe. A safe state is one in which every process can still finish.",
    "Paging divides physical memory into fixed-size frames and logical memory into pages of the same size. "
    "A page table maps each page number to a frame number. Paging eliminates external fragmentation.",
    "Deadlock requires four conditions to hold at once: mutual exclusion, hold and wait, no preemption, and "
    "circular wait. Breaking any one of the four conditions prevents deadlock.",
    "Segmentation divides a program into variable-size logical segments such as code, data and stack. "
    "Each segment has a base address and a limit stored in the segment table.",
]


def supa() -> FakeSupa:
    return FakeSupa(materials=[{"id": M1, "title": "OS Unit 2", "status": "ready"}], chunks=chunk_rows(M1, TEXTS))


async def collect(svc, req):
    prep = await svc.prepare(req, USER)
    return prep, [ev async for ev in svc.stream(prep, USER)]


def test_difficulty_mix_and_type_rotation():
    assert allocate_difficulty(10, {"easy": 0.3, "medium": 0.5, "hard": 0.2}).count("medium") == 5
    assert allocate_difficulty(4, {"hard": 1}) == ["hard"] * 4
    slots = plan_slots(6, ["mcq_single", "true_false"], None)
    assert [s.type for s in slots] == ["mcq_single", "true_false"] * 3


def test_round_robin_reuses_best_hits_when_short():
    buckets = round_robin(["a", "b"], 3)
    assert buckets == [["a"], ["b"], ["a", "b"]]


async def test_material_mode_streams_saved_questions(settings, embedder):
    fake = supa()
    svc = GenerationService(settings, fake, embedder)
    req = GenerateRequest(mode="material", material_ids=[M1], count=7, types=["mcq_single", "true_false", "fill_blank"])
    prep, events = await collect(svc, req)

    assert len(prep.tasks) == 2  # 7 questions in batches of 5
    kinds = [e["type"] for e in events]
    assert kinds[0] == "run" and kinds[-1] == "done"
    questions = [e["question"] for e in events if e["type"] == "question"]
    assert len(questions) == 7
    assert events[-1]["status"] == "succeeded" and events[-1]["saved"] == 7

    # Every draft went through save_generated_question with the teacher's token.
    assert len(fake.saved) == 7
    first = fake.saved[0]
    assert first["p_run_id"] == "run-1" and first["p_material_id"] == M1
    assert first["p_draft"]["type"] in ("mcq_single", "true_false", "fill_blank")
    assert "key" in first["p_draft"] and first["p_chunk_ids"]
    assert first["p_ai_meta"]["prompt_version"].startswith("qgen-")
    # Extractive fake questions quote the passage verbatim → grounded.
    assert sum(q["needs_review"] for q in questions) == 0, [q["grounding"] for q in questions]
    assert all(q["source"]["pages"] for q in questions)

    # Run row created and finalized with the secret key.
    run = fake.inserted["generation_runs"][0]
    assert run["requested_by"] == "t1" and run["status"] == "running" and run["prompt_version"]
    table, filters, values, token = fake.updates[-1]
    assert table == "generation_runs" and token is None and values["status"] == "succeeded"
    assert values["params"]["result"]["saved"] == 7


async def test_topic_mode_uses_hybrid_search(settings, embedder):
    fake = supa()
    svc = GenerationService(settings, fake, embedder)
    prep, events = await collect(svc, GenerateRequest(mode="topic", topic="Banker's algorithm", count=3, types=["true_false"]))
    assert ("rpc", "match_chunks_hybrid", "teacher-jwt") in fake.calls  # retrieval runs as the teacher
    assert events[-1]["saved"] == 3


async def test_not_a_teacher(settings, embedder):
    fake = supa()
    fake.teacher = False
    with pytest.raises(HTTPException) as e:
        await GenerationService(settings, fake, embedder).prepare(GenerateRequest(material_ids=[M1], count=2), USER)
    assert e.value.status_code == 403


async def test_material_not_ready(settings, embedder):
    fake = supa()
    fake.materials[0]["status"] = "embedding"
    with pytest.raises(HTTPException) as e:
        await GenerationService(settings, fake, embedder).prepare(GenerateRequest(material_ids=[M1], count=2), USER)
    assert e.value.status_code == 409 and "still being processed" in e.value.detail


async def test_provider_not_configured(settings, embedder):
    s = settings.model_copy(update={"llm_provider": "none"})
    with pytest.raises(ProviderError) as e:
        await GenerationService(s, supa(), embedder).prepare(GenerateRequest(material_ids=[M1], count=2), USER)
    assert e.value.kind == "config" and "LLM_PROVIDER" in e.value.user_message


async def test_invalid_output_is_retried_then_reported(settings, embedder, monkeypatch):
    from app.generation.providers.base import InvalidOutput
    from app.generation.providers.fake import FakeProvider

    calls = {"n": 0}
    real = FakeProvider.generate

    async def flaky(self, system, prompt, task):
        calls["n"] += 1
        if calls["n"] == 1:
            assert "could not be used" not in prompt
            raise InvalidOutput("questions.0.options: field required")
        assert "could not be used" in prompt  # the retry tells the model what went wrong
        return await real(self, system, prompt, task)

    monkeypatch.setattr(FakeProvider, "generate", flaky)
    fake = supa()
    _, events = await collect(GenerationService(settings, fake, embedder), GenerateRequest(material_ids=[M1], count=2, types=["true_false"]))
    assert calls["n"] == 2 and events[-1]["saved"] == 2


def test_request_validation():
    with pytest.raises(ValueError, match="Choose at least one material"):
        GenerateRequest(mode="material", count=3)
    with pytest.raises(ValueError, match="Enter a topic"):
        GenerateRequest(mode="topic", count=3)
    with pytest.raises(ValueError):
        GenerateRequest(material_ids=[M1], count=31)
    r = GenerateRequest(material_ids=[M1], types=["mcq_single", "mcq_single", "true_false"])
    assert r.types == ["mcq_single", "true_false"]
