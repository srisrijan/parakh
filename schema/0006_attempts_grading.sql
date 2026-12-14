-- =====================================================================
-- Nikash — 0006: attempts, responses, grading
--
-- Timers are server-authoritative: the client never decides when an
-- attempt ends. `server_started_at` / `server_deadline_at` are stamped
-- by start_attempt() and are the only values the UI counts down against.
-- =====================================================================

create table public.attempts (
  id                  uuid primary key default gen_random_uuid(),
  test_id             uuid not null references public.tests(id) on delete cascade,
  student_id          uuid not null references public.profiles(id) on delete cascade,
  attempt_number      int not null default 1,
  status              public.attempt_status not null default 'in_progress',

  -- Teacher preview attempts are fully functional but excluded from all
  -- statistics, leaderboards and result exports.
  is_preview          boolean not null default false,

  server_started_at   timestamptz not null default now(),
  server_deadline_at  timestamptz,
  submitted_at        timestamptz,
  last_seen_at        timestamptz not null default now(),
  time_spent_seconds  int not null default 0,

  -- Frozen per-attempt randomisation so a refresh never reshuffles.
  question_order      uuid[] not null default '{}',    -- test_questions.id in display order
  option_order        jsonb not null default '{}'::jsonb,  -- {question_id: [option_id, ...]}

  delivery_mode       public.delivery_mode not null default 'online',
  device_id           uuid,          -- set for offline/mesh attempts
  ip_address          inet,
  user_agent          text,

  score               numeric(8,2),
  max_score           numeric(8,2),
  percentage          numeric(5,2),
  grading_status      public.grading_status not null default 'pending',
  graded_at           timestamptz,

  integrity_risk      public.risk_level not null default 'none',
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),

  unique (test_id, student_id, attempt_number)
);

create index attempts_test_idx    on public.attempts (test_id) where not is_preview;
create index attempts_student_idx on public.attempts (student_id, created_at desc);
create index attempts_live_idx    on public.attempts (test_id, last_seen_at) where status = 'in_progress';

-- Only one live attempt per student per test.
create unique index attempts_single_active
  on public.attempts (test_id, student_id)
  where status = 'in_progress';

-- ---------------------------------------------------------------------
-- Question palette state (the five Moodle-style states)
-- ---------------------------------------------------------------------

create table public.attempt_question_states (
  attempt_id       uuid not null references public.attempts(id) on delete cascade,
  test_question_id uuid not null references public.test_questions(id) on delete cascade,
  state            public.palette_state not null default 'not_visited',
  visit_count      int not null default 0,
  first_viewed_at  timestamptz,
  last_viewed_at   timestamptz,
  time_spent_ms    bigint not null default 0,
  updated_at       timestamptz not null default now(),
  primary key (attempt_id, test_question_id)
);

-- ---------------------------------------------------------------------
-- Current answer per question (last-write-wins by client_seq)
-- ---------------------------------------------------------------------

create table public.responses (
  id                 uuid primary key default gen_random_uuid(),
  attempt_id         uuid not null references public.attempts(id) on delete cascade,
  test_question_id   uuid not null references public.test_questions(id) on delete cascade,
  question_id        uuid not null references public.questions(id) on delete restrict,

  selected_option_ids uuid[] not null default '{}',
  answer_text        text,
  numeric_answer     numeric,
  answer_json        jsonb,          -- match pairs, ordering, coding metadata

  is_answered        boolean generated always as (
                       cardinality(selected_option_ids) > 0
                       or answer_text is not null
                       or numeric_answer is not null
                       or answer_json is not null
                     ) stored,

  -- Monotonic per attempt. Mesh packets arriving out of order are
  -- discarded if their seq is <= the stored one (design doc §17, §23).
  client_seq         bigint not null default 0,
  client_updated_at  timestamptz,
  server_updated_at  timestamptz not null default now(),
  sync_state         public.sync_state not null default 'server_acknowledged',
  arrived_via        public.transport_kind not null default 'http',

  unique (attempt_id, test_question_id)
);

create index responses_attempt_idx  on public.responses (attempt_id);
create index responses_question_idx on public.responses (question_id);

-- ---------------------------------------------------------------------
-- Append-only event log. This is the reconciliation backbone: HTTP
-- writes and mesh-delivered packets both land here, deduplicated by
-- packet_id, and `responses` is the projection of this log.
-- ---------------------------------------------------------------------

create table public.response_events (
  id                uuid primary key default gen_random_uuid(),
  attempt_id        uuid not null references public.attempts(id) on delete cascade,
  test_question_id  uuid references public.test_questions(id) on delete set null,
  seq               bigint not null,
  packet_id         uuid not null,
  event_type        text not null default 'answer_update'
                      check (event_type in ('answer_update','clear_answer','mark_review','unmark_review','visit','submit','checkpoint')),
  payload           jsonb not null default '{}'::jsonb,
  client_timestamp  timestamptz,
  received_at       timestamptz not null default now(),
  transport         public.transport_kind not null default 'http',
  hop_count         smallint,
  origin_device_id  uuid,
  relay_path        uuid[],
  applied           boolean not null default false,
  unique (packet_id),
  unique (attempt_id, seq)
);

create index response_events_attempt_idx on public.response_events (attempt_id, seq);
create index response_events_unapplied_idx on public.response_events (received_at) where not applied;

-- Per-attempt sync bookkeeping (mirrors design doc §47)
create table public.attempt_sync_state (
  attempt_id             uuid primary key references public.attempts(id) on delete cascade,
  last_received_seq      bigint not null default 0,
  last_confirmed_seq     bigint not null default 0,
  pending_count          int not null default 0,
  missing_seqs           bigint[] not null default '{}',
  last_packet_at         timestamptz,
  last_device_id         uuid,
  updated_at             timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Grading
-- ---------------------------------------------------------------------

create table public.grades (
  id                uuid primary key default gen_random_uuid(),
  attempt_id        uuid not null references public.attempts(id) on delete cascade,
  test_question_id  uuid not null references public.test_questions(id) on delete cascade,
  awarded_marks     numeric(6,2) not null default 0,
  max_marks         numeric(6,2) not null default 0,
  is_correct        boolean,
  auto_graded       boolean not null default true,
  status            public.grading_status not null default 'pending',
  graded_by         uuid references public.profiles(id) on delete set null,
  graded_at         timestamptz,
  feedback          text,
  rubric_scores     jsonb,
  unique (attempt_id, test_question_id)
);

create index grades_attempt_idx on public.grades (attempt_id);
create index grades_pending_idx on public.grades (status) where status = 'needs_manual';

-- Manual grading work queue for subjective items
create table public.manual_grading_queue (
  id                uuid primary key default gen_random_uuid(),
  test_id           uuid not null references public.tests(id) on delete cascade,
  attempt_id        uuid not null references public.attempts(id) on delete cascade,
  test_question_id  uuid not null references public.test_questions(id) on delete cascade,
  assigned_to       uuid references public.profiles(id) on delete set null,
  priority          int not null default 0,
  status            text not null default 'pending'
                      check (status in ('pending','claimed','completed','skipped')),
  claimed_at        timestamptz,
  completed_at      timestamptz,
  created_at        timestamptz not null default now(),
  unique (attempt_id, test_question_id)
);

create index manual_queue_work_idx
  on public.manual_grading_queue (test_id, priority desc, created_at)
  where status = 'pending';

-- Regrade-all: e.g. a wrong key was fixed after the test closed
create table public.regrade_jobs (
  id               uuid primary key default gen_random_uuid(),
  test_id          uuid not null references public.tests(id) on delete cascade,
  question_id      uuid references public.questions(id) on delete set null,
  scope            text not null default 'question' check (scope in ('question','test')),
  reason           text not null,
  requested_by     uuid references public.profiles(id) on delete set null,
  affected_count   int not null default 0,
  status           text not null default 'queued'
                     check (status in ('queued','running','completed','failed')),
  before_snapshot  jsonb,
  created_at       timestamptz not null default now(),
  completed_at     timestamptz
);

-- ---------------------------------------------------------------------
-- Code execution submissions
-- ---------------------------------------------------------------------

create table public.code_submissions (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles(id) on delete cascade,
  question_id     uuid not null references public.questions(id) on delete cascade,
  attempt_id      uuid references public.attempts(id) on delete cascade,  -- null = free practice
  language        text not null,
  source_code     text not null,
  is_final        boolean not null default false,
  status          text not null default 'queued'
                    check (status in ('queued','running','accepted','wrong_answer','tle','mle','runtime_error','compile_error','internal_error')),
  passed_count    int not null default 0,
  total_count     int not null default 0,
  runtime_ms      int,
  memory_kb       int,
  compile_output  text,
  judge_output    jsonb not null default '[]'::jsonb,   -- per-test-case results
  created_at      timestamptz not null default now(),
  judged_at       timestamptz
);

create index code_submissions_user_idx    on public.code_submissions (user_id, created_at desc);
create index code_submissions_attempt_idx on public.code_submissions (attempt_id);

-- ---------------------------------------------------------------------
-- Post-attempt analytics rows
-- ---------------------------------------------------------------------

create table public.attempt_topic_scores (
  attempt_id      uuid not null references public.attempts(id) on delete cascade,
  topic           text not null,
  difficulty      public.difficulty,
  questions_total int not null default 0,
  questions_correct int not null default 0,
  marks_awarded   numeric(8,2) not null default 0,
  marks_possible  numeric(8,2) not null default 0,
  primary key (attempt_id, topic, difficulty)
);

create table public.ai_feedback (
  id                  uuid primary key default gen_random_uuid(),
  attempt_id          uuid not null references public.attempts(id) on delete cascade,
  summary             text not null,
  strengths           jsonb not null default '[]'::jsonb,
  weaknesses          jsonb not null default '[]'::jsonb,
  recommended_topics  text[] not null default '{}',
  recommended_question_ids uuid[] not null default '{}',
  model               text,
  generation_run_id   uuid references public.generation_runs(id) on delete set null,
  generated_at        timestamptz not null default now(),
  unique (attempt_id)
);

create trigger attempts_touch                before update on public.attempts                for each row execute function public.touch_updated_at();
create trigger attempt_question_states_touch before update on public.attempt_question_states for each row execute function public.touch_updated_at();
create trigger attempt_sync_state_touch      before update on public.attempt_sync_state      for each row execute function public.touch_updated_at();
