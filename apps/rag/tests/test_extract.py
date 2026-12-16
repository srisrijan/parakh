import pytest

from app.ingest.extract import SCANNED_MESSAGE, ExtractionError, extract

from .conftest import make_docx, make_pdf, make_pptx


def test_pdf_headings_pages_and_boilerplate():
    doc = extract(make_pdf(5), "pdf")
    assert doc.page_count == 5
    headings = [b for b in doc.blocks if b.kind == "heading"]
    assert [h.text for h in headings[:2]] == ["Chapter 1: Deadlocks", "Safe states"]
    assert headings[0].level < headings[1].level  # bigger font = higher level
    texts = " ".join(b.text for b in doc.blocks)
    assert "Operating Systems - Unit 2" not in texts  # running header removed
    assert "Page 3 of 5" not in texts  # footer removed
    assert {b.page for b in doc.blocks} == {1, 2, 3, 4, 5}


def test_scanned_pdf_fails_with_readable_message():
    import pymupdf

    d = pymupdf.open()
    for _ in range(3):
        d.new_page()  # pages with no text layer, like a scan
    with pytest.raises(ExtractionError) as e:
        extract(d.tobytes(), "pdf")
    assert e.value.user_message == SCANNED_MESSAGE
    assert e.value.permanent


def test_not_a_pdf():
    with pytest.raises(ExtractionError, match="could not be opened as a PDF"):
        extract(b"definitely not a pdf", "pdf")


def test_docx_headings_lists_tables():
    doc = extract(make_docx(), "docx")
    kinds = [(b.kind, b.level, b.text) for b in doc.blocks]
    assert ("heading", 1, "Deadlocks") in kinds
    assert ("heading", 2, "Conditions") in kinds
    assert any(t.startswith("• Mutual exclusion") for _, _, t in kinds)
    assert any("No preemption | Resources cannot be taken away" in t for _, _, t in kinds)
    assert doc.page_count is None


def test_pptx_slides_are_pages_and_notes_kept():
    doc = extract(make_pptx(), "pptx")
    assert doc.page_count == 2
    assert [b.text for b in doc.blocks if b.kind == "heading"] == ["Deadlocks", "Avoidance"]
    assert any(b.text.startswith("Speaker notes:") and b.page == 2 for b in doc.blocks)


def test_markdown_headings_and_code():
    md = b"# Unit 2\n\nIntro text here.\n\n## Banker's Algorithm\n\nIt checks safe states.\n\n```\ncode block\n```\n"
    doc = extract(md, "md")
    assert [(b.kind, b.level, b.text) for b in doc.blocks if b.kind == "heading"] == [
        ("heading", 1, "Unit 2"),
        ("heading", 2, "Banker's Algorithm"),
    ]


def test_unsupported_type():
    with pytest.raises(ExtractionError, match="cannot be processed yet"):
        extract(b"x", "url")
