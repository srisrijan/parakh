-- =====================================================================
-- Nikash — 0007: live classroom quiz mode
-- =====================================================================

create table public.live_sessions (
  id                        uuid primary key default gen_random_uuid(),
  test_id                   uuid not null references public.tests(id) on delete cascade,
  host_id                   uuid not null references public.profiles(id) on delete cascade,
  room_code                 text not null unique,
  status                    public.live_session_status not null default 'lobby',

  current_position          int not null default 0,
  current_test_question_id  uuid references public.test_questions(id) on delete set null,
  question_started_at       timestamptz,
  question_ends_at          timestamptz,

  default_question_seconds  int not null default 30,
  allow_late_join           boolean not null default true,
  allow_anonymous           boolean not null default true,
  scoring_mode              text not null default 'speed_bonus'
                              check (scoring_mode in ('correctness','speed_bonus','streak')),
  base_points               int not null default 1000,
  show_leaderboard_between  boolean not null default true,
  adaptive_difficulty       boolean not null default false,

  settings                  jsonb not null default '{}'::jsonb,
  started_at                timestamptz,
  ended_at                  timestamptz,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now()
);

create index live_sessions_host_idx on public.live_sessions (host_id, created_at desc);
create index live_sessions_active_idx on public.live_sessions (room_code) where status <> 'ended';

-- Collision-resistant 6-char room code (no ambiguous 0/O/1/I).
create or replace function public.generate_room_code()
returns text
language plpgsql volatile set search_path = ''
as $$
declare
  alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  candidate text;
  i int;
begin
  loop
    candidate := '';
    for i in 1..6 loop
      candidate := candidate || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (
      select 1 from public.live_sessions
      where room_code = candidate and status <> 'ended'
    );
  end loop;
  return candidate;
end;
$$;

create table public.live_participants (
  id             uuid primary key default gen_random_uuid(),
  session_id     uuid not null references public.live_sessions(id) on delete cascade,
  user_id        uuid references public.profiles(id) on delete set null,  -- null = anonymous guest
  display_name   text not null,
  join_token     uuid not null default gen_random_uuid(),                 -- identifies guests
  score          numeric(10,2) not null default 0,
  correct_count  int not null default 0,
  answered_count int not null default 0,
  streak         int not null default 0,
  best_streak    int not null default 0,
  rank           int,
  is_connected   boolean not null default true,
  joined_at      timestamptz not null default now(),
  last_seen_at   timestamptz not null default now()
);

create unique index live_participants_user_unique
  on public.live_participants (session_id, user_id)
  where user_id is not null;
create unique index live_participants_name_unique
  on public.live_participants (session_id, lower(display_name));
create index live_participants_board_idx
  on public.live_participants (session_id, score desc);

create table public.live_answers (
  id                uuid primary key default gen_random_uuid(),
  session_id        uuid not null references public.live_sessions(id) on delete cascade,
  participant_id    uuid not null references public.live_participants(id) on delete cascade,
  test_question_id  uuid not null references public.test_questions(id) on delete cascade,
  selected_option_ids uuid[] not null default '{}',
  answer_text       text,
  is_correct        boolean,
  response_time_ms  int,
  points_awarded    numeric(10,2) not null default 0,
  answered_at       timestamptz not null default now(),
  unique (session_id, participant_id, test_question_id)
);

create index live_answers_question_idx on public.live_answers (session_id, test_question_id);

-- Per-question aggregate the host sees while the question is open
create or replace view public.live_question_stats as
with exploded as (
  select session_id, test_question_id, unnest(selected_option_ids) as option_id
  from public.live_answers
)
select
  la.session_id,
  la.test_question_id,
  count(*)                              as answers_received,
  count(*) filter (where la.is_correct) as correct_count,
  round(avg(la.response_time_ms))       as avg_response_ms,
  (
    select jsonb_object_agg(e.option_id, e.cnt)
    from (
      select x.option_id, count(*) as cnt
      from exploded x
      where x.session_id = la.session_id
        and x.test_question_id = la.test_question_id
      group by x.option_id
    ) e
  ) as option_distribution
from public.live_answers la
group by la.session_id, la.test_question_id;

create or replace view public.live_leaderboard as
select
  p.session_id,
  p.id as participant_id,
  p.display_name,
  p.user_id,
  p.score,
  p.correct_count,
  p.answered_count,
  p.best_streak,
  rank() over (partition by p.session_id order by p.score desc, p.correct_count desc) as position
from public.live_participants p;

create trigger live_sessions_touch before update on public.live_sessions for each row execute function public.touch_updated_at();
