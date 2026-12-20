import io

import numpy as np
import pymupdf
import pytest

from app.ingest import PermanentError
from app.ingest.clean import remove_running_lines
from app.ingest.extract import extract
from app.ingest.ocr import PageReader, readability

BODY = [
    "Deadlock happens when processes wait for each other forever. Four conditions must hold at the same time.",
    "The Banker's algorithm avoids deadlock by checking that every request keeps the system in a safe state.",
    "Deadlock detection builds a wait-for graph and looks for cycles in it, then recovers by killing a process.",
    "Paging divides memory into fixed-size frames so that a process does not need contiguous physical memory.",
]


def make_pdf(pages=4, header="ABC College of Engineering", heading=True):
    doc = pymupdf.open()
    for p in range(pages):
        page = doc.new_page()
        page.insert_text((72, 40), header, fontsize=8)
        y = 70
        if heading and p % 2 == 0:
            page.insert_text((72, y), f"Unit {p // 2 + 1}: Topic {p}", fontsize=20)
            y += 36
        page.insert_textbox(pymupdf.Rect(72, y, 520, 760), (BODY[p % len(BODY)] + " ") * 3, fontsize=11)
        page.insert_text((280, 815), f"Page {p + 1} of {pages}", fontsize=8)
    return doc


def test_pdf_pages_headings_and_cleaning(settings):
    ex = extract(make_pdf().tobytes(), "pdf", settings, None)
    assert ex.page_count == 4 and [p.number for p in ex.pages] == [1, 2, 3, 4]
    assert "\n# Unit 1: Topic 0" in ex.pages[0].markdown  # heading detected from font size
    cleaned = remove_running_lines(ex.pages)
    assert cleaned[0].markdown.startswith("# Unit 1: Topic 0")
    text = "\n".join(p.markdown for p in cleaned)
    assert "ABC College" not in text and "Page 1 of 4" not in text
    assert "Banker's algorithm" in text  # body kept


def test_repeated_body_lines_are_not_removed(settings):
    doc = pymupdf.open()
    for p in range(4):
        page = doc.new_page()
        page.insert_text((72, 60), "A deadlock is a situation where a set of processes are blocked because each process is holding a resource and waiting.", fontsize=9)
        page.insert_textbox(pymupdf.Rect(72, 90, 520, 760), BODY[p] * 2, fontsize=11)
    pages = remove_running_lines(extract(doc.tobytes(), "pdf", settings, None).pages)
    assert all("situation where a set of processes" in p.markdown for p in pages)


def test_pdf_errors(settings):
    with pytest.raises(PermanentError, match="couldn't be opened"):
        extract(b"not a pdf", "pdf", settings, None)
    doc = make_pdf(1)
    enc = doc.tobytes(encryption=pymupdf.PDF_ENCRYPT_AES_256, user_pw="x", owner_pw="y")
    with pytest.raises(PermanentError, match="password"):
        extract(enc, "pdf", settings, None)
    blank = pymupdf.open()
    blank.new_page()
    with pytest.raises(PermanentError, match="no text"):
        extract(blank.tobytes(), "pdf", settings, None)


def _image_pdf(img_doc_page_text: str | None, noise: bool = False):
    """A PDF whose page is only an image (like a scan)."""
    if noise:
        rng = np.random.default_rng(1)
        arr = (rng.random((900, 700, 3)) * 255).astype(np.uint8)
        pix = pymupdf.Pixmap(pymupdf.csRGB, 700, 900, arr.tobytes(), False)
    else:
        src = pymupdf.open()
        sp = src.new_page()
        sp.insert_textbox(pymupdf.Rect(60, 60, 540, 780), img_doc_page_text, fontsize=13)
        pix = sp.get_pixmap(dpi=150)
    out = pymupdf.open()
    page = out.new_page()
    page.insert_image(page.rect, pixmap=pix)
    return out.tobytes()


@pytest.fixture(scope="module")
def reader():
    return PageReader(dpi=200, min_words=15, min_conf=0.80, min_ratio=0.60)


def test_scanned_printed_page_is_ocred(settings, reader):
    text = " ".join(BODY)
    ex = extract(_image_pdf(text), "pdf", settings, reader)
    assert ex.pages and ex.pages[0].source == "ocr" and not ex.skipped_pages
    assert "deadlock" in ex.pages[0].markdown.lower()


def test_unreadable_scanned_page_is_rejected(settings, reader):
    with pytest.raises(PermanentError, match="handwritten or too unclear"):
        extract(_image_pdf(None, noise=True), "pdf", settings, reader)


def test_mixed_pdf_skips_only_bad_pages(settings, reader):
    good = pymupdf.open(stream=make_pdf(2).tobytes(), filetype="pdf")
    bad = pymupdf.open(stream=_image_pdf(None, noise=True), filetype="pdf")
    good.insert_pdf(bad)
    ex = extract(good.tobytes(), "pdf", settings, reader)
    assert ex.skipped_pages == [3] and [p.number for p in ex.pages] == [1, 2]


def test_readability_rules():
    class Spell:
        def known(self, ws):
            return {w for w in ws if w in {"the", "process", "waits", "for", "resource", "deadlock", "state", "safe"}}

    good = readability(["the process waits for the resource"] * 4, [0.95] * 4, None, min_words=15, min_conf=0.8, min_ratio=0.6, spell=Spell())
    assert good.readable
    low_conf = readability(["the process waits for the resource"] * 4, [0.5] * 4, None, min_words=15, min_conf=0.8, min_ratio=0.6, spell=Spell())
    assert not low_conf.readable and "confidence" in low_conf.reason
    gibberish = readability(["tke prcss wrts fr thr rsrc xq"] * 4, [0.9] * 4, None, min_words=15, min_conf=0.8, min_ratio=0.6, spell=Spell())
    assert not gibberish.readable and "English" in gibberish.reason
    few = readability(["safe state"], [0.99], None, min_words=15, min_conf=0.8, min_ratio=0.6, spell=Spell())
    assert not few.readable


def test_docx_headings_lists_tables(settings):
    import docx

    d = docx.Document()
    d.add_heading("Unit 2: Deadlocks", level=1)
    d.add_paragraph("Deadlock is a permanent wait.")
    d.add_heading("Conditions", level=2)
    d.add_paragraph("Mutual exclusion", style="List Bullet")
    d.add_paragraph("Hold and wait", style="List Bullet")
    t = d.add_table(rows=2, cols=2)
    t.cell(0, 0).text, t.cell(0, 1).text = "Method", "Idea"
    t.cell(1, 0).text, t.cell(1, 1).text = "Avoidance", "Stay | safe"
    buf = io.BytesIO()
    d.save(buf)
    ex = extract(buf.getvalue(), "docx", settings)
    md = ex.pages[0].markdown
    assert ex.page_count is None and ex.pages[0].number is None
    assert "# Unit 2: Deadlocks" in md and "## Conditions" in md
    assert "- Mutual exclusion" in md
    assert "| Method | Idea |" in md and "Stay \\| safe" in md


def test_text_encodings_and_types(settings):
    ex = extract("Café notes – deadlock".encode("cp1252"), "txt", settings)
    assert "Café" in ex.pages[0].markdown
    assert extract("# Title\n\nBody".encode("utf-8-sig"), "md", settings).pages[0].markdown.startswith("# Title")
    with pytest.raises(PermanentError, match="PowerPoint"):
        extract(b"x", "pptx", settings)
    with pytest.raises(PermanentError):
        extract(b"\x00\x01\x02binary", "txt", settings)
    with pytest.raises(PermanentError):
        extract(b"x", "url", settings)
