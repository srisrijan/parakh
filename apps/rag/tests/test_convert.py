from app.generation.convert import to_draft
from app.generation.schemas import GeneratedOption, GeneratedQuestion


def q(**kw) -> GeneratedQuestion:
    base = dict(
        type="mcq_single",
        stem="Which algorithm avoids deadlock by checking for safe states?",
        options=[],
        accepted_answers=[],
        numeric_value=None,
        numeric_tolerance=None,
        difficulty="medium",
        bloom="remember",
        topic="Deadlock avoidance",
        tags=["Deadlock", "deadlock", "bankers"],
        explanation="It simulates allocation before granting.",
        source_ids=["C1"],
        source_quote="The Banker's algorithm is a deadlock avoidance algorithm.",
    )
    base.update(kw)
    return GeneratedQuestion(**base)


def opts(*pairs):
    return [GeneratedOption(text=t, correct=c) for t, c in pairs]


def test_mcq_single_matches_save_question_shape():
    conv, err = to_draft(q(options=opts(("Banker's algorithm", True), ("FCFS", False), ("Round robin", False), ("SJF", False))), "f1")
    assert err is None
    d = conv.draft
    assert d["options"] == [{"content": "Banker's algorithm"}, {"content": "FCFS"}, {"content": "Round robin"}, {"content": "SJF"}]
    assert d["key"] == {"correct": [0]}  # 0-based option indexes, like the editor
    assert d["folder_id"] == "f1"
    assert d["tags"] == ["deadlock", "bankers"]  # lowercased, deduped
    # Grounding embeds question + answer, never the bare option.
    assert conv.answer_text.startswith("Which algorithm avoids deadlock")
    assert conv.answer_text.endswith("Banker's algorithm")


def test_mcq_single_needs_exactly_one_correct():
    _, err = to_draft(q(options=opts(("A", True), ("B", True), ("C", False))), None)
    assert "exactly one" in err


def test_mcq_duplicate_options_collapse_then_fail_if_too_few():
    _, err = to_draft(q(options=opts(("A", True), ("a", False), ("B", False))), None)
    assert "at least 3" in err


def test_mcq_multi():
    conv, err = to_draft(q(type="mcq_multi", options=opts(("A", True), ("B", True), ("C", False), ("D", False))), None)
    assert err is None and conv.draft["key"] == {"correct": [0, 1]}
    _, err = to_draft(q(type="mcq_multi", options=opts(("A", True), ("B", True), ("C", True))), None)
    assert "every option" in err


def test_true_false_is_normalized():
    conv, err = to_draft(q(type="true_false", stem="The Banker's algorithm detects deadlocks after they happen.",
                           options=opts(("true", False), ("false", True))), None)
    assert err is None
    assert conv.draft["options"] == [{"content": "True"}, {"content": "False"}]
    assert conv.draft["key"] == {"correct": [1]}


def test_fill_blank_requires_blank_and_answers():
    conv, err = to_draft(q(type="fill_blank", stem="The Banker's algorithm is used for deadlock _____.", accepted_answers=["avoidance", "Avoidance"]), None)
    assert err is None
    assert conv.draft["key"] == {"accepted_answers": ["avoidance"], "case_sensitive": False, "trim_whitespace": True}
    assert conv.answer_text == "The Banker's algorithm is used for deadlock avoidance."
    _, err = to_draft(q(type="fill_blank", stem="No blank in this stem at all.", accepted_answers=["x"]), None)
    assert "blank" in err


def test_numeric():
    conv, err = to_draft(q(type="numeric", stem="How many conditions are needed for deadlock?", numeric_value=4, numeric_tolerance=None), None)
    assert err is None and conv.draft["key"] == {"numeric_value": 4, "numeric_tolerance": 0.0}
    _, err = to_draft(q(type="numeric", stem="How many conditions are needed?", numeric_value=None), None)
    assert "numeric_value" in err


def test_short_answer_needs_answers():
    _, err = to_draft(q(type="short_answer", accepted_answers=[]), None)
    assert "accepted answers" in err
