-- =====================================================================
-- Nikash — 0005: tests, scheduling, access control
-- =====================================================================

create table public.proctoring_profiles (
  id                      uuid primary key default gen_random_uuid(),
  owner_id                uuid references public.profiles(id) on delete cascade,
  institution_id          uuid references public.institutions(id) on delete cascade,
  name                    text not null,
  require_fullscreen      boolean not null default true,
  auto_submit_on_exit     boolean not null default false,
  max_tab_switches        int not null default 3,
  block_copy_paste        boolean not null default true,
  block_context_menu      boolean not null default true,
  block_text_selection    boolean not null default false,
  heartbeat_interval_sec  int not null default 15,
  missed_heartbeat_limit  int not null default 4,
  warnings_before_submit  int not null default 3,
  require_camera          boolean not null default false,
  -- Honest capability note surfaced in the UI: iOS Safari has no
  -- Fullscreen API, so fullscreen enforcement degrades to detection only.
  degrade_gracefully      boolean not null default true,
  extra_config            jsonb not null default '{}'::jsonb,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);

create table public.tests (
  id                     uuid primary key default gen_random_uuid(),
  owner_id               uuid not null references public.profiles(id) on delete restrict,
  institution_id         uuid references public.institutions(id) on delete set null,
  course_id              uuid references public.courses(id) on delete set null,
  folder_id              uuid references public.folders(id) on delete set null,

  title                  text not null,
  description            text,
  instructions           text,
  status                 public.test_status not null default 'draft',
  delivery_mode          public.delivery_mode not null default 'online',

  -- timing
  duration_seconds       int check (duration_seconds is null or duration_seconds > 0),
  opens_at               timestamptz,
  closes_at              timestamptz,
  late_entry_cutoff_sec  int not null default 0,   -- no new attempts after opens_at + this
  submit_grace_sec       int not null default 30,  -- clock-skew tolerance on the deadline

  -- navigation / presentation
  allow_free_navigation  boolean not null default true,
  show_palette           boolean not null default true,
  allow_mark_for_review  boolean not null default true,
  shuffle_questions      boolean not null default false,
  shuffle_options        boolean not null default false,
  questions_per_page     int not null default 1,

  -- attempts & scoring
  max_attempts           int not null default 1 check (max_attempts >= 1),
  total_marks            numeric(8,2) not null default 0,
  passing_marks          numeric(8,2),
  negative_marking       boolean not null default false,

  -- access
  require_password       boolean not null default false,
  password_hash          text,                     -- extensions.crypt(), never plaintext
  access_scope           text not null default 'assigned'
                           check (access_scope in ('assigned','institution','link','public')),

  -- results
  results_visibility     public.results_visibility not null default 'after_close',
  show_correct_answers   boolean not null default false,
  show_explanations      boolean not null default false,

  proctoring_profile_id  uuid references public.proctoring_profiles(id) on delete set null,

  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  published_at           timestamptz,

  constraint tests_window_valid check (opens_at is null or closes_at is null or closes_at > opens_at),
  constraint tests_password_present check (not require_password or password_hash is not null)
);

create index tests_owner_idx  on public.tests (owner_id, status);
create index tests_course_idx on public.tests (course_id);
create index tests_window_idx on public.tests (opens_at, closes_at) where status = 'published';

-- Sections within a paper (Part A / Part B, or per-unit blocks)
create table public.test_sections (
  id                uuid primary key default gen_random_uuid(),
  test_id           uuid not null references public.tests(id) on delete cascade,
  title             text not null,
  instructions      text,
  position          int not null,
  duration_seconds  int,      -- optional per-section timer
  pick_count        int,      -- pick N at random from this section's pool
  unique (test_id, position)
);

create table public.test_questions (
  id           uuid primary key default gen_random_uuid(),
  test_id      uuid not null references public.tests(id) on delete cascade,
  section_id   uuid references public.test_sections(id) on delete set null,
  question_id  uuid not null references public.questions(id) on delete restrict,
  position     int not null,
  marks        numeric(6,2) not null default 1 check (marks >= 0),
  negative_marks numeric(6,2) not null default 0 check (negative_marks >= 0),
  is_required  boolean not null default true,
  created_at   timestamptz not null default now(),
  unique (test_id, question_id),
  unique (test_id, position) deferrable initially deferred
);

create index test_questions_test_idx on public.test_questions (test_id, position);

-- Keep tests.total_marks in sync
create or replace function public.recalc_test_total_marks()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_test_id uuid := coalesce(new.test_id, old.test_id);
begin
  update public.tests t
     set total_marks = coalesce((select sum(tq.marks) from public.test_questions tq where tq.test_id = v_test_id), 0)
   where t.id = v_test_id;
  return null;
end;
$$;

create trigger test_questions_total_marks
  after insert or update of marks or delete on public.test_questions
  for each row execute function public.recalc_test_total_marks();

-- ---------------------------------------------------------------------
-- Who can take it
-- ---------------------------------------------------------------------

create table public.test_audiences (
  test_id    uuid not null references public.tests(id) on delete cascade,
  section_id uuid not null references public.class_sections(id) on delete cascade,
  primary key (test_id, section_id)
);

create table public.test_participants (
  test_id     uuid not null references public.tests(id) on delete cascade,
  student_id  uuid not null references public.profiles(id) on delete cascade,
  invited_at  timestamptz not null default now(),
  primary key (test_id, student_id)
);

-- Per-student overrides: extra time, separate window, password exemption
create table public.test_accommodations (
  id                  uuid primary key default gen_random_uuid(),
  test_id             uuid not null references public.tests(id) on delete cascade,
  student_id          uuid not null references public.profiles(id) on delete cascade,
  extra_time_seconds  int not null default 0,
  time_multiplier     numeric(4,2) not null default 1.0 check (time_multiplier >= 1.0),
  opens_at_override   timestamptz,
  closes_at_override  timestamptz,
  extra_attempts      int not null default 0,
  skip_password       boolean not null default false,
  relax_proctoring    boolean not null default false,
  note                text,
  created_by          uuid references public.profiles(id) on delete set null,
  created_at          timestamptz not null default now(),
  unique (test_id, student_id)
);

-- ---------------------------------------------------------------------
-- Eligibility helper (used by RLS and by start_attempt)
-- ---------------------------------------------------------------------

create or replace function public.can_take_test(p_test_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.tests t
    where t.id = p_test_id
      and t.status = 'published'
      and (
        t.access_scope in ('link','public')
        or (t.access_scope = 'institution' and t.institution_id = public.my_institution())
        or exists (select 1 from public.test_participants tp
                    where tp.test_id = t.id and tp.student_id = (select auth.uid()))
        or exists (select 1 from public.test_audiences ta
                    join public.enrollments e on e.section_id = ta.section_id
                   where ta.test_id = t.id
                     and e.student_id = (select auth.uid())
                     and e.status = 'active')
      )
  );
$$;

create or replace function public.owns_test(p_test_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.tests t
    where t.id = p_test_id
      and (t.owner_id = (select auth.uid())
           or (t.course_id is not null and public.can_edit_course(t.course_id)))
  ) or public.is_admin();
$$;

create trigger tests_touch              before update on public.tests              for each row execute function public.touch_updated_at();
create trigger proctoring_profiles_touch before update on public.proctoring_profiles for each row execute function public.touch_updated_at();
