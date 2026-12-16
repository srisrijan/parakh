from app.ingest.chunk import BREADCRUMB_SEP, chunk_blocks, estimate_tokens, split_long
from app.ingest.extract import Block


def para(n_tokens: int, word: str = "word", page: int | None = 1) -> Block:
    # ~4 chars per token; "word " = 5 chars, sentences of 10 words.
    words = max(1, int(n_tokens * 4 / 5))
    sents = [" ".join([word] * 10) + "." for _ in range(max(1, words // 10))]
    return Block(" ".join(s.capitalize() for s in sents), page)


def test_small_sections_merge_forward_and_keep_breadcrumb():
    blocks = [
        Block("Unit 2", 1, "heading", 1),
        Block("Deadlocks", 1, "heading", 2),
        para(60),
        Block("Banker's Algorithm", 2, "heading", 2),
        para(60, page=2),
    ]
    chunks = chunk_blocks(blocks, target=800, min_tokens=250)
    assert len(chunks) == 1  # both tiny sections in one chunk, not two fragments
    c = chunks[0]
    assert c.section_heading == f"Unit 2{BREADCRUMB_SEP}Deadlocks"
    assert c.headings == ["Unit 2", "Deadlocks", "Banker's Algorithm"]
    assert (c.page_from, c.page_to) == (1, 2)


def test_breaks_at_heading_once_chunk_is_big_enough_without_overlap():
    blocks = [
        Block("Paging", 1, "heading", 1),
        para(400),
        Block("Segmentation", 3, "heading", 1),
        para(400, word="segment", page=3),
    ]
    chunks = chunk_blocks(blocks, target=800, min_tokens=250)
    assert len(chunks) == 2
    assert chunks[1].section_heading == "Segmentation"
    assert chunks[1].overlap_tokens == 0  # no overlap across a topic change
    assert "word" not in chunks[1].content
    assert chunks[1].page_from == 3


def test_size_split_carries_overlap_within_a_section():
    blocks = [Block("Scheduling", 1, "heading", 1)] + [para(300, page=p) for p in range(1, 7)]
    chunks = chunk_blocks(blocks, target=800, min_tokens=250, overlap_ratio=0.15)
    assert len(chunks) >= 2
    for c in chunks:
        assert c.token_count <= 1000
        assert c.section_heading == "Scheduling"
    assert all(c.overlap_tokens > 0 for c in chunks[1:])
    assert all(c.overlap_tokens <= 120 for c in chunks[1:])


def test_long_paragraph_split_at_sentences():
    text = " ".join(f"Sentence number {i} explains one idea clearly." for i in range(400))
    pieces = split_long(text, 200)
    assert all(estimate_tokens(p) <= 200 for p in pieces)
    assert all(p.endswith(".") for p in pieces)
    assert " ".join(pieces) == text


def test_tiny_tail_folds_into_previous_chunk():
    blocks = [Block("A", 1, "heading", 1), para(700), para(40)]
    chunks = chunk_blocks(blocks, target=800, min_tokens=250)
    assert len(chunks) == 1


def test_embed_text_adds_breadcrumb_for_continuations():
    blocks = [Block("Deadlocks", 1, "heading", 1)] + [para(500, page=p) for p in range(1, 4)]
    chunks = chunk_blocks(blocks, target=800)
    assert chunks[0].embed_text().startswith("Deadlocks")
    assert chunks[1].embed_text().startswith("Deadlocks\n\n")


def test_document_without_headings():
    chunks = chunk_blocks([para(300, page=None) for _ in range(5)], target=800)
    assert chunks and all(c.section_heading is None and c.page_from is None for c in chunks)
    assert [c.index for c in chunks] == list(range(len(chunks)))
