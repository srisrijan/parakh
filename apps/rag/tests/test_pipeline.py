import io

import pymupdf

from app.ingest import RetryableError
from app.ingest.chunk import Chunker
from app.ingest.pipeline import Pipeline
from app.models import Job
from app.worker import Worker

from .fakes import TEACHER, FakeEmbedder, FakeStore
from .test_extract import _image_pdf, make_pdf


def job(source_type="pdf", **kw):
    base = dict(job_id="j1", material_id="m1", attempt=1, owner_id=TEACHER, title="Notes", source_type=source_type,
                storage_bucket="materials", storage_path="t/notes", mime_type=None, size_bytes=1000)
    base.update(kw)
    return Job(**base)


def pipeline(settings, tokens, data=None, exc=None, reader=None):
    store = FakeStore()
    emb = FakeEmbedder()

    async def fetch(_job):
        if exc:
            raise exc
        return data

    return Pipeline(settings, store, emb, Chunker(settings, emb, tokens), reader, fetch=fetch), store


async def test_pdf_job_writes_chunks_and_marks_ready(settings, tokens):
    p, store = pipeline(settings, tokens, make_pdf(6).tobytes())
    stats = await p.run(job())
    assert "error" not in stats and stats["chunks"] >= 1 and stats["pages"] == 6
    statuses = [s for s, *_ in store.job_status["j1"]]
    assert statuses == ["chunking", "embedding", "ready"]
    _, chunks, model, pages, note = store.replaced[0]
    assert model == "fake-embed" and pages == 6 and note is None
    assert all(c.vector is not None and len(c.vector) == 768 for c in chunks)
    assert all("ABC College" not in c.content for c in chunks)


async def test_skipped_pages_note(settings, tokens):
    from app.ingest.ocr import PageReader

    doc = pymupdf.open(stream=make_pdf(2).tobytes(), filetype="pdf")
    doc.insert_pdf(pymupdf.open(stream=_image_pdf(None, noise=True), filetype="pdf"))
    p, store = pipeline(settings, tokens, doc.tobytes(), reader=PageReader(200, 15, 0.8, 0.6))
    await p.run(job())
    note = store.replaced[0][4]
    assert note.startswith("Page 3 was skipped")


async def test_permanent_and_retryable_failures(settings, tokens):
    p, store = pipeline(settings, tokens, b"garbage")
    out = await p.run(job())
    assert "couldn't be opened" in out["error"] and store.job_status["j1"][-1] == ("failed", out["error"], False)

    p, store = pipeline(settings, tokens, exc=RetryableError("Couldn't download the file (ConnectError)."))
    await p.run(job())
    assert store.job_status["j1"][-1][2] is True  # retryable → back in the queue

    p, store = pipeline(settings, tokens, b"x")
    out = await p.run(job(source_type="pptx"))
    assert "PowerPoint" in out["error"]

    p, store = pipeline(settings, tokens, b"x")
    out = await p.run(job(size_bytes=10**9))
    assert "larger than" in out["error"]


async def test_docx_and_txt_jobs(settings, tokens):
    import docx

    d = docx.Document()
    d.add_heading("Unit 1", 1)
    for _ in range(8):
        d.add_paragraph("A process is a program in execution. The operating system keeps a process control block for it.")
    buf = io.BytesIO()
    d.save(buf)
    p, store = pipeline(settings, tokens, buf.getvalue())
    await p.run(job(source_type="docx"))
    chunks = store.replaced[0][1]
    assert chunks[0].heading_path == ["Unit 1"] and chunks[0].page_from is None

    p, store = pipeline(settings, tokens, ("Threads share memory. " * 60).encode())
    await p.run(job(source_type="txt"))
    assert store.replaced[0][1]


async def test_unexpected_error_is_retryable(settings, tokens):
    p, store = pipeline(settings, tokens, make_pdf(2).tobytes())

    def boom(_pages):
        raise ZeroDivisionError

    p.chunker.chunk = boom
    out = await p.run(job())
    assert "ZeroDivisionError" in out["error"] and store.job_status["j1"][-1][2] is True


async def test_worker_claims_and_processes(settings, tokens):
    p, store = pipeline(settings, tokens, make_pdf(2).tobytes())
    mid = store.add_material(TEACHER, "Queued.pdf", [], status="queued")
    store.jobs.append({"id": "j1", "material_id": mid, "status": "queued"})
    w = Worker(store, p, 0.01)
    assert await w.run_once() is True
    assert await w.run_once() is False
    assert w.processed == 1 and w.last_error is None and store.jobs[0]["status"] == "ready"
