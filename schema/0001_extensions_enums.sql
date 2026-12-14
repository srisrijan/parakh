-- =====================================================================
-- Nikash — 0001: extensions, enums, shared helpers
-- Target: Supabase (PostgreSQL 15+)
-- =====================================================================

create extension if not exists "vector"    with schema extensions;  -- RAG embeddings
create extension if not exists "pgcrypto"  with schema extensions;  -- password hashing, HMAC verify
create extension if not exists "pg_trgm"   with schema extensions;  -- fuzzy search on question stems
create extension if not exists "btree_gin" with schema extensions;

-- ---------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------

create type public.user_role as enum ('student', 'teacher', 'admin');

create type public.question_type as enum (
  'mcq_single', 'mcq_multi', 'true_false', 'fill_blank',
  'numeric', 'short_answer', 'long_answer', 'match', 'coding'
);

create type public.difficulty as enum ('easy', 'medium', 'hard');

create type public.bloom_level as enum (
  'remember', 'understand', 'apply', 'analyze', 'evaluate', 'create'
);

create type public.authoring_source as enum ('manual', 'ai_generated', 'imported');

create type public.import_format as enum ('aiken', 'gift', 'csv');

create type public.ingest_status as enum (
  'queued', 'extracting', 'chunking', 'embedding', 'ready', 'failed'
);

create type public.test_status as enum ('draft', 'published', 'archived');

create type public.delivery_mode as enum ('online', 'offline_mesh', 'live_session', 'practice');

create type public.results_visibility as enum ('immediate', 'after_close', 'manual', 'never');

create type public.attempt_status as enum (
  'not_started', 'in_progress', 'submitted', 'auto_submitted',
  'abandoned', 'voided'
);

-- Moodle-style question palette states
create type public.palette_state as enum (
  'not_visited', 'not_answered', 'answered', 'marked', 'answered_and_marked'
);

create type public.grading_status as enum (
  'pending', 'auto_graded', 'needs_manual', 'manually_graded', 'regraded'
);

-- Mirrors the offline design doc (§46): answer lifecycle on the student device
create type public.sync_state as enum (
  'local_only', 'pending', 'forwarded', 'server_acknowledged'
);

create type public.transport_kind as enum ('http', 'websocket', 'ble_mesh', 'manual_import');

create type public.packet_ingest_status as enum (
  'accepted', 'duplicate', 'superseded', 'rejected_auth',
  'rejected_stale', 'rejected_unknown_attempt', 'rejected_malformed'
);

create type public.live_session_status as enum (
  'lobby', 'question_open', 'question_closed', 'paused', 'ended'
);

create type public.proctor_event_type as enum (
  'fullscreen_enter', 'fullscreen_exit', 'tab_blur', 'tab_focus',
  'visibility_hidden', 'visibility_visible', 'copy_attempt', 'paste_attempt',
  'context_menu', 'devtools_suspected', 'resize_suspicious',
  'heartbeat_missed', 'heartbeat_resumed', 'network_lost', 'network_restored',
  'warning_issued', 'forced_submit', 'unsupported_environment'
);

create type public.severity as enum ('info', 'warning', 'critical');

create type public.risk_level as enum ('none', 'low', 'medium', 'high');

-- ---------------------------------------------------------------------
-- Shared trigger: updated_at
-- ---------------------------------------------------------------------

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

comment on function public.touch_updated_at is
  'Attach as BEFORE UPDATE trigger on any table with an updated_at column.';
