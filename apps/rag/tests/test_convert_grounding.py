from app.generation.convert import to_draft
from app.generation.grounding import grade, letters_to_indexes, quote_ratio
from app.generation.schemas import CheckResult, GenOption, GenQuestion

PASSAGE = "The Banker’s algorithm avoids deadlock. It grants a request only if the system stays in a safe state afterwards."


def q(**kw):
    base = dict(slot=1, type="mcq_single", stem="Which algorithm avoids deadlock by checking safe states?", passage="P1",
                quote="It grants a request only if the system stays in a safe state afterwards.")
    base.update(kw)
    return GenQuestion(**base)


def opts(*pairs):
    return [GenOption(text=t, correct=c) for t, c in pairs]


def test_mcq_single_valid_and_invalid():
    conv, why = to_draft(q(options=opts(("Banker's algorithm", True), ("FIFO", False), ("Round robin", False), ("LRU", False))), "f1")
    assert why is None and conv.draft["key"] == {"correct": [0]} and conv.draft["folder_id"] == "f1"
    assert conv.options[0] == "Banker's algorithm"
    _, why = to_draft(q(options=opts(("A", True), ("B", True), ("C", False))), None)
    assert "exactly one" in why
    _, why = to_draft(q(options=opts(("A", True), ("B", False))), None)
    assert "3 distinct" in why
    _, why = to_draft(q(options=opts(("A", True), ("B", False), ("All of the above", False))), None)
    assert "above" in why


def test_mcq_multi_true_false_fill_numeric():
    conv, _ = to_draft(q(type="mcq_multi", options=opts(("A", True), ("B", True), ("C", False), ("D", False))), None)
    assert conv.draft["key"]["correct"] == [0, 1] and conv.multi
    _, why = to_draft(q(type="mcq_multi", options=opts(("A", True), ("B", True), ("C", True))), None)
    assert "every option" in why
    conv, _ = to_draft(q(type="true_false", stem="Deadlock avoidance needs safe states.", options=opts(("True", False), ("False", True))), None)
    assert conv.draft["options"] == [{"content": "True"}, {"content": "False"}] and conv.correct == [1]
    conv, _ = to_draft(q(type="fill_blank", stem="A request is granted only if the system stays in a _____ state.", accepted_answers=["safe", "Safe", "secure"]), None)
    assert conv.draft["key"]["accepted_answers"] == ["safe", "secure"] and conv.expected == "safe / secure"
    _, why = to_draft(q(type="fill_blank", stem="What state must the system stay in?", accepted_answers=["safe"]), None)
    assert "blank" in why
    conv, _ = to_draft(q(type="numeric", stem="How many conditions are needed for deadlock?", numeric_value=4, numeric_tolerance=None), None)
    assert conv.draft["key"] == {"numeric_value": 4.0, "numeric_tolerance": 0.0}
    _, why = to_draft(q(stem="Short"), None)
    assert "too short" in why


def test_quote_ratio_tolerates_typography():
    assert quote_ratio("It grants a request only if the system stays in a safe state afterwards.", PASSAGE) == 1.0
    assert quote_ratio("The Banker's algorithm avoids deadlock.", PASSAGE) == 1.0  # curly vs straight apostrophe
    assert quote_ratio("grants a request only if the system stays in a safe-state afterwards", PASSAGE) > 0.9
    assert quote_ratio("Paging divides memory into frames of equal size.", PASSAGE) < 0.85
    assert quote_ratio("short", PASSAGE) == 0.0


def test_grade_combinations():
    conv, _ = to_draft(q(options=opts(("Banker's algorithm", True), ("FIFO", False), ("Round robin", False), ("LRU", False))), None)
    good = grade(conv, q().quote, PASSAGE, CheckResult(slot=1, chosen=["A"], verdict="supported"), 0.7, 0.85)
    assert good.ok and good.reasons == [] and good.answerable == "supported"
    wrong = grade(conv, q().quote, PASSAGE, CheckResult(slot=1, chosen=["B"], verdict="supported"), 0.7, 0.85)
    assert not wrong.ok and "FIFO" in wrong.reasons[0]
    amb = grade(conv, q().quote, PASSAGE, CheckResult(slot=1, chosen=["A", "B"], verdict="ambiguous"), 0.7, 0.85)
    assert not amb.ok and "More than one" in amb.reasons[0]
    unchecked = grade(conv, q().quote, PASSAGE, None, 0.7, 0.85)
    assert not unchecked.ok and "double-checked" in unchecked.reasons[0]
    bad_quote = grade(conv, "Made up sentence that is nowhere.", PASSAGE, CheckResult(slot=1, chosen=["A"], verdict="supported"), 0.7, 0.85)
    assert not bad_quote.ok and "quote" in bad_quote.reasons[0]
    fill, _ = to_draft(q(type="fill_blank", stem="Granted only if the system stays _____.", accepted_answers=["safe"]), None)
    assert grade(fill, q().quote, PASSAGE, CheckResult(slot=1, verdict="supported"), 0.6, 0.85).ok
    assert not grade(fill, q().quote, PASSAGE, CheckResult(slot=1, verdict="not_supported"), 0.6, 0.85).ok


def test_letters_and_verdict_normalisation():
    assert letters_to_indexes(["a", "C)", "Z", "B."], 3) == {0, 1, 2}
    assert CheckResult(slot=1, verdict="Not Supported").verdict == "not_supported"
    assert CheckResult(slot=1, verdict="weird").verdict == "not_supported"
    assert GenQuestion(slot=1, type="MCQ_Single", stem="x", difficulty="Hard", bloom="Analyse").bloom == "analyze"
