-- =====================================================================
-- Parakh demo seed (build plan §0.9)
--
--   teacher@parakh.test             password: Parakh@2026
--   student01..40@parakh.test       password: Parakh@2026
--   Teacher invite code:            PARAKH-DEMO   (50 uses)
--   Class join codes:               OS-A26, DS-B26
--
-- Idempotent: re-running it is a no-op for rows that already exist.
-- Runs without a JWT, so the profile guard triggers allow role changes.
-- =====================================================================

do $seed$
declare
  v_inst    uuid;
  v_teacher uuid;
  v_os      uuid;
  v_ds      uuid;
  v_sec_a   uuid;
  v_sec_b   uuid;
  v_test    uuid;
  v_uid     uuid;
  v_q       uuid;
  v_pw      text := extensions.crypt('Parakh@2026', extensions.gen_salt('bf', 10));
  i         int;
  q         jsonb;
  v_opt_ids uuid[];
  v_pos     int := 0;
begin
  -- Institution -------------------------------------------------------
  insert into public.institutions (name, slug)
  values ('Graphic Era Hill University', 'gehu')
  on conflict (slug) do nothing;
  select id into v_inst from public.institutions where slug = 'gehu';

  -- Users -------------------------------------------------------------
  for i in 0..40 loop
    declare
      v_email text := case when i = 0 then 'teacher@parakh.test' else format('student%s@parakh.test', lpad(i::text, 2, '0')) end;
      v_name  text := case when i = 0 then 'Asha Negi' else format('Student %s', lpad(i::text, 2, '0')) end;
    begin
      select id into v_uid from auth.users where email = v_email;
      if v_uid is null then
        v_uid := gen_random_uuid();
        insert into auth.users (
          instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
          raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
          confirmation_token, email_change, email_change_token_new, recovery_token
        ) values (
          '00000000-0000-0000-0000-000000000000', v_uid, 'authenticated', 'authenticated', v_email, v_pw, now(),
          '{"provider":"email","providers":["email"]}'::jsonb,
          jsonb_build_object('full_name', v_name, 'roll_number', case when i = 0 then null else format('22CS%s', lpad(i::text, 3, '0')) end),
          now(), now(), '', '', '', ''
        );
        insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
        values (v_uid::text, v_uid, jsonb_build_object('sub', v_uid::text, 'email', v_email, 'email_verified', true),
                'email', now(), now(), now());
      end if;
      -- handle_new_user() made a student profile; set institution (and role for the teacher).
      update public.profiles set institution_id = v_inst,
             role = case when i = 0 then 'teacher'::public.user_role else role end
       where id = v_uid;
      if i = 0 then v_teacher := v_uid; end if;
    end;
  end loop;

  -- Teacher invite for trying the teacher signup path -------------------
  insert into public.teacher_invites (code, institution_id, max_uses, expires_at, created_by)
  values ('PARAKH-DEMO', v_inst, 50, now() + interval '180 days', v_teacher)
  on conflict (code) do nothing;

  -- Courses and sections ----------------------------------------------
  select id into v_os from public.courses where owner_id = v_teacher and code = 'CS-301';
  if v_os is null then
    insert into public.courses (institution_id, owner_id, code, name, description)
    values (v_inst, v_teacher, 'CS-301', 'Operating Systems', 'Processes, scheduling, memory, file systems')
    returning id into v_os;
  end if;
  select id into v_ds from public.courses where owner_id = v_teacher and code = 'CS-204';
  if v_ds is null then
    insert into public.courses (institution_id, owner_id, code, name, description)
    values (v_inst, v_teacher, 'CS-204', 'Data Structures', 'Lists, trees, graphs, hashing')
    returning id into v_ds;
  end if;

  insert into public.class_sections (course_id, name, term, join_code) values (v_os, 'Section A', '2026 Odd', 'OS-A26')
  on conflict (join_code) do nothing;
  insert into public.class_sections (course_id, name, term, join_code) values (v_ds, 'Section B', '2026 Odd', 'DS-B26')
  on conflict (join_code) do nothing;
  select id into v_sec_a from public.class_sections where join_code = 'OS-A26';
  select id into v_sec_b from public.class_sections where join_code = 'DS-B26';

  -- Students 01–40 in OS Section A; 21–40 also in DS Section B.
  insert into public.enrollments (section_id, student_id)
  select v_sec_a, u.id from auth.users u where u.email like 'student%@parakh.test'
  on conflict do nothing;
  insert into public.enrollments (section_id, student_id)
  select v_sec_b, u.id from auth.users u
  where u.email like 'student%@parakh.test' and substring(u.email from 8 for 2)::int > 20
  on conflict do nothing;

  -- Demo test: 20 mixed questions, published, open for 30 days --------
  if exists (select 1 from public.tests where owner_id = v_teacher and title = 'Unit 2 — CPU Scheduling') then
    return;
  end if;

  insert into public.tests (
    owner_id, institution_id, course_id, title, description, instructions, duration_seconds,
    opens_at, closes_at, late_entry_cutoff_sec, submit_grace_sec, max_attempts,
    negative_marking, access_scope, results_visibility, show_correct_answers, show_explanations
  ) values (
    v_teacher, v_inst, v_os, 'Unit 2 — CPU Scheduling',
    'Twenty questions on process states, scheduling algorithms and their metrics.',
    'Answer every question. Wrong answers on single-choice questions lose 0.25 marks. Your answers save as you go.',
    1800, now() - interval '1 hour', now() + interval '30 days', 0, 30, 2,
    true, 'assigned', 'immediate', true, true
  ) returning id into v_test;
  insert into public.test_audiences (test_id, section_id) values (v_test, v_sec_a);

  for q in select * from jsonb_array_elements($json$[
    {"type":"mcq_single","stem":"Which scheduling algorithm can cause the convoy effect?","options":["First-Come, First-Served","Round Robin","Shortest Job First","Multilevel Feedback Queue"],"correct":[0],"topic":"Scheduling algorithms","difficulty":"easy","explanation":"Short jobs queue behind one long CPU-bound job under FCFS."},
    {"type":"mcq_single","stem":"Round Robin with a very large time quantum behaves like:","options":["SJF","FCFS","Priority scheduling","Lottery scheduling"],"correct":[1],"topic":"Scheduling algorithms","difficulty":"medium","explanation":"If the quantum exceeds every burst, no process is ever preempted."},
    {"type":"mcq_single","stem":"Which algorithm is provably optimal for minimum average waiting time, given known burst times?","options":["FCFS","Round Robin","Shortest Job First","Priority"],"correct":[2],"topic":"Scheduling algorithms","difficulty":"easy"},
    {"type":"mcq_single","stem":"A process moves from Running to Ready when:","options":["It requests I/O","Its time slice expires","It terminates","It is created"],"correct":[1],"topic":"Process states","difficulty":"easy"},
    {"type":"mcq_single","stem":"Starvation in priority scheduling is usually solved by:","options":["Paging","Aging","Swapping","Thrashing"],"correct":[1],"topic":"Scheduling algorithms","difficulty":"easy","explanation":"Aging gradually raises the priority of waiting processes."},
    {"type":"mcq_single","stem":"Which component performs the context switch?","options":["Long-term scheduler","Medium-term scheduler","Dispatcher","Loader"],"correct":[2],"topic":"Process states","difficulty":"medium"},
    {"type":"mcq_single","stem":"Turnaround time is defined as:","options":["Completion time − arrival time","Completion time − burst time","Start time − arrival time","Burst time − waiting time"],"correct":[0],"topic":"Scheduling metrics","difficulty":"easy"},
    {"type":"mcq_single","stem":"Shortest Remaining Time First is the preemptive version of:","options":["FCFS","SJF","Round Robin","Priority"],"correct":[1],"topic":"Scheduling algorithms","difficulty":"easy"},
    {"type":"mcq_single","stem":"In a multilevel feedback queue, a process that uses its full quantum is typically:","options":["Moved to a higher-priority queue","Moved to a lower-priority queue","Terminated","Swapped out"],"correct":[1],"topic":"Scheduling algorithms","difficulty":"medium"},
    {"type":"mcq_single","stem":"Which state does a process enter while waiting for a disk read?","options":["Ready","Running","Blocked (waiting)","Terminated"],"correct":[2],"topic":"Process states","difficulty":"easy"},
    {"type":"mcq_multi","stem":"Which of these algorithms are preemptive? Select all that apply.","options":["Round Robin","FCFS","Shortest Remaining Time First","Non-preemptive SJF"],"correct":[0,2],"topic":"Scheduling algorithms","difficulty":"medium"},
    {"type":"mcq_multi","stem":"Which events can trigger a context switch? Select all that apply.","options":["Timer interrupt","System call that blocks","Process termination","Cache hit"],"correct":[0,1,2],"topic":"Process states","difficulty":"medium"},
    {"type":"mcq_multi","stem":"Which of these are CPU-scheduling criteria? Select all that apply.","options":["Throughput","Response time","Page fault rate","CPU utilisation"],"correct":[0,1,3],"topic":"Scheduling metrics","difficulty":"easy"},
    {"type":"true_false","stem":"Round Robin generally gives better response time than SJF for interactive users.","correct":[0],"topic":"Scheduling algorithms","difficulty":"medium"},
    {"type":"true_false","stem":"A smaller time quantum always improves Round Robin's throughput.","correct":[1],"topic":"Scheduling algorithms","difficulty":"medium","explanation":"Very small quanta add context-switch overhead and reduce throughput."},
    {"type":"true_false","stem":"The long-term scheduler controls the degree of multiprogramming.","correct":[0],"topic":"Process states","difficulty":"easy"},
    {"type":"numeric","stem":"Three processes arrive at t=0 with bursts 24, 3 and 3 ms, served FCFS in that order. What is the average waiting time in ms?","value":17,"tolerance":0,"topic":"Scheduling metrics","difficulty":"medium","explanation":"Waits are 0, 24 and 27; (0+24+27)/3 = 17."},
    {"type":"numeric","stem":"Same three processes (24, 3, 3 ms), now served SJF. What is the average waiting time in ms?","value":3,"tolerance":0,"topic":"Scheduling metrics","difficulty":"medium","explanation":"Order 3, 3, 24 gives waits 0, 3, 6; average 3."},
    {"type":"fill_blank","stem":"The time from submission of a request until the first response is produced is called ______ time.","accepted":["response"],"topic":"Scheduling metrics","difficulty":"easy"},
    {"type":"fill_blank","stem":"Switching the CPU from one process to another is called a ______ switch.","accepted":["context"],"topic":"Process states","difficulty":"easy"}
  ]$json$::jsonb)
  loop
    v_pos := v_pos + 1;
    insert into public.questions (owner_id, institution_id, course_id, type, stem, difficulty, topic, default_marks, default_negative, explanation, source)
    values (v_teacher, v_inst, v_os, (q ->> 'type')::public.question_type, q ->> 'stem',
            (q ->> 'difficulty')::public.difficulty, q ->> 'topic',
            case when q ->> 'type' in ('mcq_multi', 'numeric') then 2 else 1 end,
            case when q ->> 'type' = 'mcq_single' then 0.25 else 0 end,
            q ->> 'explanation', 'manual')
    returning id into v_q;

    v_opt_ids := '{}';
    if q ->> 'type' in ('mcq_single', 'mcq_multi', 'true_false') then
      with ins as (
        insert into public.question_options (question_id, label, content, position)
        select v_q, chr(64 + o.ord::int), o.val, o.ord::int
        from jsonb_array_elements_text(case when q ->> 'type' = 'true_false' then '["True","False"]'::jsonb else q -> 'options' end)
             with ordinality o(val, ord)
        returning id, position
      ) select array_agg(id order by position) into v_opt_ids from ins;
    end if;

    insert into public.question_keys (question_id, correct_option_ids, accepted_answers, numeric_value, numeric_tolerance)
    values (v_q,
            coalesce((select array_agg(v_opt_ids[(c)::int + 1]) from jsonb_array_elements_text(q -> 'correct') c), '{}'),
            coalesce((select array_agg(a) from jsonb_array_elements_text(q -> 'accepted') a), '{}'),
            (q ->> 'value')::numeric, coalesce((q ->> 'tolerance')::numeric, 0));

    insert into public.test_questions (test_id, question_id, position, marks, negative_marks)
    values (v_test, v_q, v_pos,
            case when q ->> 'type' in ('mcq_multi', 'numeric') then 2 else 1 end,
            case when q ->> 'type' = 'mcq_single' then 0.25 else 0 end);
  end loop;

  update public.tests set status = 'published', published_at = now() where id = v_test;
end
$seed$;
