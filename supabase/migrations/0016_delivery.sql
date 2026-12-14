-- =====================================================================
-- Parakh — 0016: Delivery (Phase 2)
--
-- Read/write paths the exam runner, results and analytics need, plus four
-- holes found while building against 0010–0012:
--
--   H5  Students could read their own score before results were released.
--       attempts_self_read exposed the whole row, so score / percentage were
--       readable through PostgREST even with results_visibility = 'never'.
--       Students no longer read attempts directly (as with questions in
--       0011): every student read goes through an RPC that applies the gate.
--
--   H6  save_response never wrote response_events, so the "responses is a
--       projection of the event log" guarantee did not hold for HTTP writes
--       and a replayed packet was applied twice. It now takes p_packet_id,
--       logs the event first, and is a no-op on duplicate delivery.
--
--   H7  question_performance counted preview grades: the is_preview filter
--       sat on a LEFT JOIN to attempts, which filters nothing.
--
--   H8  Re-running grade_attempt (regrade) reset every manually graded
--       answer back to needs_manual. Manual grades are now preserved.
--
-- Also: refresh-safe paper (saved answers + palette + max seq), pre-flight,
-- student dashboard, gated results, heartbeats, proctoring with warnings
-- (D-09: warn and escalate, never auto-submit), manual grading, answer-key
-- correction + regrade, teacher gradebook / monitor, and the auto-submit
-- sweeper on pg_cron.
--
-- D-01 amendment: the sweeper, manual grading and regrade run in Postgres
-- (pg_cron + SECURITY DEFINER with ownership checks) instead of NestJS.
-- None of them needs a secret the database doesn't already hold.
-- =====================================================================

-- ---------------------------------------------------------------------
-- H5 — students read attempts only through RPCs
-- ---------------------------------------------------------------------

drop policy if exists attempts_self_read on public.attempts;
create policy attempts_teacher_read on public.attempts
  for select to authenticated
  using (public.owns_test(test_id));

-- ---------------------------------------------------------------------
-- H6 — save_response with packet-id idempotency
-- ---------------------------------------------------------------------

drop function if exists public.save_response(uuid, uuid, uuid[], text, numeric, jsonb, bigint, public.palette_state);

create or replace function public.save_response(
  p_attempt_id        uuid,
  p_test_question_id  uuid,
  p_selected_options  uuid[] default '{}',
  p_answer_text       text default null,
  p_numeric_answer    numeric default null,
  p_answer_json       jsonb default null,
  p_client_seq        bigint default 0,
  p_palette_state     public.palette_state default null,
  p_packet_id         uuid default null
)
returns public.responses
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid     uuid := (select auth.uid());
  v_a       public.attempts%rowtype;
  v_qid     uuid;
  v_r       public.responses%rowtype;
  v_grace   int;
  v_n       int;
  v_applied boolean := false;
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

  -- Event log first. Duplicate packet (or a reused seq) = no-op.
  if p_packet_id is not null then
    insert into public.response_events (attempt_id, test_question_id, seq, packet_id, event_type, payload, client_timestamp, transport)
    values (p_attempt_id, p_test_question_id, p_client_seq, p_packet_id, 'answer_update',
            jsonb_build_object('selected_option_ids', to_jsonb(coalesce(p_selected_options, '{}')),
                               'answer_text', p_answer_text, 'numeric_answer', p_numeric_answer,
                               'answer_json', p_answer_json, 'palette_state', p_palette_state),
            now(), 'http')
    on conflict do nothing;
    get diagnostics v_n = row_count;
    if v_n = 0 then
      select * into v_r from public.responses
       where attempt_id = p_attempt_id and test_question_id = p_test_question_id;
      return v_r;
    end if;
  end if;

  insert into public.responses as r (
    attempt_id, test_question_id, question_id,
    selected_option_ids, answer_text, numeric_answer, answer_json,
    client_seq, client_updated_at, server_updated_at, sync_state, arrived_via
  )
  values (
    p_attempt_id, p_test_question_id, v_qid,
    coalesce(p_selected_options, '{}'), nullif(p_answer_text, ''), p_numeric_answer, p_answer_json,
    p_client_seq, now(), now(), 'server_acknowledged', 'http'
  )
  on conflict (attempt_id, test_question_id) do update
    set selected_option_ids = excluded.selected_option_ids,
        answer_text         = excluded.answer_text,
        numeric_answer      = excluded.numeric_answer,
        answer_json         = excluded.answer_json,
        client_seq          = excluded.client_seq,
        client_updated_at   = excluded.client_updated_at,
        server_updated_at   = now(),
        sync_state          = 'server_acknowledged'
    where excluded.client_seq >= r.client_seq   -- stale out-of-order writes are ignored
  returning * into v_r;

  v_applied := v_r.id is not null;
  if not v_applied then
    select * into v_r from public.responses
     where attempt_id = p_attempt_id and test_question_id = p_test_question_id;
  else
    update public.attempt_question_states
       set state = coalesce(p_palette_state,
             case when v_r.is_answered then 'answered'::public.palette_state
                  else 'not_answered'::public.palette_state end),
           visit_count = visit_count + case when first_viewed_at is null then 1 else 0 end,
           first_viewed_at = coalesce(first_viewed_at, now()),
           last_viewed_at = now(),
           updated_at = now()
     where attempt_id = p_attempt_id and test_question_id = p_test_question_id;
  end if;

  if p_packet_id is not null then
    update public.response_events set applied = v_applied where packet_id = p_packet_id;
  end if;

  update public.attempt_sync_state
     set last_received_seq = greatest(last_received_seq, p_client_seq),
         last_confirmed_seq = greatest(last_confirmed_seq, p_client_seq),
         last_packet_at = now(), updated_at = now()
   where attempt_id = p_attempt_id;

  update public.attempts set last_seen_at = now() where id = p_attempt_id;
  return v_r;
end;
$$;

-- ---------------------------------------------------------------------
-- get_attempt_paper — now refresh-safe: saved answers, palette, max seq,
-- and the runner settings. Students may only read a live attempt.
-- ---------------------------------------------------------------------

create or replace function public.get_attempt_paper(p_attempt_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_a     public.attempts%rowtype;
  v_t     public.tests%rowtype;
  v_owner boolean;
  v_out   jsonb;
begin
  select * into v_a from public.attempts where id = p_attempt_id;
  if not found then raise exception 'ATTEMPT_NOT_FOUND'; end if;
  v_owner := public.owns_test(v_a.test_id);
  if v_a.student_id <> v_uid and not v_owner then raise exception 'FORBIDDEN'; end if;
  if v_a.student_id = v_uid and v_a.status <> 'in_progress' then raise exception 'ATTEMPT_NOT_ACTIVE'; end if;

  select * into v_t from public.tests where id = v_a.test_id;

  select jsonb_build_object(
    'attempt_id', v_a.id,
    'attempt_number', v_a.attempt_number,
    'status', v_a.status,
    'is_preview', v_a.is_preview,
    'server_now', now(),
    'server_started_at', v_a.server_started_at,
    'server_deadline_at', v_a.server_deadline_at,
    'max_seq', greatest(
        coalesce((select max(seq) from public.response_events e where e.attempt_id = v_a.id), 0),
        coalesce((select max(client_seq) from public.responses r where r.attempt_id = v_a.id), 0)),
    'test', jsonb_build_object(
        'id', v_t.id, 'title', v_t.title, 'instructions', v_t.instructions,
        'allow_free_navigation', v_t.allow_free_navigation, 'show_palette', v_t.show_palette,
        'allow_mark_for_review', v_t.allow_mark_for_review, 'questions_per_page', v_t.questions_per_page,
        'submit_grace_sec', v_t.submit_grace_sec, 'negative_marking', v_t.negative_marking,
        'total_marks', v_t.total_marks),
    'proctoring', (
        select jsonb_build_object(
          'require_fullscreen', pp.require_fullscreen, 'block_copy_paste', pp.block_copy_paste,
          'block_context_menu', pp.block_context_menu, 'max_tab_switches', pp.max_tab_switches,
          'heartbeat_interval_sec', pp.heartbeat_interval_sec, 'warnings_before_submit', pp.warnings_before_submit)
        from public.proctoring_profiles pp where pp.id = v_t.proctoring_profile_id),
    'sections', coalesce((
        select jsonb_agg(jsonb_build_object('id', s.id, 'title', s.title, 'instructions', s.instructions) order by s.position)
        from public.test_sections s where s.test_id = v_t.id), '[]'::jsonb),
    'questions', coalesce((
        select jsonb_agg(x.item order by x.ord)
        from (
          select array_position(v_a.question_order, tq.id) as ord,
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
                                      order by coalesce(array_position(
                                        (select array_agg((e)::uuid) from jsonb_array_elements_text(v_a.option_order -> qs.id::text) e),
                                        o.id), o.position))
                     from public.question_options o where o.question_id = qs.id), '[]'::jsonb),
                   'sample_cases', coalesce((
                     select jsonb_agg(jsonb_build_object('input', c.input, 'expected_output', c.expected_output, 'explanation', c.explanation)
                                      order by c.position)
                     from public.coding_test_cases c where c.question_id = qs.id and c.is_sample), '[]'::jsonb)
                 ) as item
          from public.test_questions tq
          join public.questions qs on qs.id = tq.question_id
          where tq.test_id = v_a.test_id and tq.id = any (v_a.question_order)
        ) x), '[]'::jsonb),
    'responses', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'test_question_id', r.test_question_id, 'selected_option_ids', to_jsonb(r.selected_option_ids),
                 'answer_text', r.answer_text, 'numeric_answer', r.numeric_answer,
                 'answer_json', r.answer_json, 'client_seq', r.client_seq))
        from public.responses r where r.attempt_id = v_a.id), '[]'::jsonb),
    'states', coalesce((
        select jsonb_object_agg(s.test_question_id, s.state)
        from public.attempt_question_states s where s.attempt_id = v_a.id), '{}'::jsonb)
  ) into v_out;

  return v_out;
end;
$$;

-- ---------------------------------------------------------------------
-- Pre-flight: everything the student needs to decide to start.
-- ---------------------------------------------------------------------

create or replace function public.get_test_preflight(p_test_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid     uuid := (select auth.uid());
  v_t       public.tests%rowtype;
  v_win     record;
  v_owner   boolean;
  v_used    int;
  v_live    uuid;
  v_block   text := null;
  v_count   int;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED'; end if;
  select * into v_t from public.tests where id = p_test_id;
  if not found then raise exception 'TEST_NOT_FOUND'; end if;
  v_owner := public.owns_test(p_test_id);
  if not v_owner and not (v_t.status = 'published' and public.can_take_test(p_test_id)) then
    raise exception 'NOT_ELIGIBLE';
  end if;

  select * into v_win from public.effective_test_window(p_test_id, v_uid);
  select count(*) into v_used from public.attempts
   where test_id = p_test_id and student_id = v_uid and not is_preview
     and status in ('submitted', 'auto_submitted', 'abandoned');
  select id into v_live from public.attempts
   where test_id = p_test_id and student_id = v_uid and status = 'in_progress' limit 1;
  select count(*) into v_count from public.test_questions where test_id = p_test_id;

  if v_live is null and not v_owner then
    if v_t.status <> 'published' then v_block := 'TEST_NOT_PUBLISHED';
    elsif v_win.opens_at is not null and now() < v_win.opens_at then v_block := 'TEST_NOT_OPEN_YET';
    elsif v_win.closes_at is not null and now() > v_win.closes_at then v_block := 'TEST_CLOSED';
    elsif v_t.late_entry_cutoff_sec > 0 and v_win.opens_at is not null
          and now() > v_win.opens_at + make_interval(secs => v_t.late_entry_cutoff_sec) then v_block := 'LATE_ENTRY_CUTOFF_PASSED';
    elsif v_used >= v_t.max_attempts + v_win.extra_attempts then v_block := 'MAX_ATTEMPTS_REACHED';
    end if;
  end if;

  return jsonb_build_object(
    'test_id', v_t.id, 'title', v_t.title, 'description', v_t.description, 'instructions', v_t.instructions,
    'status', v_t.status, 'is_owner', v_owner,
    'duration_seconds', v_win.duration_seconds, 'base_duration_seconds', v_t.duration_seconds,
    'opens_at', v_win.opens_at, 'closes_at', v_win.closes_at,
    'question_count', v_count, 'total_marks', v_t.total_marks, 'negative_marking', v_t.negative_marking,
    'max_attempts', v_t.max_attempts + v_win.extra_attempts, 'attempts_used', v_used,
    'in_progress_attempt_id', v_live,
    'requires_password', v_t.require_password and not v_win.skip_password,
    'allow_free_navigation', v_t.allow_free_navigation,
    'results_visibility', v_t.results_visibility,
    'proctoring', (select jsonb_build_object('require_fullscreen', pp.require_fullscreen,
                     'block_copy_paste', pp.block_copy_paste, 'max_tab_switches', pp.max_tab_switches)
                   from public.proctoring_profiles pp where pp.id = v_t.proctoring_profile_id),
    'blocked_reason', v_block,
    'server_now', now()
  );
end;
$$;

-- ---------------------------------------------------------------------
-- Student dashboard: every test I can take, with my attempts.
-- ---------------------------------------------------------------------

create or replace function public.list_my_tests()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(row_to_json(x)::jsonb order by x.sort_key, x.opens_at nulls first), '[]'::jsonb)
  from (
    select t.id as test_id, t.title, t.description, t.duration_seconds,
           w.opens_at, w.closes_at, t.max_attempts + w.extra_attempts as max_attempts,
           c.name as course_name,
           (select count(*) from public.test_questions tq where tq.test_id = t.id) as question_count,
           t.total_marks,
           (select count(*) from public.attempts a where a.test_id = t.id and a.student_id = auth.uid()
              and not a.is_preview and a.status in ('submitted','auto_submitted','abandoned')) as attempts_used,
           (select a.id from public.attempts a where a.test_id = t.id and a.student_id = auth.uid()
              and a.status = 'in_progress' limit 1) as in_progress_attempt_id,
           (select jsonb_agg(jsonb_build_object(
                     'attempt_id', a.id, 'attempt_number', a.attempt_number, 'status', a.status,
                     'submitted_at', a.submitted_at,
                     'results_visible', public.can_see_results(a.id),
                     'score', case when public.can_see_results(a.id) then a.score end,
                     'max_score', case when public.can_see_results(a.id) then a.max_score end,
                     'percentage', case when public.can_see_results(a.id) then a.percentage end)
                   order by a.attempt_number desc)
              from public.attempts a where a.test_id = t.id and a.student_id = auth.uid()
               and not a.is_preview and a.status in ('submitted','auto_submitted')) as attempts,
           case when w.closes_at is not null and now() > w.closes_at then 'closed'
                when w.opens_at is not null and now() < w.opens_at then 'upcoming'
                else 'open' end as phase,
           case when w.closes_at is not null and now() > w.closes_at then 2
                when w.opens_at is not null and now() < w.opens_at then 1
                else 0 end as sort_key
    from public.tests t
    left join public.courses c on c.id = t.course_id
    cross join lateral public.effective_test_window(t.id, auth.uid()) w
    where t.status = 'published' and public.can_take_test(t.id)
  ) x;
$$;

-- ---------------------------------------------------------------------
-- Results, gated server-side (build plan §2.2.7). Keys and explanations are
-- included only when the test allows them; nothing is hidden client-side.
-- ---------------------------------------------------------------------

create or replace function public.get_attempt_result(p_attempt_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_a     public.attempts%rowtype;
  v_t     public.tests%rowtype;
  v_owner boolean;
  v_keys  boolean;
  v_expl  boolean;
begin
  select * into v_a from public.attempts where id = p_attempt_id;
  if not found then raise exception 'ATTEMPT_NOT_FOUND'; end if;
  v_owner := public.owns_test(v_a.test_id);
  if v_a.student_id <> v_uid and not v_owner then raise exception 'FORBIDDEN'; end if;
  select * into v_t from public.tests where id = v_a.test_id;

  if v_a.status not in ('submitted', 'auto_submitted') then
    return jsonb_build_object('visible', false, 'reason', 'NOT_SUBMITTED', 'status', v_a.status,
                              'test_id', v_t.id, 'title', v_t.title);
  end if;

  if not public.can_see_results(p_attempt_id) then
    return jsonb_build_object(
      'visible', false, 'status', v_a.status, 'submitted_at', v_a.submitted_at,
      'test_id', v_t.id, 'title', v_t.title, 'results_visibility', v_t.results_visibility,
      'closes_at', v_t.closes_at,
      'reason', case v_t.results_visibility when 'after_close' then 'AFTER_CLOSE'
                                            when 'manual' then 'MANUAL'
                                            else 'NEVER' end);
  end if;

  v_keys := v_owner or v_t.show_correct_answers;
  v_expl := v_owner or v_t.show_explanations;

  return jsonb_build_object(
    'visible', true, 'test_id', v_t.id, 'title', v_t.title,
    'attempt_id', v_a.id, 'attempt_number', v_a.attempt_number, 'is_preview', v_a.is_preview,
    'status', v_a.status, 'submitted_at', v_a.submitted_at, 'time_spent_seconds', v_a.time_spent_seconds,
    'score', v_a.score, 'max_score', v_a.max_score, 'percentage', v_a.percentage,
    'passing_marks', v_t.passing_marks, 'grading_status', v_a.grading_status,
    'shows_correct_answers', v_keys, 'shows_explanations', v_expl,
    'topics', coalesce((select jsonb_agg(jsonb_build_object('topic', ts.topic, 'correct', ts.questions_correct,
                                 'total', ts.questions_total, 'marks', ts.marks_awarded, 'possible', ts.marks_possible)
                                 order by ts.topic)
                        from public.attempt_topic_scores ts where ts.attempt_id = v_a.id), '[]'::jsonb),
    'items', coalesce((
      select jsonb_agg(x.item order by x.ord)
      from (
        select array_position(v_a.question_order, tq.id) as ord,
               jsonb_build_object(
                 'test_question_id', tq.id, 'type', q.type, 'stem', q.stem, 'topic', q.topic,
                 'options', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'label', o.label, 'content', o.content) order by o.position)
                                      from public.question_options o where o.question_id = q.id), '[]'::jsonb),
                 'answer', jsonb_build_object('selected_option_ids', to_jsonb(coalesce(r.selected_option_ids, '{}')),
                                              'answer_text', r.answer_text, 'numeric_answer', r.numeric_answer),
                 'awarded', g.awarded_marks, 'max', coalesce(g.max_marks, tq.marks),
                 'is_correct', g.is_correct, 'grade_status', g.status, 'feedback', g.feedback,
                 'key', case when v_keys then jsonb_build_object(
                          'correct_option_ids', to_jsonb(k.correct_option_ids), 'accepted_answers', to_jsonb(k.accepted_answers),
                          'numeric_value', k.numeric_value, 'numeric_tolerance', k.numeric_tolerance) end,
                 'explanation', case when v_expl then q.explanation end
               ) as item
        from public.test_questions tq
        join public.questions q on q.id = tq.question_id
        left join public.responses r on r.attempt_id = v_a.id and r.test_question_id = tq.id
        left join public.grades g on g.attempt_id = v_a.id and g.test_question_id = tq.id
        left join public.question_keys k on k.question_id = q.id
        where tq.test_id = v_a.test_id and tq.id = any (v_a.question_order)
      ) x), '[]'::jsonb)
  );
end;
$$;

-- student_progress / student_topic_mastery are security_invoker views over
-- attempts, so after H5 they return only teacher-owned rows. Students get
-- their history from list_my_tests(), which applies the results gate.

-- ---------------------------------------------------------------------
-- Heartbeats and proctoring
-- ---------------------------------------------------------------------

create or replace function public.record_heartbeat(p_attempt_id uuid, p_seq bigint default 0)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_a   public.attempts%rowtype;
  v_hb  public.attempt_heartbeats%rowtype;
  v_gap int;
begin
  select * into v_a from public.attempts where id = p_attempt_id;
  if not found then raise exception 'ATTEMPT_NOT_FOUND'; end if;
  if v_a.student_id <> v_uid then raise exception 'FORBIDDEN'; end if;

  if v_a.status = 'in_progress' then
    select * into v_hb from public.attempt_heartbeats where attempt_id = p_attempt_id for update;
    if found then
      v_gap := extract(epoch from (now() - v_hb.last_received_at))::int;
      update public.attempt_heartbeats set
        last_seq = greatest(last_seq, p_seq),
        last_sent_at = now(),
        last_received_at = now(),
        missed_count = case when v_gap > interval_seconds * 2 then missed_count + 1 else missed_count end,
        total_missed = total_missed + case when v_gap > interval_seconds * 2 then greatest(v_gap / interval_seconds - 1, 1) else 0 end,
        max_gap_seconds = greatest(max_gap_seconds, v_gap),
        is_alive = true
      where attempt_id = p_attempt_id;
    else
      insert into public.attempt_heartbeats (attempt_id, last_seq, last_sent_at) values (p_attempt_id, p_seq, now());
    end if;
    update public.attempts set last_seen_at = now() where id = p_attempt_id;
  end if;

  return jsonb_build_object(
    'status', v_a.status, 'server_now', now(), 'server_deadline_at', v_a.server_deadline_at,
    'warnings', coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'level', w.level, 'reason', w.reason, 'issued_at', w.issued_at) order by w.issued_at)
                          from public.proctor_warnings w where w.attempt_id = p_attempt_id and w.acknowledged_at is null), '[]'::jsonb));
end;
$$;

create or replace function public.acknowledge_warning(p_warning_id uuid)
returns void
language sql security definer set search_path = ''
as $$
  update public.proctor_warnings w set acknowledged_at = coalesce(acknowledged_at, now())
  where w.id = p_warning_id and public.owns_attempt(w.attempt_id);
$$;

-- Batch-log proctoring events, maintain the integrity report, and issue an
-- escalating warning when the profile's tab-switch threshold is crossed.
-- D-09: never auto-submits — a forced submit from a false positive is
-- unrecoverable.
create or replace function public.log_proctor_events(p_attempt_id uuid, p_events jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid     uuid := (select auth.uid());
  v_a       public.attempts%rowtype;
  v_max     int;
  v_ir      public.integrity_reports%rowtype;
  v_level   int;
  v_risk    public.risk_level;
  v_warning jsonb := null;
begin
  select * into v_a from public.attempts where id = p_attempt_id;
  if not found then raise exception 'ATTEMPT_NOT_FOUND'; end if;
  if v_a.student_id <> v_uid then raise exception 'FORBIDDEN'; end if;
  if v_a.status <> 'in_progress' or v_a.is_preview then
    return jsonb_build_object('logged', 0);
  end if;

  insert into public.proctor_events (attempt_id, type, severity, occurred_at, duration_ms, details)
  select p_attempt_id, (e ->> 'type')::public.proctor_event_type,
         case when e ->> 'type' in ('tab_blur','visibility_hidden','fullscreen_exit','paste_attempt','devtools_suspected','heartbeat_missed')
              then 'warning'::public.severity else 'info'::public.severity end,
         least(coalesce((e ->> 'occurred_at')::timestamptz, now()), now()),
         nullif(e ->> 'duration_ms', '')::int,
         coalesce(e -> 'details', '{}'::jsonb)
  from jsonb_array_elements(coalesce(p_events, '[]'::jsonb)) e
  limit 200;

  insert into public.integrity_reports (attempt_id) values (p_attempt_id) on conflict do nothing;

  update public.integrity_reports ir set
    tab_switches          = s.tab_switches,
    fullscreen_exits      = s.fullscreen_exits,
    copy_attempts         = s.copy_attempts,
    paste_attempts        = s.paste_attempts,
    context_menu_attempts = s.context_menu_attempts,
    total_blur_ms         = s.total_blur_ms,
    longest_blur_ms       = s.longest_blur_ms,
    missed_heartbeats     = coalesce((select total_missed from public.attempt_heartbeats where attempt_id = p_attempt_id), 0),
    generated_at          = now()
  from (
    select count(*) filter (where type = 'visibility_hidden') as tab_switches,
           count(*) filter (where type = 'fullscreen_exit') as fullscreen_exits,
           count(*) filter (where type = 'copy_attempt') as copy_attempts,
           count(*) filter (where type = 'paste_attempt') as paste_attempts,
           count(*) filter (where type = 'context_menu') as context_menu_attempts,
           coalesce(sum(duration_ms) filter (where type = 'visibility_visible'), 0) as total_blur_ms,
           coalesce(max(duration_ms) filter (where type = 'visibility_visible'), 0) as longest_blur_ms
    from public.proctor_events where attempt_id = p_attempt_id
  ) s
  where ir.attempt_id = p_attempt_id
  returning ir.* into v_ir;

  v_risk := case
    when v_ir.tab_switches + v_ir.fullscreen_exits >= 8 or v_ir.total_blur_ms >= 120000 then 'high'
    when v_ir.tab_switches + v_ir.fullscreen_exits >= 4 or v_ir.total_blur_ms >= 30000 then 'medium'
    when v_ir.tab_switches + v_ir.fullscreen_exits + v_ir.paste_attempts > 0 then 'low'
    else 'none' end;
  update public.integrity_reports set risk = v_risk where attempt_id = p_attempt_id;
  update public.attempts set integrity_risk = v_risk where id = p_attempt_id and integrity_risk is distinct from v_risk;

  select pp.max_tab_switches into v_max
  from public.tests t join public.proctoring_profiles pp on pp.id = t.proctoring_profile_id
  where t.id = v_a.test_id;

  if v_max is not null and v_max > 0 and v_ir.tab_switches >= v_max then
    -- One warning per threshold multiple: at max, 2×max, 3×max …
    v_level := v_ir.tab_switches / v_max;
    if not exists (select 1 from public.proctor_warnings where attempt_id = p_attempt_id and level >= v_level) then
      insert into public.proctor_warnings (attempt_id, level, reason, triggered_by)
      values (p_attempt_id, v_level,
              format('You have left the exam tab %s times. Your teacher can see this.', v_ir.tab_switches),
              'visibility_hidden')
      returning jsonb_build_object('id', id, 'level', level, 'reason', reason) into v_warning;
      update public.integrity_reports set warnings_issued = warnings_issued + 1 where attempt_id = p_attempt_id;
      insert into public.proctor_events (attempt_id, type, severity, occurred_at, details)
      values (p_attempt_id, 'warning_issued', 'warning', now(), jsonb_build_object('level', v_level));
    end if;
  end if;

  return jsonb_build_object('logged', jsonb_array_length(coalesce(p_events, '[]'::jsonb)), 'risk', v_risk, 'warning', v_warning);
end;
$$;

-- ---------------------------------------------------------------------
-- H8 — grading that preserves manual grades
-- ---------------------------------------------------------------------

create or replace function private.recompute_attempt_score(p_attempt_id uuid, p_regraded boolean default false)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_total numeric;
  v_max   numeric;
  v_manual_pending boolean;
  v_manual_done    boolean;
begin
  select coalesce(sum(g.awarded_marks), 0), coalesce(sum(tq.marks), 0),
         bool_or(g.status = 'needs_manual'), bool_or(g.status = 'manually_graded')
    into v_total, v_max, v_manual_pending, v_manual_done
  from public.attempts a
  join public.test_questions tq on tq.test_id = a.test_id
  left join public.grades g on g.attempt_id = a.id and g.test_question_id = tq.id
  where a.id = p_attempt_id;

  update public.attempts set
    score = greatest(v_total, 0),
    max_score = v_max,
    percentage = case when v_max > 0 then round(greatest(v_total, 0) / v_max * 100, 2) else 0 end,
    grading_status = case when coalesce(v_manual_pending, false) then 'needs_manual'
                          when p_regraded then 'regraded'
                          when coalesce(v_manual_done, false) then 'manually_graded'
                          else 'auto_graded' end,
    graded_at = now()
  where id = p_attempt_id;

  delete from public.attempt_topic_scores where attempt_id = p_attempt_id;
  insert into public.attempt_topic_scores (attempt_id, topic, difficulty, questions_total, questions_correct, marks_awarded, marks_possible)
  select p_attempt_id, coalesce(q.topic, 'Uncategorised'), q.difficulty,
         count(*), count(*) filter (where g.is_correct), sum(g.awarded_marks), sum(g.max_marks)
  from public.grades g
  join public.test_questions tq on tq.id = g.test_question_id
  join public.questions q on q.id = tq.question_id
  where g.attempt_id = p_attempt_id
  group by 2, 3;
end;
$$;

create or replace function public.grade_attempt(p_attempt_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  rec       record;
  v_correct boolean;
  v_marks   numeric;
  v_test_id uuid;
begin
  select test_id into v_test_id from public.attempts where id = p_attempt_id;

  for rec in
    select tq.id as tq_id, tq.marks, tq.negative_marks, q.id as q_id, q.type,
           r.selected_option_ids, r.answer_text, r.numeric_answer, r.is_answered,
           k.correct_option_ids, k.accepted_answers, k.case_sensitive, k.trim_whitespace,
           k.numeric_value, k.numeric_tolerance, k.regex_pattern, k.match_pairs,
           g.status as grade_status
    from public.test_questions tq
    join public.questions q on q.id = tq.question_id
    left join public.responses r on r.attempt_id = p_attempt_id and r.test_question_id = tq.id
    left join public.question_keys k on k.question_id = q.id
    left join public.grades g on g.attempt_id = p_attempt_id and g.test_question_id = tq.id
    where tq.test_id = v_test_id
  loop
    -- A teacher's judgement is never overwritten by a re-run.
    if rec.grade_status = 'manually_graded' then
      update public.grades set max_marks = rec.marks where attempt_id = p_attempt_id and test_question_id = rec.tq_id;
      continue;
    end if;

    -- No usable key -> a human decides; an unanswered one scores 0 automatically.
    if ((rec.type in ('long_answer', 'short_answer') and coalesce(cardinality(rec.accepted_answers), 0) = 0)
        or (rec.type = 'match' and rec.match_pairs is null))
       and coalesce(rec.is_answered, false) then
      insert into public.grades (attempt_id, test_question_id, awarded_marks, max_marks, is_correct, auto_graded, status)
      values (p_attempt_id, rec.tq_id, 0, rec.marks, null, false, 'needs_manual')
      on conflict (attempt_id, test_question_id) do update
        set max_marks = excluded.max_marks, awarded_marks = 0, is_correct = null, status = 'needs_manual';
      insert into public.manual_grading_queue (test_id, attempt_id, test_question_id)
      values (v_test_id, p_attempt_id, rec.tq_id)
      on conflict (attempt_id, test_question_id) do update set status = 'pending', completed_at = null;
      continue;
    end if;

    v_correct := null;
    v_marks := 0;
    if coalesce(rec.is_answered, false) then
      v_correct := case rec.type
        when 'mcq_single' then public.arrays_equal_unordered(rec.selected_option_ids, rec.correct_option_ids)
        when 'true_false' then public.arrays_equal_unordered(rec.selected_option_ids, rec.correct_option_ids)
        when 'mcq_multi'  then public.arrays_equal_unordered(rec.selected_option_ids, rec.correct_option_ids)
        when 'numeric'    then rec.numeric_value is not null and rec.numeric_answer is not null
                               and abs(rec.numeric_answer - rec.numeric_value) <= coalesce(rec.numeric_tolerance, 0)
        when 'fill_blank' then (
          case when rec.regex_pattern is not null then coalesce(rec.answer_text, '') ~ rec.regex_pattern
               else public.normalize_answer(rec.answer_text, rec.case_sensitive, rec.trim_whitespace) = any (
                      select public.normalize_answer(a, rec.case_sensitive, rec.trim_whitespace) from unnest(rec.accepted_answers) a)
          end)
        when 'short_answer' then public.normalize_answer(rec.answer_text, rec.case_sensitive, rec.trim_whitespace) = any (
                      select public.normalize_answer(a, rec.case_sensitive, rec.trim_whitespace) from unnest(rec.accepted_answers) a)
        when 'coding' then exists (select 1 from public.code_submissions cs
                                   where cs.attempt_id = p_attempt_id and cs.question_id = rec.q_id and cs.status = 'accepted')
        else null
      end;
      v_marks := case when v_correct then rec.marks when v_correct is false then -rec.negative_marks else 0 end;
    end if;

    insert into public.grades (attempt_id, test_question_id, awarded_marks, max_marks, is_correct, auto_graded, status, graded_at)
    values (p_attempt_id, rec.tq_id, v_marks, rec.marks, v_correct, true, 'auto_graded', now())
    on conflict (attempt_id, test_question_id) do update
      set awarded_marks = excluded.awarded_marks, max_marks = excluded.max_marks,
          is_correct = excluded.is_correct, auto_graded = true, status = 'auto_graded', graded_at = now();
    delete from public.manual_grading_queue where attempt_id = p_attempt_id and test_question_id = rec.tq_id;
  end loop;

  perform private.recompute_attempt_score(p_attempt_id, false);
end;
$$;

revoke all on function public.grade_attempt(uuid) from public, anon, authenticated;

-- Manual grading, one answer at a time (the workspace grades vertically).
create or replace function public.grade_response_manual(
  p_attempt_id uuid, p_test_question_id uuid, p_marks numeric, p_feedback text default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_max numeric;
begin
  if not public.teaches_attempt(p_attempt_id) then raise exception 'FORBIDDEN'; end if;
  if not exists (select 1 from public.attempts where id = p_attempt_id and status in ('submitted','auto_submitted')) then
    raise exception 'NOT_SUBMITTED';
  end if;
  select tq.marks into v_max from public.test_questions tq
    join public.attempts a on a.test_id = tq.test_id
   where a.id = p_attempt_id and tq.id = p_test_question_id;
  if v_max is null then raise exception 'QUESTION_NOT_IN_TEST'; end if;
  if p_marks is null or p_marks < 0 or p_marks > v_max then raise exception 'MARKS_OUT_OF_RANGE'; end if;

  insert into public.grades (attempt_id, test_question_id, awarded_marks, max_marks, is_correct, auto_graded, status, graded_by, graded_at, feedback)
  values (p_attempt_id, p_test_question_id, p_marks, v_max,
          case when p_marks >= v_max then true when p_marks = 0 then false else null end,
          false, 'manually_graded', (select auth.uid()), now(), nullif(trim(p_feedback), ''))
  on conflict (attempt_id, test_question_id) do update set
    awarded_marks = excluded.awarded_marks, max_marks = excluded.max_marks, is_correct = excluded.is_correct,
    auto_graded = false, status = 'manually_graded', graded_by = excluded.graded_by,
    graded_at = now(), feedback = excluded.feedback;

  update public.manual_grading_queue set status = 'completed', completed_at = now()
   where attempt_id = p_attempt_id and test_question_id = p_test_question_id;

  perform private.recompute_attempt_score(p_attempt_id, false);
  return (select jsonb_build_object('score', score, 'max_score', max_score, 'grading_status', grading_status)
          from public.attempts where id = p_attempt_id);
end;
$$;

-- Workspace feed: every answer to one question across the class.
create or replace function public.grading_workspace(p_test_id uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when not public.owns_test(p_test_id) then null else coalesce(jsonb_agg(jsonb_build_object(
      'test_question_id', tq.id, 'position', tq.position, 'stem', q.stem, 'type', q.type, 'marks', tq.marks,
      'rubric', k.rubric, 'accepted_answers', to_jsonb(k.accepted_answers),
      'pending', (select count(*) from public.grades g join public.attempts a on a.id = g.attempt_id
                  where g.test_question_id = tq.id and g.status = 'needs_manual' and not a.is_preview),
      'answers', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'attempt_id', a.id, 'student_name', coalesce(p.full_name, p.display_name, 'Student'),
                 'roll_number', p.roll_number, 'answer_text', r.answer_text,
                 'awarded', g.awarded_marks, 'status', g.status, 'feedback', g.feedback)
               order by (g.status = 'needs_manual') desc, p.full_name)
        from public.grades g
        join public.attempts a on a.id = g.attempt_id and not a.is_preview
        join public.profiles p on p.id = a.student_id
        left join public.responses r on r.attempt_id = a.id and r.test_question_id = tq.id
        where g.test_question_id = tq.id and (g.status = 'needs_manual' or not g.auto_graded)), '[]'::jsonb)
    ) order by tq.position), '[]'::jsonb) end
  from public.test_questions tq
  join public.questions q on q.id = tq.question_id
  left join public.question_keys k on k.question_id = q.id
  where tq.test_id = p_test_id
    and (q.type in ('long_answer', 'short_answer', 'match', 'coding')
         or exists (select 1 from public.grades g where g.test_question_id = tq.id and not g.auto_graded));
$$;

-- ---------------------------------------------------------------------
-- Key correction + regrade. Correcting the key of a question on a
-- published paper edits that version in place (D-04 forks are for content
-- edits; a wrong key is a bug in the version students already sat), then
-- regrades every submitted attempt. The before-snapshot is kept.
-- ---------------------------------------------------------------------

create or replace function public.regrade_test(p_test_id uuid, p_reason text, p_question_id uuid default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_job     uuid;
  v_before  jsonb;
  v_changed int;
  v_total   int;
  a         record;
begin
  if not public.owns_test(p_test_id) then raise exception 'FORBIDDEN'; end if;

  select coalesce(jsonb_object_agg(id, score), '{}'::jsonb), count(*) into v_before, v_total
  from public.attempts where test_id = p_test_id and status in ('submitted', 'auto_submitted');

  insert into public.regrade_jobs (test_id, question_id, scope, reason, requested_by, status, before_snapshot)
  values (p_test_id, p_question_id, case when p_question_id is null then 'test' else 'question' end,
          coalesce(nullif(trim(p_reason), ''), 'Regrade'), (select auth.uid()), 'running', v_before)
  returning id into v_job;

  for a in select id from public.attempts where test_id = p_test_id and status in ('submitted', 'auto_submitted') loop
    perform public.grade_attempt(a.id);
    perform private.recompute_attempt_score(a.id, true);
  end loop;

  select count(*) into v_changed from public.attempts at
  where at.test_id = p_test_id and at.status in ('submitted', 'auto_submitted')
    and (v_before ->> at.id::text)::numeric is distinct from at.score;

  update public.regrade_jobs set status = 'completed', affected_count = v_changed, completed_at = now() where id = v_job;
  return jsonb_build_object('job_id', v_job, 'attempts', v_total, 'changed', v_changed);
end;
$$;

create or replace function public.correct_answer_key(
  p_test_id uuid, p_test_question_id uuid, p_key jsonb, p_reason text default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_q   public.questions%rowtype;
  v_ids uuid[];
begin
  if not public.owns_test(p_test_id) then raise exception 'FORBIDDEN'; end if;
  select q.* into v_q from public.test_questions tq join public.questions q on q.id = tq.question_id
   where tq.id = p_test_question_id and tq.test_id = p_test_id;
  if not found then raise exception 'QUESTION_NOT_IN_TEST'; end if;

  if v_q.type in ('mcq_single', 'mcq_multi', 'true_false') then
    select array_agg(o.id) into v_ids from public.question_options o
     where o.question_id = v_q.id and o.id in (select (e)::uuid from jsonb_array_elements_text(p_key -> 'correct_option_ids') e);
    if coalesce(cardinality(v_ids), 0) = 0 or (v_q.type <> 'mcq_multi' and cardinality(v_ids) <> 1) then
      raise exception 'INVALID_QUESTION: Mark % correct option%.',
        case when v_q.type = 'mcq_multi' then 'at least one' else 'exactly one' end,
        case when v_q.type = 'mcq_multi' then 's' else '' end;
    end if;
  end if;

  update public.question_keys set
    correct_option_ids = coalesce(v_ids, correct_option_ids),
    accepted_answers   = coalesce((select array_agg(trim(e)) from jsonb_array_elements_text(p_key -> 'accepted_answers') e where trim(e) <> ''), accepted_answers),
    numeric_value      = coalesce((p_key ->> 'numeric_value')::numeric, numeric_value),
    numeric_tolerance  = coalesce((p_key ->> 'numeric_tolerance')::numeric, numeric_tolerance),
    updated_at         = now()
  where question_id = v_q.id;

  return public.regrade_test(p_test_id, coalesce(p_reason, 'Answer key corrected'), v_q.id);
end;
$$;

-- ---------------------------------------------------------------------
-- Teacher views of a test: gradebook and live monitor. Definer functions
-- because a link/public test's students may sit outside the teacher's
-- institution, where profiles RLS would hide their names.
-- ---------------------------------------------------------------------

create or replace function public.test_gradebook(p_test_id uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when not public.owns_test(p_test_id) then null else coalesce(jsonb_agg(jsonb_build_object(
      'attempt_id', a.id, 'student_id', a.student_id,
      'student_name', coalesce(p.full_name, p.display_name, 'Student'), 'roll_number', p.roll_number,
      'email', u.email, 'attempt_number', a.attempt_number, 'status', a.status,
      'started_at', a.server_started_at, 'submitted_at', a.submitted_at, 'time_spent_seconds', a.time_spent_seconds,
      'score', a.score, 'max_score', a.max_score, 'percentage', a.percentage,
      'grading_status', a.grading_status, 'integrity_risk', a.integrity_risk,
      'tab_switches', coalesce(ir.tab_switches, 0), 'fullscreen_exits', coalesce(ir.fullscreen_exits, 0),
      'total_blur_ms', coalesce(ir.total_blur_ms, 0), 'warnings_issued', coalesce(ir.warnings_issued, 0)
    ) order by p.roll_number nulls last, p.full_name, a.attempt_number), '[]'::jsonb) end
  from public.attempts a
  join public.profiles p on p.id = a.student_id
  left join auth.users u on u.id = a.student_id
  left join public.integrity_reports ir on ir.attempt_id = a.id
  where a.test_id = p_test_id and not a.is_preview;
$$;

create or replace function public.test_monitor(p_test_id uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when not public.owns_test(p_test_id) then null else coalesce(jsonb_agg(jsonb_build_object(
      'attempt_id', a.id, 'student_name', coalesce(p.full_name, p.display_name, 'Student'), 'roll_number', p.roll_number,
      'started_at', a.server_started_at, 'deadline_at', a.server_deadline_at,
      'last_seen_at', a.last_seen_at, 'heartbeat_at', hb.last_received_at,
      'alive', coalesce(hb.last_received_at > now() - interval '45 seconds', false),
      'answered', (select count(*) from public.responses r where r.attempt_id = a.id and r.is_answered),
      'total', cardinality(a.question_order),
      'tab_switches', coalesce(ir.tab_switches, 0), 'fullscreen_exits', coalesce(ir.fullscreen_exits, 0),
      'total_blur_ms', coalesce(ir.total_blur_ms, 0), 'warnings_issued', coalesce(ir.warnings_issued, 0),
      'risk', coalesce(ir.risk, 'none')
    ) order by p.roll_number nulls last, p.full_name), '[]'::jsonb) end
  from public.attempts a
  join public.profiles p on p.id = a.student_id
  left join public.attempt_heartbeats hb on hb.attempt_id = a.id
  left join public.integrity_reports ir on ir.attempt_id = a.id
  where a.test_id = p_test_id and a.status = 'in_progress' and not a.is_preview;
$$;

-- Teachers can nudge a student from the monitor.
create or replace function public.issue_warning(p_attempt_id uuid, p_reason text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_level int;
begin
  if not public.teaches_attempt(p_attempt_id) then raise exception 'FORBIDDEN'; end if;
  select coalesce(max(level), 0) + 1 into v_level from public.proctor_warnings where attempt_id = p_attempt_id;
  insert into public.proctor_warnings (attempt_id, level, reason) values (p_attempt_id, v_level, left(trim(p_reason), 300));
  insert into public.integrity_reports (attempt_id, warnings_issued) values (p_attempt_id, 1)
  on conflict (attempt_id) do update set warnings_issued = public.integrity_reports.warnings_issued + 1;
end;
$$;

-- ---------------------------------------------------------------------
-- H7 — item analysis without preview attempts; analytics owner-scoped
-- ---------------------------------------------------------------------

drop view if exists public.question_performance;
create view public.question_performance
with (security_invoker = on) as
select
  tq.test_id,
  tq.id as test_question_id,
  q.id  as question_id,
  tq.position,
  q.stem,
  q.type,
  q.topic,
  q.difficulty,
  q.bloom,
  tq.marks,
  count(g.id)                                                      as graded_count,
  count(g.id) filter (where g.is_correct)                          as correct_count,
  round(count(g.id) filter (where g.is_correct)::numeric / nullif(count(g.id), 0), 4) as facility_index,
  round(avg(g.awarded_marks), 2)                                   as avg_marks,
  count(g.id) filter (where g.is_correct is null)                  as unattempted
from public.test_questions tq
join public.questions q on q.id = tq.question_id
left join (public.grades g join public.attempts a on a.id = g.attempt_id and not a.is_preview)
       on g.test_question_id = tq.id
group by tq.test_id, tq.id, q.id;

-- Discrimination index: top 27% vs bottom 27% by score (classic item analysis).
create or replace function public.question_discrimination(p_test_id uuid)
returns table (test_question_id uuid, discrimination numeric)
language sql stable security definer set search_path = ''
as $$
  with ranked as (
    select a.id, ntile(100) over (order by a.score) as pct
    from public.attempts a
    where a.test_id = p_test_id and not a.is_preview and a.status in ('submitted', 'auto_submitted')
      and public.owns_test(p_test_id)
  ), grp as (
    select id, case when pct > 73 then 'top' when pct <= 27 then 'bottom' end as g from ranked
  )
  select g.test_question_id,
         round(coalesce(avg(case when grp.g = 'top' then (g.is_correct is true)::int end), 0)
             - coalesce(avg(case when grp.g = 'bottom' then (g.is_correct is true)::int end), 0), 3)
  from public.grades g join grp on grp.id = g.attempt_id
  where grp.g is not null
  group by g.test_question_id;
$$;

create or replace function public.test_score_distribution(p_test_id uuid)
returns table (bucket int, students bigint)
language sql stable security definer set search_path = ''
as $$
  select least(floor(a.percentage / 10)::int, 9) * 10 as bucket, count(*)
  from public.attempts a
  where a.test_id = p_test_id and not a.is_preview and a.status in ('submitted', 'auto_submitted')
    and a.percentage is not null and public.owns_test(p_test_id)
  group by 1 order by 1;
$$;

-- ---------------------------------------------------------------------
-- Auto-submit sweeper (build plan §2.2.6). Two minutes of slack lets a
-- genuinely late client submit itself first.
-- ---------------------------------------------------------------------

create or replace function private.sweep_expired_attempts()
returns int
language plpgsql security definer set search_path = ''
as $$
declare
  a record;
  n int := 0;
begin
  for a in
    select id from public.attempts
    where status = 'in_progress' and server_deadline_at < now() - interval '2 minutes'
    for update skip locked
  loop
    update public.attempts
       set status = 'auto_submitted', submitted_at = now(),
           time_spent_seconds = greatest(0, extract(epoch from (least(now(), server_deadline_at) - server_started_at))::int)
     where id = a.id;
    perform public.grade_attempt(a.id);
    n := n + 1;
  end loop;

  update public.attempt_heartbeats hb set is_alive = false
  where is_alive and last_received_at < now() - interval '45 seconds';
  return n;
end;
$$;

revoke all on function private.sweep_expired_attempts() from public, anon, authenticated;
revoke all on function private.recompute_attempt_score(uuid, boolean) from public, anon, authenticated;

create extension if not exists pg_cron;
select cron.unschedule(jobid) from cron.job where jobname = 'parakh-sweep-expired-attempts';
select cron.schedule('parakh-sweep-expired-attempts', '* * * * *', $cron$select private.sweep_expired_attempts()$cron$);

-- ---------------------------------------------------------------------
-- start_attempt — attempt_number from max()+1, not the submitted count.
-- The old count skipped preview attempts entirely, so a teacher's second
-- preview hit unique (test_id, student_id, attempt_number). Also records
-- the client's user agent for the integrity report.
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
  v_used     int := 0;
  v_next     int;
  v_deadline timestamptz;
  v_order    uuid[];
  v_opts     jsonb := '{}'::jsonb;
  v_headers  jsonb := nullif(current_setting('request.headers', true), '')::jsonb;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED'; end if;

  select * into v_test from public.tests where id = p_test_id;
  if not found then raise exception 'TEST_NOT_FOUND'; end if;

  if p_preview then
    if not public.owns_test(p_test_id) then raise exception 'NOT_TEST_OWNER'; end if;
  else
    if v_test.status <> 'published' then raise exception 'TEST_NOT_PUBLISHED'; end if;
    if not public.can_take_test(p_test_id) then raise exception 'NOT_ELIGIBLE'; end if;
  end if;

  select * into v_win from public.effective_test_window(p_test_id, v_uid);

  -- Resume an existing live attempt rather than starting a second one (D-07).
  select * into v_attempt from public.attempts
  where test_id = p_test_id and student_id = v_uid and status = 'in_progress' and is_preview = p_preview
  limit 1;
  if found then
    update public.attempts set last_seen_at = now() where id = v_attempt.id;
    return v_attempt;
  end if;

  if not p_preview then
    if v_win.opens_at is not null and now() < v_win.opens_at then raise exception 'TEST_NOT_OPEN_YET'; end if;
    if v_win.closes_at is not null and now() > v_win.closes_at then raise exception 'TEST_CLOSED'; end if;
    if v_test.late_entry_cutoff_sec > 0 and v_win.opens_at is not null
       and now() > v_win.opens_at + make_interval(secs => v_test.late_entry_cutoff_sec) then
      raise exception 'LATE_ENTRY_CUTOFF_PASSED';
    end if;
    if v_test.require_password and not v_win.skip_password then
      if p_password is null or v_test.password_hash is null
         or extensions.crypt(p_password, v_test.password_hash) <> v_test.password_hash then
        raise exception 'INVALID_PASSWORD';
      end if;
    end if;

    select count(*) into v_used from public.attempts
    where test_id = p_test_id and student_id = v_uid and not is_preview
      and status in ('submitted', 'auto_submitted', 'abandoned');
    if v_used >= v_test.max_attempts + v_win.extra_attempts then
      raise exception 'MAX_ATTEMPTS_REACHED';
    end if;
  else
    -- A teacher previewing while a stale preview is open: close it first.
    update public.attempts set status = 'abandoned', submitted_at = now()
    where test_id = p_test_id and student_id = v_uid and status = 'in_progress' and is_preview;
  end if;

  select coalesce(max(attempt_number), 0) + 1 into v_next
  from public.attempts where test_id = p_test_id and student_id = v_uid;

  select array_agg(tq.id order by case when v_test.shuffle_questions then random() else tq.position end)
    into v_order
  from public.test_questions tq where tq.test_id = p_test_id;

  if v_test.shuffle_options then
    select coalesce(jsonb_object_agg(q.question_id, q.ids), '{}'::jsonb) into v_opts
    from (
      select tq.question_id, to_jsonb(array_agg(o.id order by random())) as ids
      from public.test_questions tq
      join public.question_options o on o.question_id = tq.question_id
      where tq.test_id = p_test_id
      group by tq.question_id
    ) q;
  end if;

  v_deadline := case
    when v_test.duration_seconds is null then v_win.closes_at
    else least(now() + make_interval(secs => coalesce(v_win.duration_seconds, v_test.duration_seconds)),
               coalesce(case when p_preview then null else v_win.closes_at end, 'infinity'::timestamptz))
  end;

  insert into public.attempts (
    test_id, student_id, attempt_number, status, is_preview,
    server_started_at, server_deadline_at, question_order, option_order,
    delivery_mode, device_id, max_score, user_agent
  )
  values (
    p_test_id, v_uid, v_next, 'in_progress', p_preview,
    now(), v_deadline, coalesce(v_order, '{}'), v_opts,
    v_test.delivery_mode, p_device_id, v_test.total_marks, left(v_headers ->> 'user-agent', 400)
  )
  returning * into v_attempt;

  insert into public.attempt_question_states (attempt_id, test_question_id)
  select v_attempt.id, unnest(coalesce(v_order, '{}'));
  insert into public.attempt_sync_state (attempt_id) values (v_attempt.id) on conflict do nothing;
  insert into public.attempt_heartbeats (attempt_id) values (v_attempt.id) on conflict do nothing;

  return v_attempt;
end;
$$;

-- ---------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------

revoke all on function public.save_response(uuid, uuid, uuid[], text, numeric, jsonb, bigint, public.palette_state, uuid) from public, anon;
revoke all on function public.get_attempt_paper(uuid)                    from public, anon;
revoke all on function public.get_test_preflight(uuid)                   from public, anon;
revoke all on function public.list_my_tests()                            from public, anon;
revoke all on function public.get_attempt_result(uuid)                   from public, anon;
revoke all on function public.record_heartbeat(uuid, bigint)             from public, anon;
revoke all on function public.acknowledge_warning(uuid)                  from public, anon;
revoke all on function public.log_proctor_events(uuid, jsonb)            from public, anon;
revoke all on function public.grade_response_manual(uuid, uuid, numeric, text) from public, anon;
revoke all on function public.grading_workspace(uuid)                    from public, anon;
revoke all on function public.regrade_test(uuid, text, uuid)             from public, anon;
revoke all on function public.correct_answer_key(uuid, uuid, jsonb, text) from public, anon;
revoke all on function public.test_gradebook(uuid)                       from public, anon;
revoke all on function public.test_monitor(uuid)                         from public, anon;
revoke all on function public.issue_warning(uuid, text)                  from public, anon;
revoke all on function public.question_discrimination(uuid)              from public, anon;
revoke all on function public.test_score_distribution(uuid)              from public, anon;

grant execute on function public.save_response(uuid, uuid, uuid[], text, numeric, jsonb, bigint, public.palette_state, uuid) to authenticated;
grant execute on function public.get_attempt_paper(uuid)                    to authenticated;
grant execute on function public.get_test_preflight(uuid)                   to authenticated;
grant execute on function public.list_my_tests()                            to authenticated;
grant execute on function public.get_attempt_result(uuid)                   to authenticated;
grant execute on function public.record_heartbeat(uuid, bigint)             to authenticated;
grant execute on function public.acknowledge_warning(uuid)                  to authenticated;
grant execute on function public.log_proctor_events(uuid, jsonb)            to authenticated;
grant execute on function public.grade_response_manual(uuid, uuid, numeric, text) to authenticated;
grant execute on function public.grading_workspace(uuid)                    to authenticated;
grant execute on function public.regrade_test(uuid, text, uuid)             to authenticated;
grant execute on function public.correct_answer_key(uuid, uuid, jsonb, text) to authenticated;
grant execute on function public.test_gradebook(uuid)                       to authenticated;
grant execute on function public.test_monitor(uuid)                         to authenticated;
grant execute on function public.issue_warning(uuid, text)                  to authenticated;
grant execute on function public.question_discrimination(uuid)              to authenticated;
grant execute on function public.test_score_distribution(uuid)              to authenticated;

revoke all on public.question_performance from anon;
grant select on public.question_performance to authenticated;
