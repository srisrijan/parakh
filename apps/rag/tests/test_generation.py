import httpx
import openai
import pytest
from fastapi import HTTPException

from app.generation.llm import LLMClient
from app.generation.schemas import GenerateRequest
from app.generation.service import Generator

from .fakes import OTHER, TEACHER, FakeEmbedder, FakeLLM, FakeStore, claims

OS = [
    "Round robin scheduling gives every process a fixed time quantum. When the quantum expires the process goes back to the ready queue.",
    "The Banker's algorithm avoids deadlock. It grants a request only if the system remains in a safe state after allocation.",
    "Deadlock detection builds a wait-for graph. A cycle in the wait-for graph means that the processes in the cycle are deadlocked.",
    "Paging divides physical memory into fixed-size frames. Logical memory is divided into pages of the same size as frames.",
    "Thrashing happens when processes spend more time paging than executing. Increasing multiprogramming makes thrashing worse.",
    "A semaphore is an integer variable accessed through wait and signal. Binary semaphores behave like mutual exclusion locks.",
]
BIO = [
    "Photosynthesis converts sunlight into chemical energy. Chlorophyll inside chloroplasts absorbs the sunlight needed for photosynthesis.",
    "During photosynthesis carbon dioxide and water become glucose and oxygen. Plants release the oxygen through stomata.",
]


async def never():
    return False


async def run(gen, req, cl=None):
    cl = cl or claims()
    prep = await gen.prepare(req, cl)
    return [e async for e in gen.stream(prep, cl["sub"], never)]


@pytest.fixture
def env(settings):
    emb = FakeEmbedder()
    store = FakeStore(emb)
    os_id = store.add_material(TEACHER, "OS_Unit2.pdf", OS, heading="Unit 2")
    bio_id = store.add_material(TEACHER, "Biology.pdf", BIO)

    def make(**knobs):
        llm = FakeLLM(**knobs)
        return Generator(settings, store, emb, LLMClient(settings, store, client=llm)), llm

    return store, os_id, bio_id, make


async def test_material_mode_end_to_end(env):
    store, os_id, _, make = env
    gen, llm = make()
    events = await run(gen, GenerateRequest(mode="material", material_ids=[os_id], count=6, types=["mcq_single", "true_false", "fill_blank"]))
    kinds = [e["type"] for e in events]
    assert kinds[0] == "run" and kinds[-1] == "done" and kinds.count("question") == 6
    done = events[-1]
    assert done["status"] == "succeeded" and done["saved"] == 6 and done["flagged"] == 0
    qs = [e["question"] for e in events if e["type"] == "question"]
    assert {q["type"] for q in qs} == {"mcq_single", "true_false", "fill_blank"}
    assert all(q["grounding"]["ok"] and q["grounding"]["quote_ratio"] == 1.0 for q in qs)
    assert all(q["source"]["material_title"] == "OS_Unit2.pdf" and q["source"]["pages"] for q in qs)
    assert len({q["source"]["chunk_id"] for q in qs}) == 6  # one passage per question: coverage
    saved = list(store.questions.values())
    assert all(not s["needs_review"] and s["meta"]["source_quote"] for s in saved)
    # 2 batches × (generate + check)
    assert store.llm_used == 4 and len(llm.calls) == 4
    run_row = next(iter(store.runs.values()))
    assert run_row["status"] == "succeeded" and run_row["tokens"] == (400, 200) and len(run_row["chunks"]) == 6
    # strict structured output, routed only to providers that support it
    assert llm.calls[0]["response_format"]["type"] == "json_schema"
    assert llm.calls[0]["extra_body"]["provider"] == {"require_parameters": True}
    assert llm.calls[1]["extra_body"]["reasoning"]["effort"] == "low"


async def test_wrong_answer_key_and_bad_quote_are_flagged(env):
    store, os_id, _, make = env
    gen, _ = make(wrong_key=True)
    events = await run(gen, GenerateRequest(mode="material", material_ids=[os_id], count=3, types=["mcq_single"]))
    qs = [e["question"] for e in events if e["type"] == "question"]
    assert len(qs) == 3 and all(q["needs_review"] for q in qs)
    assert all("answer came out as" in q["grounding"]["reasons"][0] for q in qs)
    gen, _ = make(bad_quote=True)
    events = await run(gen, GenerateRequest(mode="material", material_ids=[os_id], count=2, types=["true_false"]))
    qs = [e["question"] for e in events if e["type"] == "question"]
    assert all(q["needs_review"] and "quote" in q["grounding"]["reasons"][0] for q in qs)
    assert events[-1]["flagged"] == 2


async def test_budget_checked_before_and_during_a_run(env, settings):
    store, os_id, _, make = env
    gen, _ = make()
    store.llm_used = settings.llm_daily_request_limit - 3  # 3 left, 10 questions need 4
    with pytest.raises(HTTPException) as e:
        await gen.prepare(GenerateRequest(mode="material", material_ids=[os_id], count=10), claims())
    assert e.value.status_code == 429 and "Ask for 5 questions or fewer" in e.value.detail
    store.llm_used = settings.llm_daily_request_limit
    with pytest.raises(HTTPException) as e:
        await gen.prepare(GenerateRequest(mode="material", material_ids=[os_id], count=1), claims())
    assert "used up" in e.value.detail
    # budget runs out mid-run (another run used it): stop cleanly, keep what was saved
    store.llm_used = 0
    prep = await gen.prepare(GenerateRequest(mode="material", material_ids=[os_id], count=10), claims())
    store.llm_used = settings.llm_daily_request_limit - 2
    events = [e async for e in gen.stream(prep, TEACHER, never)]
    assert events[-1]["status"] == "partial" and events[-1]["saved"] == 5
    assert any(e["type"] == "warning" and "used up" in e["message"] for e in events)


async def test_invalid_json_retried_once(env):
    store, os_id, _, make = env
    gen, llm = make(invalid_first=True)
    events = await run(gen, GenerateRequest(mode="material", material_ids=[os_id], count=2, types=["true_false"]))
    assert events[-1]["saved"] == 2 and store.llm_used == 3
    assert llm.calls[1]["messages"][-1]["role"] == "user" and "not valid" in llm.calls[1]["messages"][-1]["content"]


async def test_auth_material_and_teacher_checks(env):
    store, os_id, _, make = env
    gen, _ = make()
    with pytest.raises(HTTPException) as e:  # someone else's material: invisible (RLS)
        await gen.prepare(GenerateRequest(mode="material", material_ids=[os_id], count=2), claims(OTHER))
    assert e.value.status_code == 404
    store.teachers.discard(OTHER)
    with pytest.raises(HTTPException) as e:
        await gen.prepare(GenerateRequest(mode="material", material_ids=[os_id], count=2), claims(OTHER))
    assert e.value.status_code == 403
    pending = store.add_material(TEACHER, "Pending.pdf", OS[:1], status="embedding")
    with pytest.raises(HTTPException) as e:
        await gen.prepare(GenerateRequest(mode="material", material_ids=[pending], count=2), claims())
    assert e.value.status_code == 409 and "isn't processed yet" in e.value.detail


async def test_topic_and_syllabus_modes(env):
    store, os_id, bio_id, make = env
    gen, _ = make()
    events = await run(gen, GenerateRequest(mode="topic", topic="photosynthesis chlorophyll", count=4, types=["true_false"]))
    qs = [e["question"] for e in events if e["type"] == "question"]
    assert qs and all(q["source"]["material_id"] == bio_id for q in qs)
    with pytest.raises(HTTPException) as e:
        await gen.prepare(GenerateRequest(mode="topic", topic="medieval sonnets rhyme", count=3), claims())
    assert e.value.status_code == 404
    events = await run(gen, GenerateRequest(mode="syllabus", topics=["deadlock avoidance", "paging frames", "medieval poetry"], count=4, types=["true_false"]))
    warnings = [e["message"] for e in events if e["type"] == "warning"]
    assert any("medieval poetry" in w for w in warnings)
    ids = [e["question"]["source"]["chunk_id"] for e in events if e["type"] == "question"]
    assert len(ids) >= 2


async def test_regenerate_one_question(env):
    store, os_id, _, make = env
    gen, _ = make()
    first = await run(gen, GenerateRequest(mode="material", material_ids=[os_id], count=1, types=["true_false"]))
    old = first[1]["question"]["id"]
    events = await run(gen, GenerateRequest(replace_question_id=old))
    new = [e["question"] for e in events if e["type"] == "question"]
    assert len(new) == 1 and new[0]["id"] != old and new[0]["type"] == "true_false"
    assert store.questions[old]["status"] == "rejected"


async def test_duplicate_of_bank_question_is_flagged(env):
    store, os_id, _, make = env
    gen, _ = make()
    first = await run(gen, GenerateRequest(mode="material", material_ids=[os_id], count=1, types=["true_false"]))
    stem = first[1]["question"]["stem"]
    events = await run(gen, GenerateRequest(mode="material", material_ids=[os_id], count=1, types=["true_false"]))
    q = events[1]["question"]
    assert q["stem"] == stem and q["needs_review"] and "Very similar" in q["grounding"]["reasons"][-1]


def _err(cls, status, message):
    req = httpx.Request("POST", "https://openrouter.ai/api/v1/chat/completions")
    return cls(message, response=httpx.Response(status, request=req, json={"error": {"message": message}}), body={"message": message})


async def test_fatal_llm_error_stops_the_run(env):
    store, os_id, _, make = env
    gen, _ = make(fail_with=_err(openai.AuthenticationError, 401, "No auth"))
    events = await run(gen, GenerateRequest(mode="material", material_ids=[os_id], count=6))
    assert events[-1]["status"] == "failed" and events[-1]["saved"] == 0
    assert any("API key" in e.get("message", "") for e in events if e["type"] == "warning")
    assert store.llm_used == 1  # stopped after the first refusal


async def test_json_schema_refused_falls_back_to_json_object(env, settings):
    store, os_id, _, make = env
    llm = FakeLLM()
    real = llm.create
    state = {"n": 0}

    async def create(**kw):
        state["n"] += 1
        if kw["response_format"]["type"] == "json_schema":
            llm.calls.append(kw)
            raise _err(openai.BadRequestError, 400, "response_format json_schema is not supported by this provider")
        return await real(**kw)

    llm.chat.completions.create = create
    gen = Generator(settings, store, FakeEmbedder(), LLMClient(settings, store, client=llm))
    events = await run(gen, GenerateRequest(mode="material", material_ids=[os_id], count=2, types=["true_false"]))
    assert events[-1]["saved"] == 2
    assert llm.calls[-1]["response_format"] == {"type": "json_object"}
    assert "JSON Schema" in llm.calls[-1]["messages"][1]["content"]


async def test_client_disconnect_stops_between_batches(env):
    store, os_id, _, make = env
    gen, llm = make()
    prep = await gen.prepare(GenerateRequest(mode="material", material_ids=[os_id], count=10), claims())
    state = {"n": 0}

    async def gone():
        state["n"] += 1
        return state["n"] > 1

    events = [e async for e in gen.stream(prep, TEACHER, gone)]
    assert events[-1]["saved"] == 5 and len(llm.calls) == 2
    assert next(iter(store.runs.values()))["status"] == "partial"


def test_request_validation():
    with pytest.raises(ValueError, match="material"):
        GenerateRequest(mode="material", count=3)
    with pytest.raises(ValueError):
        GenerateRequest(mode="material", material_ids=[], count=31)
    with pytest.raises(ValueError, match="per syllabus topic"):
        GenerateRequest(mode="syllabus", topics=["a", "b", "c"], count=2)
    r = GenerateRequest(mode="topic", topic="x", difficulty={"easy": 2, "hard": 2, "medium": 0})
    assert r.difficulty == {"easy": 0.5, "hard": 0.5}
