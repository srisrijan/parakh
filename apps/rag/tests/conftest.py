import io

import pytest

from app.config import Settings


@pytest.fixture
def settings() -> Settings:
    # _env_file=None: tests never read apps/rag/.env (no real keys in tests).
    return Settings(
        _env_file=None,
        supabase_url="https://example.supabase.co",
        supabase_publishable_key="sb_publishable_test",
        supabase_secret_key="sb_secret_test",
        llm_provider="fake",
    )


@pytest.fixture(scope="session")
def embedder():
    """The real local model (downloaded once into apps/rag/.cache)."""
    from app.embedding import Embedder

    e = Embedder(Settings(_env_file=None))
    try:
        e.load()
    except Exception as exc:  # offline first run
        pytest.skip(f"embedding model unavailable: {exc}")
    return e


def make_pdf(pages: int = 5, with_footer: bool = True) -> bytes:
    import pymupdf

    body = [
        "The Banker's algorithm is a deadlock avoidance algorithm.",
        "Before granting a request, the system checks whether the resulting state is safe.",
        "A state is safe when every process can still finish with the available resources.",
    ]
    doc = pymupdf.open()
    for p in range(1, pages + 1):
        page = doc.new_page()
        page.insert_text((72, 40), "Operating Systems - Unit 2", fontsize=8)
        y = 100
        page.insert_text((72, y), f"Chapter {p}: Deadlocks", fontsize=18, fontname="hebo")
        y += 40
        for line in body:
            page.insert_text((72, y), line, fontsize=11)
            y += 15
        y += 20
        page.insert_text((72, y), "Safe states", fontsize=11, fontname="hebo")
        y += 25
        for line in body:
            page.insert_text((72, y), line, fontsize=11)
            y += 15
        if with_footer:
            page.insert_text((280, 800), f"Page {p} of {pages}", fontsize=8)
    return doc.tobytes()


def make_docx() -> bytes:
    import docx

    d = docx.Document()
    d.add_heading("Deadlocks", level=1)
    d.add_paragraph("A deadlock is a set of processes each waiting for a resource held by another.")
    d.add_heading("Conditions", level=2)
    d.add_paragraph("Mutual exclusion", style="List Bullet")
    d.add_paragraph("Hold and wait", style="List Bullet")
    t = d.add_table(rows=2, cols=2)
    t.cell(0, 0).text, t.cell(0, 1).text = "Condition", "Meaning"
    t.cell(1, 0).text, t.cell(1, 1).text = "No preemption", "Resources cannot be taken away"
    buf = io.BytesIO()
    d.save(buf)
    return buf.getvalue()


def make_pptx() -> bytes:
    from pptx import Presentation

    prs = Presentation()
    for title, text in [("Deadlocks", "Processes wait on each other forever."), ("Avoidance", "The Banker's algorithm checks for safe states.")]:
        s = prs.slides.add_slide(prs.slide_layouts[1])
        s.shapes.title.text = title
        s.placeholders[1].text = text
        s.notes_slide.notes_text_frame.text = f"Explain {title.lower()} with an example."
    buf = io.BytesIO()
    prs.save(buf)
    return buf.getvalue()
