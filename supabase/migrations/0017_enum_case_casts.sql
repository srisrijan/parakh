-- =====================================================================
-- Parakh — 0017: enum casts in CASE expressions
--
-- H9  submit_attempt() has never worked. `status = case when p_auto then
--     'auto_submitted' else 'submitted' end` resolves the CASE to text, and
--     text does not assign to public.attempt_status:
--       ERROR 42804: column "status" is of type attempt_status but
--       expression is of type text
--     Found by the first end-to-end submit (Phase 2). The same pattern was in
--     0010's grade_attempt (grading_status) and was copied into 0016's
--     private.recompute_attempt_score. Both are fixed with explicit casts.
-- =====================================================================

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
    return v_a;   -- idempotent: double-click, retry and sweeper collisions return the same row
  end if;

  update public.attempts
     set status = (case when p_auto then 'auto_submitted' else 'submitted' end)::public.attempt_status,
         submitted_at = now(),
         time_spent_seconds = greatest(0, extract(epoch from (least(now(), coalesce(server_deadline_at, now())) - server_started_at))::int)
   where id = p_attempt_id;

  perform public.grade_attempt(p_attempt_id);
  select * into v_a from public.attempts where id = p_attempt_id;
  return v_a;
end;
$$;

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
    grading_status = (case when coalesce(v_manual_pending, false) then 'needs_manual'
                           when p_regraded then 'regraded'
                           when coalesce(v_manual_done, false) then 'manually_graded'
                           else 'auto_graded' end)::public.grading_status,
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

revoke all on function private.recompute_attempt_score(uuid, boolean) from public, anon, authenticated;
