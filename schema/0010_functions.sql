-- =====================================================================
-- Nikash — 0010: RPC layer
--
-- Anything that must not be decided by the client lives here as a
-- SECURITY DEFINER function: deadlines, password checks, correctness,
-- attempt limits. The client can call these; it cannot write the tables
-- they protect (see the RLS policies in 0011).
-- =====================================================================

-- ---------------------------------------------------------------------
-- Small helpers
-- ---------------------------------------------------------------------

create or replace function public.arrays_equal_unordered(a uuid[], b uuid[])
returns boolean
language sql immutable
as $$
  select coalesce(
    (select array_agg(x order by x) from unnest(coalesce(a,'{}')) x)
    is not distinct from
    (select array_agg(y order by y) from unnest(coalesce(b,'{}')) y),
    true
  );
$$;

create or replace function public.normalize_answer(t text, p_case_sensitive boolean, p_trim boolean)
returns text
language sql immutable
as $$
  select case
    when t is null then null
    else (case when p_case_sensitive then x else lower(x) end)
  end
  from (select case when p_trim then btrim(regexp_replace(t, '\s+', ' ', 'g')) else t end as x) s;
$$;

-- Effective window + duration for a student, accommodations applied.
create or replace function public.effective_test_window(p_test_id uuid, p_student_id uuid)
returns table (opens_at timestamptz, closes_at timestamptz, duration_seconds int, extra_attempts int, skip_password boolean)
language sql stable security definer set search_path = ''
as $$
  select
    coalesce(acc.opens_at_override, t.opens_at),
    coalesce(acc.closes_at_override, t.closes_at),
    case when t.duration_seconds is null then null
         else (t.duration_seconds * coalesce(acc.time_multiplier, 1.0))::int
              + coalesce(acc.extra_time_seconds, 0)
    end,
    coalesce(acc.extra_attempts, 0),
    coalesce(acc.skip_password, false)
  from public.tests t
  left join public.test_accommodations acc
         on acc.test_id = t.id and acc.student_id = p_student_id
  where t.id = p_test_id;
$$;

-- ---------------------------------------------------------------------
-- start_attempt
-- ---------------------------------------------------------------------

create or replace function public.start_attempt(
  p_test_id   uuid,
  p_password  text default null,
  p_device_id uuid default null,
  p_preview   boolean default false
)
returns public.attempts
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid      uuid := (select auth.uid());
  v_test     public.tests%rowtype;
  v_win      record;
  v_attempt  public.attempts%rowtype;
  v_used     int;
  v_deadline timestamptz;
  v_order    uuid[];
  v_opts     jsonb := '{}'::jsonb;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  select * into v_test from public.tests where id = p_test_id;
  if not found then raise exception 'TEST_NOT_FOUND'; end if;

  -- Teacher preview: full paper, zero impact on statistics.
  if p_preview then
    if not public.owns_test(p_test_id) then raise exception 'NOT_TEST_OWNER'; end if;
  else
    if v_test.status <> 'published' then raise exception 'TEST_NOT_PUBLISHED'; end if;
    if not public.can_take_test(p_test_id) then raise exception 'NOT_ELIGIBLE'; end if;
  end if;

  select * into v_win from public.effective_test_window(p_test_id, v_uid);

  if not p_preview then
    if v_win.opens_at is not null and now() < v_win.opens_at then
      raise exception 'TEST_NOT_OPEN_YET';
    end if;
    if v_win.closes_at is not null and now() > v_win.closes_at then
      raise exception 'TEST_CLOSED';
    end if;
    if v_test.late_entry_cutoff_sec > 0
       and v_win.opens_at is not null
       and now() > v_win.opens_at + make_interval(secs => v_test.late_entry_cutoff_sec) then
      raise exception 'LATE_ENTRY_CUTOFF_PASSED';
    end if;

    if v_test.require_password and not v_win.skip_password then
      if p_password is null
         or v_test.password_hash is null
         or extensions.crypt(p_password, v_test.password_hash) <> v_test.password_hash then
        raise exception 'INVALID_PASSWORD';
      end if;
    end if;
  end if;

  -- Resume an existing live attempt rather than starting a second one.
  select * into v_attempt
  from public.attempts
  where test_id = p_test_id and student_id = v_uid and status = 'in_progress'
  limit 1;
  if found then
    update public.attempts set last_seen_at = now() where id = v_attempt.id;
    return v_attempt;
  end if;

  if not p_preview then
    select count(*) into v_used
    from public.attempts
    where test_id = p_test_id and student_id = v_uid and not is_preview
      and status in ('submitted','auto_submitted','abandoned');
    if v_used >= v_test.max_attempts + v_win.extra_attempts then
      raise exception 'MAX_ATTEMPTS_REACHED';
    end if;
  end if;

  -- Freeze question order for this attempt.
  select array_agg(tq.id order by
           case when v_test.shuffle_questions then random() else tq.position end)
    into v_order
  from public.test_questions tq
  where tq.test_id = p_test_id;

  if v_test.shuffle_options then
    select coalesce(jsonb_object_agg(q.question_id, q.ids), '{}'::jsonb) into v_opts
    from (
      select tq.question_id,
             to_jsonb(array_agg(o.id order by random())) as ids
      from public.test_questions tq
      join public.question_options o on o.question_id = tq.question_id
      where tq.test_id = p_test_id
      group by tq.question_id
    ) q;
  end if;

  v_deadline := case
    when v_test.duration_seconds is null then v_win.closes_at
    else least(
      now() + make_interval(secs => coalesce(v_win.duration_seconds, v_test.duration_seconds)),
      coalesce(v_win.closes_at, 'infinity'::timestamptz)
    )
  end;

  insert into public.attempts (
    test_id, student_id, attempt_number, status, is_preview,
    server_started_at, server_deadline_at, question_order, option_order,
    delivery_mode, device_id, max_score
  )
  values (
    p_test_id, v_uid, coalesce(v_used, 0) + 1, 'in_progress', p_preview,
    now(), v_deadline, coalesce(v_order, '{}'), v_opts,
    v_test.delivery_mode, p_device_id, v_test.total_marks
  )
  returning * into v_attempt;

  insert into public.attempt_question_states (attempt_id, test_question_id)
  select v_attempt.id, unnest(coalesce(v_order, '{}'));

  insert into public.attempt_sync_state (attempt_id) values (v_attempt.id)
  on conflict do nothing;

  insert into public.attempt_heartbeats (attempt_id) values (v_attempt.id)
  on conflict do nothing;

  return v_attempt;
end;
$$;

-- ---------------------------------------------------------------------
-- get_attempt_paper — the only student-facing read of question content.
-- Strips every answer key and hidden test case.
-- ---------------------------------------------------------------------

create or replace function public.get_attempt_paper(p_attempt_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_a   public.attempts%rowtype;
  v_out jsonb;
begin
  select * into v_a from public.attempts where id = p_attempt_id;
  if not found then raise exception 'ATTEMPT_NOT_FOUND'; end if;
  if v_a.student_id <> v_uid and not public.owns_test(v_a.test_id) then
    raise exception 'FORBIDDEN';
  end if;

  select jsonb_build_object(
    'attempt_id', v_a.id,
    'server_now', now(),
    'server_started_at', v_a.server_started_at,
    'server_deadline_at', v_a.server_deadline_at,
    'questions', coalesce(jsonb_agg(s.item order by s.ord), '[]'::jsonb)
  )
  into v_out
  from (
    select
      array_position(v_a.question_order, tq.id) as ord,
      jsonb_build_object(
        'test_question_id', tq.id,
        'question_id', qs.id,
        'type', qs.type,
        'stem', qs.stem,
        'stem_format', qs.stem_format,
        'media', qs.media,
        'marks', tq.marks,
        'negative_marks', tq.negative_marks,
        'section_id', tq.section_id,
        'options', coalesce((
          select jsonb_agg(jsonb_build_object('id', o.id, 'label', o.label, 'content', o.content, 'media_url', o.media_url)
                           order by coalesce(
                             array_position(
                               (select array_agg((e)::uuid) from jsonb_array_elements_text(v_a.option_order -> qs.id::text) e),
                               o.id),
                             o.position))
          from public.question_options o where o.question_id = qs.id
        ), '[]'::jsonb),
        'sample_cases', coalesce((
          select jsonb_agg(jsonb_build_object('input', c.input, 'expected_output', c.expected_output, 'explanation', c.explanation)
                           order by c.position)
          from public.coding_test_cases c
          where c.question_id = qs.id and c.is_sample
        ), '[]'::jsonb)
      ) as item
    from public.test_questions tq
    join public.questions qs on qs.id = tq.question_id
    where tq.test_id = v_a.test_id
      and tq.id = any(v_a.question_order)
  ) s;

  return v_out;
end;
$$;

-- ---------------------------------------------------------------------
-- save_response — deadline enforced server side
-- ---------------------------------------------------------------------

create or replace function public.save_response(
  p_attempt_id        uuid,
  p_test_question_id  uuid,
  p_selected_options  uuid[] default '{}',
  p_answer_text       text default null,
  p_numeric_answer    numeric default null,
  p_answer_json       jsonb default null,
  p_client_seq        bigint default 0,
  p_palette_state     public.palette_state default null
)
returns public.responses
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_a   public.attempts%rowtype;
  v_qid uuid;
  v_r   public.responses%rowtype;
  v_grace int;
begin
  select * into v_a from public.attempts where id = p_attempt_id;
  if not found then raise exception 'ATTEMPT_NOT_FOUND'; end if;
  if v_a.student_id <> v_uid then raise exception 'FORBIDDEN'; end if;
  if v_a.status <> 'in_progress' then raise exception 'ATTEMPT_NOT_ACTIVE'; end if;

  select submit_grace_sec into v_grace from public.tests where id = v_a.test_id;
  if v_a.server_deadline_at is not null
     and now() > v_a.server_deadline_at + make_interval(secs => coalesce(v_grace, 0)) then
    raise exception 'DEADLINE_PASSED';
  end if;

  select question_id into v_qid from public.test_questions
   where id = p_test_question_id and test_id = v_a.test_id;
  if v_qid is null then raise exception 'QUESTION_NOT_IN_TEST'; end if;

  insert into public.responses as r (
    attempt_id, test_question_id, question_id,
    selected_option_ids, answer_text, numeric_answer, answer_json,
    client_seq, client_updated_at, server_updated_at, sync_state, arrived_via
  )
  values (
    p_attempt_id, p_test_question_id, v_qid,
    coalesce(p_selected_options, '{}'), p_answer_text, p_numeric_answer, p_answer_json,
    p_client_seq, now(), now(), 'server_acknowledged', 'http'
  )
  on conflict (attempt_id, test_question_id) do update
    set selected_option_ids = excluded.selected_option_ids,
        answer_text         = excluded.answer_text,
        numeric_answer      = excluded.numeric_answer,
        answer_json         = excluded.answer_json,
        client_seq          = greatest(r.client_seq, excluded.client_seq),
        client_updated_at   = excluded.client_updated_at,
        server_updated_at   = now(),
        sync_state          = 'server_acknowledged'
    where excluded.client_seq >= r.client_seq   -- ignore stale out-of-order writes
  returning * into v_r;

  if v_r.id is null then
    select * into v_r from public.responses
     where attempt_id = p_attempt_id and test_question_id = p_test_question_id;
  end if;

  update public.attempt_question_states
     set state = coalesce(p_palette_state,
           case when v_r.is_answered then 'answered'::public.palette_state
                else 'not_answered'::public.palette_state end),
         last_viewed_at = now(),
         updated_at = now()
   where attempt_id = p_attempt_id and test_question_id = p_test_question_id;

  update public.attempts set last_seen_at = now() where id = p_attempt_id;
  return v_r;
end;
$$;

-- ---------------------------------------------------------------------
-- Auto-grading
-- ---------------------------------------------------------------------

create or replace function public.grade_attempt(p_attempt_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  rec record;
  v_correct boolean;
  v_marks numeric;
  v_needs_manual boolean := false;
  v_total numeric := 0;
  v_max numeric := 0;
  v_test_id uuid;
begin
  select test_id into v_test_id from public.attempts where id = p_attempt_id;

  for rec in
    select tq.id as tq_id, tq.marks, tq.negative_marks, q.id as q_id, q.type,
           r.selected_option_ids, r.answer_text, r.numeric_answer, r.is_answered,
           k.correct_option_ids, k.accepted_answers, k.case_sensitive, k.trim_whitespace,
           k.numeric_value, k.numeric_tolerance, k.regex_pattern
    from public.test_questions tq
    join public.questions q on q.id = tq.question_id
    left join public.responses r on r.attempt_id = p_attempt_id and r.test_question_id = tq.id
    left join public.question_keys k on k.question_id = q.id
    where tq.test_id = v_test_id
  loop
    v_max := v_max + rec.marks;
    v_correct := null;
    v_marks := 0;

    -- No usable key -> route to a human rather than silently marking it wrong.
    if (rec.type in ('long_answer','short_answer')
        and coalesce(cardinality(rec.accepted_answers), 0) = 0)
       or (rec.type = 'match' and rec.tq_id is not null and rec.q_id is not null
           and not exists (select 1 from public.question_keys k2
                           where k2.question_id = rec.q_id and k2.match_pairs is not null))
    then
      v_needs_manual := true;
      insert into public.grades (attempt_id, test_question_id, awarded_marks, max_marks, is_correct, auto_graded, status)
      values (p_attempt_id, rec.tq_id, 0, rec.marks, null, false, 'needs_manual')
      on conflict (attempt_id, test_question_id) do update
        set max_marks = excluded.max_marks, status = 'needs_manual';

      insert into public.manual_grading_queue (test_id, attempt_id, test_question_id)
      values (v_test_id, p_attempt_id, rec.tq_id)
      on conflict do nothing;
      continue;
    end if;

    if coalesce(rec.is_answered, false) then
      v_correct := case rec.type
        when 'mcq_single' then public.arrays_equal_unordered(rec.selected_option_ids, rec.correct_option_ids)
        when 'true_false' then public.arrays_equal_unordered(rec.selected_option_ids, rec.correct_option_ids)
        when 'mcq_multi'  then public.arrays_equal_unordered(rec.selected_option_ids, rec.correct_option_ids)
        when 'numeric'    then rec.numeric_value is not null
                               and abs(coalesce(rec.numeric_answer, 0) - rec.numeric_value) <= coalesce(rec.numeric_tolerance, 0)
        when 'fill_blank' then (
          case when rec.regex_pattern is not null
               then coalesce(rec.answer_text, '') ~ rec.regex_pattern
               else public.normalize_answer(rec.answer_text, rec.case_sensitive, rec.trim_whitespace) = any (
                      select public.normalize_answer(a, rec.case_sensitive, rec.trim_whitespace)
                      from unnest(rec.accepted_answers) a)
          end)
        when 'short_answer' then public.normalize_answer(rec.answer_text, rec.case_sensitive, rec.trim_whitespace) = any (
                      select public.normalize_answer(a, rec.case_sensitive, rec.trim_whitespace)
                      from unnest(rec.accepted_answers) a)
        when 'coding' then exists (
                      select 1 from public.code_submissions cs
                      where cs.attempt_id = p_attempt_id and cs.question_id = rec.q_id
                        and cs.status = 'accepted')
        else null
      end;

      v_marks := case
        when v_correct then rec.marks
        when v_correct is false then -rec.negative_marks
        else 0
      end;
    end if;

    v_total := v_total + v_marks;

    insert into public.grades (attempt_id, test_question_id, awarded_marks, max_marks, is_correct, auto_graded, status, graded_at)
    values (p_attempt_id, rec.tq_id, v_marks, rec.marks, v_correct, true, 'auto_graded', now())
    on conflict (attempt_id, test_question_id) do update
      set awarded_marks = excluded.awarded_marks,
          max_marks     = excluded.max_marks,
          is_correct    = excluded.is_correct,
          status        = 'auto_graded',
          graded_at     = now();
  end loop;

  update public.attempts
     set score = greatest(v_total, 0),
         max_score = v_max,
         percentage = case when v_max > 0 then round(greatest(v_total,0) / v_max * 100, 2) else 0 end,
         grading_status = case when v_needs_manual then 'needs_manual' else 'auto_graded' end,
         graded_at = now()
   where id = p_attempt_id;

  -- topic breakdown for AI feedback
  delete from public.attempt_topic_scores where attempt_id = p_attempt_id;
  insert into public.attempt_topic_scores (attempt_id, topic, difficulty, questions_total, questions_correct, marks_awarded, marks_possible)
  select p_attempt_id, coalesce(q.topic,'Uncategorised'), q.difficulty,
         count(*), count(*) filter (where g.is_correct),
         sum(g.awarded_marks), sum(g.max_marks)
  from public.grades g
  join public.test_questions tq on tq.id = g.test_question_id
  join public.questions q on q.id = tq.question_id
  where g.attempt_id = p_attempt_id
  group by 2, 3;
end;
$$;

-- ---------------------------------------------------------------------
-- submit_attempt
-- ---------------------------------------------------------------------

create or replace function public.submit_attempt(
  p_attempt_id uuid,
  p_auto       boolean default false
)
returns public.attempts
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_a   public.attempts%rowtype;
begin
  select * into v_a from public.attempts where id = p_attempt_id for update;
  if not found then raise exception 'ATTEMPT_NOT_FOUND'; end if;
  if v_a.student_id <> v_uid and not public.owns_test(v_a.test_id) then
    raise exception 'FORBIDDEN';
  end if;
  if v_a.status <> 'in_progress' then
    return v_a;   -- idempotent
  end if;

  update public.attempts
     set status = case when p_auto then 'auto_submitted' else 'submitted' end,
         submitted_at = now(),
         time_spent_seconds = greatest(0, extract(epoch from (now() - server_started_at))::int)
   where id = p_attempt_id
  returning * into v_a;

  perform public.grade_attempt(p_attempt_id);
  select * into v_a from public.attempts where id = p_attempt_id;
  return v_a;
end;
$$;

-- ---------------------------------------------------------------------
-- Mesh ingestion — idempotent by packet_id (design doc §19, §26, §28)
-- Called by the batch processor with the service role, never by a client.
-- ---------------------------------------------------------------------

create or replace function public.ingest_mesh_packet(
  p_batch_id     uuid,
  p_packet_id    uuid,
  p_packet_type  text,
  p_attempt_id   uuid,
  p_seq          bigint,
  p_question_ref text,
  p_payload      jsonb,
  p_auth_verified boolean default true,
  p_hop_count    smallint default null,
  p_origin_device uuid default null,
  p_device_ts    timestamptz default null,
  p_received_at  timestamptz default null
)
returns public.packet_ingest_status
language plpgsql security definer set search_path = ''
as $$
declare
  v_status public.packet_ingest_status := 'accepted';
  v_tq uuid;
  v_qid uuid;
  v_a public.attempts%rowtype;
  v_attempt_fk uuid := null;   -- stays null if the attempt is unknown, so the
                               -- audit row can still be written
  v_existing_seq bigint;
begin
  -- Duplicate delivery: the mesh is expected to deliver the same packet
  -- more than once. Record it and stop.
  if exists (select 1 from public.mesh_packets where packet_id = p_packet_id) then
    return 'duplicate';
  end if;

  -- An unregistered relay device must not break the audit insert.
  if p_origin_device is not null
     and not exists (select 1 from public.mesh_devices where id = p_origin_device) then
    p_origin_device := null;
  end if;

  if not p_auth_verified then
    v_status := 'rejected_auth';
  else
    select * into v_a from public.attempts where id = p_attempt_id;
    if not found then
      v_status := 'rejected_unknown_attempt';
    else
      v_attempt_fk := v_a.id;
    end if;
  end if;

  insert into public.mesh_packets (
    batch_id, packet_id, packet_type, attempt_id, seq, question_ref, payload,
    auth_verified, hop_count, origin_device_id, device_timestamp,
    server_received_at, ingest_status, ingested_at
  ) values (
    p_batch_id, p_packet_id, p_packet_type, v_attempt_fk, p_seq, p_question_ref, p_payload,
    p_auth_verified, p_hop_count, p_origin_device, p_device_ts,
    coalesce(p_received_at, now()), v_status, now()
  );

  if v_status <> 'accepted' then
    return v_status;
  end if;

  if p_packet_type = 'ANSWER_UPDATE' then
    select tq.id, tq.question_id into v_tq, v_qid
    from public.test_questions tq
    join public.questions q on q.id = tq.question_id
    where tq.test_id = v_a.test_id
      and (tq.id::text = p_question_ref or tq.question_id::text = p_question_ref
           or tq.position::text = p_question_ref);

    if v_tq is null then
      update public.mesh_packets set ingest_status = 'rejected_malformed',
             ingest_note = 'question_ref did not resolve' where packet_id = p_packet_id;
      return 'rejected_malformed';
    end if;

    select client_seq into v_existing_seq from public.responses
     where attempt_id = p_attempt_id and test_question_id = v_tq;

    if v_existing_seq is not null and v_existing_seq >= p_seq then
      update public.mesh_packets set ingest_status = 'superseded' where packet_id = p_packet_id;
      return 'superseded';
    end if;

    insert into public.responses as r (
      attempt_id, test_question_id, question_id,
      selected_option_ids, answer_text, numeric_answer, answer_json,
      client_seq, client_updated_at, server_updated_at, sync_state, arrived_via
    ) values (
      p_attempt_id, v_tq, v_qid,
      coalesce((select array_agg(x::uuid) from jsonb_array_elements_text(p_payload -> 'selected_option_ids') x), '{}'),
      p_payload ->> 'answer_text',
      nullif(p_payload ->> 'numeric_answer','')::numeric,
      p_payload -> 'answer_json',
      p_seq, p_device_ts, now(), 'server_acknowledged', 'ble_mesh'
    )
    on conflict (attempt_id, test_question_id) do update
      set selected_option_ids = excluded.selected_option_ids,
          answer_text         = excluded.answer_text,
          numeric_answer      = excluded.numeric_answer,
          answer_json         = excluded.answer_json,
          client_seq          = excluded.client_seq,
          client_updated_at   = excluded.client_updated_at,
          server_updated_at   = now(),
          sync_state          = 'server_acknowledged',
          arrived_via         = 'ble_mesh'
      where excluded.client_seq > r.client_seq;
  end if;

  insert into public.response_events (
    attempt_id, test_question_id, seq, packet_id, event_type, payload,
    client_timestamp, transport, hop_count, origin_device_id
  ) values (
    p_attempt_id, v_tq, p_seq, p_packet_id,
    case p_packet_type when 'ANSWER_UPDATE' then 'answer_update'
                       when 'EXAM_SUBMISSION' then 'submit'
                       when 'CHECKPOINT' then 'checkpoint'
                       else 'answer_update' end,
    p_payload, p_device_ts, 'ble_mesh', p_hop_count, p_origin_device
  )
  on conflict (packet_id) do nothing;

  insert into public.attempt_sync_state (attempt_id, last_received_seq, last_confirmed_seq, last_packet_at, last_device_id)
  values (p_attempt_id, p_seq, p_seq, now(), p_origin_device)
  on conflict (attempt_id) do update
    set last_received_seq = greatest(public.attempt_sync_state.last_received_seq, excluded.last_received_seq),
        last_confirmed_seq = greatest(public.attempt_sync_state.last_confirmed_seq, excluded.last_confirmed_seq),
        last_packet_at = now(),
        last_device_id = coalesce(excluded.last_device_id, public.attempt_sync_state.last_device_id);

  if p_packet_type = 'EXAM_SUBMISSION' then
    update public.attempts
       set status = case when status = 'in_progress' then 'submitted' else status end,
           submitted_at = coalesce(submitted_at, p_device_ts, now())
     where id = p_attempt_id;
  end if;

  return 'accepted';
end;
$$;

-- ---------------------------------------------------------------------
-- RAG retrieval
-- ---------------------------------------------------------------------

create or replace function public.match_chunks(
  p_query_embedding extensions.vector(1536),
  p_material_ids    uuid[] default null,
  p_match_count     int default 8,
  p_min_similarity  float default 0.2
)
returns table (
  chunk_id    uuid,
  material_id uuid,
  content     text,
  page_from   int,
  page_to     int,
  section_heading text,
  similarity  float
)
language sql stable security definer set search_path = ''
as $$
  select c.id, c.material_id, c.content, c.page_from, c.page_to, c.section_heading,
         1 - (c.embedding <=> p_query_embedding) as similarity
  from public.material_chunks c
  join public.materials m on m.id = c.material_id
  where c.embedding is not null
    and (p_material_ids is null or c.material_id = any(p_material_ids))
    and (m.owner_id = (select auth.uid()) or public.is_admin())
    and 1 - (c.embedding <=> p_query_embedding) >= p_min_similarity
  order by c.embedding <=> p_query_embedding
  limit greatest(p_match_count, 1);
$$;

-- ---------------------------------------------------------------------
-- Grants: clients may call the RPCs, nothing more.
-- ---------------------------------------------------------------------

revoke all on function public.ingest_mesh_packet(uuid,uuid,text,uuid,bigint,text,jsonb,boolean,smallint,uuid,timestamptz,timestamptz) from public, anon, authenticated;
revoke all on function public.grade_attempt(uuid) from public, anon, authenticated;

grant execute on function public.start_attempt(uuid,text,uuid,boolean)   to authenticated;
grant execute on function public.get_attempt_paper(uuid)                 to authenticated;
grant execute on function public.save_response(uuid,uuid,uuid[],text,numeric,jsonb,bigint,public.palette_state) to authenticated;
grant execute on function public.submit_attempt(uuid,boolean)            to authenticated;
grant execute on function public.match_chunks(extensions.vector,uuid[],int,float) to authenticated;
grant execute on function public.generate_room_code()                    to authenticated;
