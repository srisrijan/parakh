"""Ingestion pipeline against a fake Supabase, with the real extractor,
chunker and embedding model."""

from app.ingest.extract import SCANNED_MESSAGE
from app.ingest.pipeline import ClaimedJob, IngestionPipeline
from app.supa import SupabaseError

from .conftest import make_pdf
from .fakes import FakeSupa


def job(**kw) -> ClaimedJob:
    base = dict(job_id="job-1", material_id="mat-1", attempt=1, owner_id="t1", title="OS Unit 2", source_type="pdf",
                storage_bucket="materials", storage_path="t1/mat-1/os.pdf", mime_type="application/pdf", size_bytes=1000)
    base.update(kw)
    return ClaimedJob(**base)


async def test_pdf_goes_through_every_stage(settings, embedder):
    supa = FakeSupa(file_bytes=make_pdf(5))
    status = await IngestionPipeline(settings, supa, embedder).run(job())
    assert status == "ready"
    assert [s["p_status"] for s in supa.stages] == ["chunking", "embedding", "ready"]
    assert supa.stages[-1]["p_chunk_count"] >= 1 and supa.stages[-1]["p_page_count"] == 5
    assert ("delete", "material_chunks", {"material_id": "eq.mat-1"}) in supa.calls  # re-ingest replaces old chunks
    rows = supa.inserted["material_chunks"]
    assert len(rows) == supa.stages[-1]["p_chunk_count"]
    r = rows[0]
    assert r["embedding"].startswith("[") and r["embedding"].count(",") == 767  # 768 dims
    assert r["embedding_model"] == "nomic-ai/nomic-embed-text-v1.5"
    assert r["page_from"] == 1 and r["section_heading"].startswith("Chapter 1")
    assert [x["chunk_index"] for x in rows] == list(range(len(rows)))


async def test_scanned_pdf_fails_permanently(settings, embedder):
    import pymupdf

    d = pymupdf.open()
    d.new_page()
    supa = FakeSupa(file_bytes=d.tobytes())
    status = await IngestionPipeline(settings, supa, embedder).run(job())
    assert status == "failed"
    assert supa.stages[-1] == {"p_job_id": "job-1", "p_status": "failed", "p_error": SCANNED_MESSAGE, "p_retryable": False}


async def test_missing_file_is_permanent_but_network_error_retries(settings, embedder):
    supa = FakeSupa(download_error=SupabaseError(404, "Object not found"))
    assert await IngestionPipeline(settings, supa, embedder).run(job()) == "failed"
    assert supa.stages[-1]["p_retryable"] is False

    supa = FakeSupa(download_error=SupabaseError(503, "upstream"))
    assert await IngestionPipeline(settings, supa, embedder).run(job()) == "queued"
    assert supa.stages[-1]["p_retryable"] is True


async def test_unsupported_source_type(settings, embedder):
    supa = FakeSupa()
    assert await IngestionPipeline(settings, supa, embedder).run(job(source_type="url", storage_path=None)) == "failed"
    assert "cannot be processed yet" in supa.stages[-1]["p_error"]
