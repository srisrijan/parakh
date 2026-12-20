import pytest

from app.ingest.chunk import Chunker
from app.ingest.extract import Page

from .fakes import FakeEmbedder

OS = ("The operating system schedules processes on the processor. A scheduler picks the next process from the ready queue. "
      "Round robin scheduling gives every process a fixed time slice. Priority scheduling runs the most important process first. ")
BIO = ("Photosynthesis converts sunlight into chemical energy in plant leaves. Chlorophyll absorbs light inside the chloroplasts. "
       "Carbon dioxide and water become glucose and oxygen. Plants release oxygen through small pores called stomata. ")


@pytest.fixture
def chunker(settings, tokens):
    return Chunker(settings, FakeEmbedder(), tokens)


def md_pages(*texts):
    return [Page(number=i + 1, markdown=t) for i, t in enumerate(texts)]


def test_heading_paths_pages_and_embed_text(chunker):
    pages = md_pages(  # each section above the 150-token minimum, so they stay separate
        "# Unit 2: Deadlocks\n\n" + OS * 5,
        "## Banker's Algorithm\n\n" + OS * 5,
    )
    recs = chunker.chunk(pages)
    assert [r.heading_path for r in recs] == [["Unit 2: Deadlocks"], ["Unit 2: Deadlocks", "Banker's Algorithm"]]
    assert (recs[0].page_from, recs[0].page_to) == (1, 1) and (recs[1].page_from, recs[1].page_to) == (2, 2)
    assert recs[1].embed_text.startswith("Unit 2: Deadlocks › Banker's Algorithm\n\n")
    assert "⟦" not in recs[0].content and "⟦" not in recs[0].embed_text
    assert recs[0].section_heading == "Unit 2: Deadlocks"
    assert len({r.content_hash for r in recs}) == 2


def test_section_spanning_pages(chunker):
    recs = chunker.chunk(md_pages("# Paging\n\n" + OS * 2, OS * 2))
    assert len(recs) == 1 and (recs[0].page_from, recs[0].page_to) == (1, 2)


def test_size_limits_and_overlap(chunker, settings, tokens):
    long_text = "# Scheduling\n\n" + " ".join(f"Sentence number {i} explains scheduling detail {i} in the operating system." for i in range(300))
    recs = chunker.chunk(md_pages(long_text))
    assert len(recs) > 3
    assert all(r.token_count <= settings.chunk_max_tokens + 10 for r in recs)
    assert all(r.token_count >= settings.chunk_min_tokens for r in recs[:-1])
    # forced cuts carry ~100 tokens of whole sentences into the next chunk
    first_tail = recs[0].content.split(". ")[-2:]
    assert any(s.strip(". ") in recs[1].content for s in first_tail)


def test_semantic_cut_at_topic_change(chunker):
    text = "# Notes\n\n" + OS * 9 + "\n\n" + BIO * 9  # > 700 tokens, so the semantic step runs
    recs = chunker.chunk(md_pages(text))
    assert chunker.last_stats["semantic_distances"] > 0
    assert len(recs) >= 2
    mixed = [r for r in recs if "scheduler" in r.content.lower() and "chlorophyll" in r.content.lower()]
    assert len(mixed) <= 1  # at most the overlap boundary mixes topics


def test_tables_and_code_are_never_split(chunker):
    table = "| Algorithm | Idea |\n|---|---|\n" + "\n".join(f"| Algo {i} | idea number {i} about scheduling |" for i in range(8))
    code = "```python\ndef safe(state):\n    # not a heading\n    return True\n```"
    recs = chunker.chunk(md_pages("# Unit\n\n" + OS + "\n\n" + table + "\n\n" + code + "\n\n" + OS))
    joined = "\n".join(r.content for r in recs)
    assert table in joined and code in joined
    assert all(r.heading_path == ["Unit"] for r in recs)


def test_huge_table_split_by_rows_with_header(chunker, settings):
    table = "| Term | Meaning |\n|---|---|\n" + "\n".join(f"| term{i} | a long explanation of term {i} " + "word " * 20 + "|" for i in range(80))
    recs = chunker.chunk(md_pages("# Glossary\n\n" + table))
    assert len(recs) > 1
    assert all(r.content.startswith("| Term | Meaning |\n|---|---|") for r in recs)
    assert all(r.token_count <= settings.chunk_max_tokens + 10 for r in recs)


def test_small_sections_merge_under_parent(chunker):
    pages = md_pages("# Unit 3\n\n## Mutex\n\nA mutex allows one thread at a time.\n\n## Semaphore\n\nA semaphore counts available resources.\n\n" + "## Monitors\n\n" + OS * 3)
    recs = chunker.chunk(pages)
    first = recs[0]
    assert first.heading_path == ["Unit 3"]
    assert "Mutex" in first.content and "Semaphore" in first.content  # sub-headings kept as text


def test_tiny_leftovers_dropped_but_tiny_docs_kept(chunker):
    recs = chunker.chunk(md_pages("# Title page\n\nProf. X", "# Chapter\n\n" + OS * 3))
    assert all("Prof. X" not in r.content or r.token_count >= 50 for r in recs)
    only = chunker.chunk(md_pages("Just one short note about paging."))
    assert len(only) == 1


def test_ocr_source_and_docx_without_pages(chunker):
    recs = chunker.chunk([Page(1, "# A\n\n" + OS * 2), Page(2, BIO * 2, source="ocr")])
    assert recs[-1].source == "ocr"
    recs = chunker.chunk([Page(None, "# Word doc\n\n" + OS * 2)])
    assert recs[0].page_from is None and recs[0].heading_path == ["Word doc"]


def test_sentence_splitting_handles_abbreviations(chunker):
    recs = chunker.chunk(md_pages("# Units\n\n" + ("See Fig. 3 for e.g. the value 3.14 used by Dr. Rao in the safe-state example. " * 40)))
    assert "Fig. 3" in recs[0].content and "3.14" in recs[0].content
