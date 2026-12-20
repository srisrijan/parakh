-- =====================================================================
-- Parakh — 0020: RAG rebuild (Phase 3, second version)
--
-- Keeps from 0019: 768-d embeddings (nomic-embed-text-v1.5, local), the
-- ingestion queue (claim / update / retry), save_generated_question,
-- questions.ai_meta, realtime on materials.
--
--   1. material_chunks: heading_path, source ('text' | 'ocr'), content_hash.
--   2. Keyword search covers the heading path too (weight A) as well as
--      the text (weight B).
--   3. match_chunks_hybrid() also returns heading_path and source.
--   4. rag_llm_usage: LLM requests per UTC day. OpenRouter's free tier
--      allows 50 a day for the whole account; the RAG service counts each
--      request here before sending it.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. New chunk columns
-- ---------------------------------------------------------------------

alter table public.material_chunks
  add column if not exists heading_path text[] not null default '{}',
  add column if not exists source       text   not null default 'text',
  add column if not exists content_hash text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'material_chunks_source_check') then
    alter table public.material_chunks
      add constraint material_chunks_source_check check (source in ('text', 'ocr'));
  end if;
end $$;

create index if not exists material_chunks_hash_idx on public.material_chunks (content_hash);

comment on column public.material_chunks.heading_path is
  'Headings above this chunk, outermost first, e.g. {Unit 2, Deadlocks, Banker''s Algorithm}. section_heading is the same joined with " › ".';
comment on column public.material_chunks.source is
  'text = extracted text layer; ocr = read from a scanned page (the review screen can ask for extra care).';
comment on column public.material_chunks.content_hash is
  'sha256 of model + embedded text; identical text is not embedded twice.';
comment on column public.material_chunks.embedding is
  'nomic-embed-text-v1.5, 768 dims, computed locally (search_document: prefix + heading path + text). Changing model = re-embed every chunk.';

-- ---------------------------------------------------------------------
-- 2. Keyword search over heading + text
-- ---------------------------------------------------------------------

drop index if exists public.material_chunks_fts_idx;
alter table public.material_chunks drop column if exists content_tsv;
alter table public.material_chunks
  add column content_tsv tsvector generated always as (
    setweight(to_tsvector('english', coalesce(section_heading, '')), 'A')
    || setweight(to_tsvector('english', content), 'B')
  ) stored;
create index material_chunks_fts_idx on public.material_chunks using gin (content_tsv);

-- ---------------------------------------------------------------------
-- 3. Hybrid retrieval, now with heading_path and source
--    (same logic as 0019: owner-scoped exact dense scan + OR-of-lexemes
--    full-text, fused with Reciprocal Rank Fusion)
-- ---------------------------------------------------------------------

drop function if exists public.match_chunks_hybrid(extensions.vector, text, uuid[], int, int, int);

create function public.match_chunks_hybrid(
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
  heading_path    text[],
  source          text,
  token_count     int,
  similarity      float,
  dense_rank      int,
  keyword_rank    int,
  rrf_score       float
)
language sql stable security definer set search_path = ''
as $$
  with mine as materialized (
    select c.id, c.material_id, m.title, c.chunk_index, c.content, c.page_from, c.page_to,
           c.section_heading, c.heading_path, c.source, c.token_count, c.embedding, c.content_tsv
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
         x.section_heading, x.heading_path, x.source, x.token_count,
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
-- 4. LLM request budget (service-only: RLS on, no policies)
-- ---------------------------------------------------------------------

create table if not exists public.rag_llm_usage (
  day        date primary key,
  requests   int  not null default 0 check (requests >= 0),
  updated_at timestamptz not null default now()
);

alter table public.rag_llm_usage enable row level security;
revoke all on public.rag_llm_usage from anon, authenticated;

comment on table public.rag_llm_usage is
  'LLM requests sent by the RAG service per UTC day (OpenRouter free tier: 50/day for the account). Written only by the RAG service.';
