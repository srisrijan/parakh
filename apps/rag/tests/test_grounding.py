"""Acceptance (build-plan §3 checklist): grounding validation flags a
deliberately hallucinated answer. Uses the real local embedding model."""

from app.generation.grounding import check, quote_ratio

PASSAGE = (
    "Deadlocks › Banker's Algorithm\n\nThe Banker's algorithm is a deadlock avoidance algorithm. "
    "Before granting a request, the system checks whether the resulting state is safe, meaning every "
    "process can still run to completion with the resources available. If the state would be unsafe, "
    "the process must wait."
)


def test_quote_ratio_tolerates_formatting_not_paraphrase():
    assert quote_ratio("the banker’s algorithm is a DEADLOCK avoidance   algorithm", [PASSAGE]) == 1.0
    assert quote_ratio("Banker's method prevents deadlocks by denying unsafe requests", [PASSAGE]) < 0.3
    assert quote_ratio("", [PASSAGE]) == 0.0


def _run(embedder, answer: str, quote: str, labels=("C1",), unknown=()):
    vec = embedder.embed_query(answer)
    doc = embedder.embed_documents([PASSAGE])[0]
    return check(
        answer_vec=vec,
        cited={label: (PASSAGE, doc) for label in labels},
        quote=quote,
        unknown_labels=list(unknown),
        min_similarity=0.65,
        min_quote_ratio=0.8,
    )


def test_grounded_question_passes(embedder):
    g = _run(
        embedder,
        "Before granting a resource request, what does the Banker's algorithm check? whether the resulting state is safe",
        "Before granting a request, the system checks whether the resulting state is safe",
    )
    assert g.ok, g.reasons
    assert g.similarity > 0.7 and g.quote_ratio == 1.0


def test_hallucinated_answer_is_flagged(embedder):
    g = _run(
        embedder,
        "Which CPU scheduling algorithm runs the process with the shortest next burst first? Shortest Job First",
        "SJF always picks the process with the shortest burst time.",
    )
    assert not g.ok
    assert any("quote" in r for r in g.reasons)
    assert any("weakly related" in r for r in g.reasons)


def test_real_quote_stapled_to_unrelated_answer_is_flagged(embedder):
    g = _run(
        embedder,
        "What is the average-case time complexity of quicksort? O(n log n)",
        "The Banker's algorithm is a deadlock avoidance algorithm.",
    )
    assert g.quote_ratio == 1.0
    assert not g.ok and any("weakly related" in r for r in g.reasons)


def test_unknown_citation_is_flagged(embedder):
    g = _run(
        embedder,
        "What kind of algorithm is the Banker's algorithm? deadlock avoidance",
        "The Banker's algorithm is a deadlock avoidance algorithm.",
        unknown=("C9",),
    )
    assert not g.ok and "C9" in g.reasons[0]
