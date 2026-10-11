-- =====================================================================
-- Nikash — 0008: proctoring telemetry
--
-- Scope note: this records what a browser can actually observe. It is
-- deterrence and evidence, not prevention. A second device, a VM, or a
-- disabled JS engine defeats all of it, and iOS Safari exposes no
-- Fullscreen API at all. `environment_capabilities` stores what the
-- client could and could not enforce so reports stay honest.
-- =====================================================================

create table public.proctor_events (
  id           bigint generated always as identity primary key,
  attempt_id   uuid not null references public.attempts(id) on delete cascade,
  type         public.proctor_event_type not null,
  severity     public.severity not null default 'info',
  occurred_at  timestamptz not null,        -- client clock
  received_at  timestamptz not null default now(),
  client_seq   bigint,
  duration_ms  int,                          -- e.g. how long the tab stayed blurred
  details      jsonb not null default '{}'::jsonb
);

create index proctor_events_attempt_idx on public.proctor_events (attempt_id, occurred_at);
create index proctor_events_severity_idx on public.proctor_events (attempt_id) where severity <> 'info';

-- High-volume: keep only the rolling state, not every ping.
create table public.attempt_heartbeats (
  attempt_id        uuid primary key references public.attempts(id) on delete cascade,
  last_seq          bigint not null default 0,
  last_sent_at      timestamptz,
  last_received_at  timestamptz not null default now(),
  interval_seconds  int not null default 15,
  missed_count      int not null default 0,
  total_missed      int not null default 0,
  max_gap_seconds   int not null default 0,
  avg_latency_ms    int,
  is_alive          boolean not null default true
);

create index attempt_heartbeats_stale_idx
  on public.attempt_heartbeats (last_received_at)
  where is_alive;

create table public.proctor_warnings (
  id               uuid primary key default gen_random_uuid(),
  attempt_id       uuid not null references public.attempts(id) on delete cascade,
  level            int not null,             -- 1, 2, 3 -> escalation ladder
  reason           text not null,
  triggered_by     public.proctor_event_type,
  issued_at        timestamptz not null default now(),
  acknowledged_at  timestamptz,
  auto_submitted   boolean not null default false
);

create index proctor_warnings_attempt_idx on public.proctor_warnings (attempt_id, issued_at);

create table public.integrity_reports (
  attempt_id            uuid primary key references public.attempts(id) on delete cascade,
  tab_switches          int not null default 0,
  fullscreen_exits      int not null default 0,
  copy_attempts         int not null default 0,
  paste_attempts        int not null default 0,
  context_menu_attempts int not null default 0,
  missed_heartbeats     int not null default 0,
  total_blur_ms         bigint not null default 0,
  longest_blur_ms       int not null default 0,
  warnings_issued       int not null default 0,
  risk                  public.risk_level not null default 'none',
  -- What the browser could NOT enforce on this device, recorded so the
  -- report cannot imply a guarantee it never had.
  environment_capabilities jsonb not null default '{}'::jsonb,
  unenforceable_controls   text[] not null default '{}',
  reviewer_notes        text,
  reviewed_by           uuid references public.profiles(id) on delete set null,
  reviewed_at           timestamptz,
  generated_at          timestamptz not null default now()
);

-- Live invigilator view: one row per in-progress attempt.
create or replace view public.invigilator_monitor as
select
  a.id            as attempt_id,
  a.test_id,
  a.student_id,
  p.full_name,
  p.roll_number,
  a.status,
  a.server_started_at,
  a.server_deadline_at,
  greatest(0, extract(epoch from (a.server_deadline_at - now()))::int) as seconds_remaining,
  hb.last_received_at,
  hb.missed_count,
  hb.is_alive,
  coalesce(ir.tab_switches, 0)     as tab_switches,
  coalesce(ir.fullscreen_exits, 0) as fullscreen_exits,
  coalesce(ir.warnings_issued, 0)  as warnings_issued,
  coalesce(ir.risk, 'none')        as risk,
  (select count(*) from public.responses r where r.attempt_id = a.id and r.is_answered) as answered_count
from public.attempts a
join public.profiles p on p.id = a.student_id
left join public.attempt_heartbeats hb on hb.attempt_id = a.id
left join public.integrity_reports ir on ir.attempt_id = a.id
where a.status = 'in_progress' and not a.is_preview;
