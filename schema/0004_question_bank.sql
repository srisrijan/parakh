-- =====================================================================
-- Nikash — 0004: question bank
--
-- KEY DESIGN DECISION
-- Correct answers live in `question_keys`, a separate table, never as a
-- column on `question_options`. RLS is row-level, not column-level, so
-- the only safe way to let a student's client read options without also
-- reading `is_correct` is to keep correctness in a table they can never
-- select from. Student-facing paper delivery goes through the
-- `get_attempt_paper()` RPC in 0011.
-- =====================================================================

create table public.questions (
  id                 uuid primary key default gen_random_uuid(),
  owner_id           uuid not null references public.profiles(id) on delete cascade,
  institution_id     uuid references public.institutions(id) on delete set null,
  folder_id          uuid references public.folders(id) on delete set null,
  course_id          uuid references public.courses(id) on delete set null,

  type               public.question_type not null,
  stem               text not null,
  stem_format        text not null default 'markdown' check (stem_format in ('markdown','html','plain')),
  media              jsonb not null default '[]'::jsonb,   -- [{url, kind, alt}]

  difficulty         public.difficulty not null default 'medium',
  bloom              public.bloom_level,
  topic              text,
  subtopic           text,
  tags               text[] not null default '{}',

  default_marks      numeric(6,2) not null default 1 check (default_marks >= 0),
  default_negative   numeric(6,2) not null default 0 check (default_negative >= 0),
  time_estimate_sec  int,

  explanation        text,

  -- provenance
  source             public.authoring_source not null default 'manual',
  generation_run_id  uuid references public.generation_runs(id) on delete set null,
  material_id        uuid references public.materials(id) on delete set null,
  grounding_chunk_ids uuid[] not null default '{}',
  import_id          uuid,  -- FK added after question_imports is created

  -- versioning: edits create a new row pointing at the original
  version            int not null default 1,
  root_question_id   uuid references public.questions(id) on delete set null,
  is_latest          boolean not null default true,

  is_active          boolean not null default true,
  is_public          boolean not null default false,
  review_status      text not null default 'draft'
                       check (review_status in ('draft','needs_review','approved','rejected')),

  search_vector      tsvector generated always as (
                       to_tsvector('english', coalesce(stem,'') || ' ' || coalesce(topic,'') || ' ' || coalesce(subtopic,''))
                     ) stored,

  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create index questions_owner_idx    on public.questions (owner_id) where is_active;
create index questions_folder_idx   on public.questions (folder_id);
create index questions_topic_idx    on public.questions (topic, difficulty);
create index questions_tags_idx     on public.questions using gin (tags);
create index questions_search_idx   on public.questions using gin (search_vector);
create index questions_stem_trgm_idx on public.questions using gin (stem extensions.gin_trgm_ops);
create index questions_material_idx on public.questions (material_id);

-- ---------------------------------------------------------------------
-- Options (safe to expose to students — contains no correctness flag)
-- ---------------------------------------------------------------------

create table public.question_options (
  id           uuid primary key default gen_random_uuid(),
  question_id  uuid not null references public.questions(id) on delete cascade,
  label        text,                    -- 'A', 'B', ... (display only)
  content      text not null,
  position     int not null,
  media_url    text,
  created_at   timestamptz not null default now(),
  unique (question_id, position)
);

create index question_options_question_idx on public.question_options (question_id);

-- ---------------------------------------------------------------------
-- Answer keys — teacher/service-role readable ONLY
-- ---------------------------------------------------------------------

create table public.question_keys (
  question_id        uuid primary key references public.questions(id) on delete cascade,
  correct_option_ids uuid[] not null default '{}',   -- mcq_single / mcq_multi / true_false
  accepted_answers   text[] not null default '{}',   -- fill_blank / short_answer
  case_sensitive     boolean not null default false,
  trim_whitespace    boolean not null default true,
  regex_pattern      text,
  numeric_value      numeric,
  numeric_tolerance  numeric default 0,
  match_pairs        jsonb,                          -- {"left_id": "right_id", ...}
  rubric             jsonb,                          -- long_answer manual grading
  updated_at         timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Bulk import (Aiken / GIFT / CSV) with per-line diagnosis
-- ---------------------------------------------------------------------

create table public.question_imports (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null references public.profiles(id) on delete cascade,
  folder_id       uuid references public.folders(id) on delete set null,
  format          public.import_format not null,
  filename        text,
  raw_text        text,
  total_records   int not null default 0,
  succeeded_count int not null default 0,
  failed_count    int not null default 0,
  status          text not null default 'parsing'
                    check (status in ('parsing','preview','committed','failed','discarded')),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

alter table public.questions
  add constraint questions_import_fk
  foreign key (import_id) references public.question_imports(id) on delete set null;

create table public.question_import_errors (
  id          uuid primary key default gen_random_uuid(),
  import_id   uuid not null references public.question_imports(id) on delete cascade,
  line_number int not null,
  raw_line    text,
  error_code  text not null,     -- e.g. NO_CORRECT_ANSWER, DUPLICATE_OPTION, BAD_GIFT_SYNTAX
  message     text not null,
  hint        text,              -- human-readable fix suggestion shown in the UI
  created_at  timestamptz not null default now()
);

create index question_import_errors_import_idx on public.question_import_errors (import_id, line_number);

-- ---------------------------------------------------------------------
-- Coding questions (complementary capability)
-- ---------------------------------------------------------------------

create table public.coding_problems (
  question_id        uuid primary key references public.questions(id) on delete cascade,
  slug               text unique,
  time_limit_ms      int not null default 2000,
  memory_limit_mb    int not null default 256,
  allowed_languages  text[] not null default '{python,java,cpp,javascript}',
  starter_code       jsonb not null default '{}'::jsonb,   -- {"python": "...", "cpp": "..."}
  input_format       text,
  output_format      text,
  constraints_text   text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

-- Reference solutions are never student-readable.
create table public.coding_reference_solutions (
  question_id  uuid primary key references public.coding_problems(question_id) on delete cascade,
  language     text not null,
  source_code  text not null,
  updated_at   timestamptz not null default now()
);

create table public.coding_test_cases (
  id            uuid primary key default gen_random_uuid(),
  question_id   uuid not null references public.coding_problems(question_id) on delete cascade,
  position      int not null,
  input         text not null default '',
  expected_output text not null default '',
  is_sample     boolean not null default false,   -- samples are visible to students
  weight        numeric(6,2) not null default 1,
  explanation   text,
  unique (question_id, position)
);

create index coding_test_cases_sample_idx on public.coding_test_cases (question_id) where is_sample;

-- ---------------------------------------------------------------------
-- Item statistics (recomputed by a job after each test closes)
-- ---------------------------------------------------------------------

create table public.question_stats (
  question_id       uuid primary key references public.questions(id) on delete cascade,
  times_used        int not null default 0,
  times_answered    int not null default 0,
  times_correct     int not null default 0,
  avg_time_ms       int,
  facility_index    numeric(5,4),   -- p-value: proportion correct
  discrimination    numeric(5,4),   -- point-biserial
  distractor_counts jsonb not null default '{}'::jsonb,
  last_computed_at  timestamptz
);

create trigger questions_touch         before update on public.questions         for each row execute function public.touch_updated_at();
create trigger question_keys_touch     before update on public.question_keys     for each row execute function public.touch_updated_at();
create trigger question_imports_touch  before update on public.question_imports  for each row execute function public.touch_updated_at();
create trigger coding_problems_touch   before update on public.coding_problems   for each row execute function public.touch_updated_at();
