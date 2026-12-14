-- =====================================================================
-- Nikash — 0003: content library + RAG pipeline
-- =====================================================================

-- ---------------------------------------------------------------------
-- Folders (nested, per-owner). Holds materials, questions and tests.
-- ---------------------------------------------------------------------

create table public.folders (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null references public.profiles(id) on delete cascade,
  institution_id  uuid references public.institutions(id) on delete set null,
  parent_id       uuid references public.folders(id) on delete cascade,
  name            text not null check (length(trim(name)) > 0),
  color           text,
  position        int not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- Siblings must have distinct names. Two partial indexes because NULL
-- parent_id (root level) never equals itself in a plain unique constraint.
create unique index folders_unique_child_name
  on public.folders (owner_id, parent_id, lower(name))
  where parent_id is not null;
create unique index folders_unique_root_name
  on public.folders (owner_id, lower(name))
  where parent_id is null;

create index folders_parent_idx on public.folders (parent_id);

-- Reject cycles (a folder cannot be moved beneath its own descendant).
create or replace function public.folders_prevent_cycle()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  cursor_id uuid := new.parent_id;
  depth int := 0;
begin
  if new.parent_id is null then return new; end if;
  if new.parent_id = new.id then
    raise exception 'A folder cannot be its own parent';
  end if;

  while cursor_id is not null loop
    depth := depth + 1;
    if depth > 64 then
      raise exception 'Folder nesting too deep (max 64)';
    end if;
    if cursor_id = new.id then
      raise exception 'Folder move would create a cycle';
    end if;
    select parent_id into cursor_id from public.folders where id = cursor_id;
  end loop;
  return new;
end;
$$;

create trigger folders_cycle_check
  before insert or update of parent_id on public.folders
  for each row execute function public.folders_prevent_cycle();

-- Full path as a convenience view (recursive CTE).
create or replace view public.folder_paths as
with recursive tree as (
  select id, owner_id, parent_id, name, name as path, 1 as depth
  from public.folders where parent_id is null
  union all
  select f.id, f.owner_id, f.parent_id, f.name,
         t.path || ' / ' || f.name, t.depth + 1
  from public.folders f join tree t on f.parent_id = t.id
)
select * from tree;

-- ---------------------------------------------------------------------
-- Source material uploaded by teachers
-- ---------------------------------------------------------------------

create table public.materials (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null references public.profiles(id) on delete cascade,
  institution_id  uuid references public.institutions(id) on delete set null,
  folder_id       uuid references public.folders(id) on delete set null,
  course_id       uuid references public.courses(id) on delete set null,
  title           text not null,
  description     text,
  source_type     text not null default 'pdf'
                    check (source_type in ('pdf','docx','pptx','txt','md','url','pasted')),
  storage_bucket  text not null default 'materials',   -- Supabase Storage
  storage_path    text,                                 -- null for 'pasted'/'url'
  source_url      text,
  mime_type       text,
  size_bytes      bigint,
  checksum_sha256 text,
  page_count      int,
  language        text default 'en',
  status          public.ingest_status not null default 'queued',
  error_message   text,
  chunk_count     int not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index materials_owner_idx  on public.materials (owner_id);
create index materials_folder_idx on public.materials (folder_id);
create index materials_status_idx on public.materials (status);
create unique index materials_checksum_idx
  on public.materials (owner_id, checksum_sha256)
  where checksum_sha256 is not null;

-- ---------------------------------------------------------------------
-- Chunks + embeddings
--
-- Dimension 1536 matches text-embedding-3-small / voyage-3-lite.
-- If you switch models, change the dimension here and rebuild the index;
-- pgvector cannot compare vectors of different dimensions.
-- ---------------------------------------------------------------------

create table public.material_chunks (
  id              uuid primary key default gen_random_uuid(),
  material_id     uuid not null references public.materials(id) on delete cascade,
  chunk_index     int not null,
  content         text not null,
  token_count     int,
  page_from       int,
  page_to         int,
  section_heading text,
  embedding       extensions.vector(1536),
  embedding_model text,
  metadata        jsonb not null default '{}'::jsonb,
  created_at      timestamptz not null default now(),
  unique (material_id, chunk_index)
);

-- ANN index for retrieval. HNSW: better recall/latency than IVFFlat and
-- needs no training pass, at the cost of slower builds.
create index material_chunks_embedding_idx
  on public.material_chunks
  using hnsw (embedding extensions.vector_cosine_ops)
  with (m = 16, ef_construction = 64);

create index material_chunks_material_idx on public.material_chunks (material_id);
create index material_chunks_fts_idx
  on public.material_chunks
  using gin (to_tsvector('english', content));   -- hybrid (dense + BM25-ish) retrieval

-- ---------------------------------------------------------------------
-- Async ingestion jobs (FastAPI worker picks these up)
-- ---------------------------------------------------------------------

create table public.ingestion_jobs (
  id           uuid primary key default gen_random_uuid(),
  material_id  uuid not null references public.materials(id) on delete cascade,
  status       public.ingest_status not null default 'queued',
  attempts     int not null default 0,
  max_attempts int not null default 3,
  last_error   text,
  worker_id    text,
  started_at   timestamptz,
  finished_at  timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index ingestion_jobs_pending_idx
  on public.ingestion_jobs (created_at)
  where status in ('queued', 'extracting', 'chunking', 'embedding');

-- ---------------------------------------------------------------------
-- Provenance for every AI generation call (grounding audit trail)
-- ---------------------------------------------------------------------

create table public.generation_runs (
  id                uuid primary key default gen_random_uuid(),
  requested_by      uuid not null references public.profiles(id) on delete set null,
  kind              text not null default 'question_generation'
                      check (kind in ('question_generation','explanation','feedback','rubric','distractors')),
  material_ids      uuid[] not null default '{}',
  retrieved_chunk_ids uuid[] not null default '{}',
  params            jsonb not null default '{}'::jsonb,  -- counts, difficulty mix, bloom targets
  model             text,
  prompt_version    text,
  status            text not null default 'running'
                      check (status in ('running','succeeded','failed','partial')),
  input_tokens      int,
  output_tokens     int,
  latency_ms        int,
  error_message     text,
  created_at        timestamptz not null default now(),
  finished_at       timestamptz
);

create index generation_runs_user_idx on public.generation_runs (requested_by, created_at desc);

create trigger folders_touch         before update on public.folders         for each row execute function public.touch_updated_at();
create trigger materials_touch       before update on public.materials       for each row execute function public.touch_updated_at();
create trigger ingestion_jobs_touch  before update on public.ingestion_jobs  for each row execute function public.touch_updated_at();
