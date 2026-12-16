-- =====================================================================
-- Parakh — 0019: RAG pipeline (Phase 3)
--
--   1. D-10  Embeddings are nomic-embed-text-v1.5, 768 dims (was 1536).
--   2.       Stored tsvector on material_chunks for keyword search.
--   3.       match_chunks_hybrid(): dense + full-text, Reciprocal Rank Fusion.
--   4.       Ingestion queue = public.ingestion_jobs (no Redis). A trigger
--            enqueues every new material; the RAG worker claims jobs with
--            FOR UPDATE SKIP LOCKED through claim_ingestion_job().
--   5.       AI drafts live in public.questions with is_active = false until
--            a teacher accepts them in the review queue.
--   6.       materials joins the realtime publication (live status in UI).
--
-- See docs/rag/ for the runbook and docs/adr/0001-rag-service.md for why.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Embedding dimension 1536 → 768
--    pgvector cannot compare vectors of different sizes, so this is only
--    safe while no chunk has been embedded. Refuse otherwise.
-- ---------------------------------------------------------------------

do $$
begin
  if exists (select 1 from public.material_chunks where embedding is not null) then
    raise exception 'material_chunks already holds embeddings. Changing the dimension needs a re-embed, not this migration.';
  end if;
end $$;

drop index if exists public.material_chunks_embedding_idx;

alter table public.material_chunks
  alter column embedding type extensions.vector(768) using null;

-- Kept for admin/global queries and future scale. Per-teacher retrieval
-- (below) scans the teacher's own chunks exactly instead.
create index material_chunks_embedding_idx
  on public.material_chunks
  using hnsw (embedding extensions.vector_cosine_ops)
  with (m = 16, ef_construction = 64);

comment on column public.material_chunks.embedding is
  'nomic-embed-text-v1.5, 768 dims (D-10). Every row must come from the same model. Changing model = re-embed every chunk.';

-- match_chunks() keeps working unchanged: Postgres ignores the (1536) in
-- its argument type, and its body only compares against this column.

-- ---------------------------------------------------------------------
-- 2. Stored tsvector for keyword search
-- ---------------------------------------------------------------------

alter table public.material_chunks
  add column if not exists content_tsv tsvector
  generated always as (to_tsvector('english', content)) stored;

drop index if exists public.material_chunks_fts_idx;
create index material_chunks_fts_idx on public.material_chunks using gin (content_tsv);

-- ---------------------------------------------------------------------
-- 3. Hybrid retrieval
--
-- Dense: cosine similarity over the caller's own READY chunks, computed
--   exactly (the MATERIALIZED CTE keeps the planner off the HNSW index).
--   An HNSW scan followed by an owner filter can silently return nothing
--   when one teacher's chunks are a small slice of the table; an exact scan
--   over a few thousand chunks costs milliseconds. Revisit past ~50k chunks
--   per teacher (hnsw.iterative_scan).
-- Keyword: OR-of-lexemes tsquery ranked by ts_rank_cd, so exact identifiers
--   ("Banker's Algorithm", "4.2") are found even when the dense side misses.
-- Fusion: RRF, score = Σ 1 / (k + rank).
-- ---------------------------------------------------------------------

create or replace function public.match_chunks_hybrid(
  p_query_embedding extensions.vector(768),
  p_query_text      text,
  p_material_ids    uuid[] default null,
  p_match_count     int    default 8,
  p_candidates      int    default 40,
  p_rrf_k           int    default 60
)
returns table (
  chunk_id        uuid,
  material_id     uuid,
  material_title  text,
  chunk_index     int,
  content         text,
  page_from       int,
  page_to         int,
  section_heading text,
  similarity      float,
  dense_rank      int,
  keyword_rank    int,
  rrf_score       float
)
language sql stable security definer set search_path = ''
as $$
  with mine as materialized (
    select c.id, c.material_id, m.title, c.chunk_index, c.content, c.page_from, c.page_to,
           c.section_heading, c.embedding, c.content_tsv
    from public.material_chunks c
    join public.materials m on m.id = c.material_id
    where c.embedding is not null
      and m.status = 'ready'
      and (m.owner_id = (select auth.uid()) or public.is_admin())
      and (p_material_ids is null or c.material_id = any(p_material_ids))
  ),
  dense as (
    select x.id,
           1 - (x.embedding operator(extensions.<=>) p_query_embedding) as similarity,
           row_number() over (order by x.embedding operator(extensions.<=>) p_query_embedding) as rnk
    from mine x
    order by x.embedding operator(extensions.<=>) p_query_embedding
    limit greatest(p_candidates, 1)
  ),
  q as (
    select nullif(
             replace(websearch_to_tsquery('english', coalesce(p_query_text, ''))::text, ' & ', ' | '),
             ''
           )::tsquery as tsq
  ),
  kw as (
    select x.id,
           row_number() over (order by ts_rank_cd(x.content_tsv, q.tsq) desc, x.chunk_index) as rnk
    from mine x, q
    where q.tsq is not null and x.content_tsv @@ q.tsq
    order by rnk
    limit greatest(p_candidates, 1)
  ),
  fused as (
    select coalesce(d.id, k.id) as id,
           d.similarity,
           d.rnk as d_rnk,
           k.rnk as k_rnk,
           coalesce(1.0 / (p_rrf_k + d.rnk), 0) + coalesce(1.0 / (p_rrf_k + k.rnk), 0) as score
    from dense d
    full outer join kw k on k.id = d.id
  )
  select x.id, x.material_id, x.title, x.chunk_index, x.content, x.page_from, x.page_to,
         x.section_heading,
         coalesce(f.similarity, 1 - (x.embedding operator(extensions.<=>) p_query_embedding))::float,
         f.d_rnk::int, f.k_rnk::int, f.score::float
  from fused f
  join mine x on x.id = f.id
  order by f.score desc, f.similarity desc nulls last
  limit greatest(p_match_count, 1);
$$;

revoke all on function public.match_chunks_hybrid(extensions.vector, text, uuid[], int, int, int) from public, anon;
grant execute on function public.match_chunks_hybrid(extensions.vector, text, uuid[], int, int, int) to authenticated;

-- ---------------------------------------------------------------------
-- 4. Ingestion queue
-- ---------------------------------------------------------------------

-- Every new material gets a job. Unsupported sources (url / pasted) are
-- enqueued too, so the worker can fail them with a readable reason instead
-- of leaving them "queued" forever.
create or replace function private.enqueue_ingestion()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.status = 'queued' then
    insert into public.ingestion_jobs (material_id) values (new.id);
  end if;
  return new;
end;
$$;

drop trigger if exists materials_enqueue_ingestion on public.materials;
create trigger materials_enqueue_ingestion
  after insert on public.materials
  for each row execute function private.enqueue_ingestion();

-- Backfill: materials uploaded before this migration.
insert into public.ingestion_jobs (material_id)
select m.id from public.materials m
where m.status = 'queued'
  and not exists (select 1 from public.ingestion_jobs j where j.material_id = m.id);

-- Claim the oldest runnable job. A job is runnable when it is queued, or
-- when a worker died mid-run (in-progress status, untouched for
-- p_stale_after). Jobs that died max_attempts times are failed here.
create or replace function public.claim_ingestion_job(
  p_worker_id   text,
  p_stale_after interval default interval '15 minutes'
)
returns table (
  job_id         uuid,
  material_id    uuid,
  attempt        int,
  owner_id       uuid,
  title          text,
  source_type    text,
  storage_bucket text,
  storage_path   text,
  mime_type      text,
  size_bytes     bigint
)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_job public.ingestion_jobs%rowtype;
begin
  with dead as (
    update public.ingestion_jobs j
       set status = 'failed',
           finished_at = now(),
           last_error = coalesce(j.last_error, 'Processing stopped before finishing, ' || j.attempts || ' times.')
     where j.status in ('extracting', 'chunking', 'embedding')
       and j.updated_at < now() - p_stale_after
       and j.attempts >= j.max_attempts
    returning j.material_id, j.last_error
  )
  update public.materials m
     set status = 'failed', error_message = d.last_error
    from dead d
   where m.id = d.material_id;

  select * into v_job
    from public.ingestion_jobs j
   where j.attempts < j.max_attempts
     and (j.status = 'queued'
          or (j.status in ('extracting', 'chunking', 'embedding')
              and j.updated_at < now() - p_stale_after))
   order by j.created_at
   for update skip locked
   limit 1;

  if not found then
    return;
  end if;

  update public.ingestion_jobs
     set status = 'extracting', attempts = attempts + 1, worker_id = p_worker_id,
         started_at = now(), finished_at = null
   where id = v_job.id;

  update public.materials
     set status = 'extracting', error_message = null
   where id = v_job.material_id;

  return query
    select v_job.id, m.id, v_job.attempts + 1, m.owner_id, m.title, m.source_type,
           m.storage_bucket, m.storage_path, m.mime_type, m.size_bytes
      from public.materials m
     where m.id = v_job.material_id;
end;
$$;

revoke all on function public.claim_ingestion_job(text, interval) from public, anon, authenticated;
grant execute on function public.claim_ingestion_job(text, interval) to service_role;

-- Move a job (and its material) to the next stage in one transaction.
--   ready   → finished, material gets chunk_count / page_count.
--   failed  → if p_retryable and attempts remain, back to queued with the
--             error kept as a note; otherwise failed for good.
create or replace function public.update_ingestion_job(
  p_job_id      uuid,
  p_status      public.ingest_status,
  p_error       text    default null,
  p_retryable   boolean default false,
  p_chunk_count int     default null,
  p_page_count  int     default null
)
returns public.ingest_status
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_job    public.ingestion_jobs%rowtype;
  v_status public.ingest_status := p_status;
begin
  select * into v_job from public.ingestion_jobs where id = p_job_id for update;
  if not found then
    raise exception 'JOB_NOT_FOUND';
  end if;

  if p_status = 'failed' and p_retryable and v_job.attempts < v_job.max_attempts then
    v_status := 'queued';
  end if;

  update public.ingestion_jobs
     set status      = v_status,
         last_error  = case when p_status = 'failed' then p_error else last_error end,
         finished_at = case when v_status in ('ready', 'failed') then now() else null end
   where id = p_job_id;

  update public.materials
     set status        = v_status,
         error_message = case
                           when v_status = 'failed' then p_error
                           when v_status = 'queued' and p_error is not null
                             then 'Attempt ' || v_job.attempts || ' failed, retrying: ' || p_error
                           when v_status = 'ready' then null
                           else error_message
                         end,
         chunk_count   = coalesce(p_chunk_count, chunk_count),
         page_count    = coalesce(p_page_count, page_count)
   where id = v_job.material_id;

  return v_status;
end;
$$;

revoke all on function public.update_ingestion_job(uuid, public.ingest_status, text, boolean, int, int) from public, anon, authenticated;
grant execute on function public.update_ingestion_job(uuid, public.ingest_status, text, boolean, int, int) to service_role;

-- Teacher-facing: process a material again (after a failure, or to
-- re-chunk a ready one). Idempotent while a live job is already pending.
create or replace function public.retry_material_ingestion(p_material_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  if not exists (
    select 1 from public.materials m
    where m.id = p_material_id and m.owner_id = (select auth.uid())
  ) then
    raise exception 'MATERIAL_NOT_FOUND';
  end if;

  if exists (
    select 1 from public.ingestion_jobs j
    where j.material_id = p_material_id
      and j.attempts < j.max_attempts
      and (j.status = 'queued'
           or (j.status in ('extracting', 'chunking', 'embedding')
               and j.updated_at > now() - interval '15 minutes'))
  ) then
    return;
  end if;

  update public.ingestion_jobs
     set status = 'failed', finished_at = now(),
         last_error = coalesce(last_error, 'Superseded by a retry.')
   where material_id = p_material_id and status not in ('ready', 'failed');

  update public.materials
     set status = 'queued', error_message = null
   where id = p_material_id;

  insert into public.ingestion_jobs (material_id) values (p_material_id);
end;
$$;

revoke all on function public.retry_material_ingestion(uuid) from public, anon;
grant execute on function public.retry_material_ingestion(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 5. AI drafts
--
-- A generated question is a normal questions row (same validation, same
-- options / keys path as the editor) with:
--   source = 'ai_generated', is_active = false  → hidden from the bank and
--   the test builder (both filter is_active = true)
--   review_status = 'draft' | 'needs_review'    → 'needs_review' when the
--   grounding check could not confirm the answer from the source
-- Accept  → is_active = true,  review_status = 'approved'
-- Reject  → review_status = 'rejected' (row kept: prompt-tuning signal, D-12)
-- ---------------------------------------------------------------------

alter table public.questions
  add column if not exists ai_meta jsonb not null default '{}'::jsonb;

comment on column public.questions.ai_meta is
  'AI provenance: source_quote, grounding {score, quote_ratio, ok, reasons}, chunk labels. Empty for manual/imported questions.';

create index if not exists questions_review_queue_idx
  on public.questions (owner_id, created_at desc)
  where source = 'ai_generated' and not is_active and review_status in ('draft', 'needs_review');

-- Runs as the teacher (security invoker), through the same
-- private.insert_question → validate_question → write_question_children
-- path as save_question, so an AI draft can never be shaped differently
-- from a hand-written one.
create or replace function public.save_generated_question(
  p_draft        jsonb,
  p_run_id       uuid,
  p_material_id  uuid,
  p_chunk_ids    uuid[],
  p_needs_review boolean,
  p_ai_meta      jsonb default '{}'::jsonb
)
returns uuid
language plpgsql set search_path = ''
as $$
declare
  v_id uuid;
begin
  if (select auth.uid()) is null then raise exception 'AUTH_REQUIRED'; end if;
  if not public.is_teacher() then raise exception 'FORBIDDEN'; end if;

  if not exists (
    select 1 from public.generation_runs r
    where r.id = p_run_id and r.requested_by = (select auth.uid())
  ) then
    raise exception 'RUN_NOT_FOUND';
  end if;

  if p_material_id is not null and not exists (
    select 1 from public.materials m
    where m.id = p_material_id and m.owner_id = (select auth.uid())
  ) then
    raise exception 'MATERIAL_NOT_FOUND';
  end if;

  v_id := private.insert_question(p_draft, 'ai_generated', null, null, 1);

  update public.questions
     set is_active           = false,
         review_status       = case when p_needs_review then 'needs_review' else 'draft' end,
         generation_run_id   = p_run_id,
         material_id         = p_material_id,
         grounding_chunk_ids = coalesce(p_chunk_ids, '{}'),
         ai_meta             = coalesce(p_ai_meta, '{}'::jsonb)
   where id = v_id;

  return v_id;
end;
$$;

revoke all on function public.save_generated_question(jsonb, uuid, uuid, uuid[], boolean, jsonb) from public, anon;
grant execute on function public.save_generated_question(jsonb, uuid, uuid, uuid[], boolean, jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- 6. Live ingestion status in the library (RLS still applies)
-- ---------------------------------------------------------------------

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'materials'
  ) then
    alter publication supabase_realtime add table public.materials;
  end if;
end $$;
