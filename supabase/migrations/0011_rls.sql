-- =====================================================================
-- Nikash — 0011: Row Level Security
--
-- Model:
--   student  - own profile, own attempts/responses/results, plus live
--              quiz participation. Never sees a question row directly;
--              paper delivery is via get_attempt_paper().
--   teacher  - full control of content they own or co-teach, read access
--              to attempts on their own tests.
--   admin    - institution-wide.
--   service_role bypasses RLS entirely (used by the FastAPI AI worker,
--              the Rust sync importer and the judge).
--
-- Tables with NO authenticated-role policy are deliberately locked to
-- service_role only.
-- =====================================================================

alter table public.institutions             enable row level security;
alter table public.profiles                 enable row level security;
alter table public.courses                  enable row level security;
alter table public.course_teachers          enable row level security;
alter table public.class_sections           enable row level security;
alter table public.enrollments              enable row level security;
alter table public.folders                  enable row level security;
alter table public.materials                enable row level security;
alter table public.material_chunks          enable row level security;
alter table public.ingestion_jobs           enable row level security;
alter table public.generation_runs          enable row level security;
alter table public.questions                enable row level security;
alter table public.question_options         enable row level security;
alter table public.question_keys            enable row level security;
alter table public.question_imports         enable row level security;
alter table public.question_import_errors   enable row level security;
alter table public.coding_problems          enable row level security;
alter table public.coding_reference_solutions enable row level security;
alter table public.coding_test_cases        enable row level security;
alter table public.question_stats           enable row level security;
alter table public.proctoring_profiles      enable row level security;
alter table public.tests                    enable row level security;
alter table public.test_sections            enable row level security;
alter table public.test_questions           enable row level security;
alter table public.test_audiences           enable row level security;
alter table public.test_participants        enable row level security;
alter table public.test_accommodations      enable row level security;
alter table public.attempts                 enable row level security;
alter table public.attempt_question_states  enable row level security;
alter table public.responses                enable row level security;
alter table public.response_events          enable row level security;
alter table public.attempt_sync_state       enable row level security;
alter table public.grades                   enable row level security;
alter table public.manual_grading_queue     enable row level security;
alter table public.regrade_jobs             enable row level security;
alter table public.code_submissions         enable row level security;
alter table public.attempt_topic_scores     enable row level security;
alter table public.ai_feedback              enable row level security;
alter table public.live_sessions            enable row level security;
alter table public.live_participants        enable row level security;
alter table public.live_answers             enable row level security;
alter table public.proctor_events           enable row level security;
alter table public.attempt_heartbeats       enable row level security;
alter table public.proctor_warnings         enable row level security;
alter table public.integrity_reports        enable row level security;
alter table public.exam_server_nodes        enable row level security;
alter table public.mesh_devices             enable row level security;
alter table public.mesh_sync_batches        enable row level security;
alter table public.mesh_packets             enable row level security;
alter table public.mesh_link_metrics        enable row level security;
alter table public.mesh_node_snapshots      enable row level security;
alter table public.mesh_simulation_runs     enable row level security;

-- Views evaluate with the caller's privileges, not the definer's.
alter view public.folder_paths              set (security_invoker = on);
alter view public.live_leaderboard          set (security_invoker = on);
alter view public.live_question_stats       set (security_invoker = on);
alter view public.invigilator_monitor       set (security_invoker = on);
alter view public.mesh_batch_reconciliation set (security_invoker = on);

-- ---------------------------------------------------------------------
-- Helper: may I see my result for this attempt yet?
-- ---------------------------------------------------------------------

create or replace function public.can_see_results(p_attempt_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.attempts a
    join public.tests t on t.id = a.test_id
    where a.id = p_attempt_id
      and a.student_id = (select auth.uid())
      and a.status in ('submitted','auto_submitted')
      and (
        t.results_visibility = 'immediate'
        or (t.results_visibility = 'after_close' and (t.closes_at is null or now() > t.closes_at))
        or (t.results_visibility = 'manual' and a.grading_status in ('manually_graded','regraded'))
      )
  ) or public.owns_test((select test_id from public.attempts where id = p_attempt_id));
$$;

create or replace function public.owns_attempt(p_attempt_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.attempts
    where id = p_attempt_id and student_id = (select auth.uid())
  );
$$;

create or replace function public.teaches_attempt(p_attempt_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.owns_test((select test_id from public.attempts where id = p_attempt_id));
$$;

-- =====================================================================
-- Identity & org
-- =====================================================================

create policy institutions_read on public.institutions
  for select to authenticated
  using (id = public.my_institution() or public.is_admin());

create policy profiles_self_read on public.profiles
  for select to authenticated
  using (
    id = (select auth.uid())
    or public.is_admin()
    or (public.is_teacher() and institution_id = public.my_institution())
  );

-- Role escalation is blocked by the profiles_guard_role trigger (0002),
-- not here — see the comment on that function for why.
create policy profiles_self_update on public.profiles
  for update to authenticated
  using (id = (select auth.uid()) or public.is_admin())
  with check (id = (select auth.uid()) or public.is_admin());

create policy courses_teacher_all on public.courses
  for all to authenticated
  using (public.can_edit_course(id))
  with check (owner_id = (select auth.uid()) or public.is_admin());

create policy courses_student_read on public.courses
  for select to authenticated
  using (exists (
    select 1 from public.class_sections s
    join public.enrollments e on e.section_id = s.id
    where s.course_id = courses.id and e.student_id = (select auth.uid()) and e.status = 'active'
  ));

create policy course_teachers_manage on public.course_teachers
  for all to authenticated
  using (public.can_edit_course(course_id))
  with check (public.can_edit_course(course_id));

create policy sections_teacher_all on public.class_sections
  for all to authenticated
  using (public.can_edit_course(course_id))
  with check (public.can_edit_course(course_id));

create policy sections_student_read on public.class_sections
  for select to authenticated
  using (public.is_enrolled(id));

create policy enrollments_student_read on public.enrollments
  for select to authenticated
  using (student_id = (select auth.uid()));

create policy enrollments_teacher_all on public.enrollments
  for all to authenticated
  using (exists (select 1 from public.class_sections s
                 where s.id = enrollments.section_id and public.can_edit_course(s.course_id)))
  with check (exists (select 1 from public.class_sections s
                 where s.id = enrollments.section_id and public.can_edit_course(s.course_id)));

-- =====================================================================
-- Content library (teacher-owned)
-- =====================================================================

create policy folders_owner_all on public.folders
  for all to authenticated
  using (owner_id = (select auth.uid()) or public.is_admin())
  with check (owner_id = (select auth.uid()));

create policy materials_owner_all on public.materials
  for all to authenticated
  using (owner_id = (select auth.uid()) or public.is_admin())
  with check (owner_id = (select auth.uid()));

create policy chunks_owner_read on public.material_chunks
  for select to authenticated
  using (exists (select 1 from public.materials m
                 where m.id = material_chunks.material_id
                   and (m.owner_id = (select auth.uid()) or public.is_admin())));

create policy ingestion_owner_read on public.ingestion_jobs
  for select to authenticated
  using (exists (select 1 from public.materials m
                 where m.id = ingestion_jobs.material_id and m.owner_id = (select auth.uid())));

create policy generation_owner_read on public.generation_runs
  for select to authenticated
  using (requested_by = (select auth.uid()) or public.is_admin());

-- =====================================================================
-- Question bank — teachers only. Students reach content via RPC.
-- =====================================================================

create policy questions_owner_all on public.questions
  for all to authenticated
  using (owner_id = (select auth.uid()) or public.is_admin()
         or (is_public and public.is_teacher()))
  with check (owner_id = (select auth.uid()));

create policy options_owner_all on public.question_options
  for all to authenticated
  using (exists (select 1 from public.questions q
                 where q.id = question_options.question_id
                   and (q.owner_id = (select auth.uid()) or public.is_admin() or (q.is_public and public.is_teacher()))))
  with check (exists (select 1 from public.questions q
                 where q.id = question_options.question_id and q.owner_id = (select auth.uid())));

-- Answer keys: owner only, no exceptions, no student policy at all.
create policy keys_owner_all on public.question_keys
  for all to authenticated
  using (exists (select 1 from public.questions q
                 where q.id = question_keys.question_id
                   and (q.owner_id = (select auth.uid()) or public.is_admin())))
  with check (exists (select 1 from public.questions q
                 where q.id = question_keys.question_id and q.owner_id = (select auth.uid())));

create policy imports_owner_all on public.question_imports
  for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

create policy import_errors_owner_read on public.question_import_errors
  for select to authenticated
  using (exists (select 1 from public.question_imports i
                 where i.id = question_import_errors.import_id and i.owner_id = (select auth.uid())));

create policy coding_problems_owner_all on public.coding_problems
  for all to authenticated
  using (exists (select 1 from public.questions q
                 where q.id = coding_problems.question_id
                   and (q.owner_id = (select auth.uid()) or public.is_admin())))
  with check (exists (select 1 from public.questions q
                 where q.id = coding_problems.question_id and q.owner_id = (select auth.uid())));

-- coding_reference_solutions: service_role + owner only
create policy reference_solutions_owner_all on public.coding_reference_solutions
  for all to authenticated
  using (exists (select 1 from public.questions q
                 where q.id = coding_reference_solutions.question_id and q.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.questions q
                 where q.id = coding_reference_solutions.question_id and q.owner_id = (select auth.uid())));

create policy test_cases_owner_all on public.coding_test_cases
  for all to authenticated
  using (exists (select 1 from public.questions q
                 where q.id = coding_test_cases.question_id
                   and (q.owner_id = (select auth.uid()) or public.is_admin())))
  with check (exists (select 1 from public.questions q
                 where q.id = coding_test_cases.question_id and q.owner_id = (select auth.uid())));

create policy question_stats_owner_read on public.question_stats
  for select to authenticated
  using (exists (select 1 from public.questions q
                 where q.id = question_stats.question_id and q.owner_id = (select auth.uid())));

-- =====================================================================
-- Tests
-- =====================================================================

create policy proctoring_profiles_owner_all on public.proctoring_profiles
  for all to authenticated
  using (owner_id = (select auth.uid()) or public.is_admin())
  with check (owner_id = (select auth.uid()));

create policy tests_owner_all on public.tests
  for all to authenticated
  using (public.owns_test(id))
  with check (owner_id = (select auth.uid()) or public.is_admin());

-- Students see the test card (title, window, duration) but not its questions.
create policy tests_student_read on public.tests
  for select to authenticated
  using (status = 'published' and public.can_take_test(id));

create policy test_sections_read on public.test_sections
  for select to authenticated
  using (public.owns_test(test_id) or public.can_take_test(test_id));

create policy test_sections_write on public.test_sections
  for all to authenticated
  using (public.owns_test(test_id)) with check (public.owns_test(test_id));

-- test_questions is teacher-only: it maps marks to question ids.
create policy test_questions_owner_all on public.test_questions
  for all to authenticated
  using (public.owns_test(test_id)) with check (public.owns_test(test_id));

create policy test_audiences_owner_all on public.test_audiences
  for all to authenticated
  using (public.owns_test(test_id)) with check (public.owns_test(test_id));

create policy test_participants_owner_all on public.test_participants
  for all to authenticated
  using (public.owns_test(test_id)) with check (public.owns_test(test_id));

create policy test_participants_self_read on public.test_participants
  for select to authenticated
  using (student_id = (select auth.uid()));

create policy accommodations_owner_all on public.test_accommodations
  for all to authenticated
  using (public.owns_test(test_id)) with check (public.owns_test(test_id));

create policy accommodations_self_read on public.test_accommodations
  for select to authenticated
  using (student_id = (select auth.uid()));

-- =====================================================================
-- Attempts — read-only to clients; all writes go through the RPCs.
-- =====================================================================

create policy attempts_self_read on public.attempts
  for select to authenticated
  using (student_id = (select auth.uid()) or public.owns_test(test_id));

create policy attempts_teacher_update on public.attempts
  for update to authenticated
  using (public.owns_test(test_id)) with check (public.owns_test(test_id));

create policy aqs_self_read on public.attempt_question_states
  for select to authenticated
  using (public.owns_attempt(attempt_id) or public.teaches_attempt(attempt_id));

create policy aqs_self_write on public.attempt_question_states
  for update to authenticated
  using (public.owns_attempt(attempt_id))
  with check (public.owns_attempt(attempt_id));

create policy responses_self_read on public.responses
  for select to authenticated
  using (public.owns_attempt(attempt_id) or public.teaches_attempt(attempt_id));

create policy response_events_read on public.response_events
  for select to authenticated
  using (public.teaches_attempt(attempt_id));

create policy sync_state_read on public.attempt_sync_state
  for select to authenticated
  using (public.owns_attempt(attempt_id) or public.teaches_attempt(attempt_id));

create policy grades_read on public.grades
  for select to authenticated
  using (public.can_see_results(attempt_id) or public.teaches_attempt(attempt_id));

create policy grades_teacher_write on public.grades
  for all to authenticated
  using (public.teaches_attempt(attempt_id)) with check (public.teaches_attempt(attempt_id));

create policy manual_queue_teacher_all on public.manual_grading_queue
  for all to authenticated
  using (public.owns_test(test_id)) with check (public.owns_test(test_id));

create policy regrade_teacher_all on public.regrade_jobs
  for all to authenticated
  using (public.owns_test(test_id)) with check (public.owns_test(test_id));

create policy code_submissions_self on public.code_submissions
  for select to authenticated
  using (user_id = (select auth.uid())
         or (attempt_id is not null and public.teaches_attempt(attempt_id)));

create policy code_submissions_insert on public.code_submissions
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy topic_scores_read on public.attempt_topic_scores
  for select to authenticated
  using (public.can_see_results(attempt_id) or public.teaches_attempt(attempt_id));

create policy ai_feedback_read on public.ai_feedback
  for select to authenticated
  using (public.can_see_results(attempt_id) or public.teaches_attempt(attempt_id));

-- =====================================================================
-- Live sessions
-- =====================================================================

create policy live_sessions_host_all on public.live_sessions
  for all to authenticated
  using (host_id = (select auth.uid()) or public.is_admin())
  with check (host_id = (select auth.uid()));

create policy live_sessions_participant_read on public.live_sessions
  for select to authenticated
  using (exists (select 1 from public.live_participants lp
                 where lp.session_id = live_sessions.id and lp.user_id = (select auth.uid())));

create policy live_participants_read on public.live_participants
  for select to authenticated
  using (
    exists (select 1 from public.live_sessions s
            where s.id = live_participants.session_id and s.host_id = (select auth.uid()))
    or exists (select 1 from public.live_participants me
               where me.session_id = live_participants.session_id and me.user_id = (select auth.uid()))
  );

create policy live_participants_self_insert on public.live_participants
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy live_answers_self on public.live_answers
  for select to authenticated
  using (
    exists (select 1 from public.live_sessions s
            where s.id = live_answers.session_id and s.host_id = (select auth.uid()))
    or exists (select 1 from public.live_participants lp
               where lp.id = live_answers.participant_id and lp.user_id = (select auth.uid()))
  );

create policy live_answers_self_insert on public.live_answers
  for insert to authenticated
  with check (exists (select 1 from public.live_participants lp
                      where lp.id = live_answers.participant_id and lp.user_id = (select auth.uid())));

-- =====================================================================
-- Proctoring — students may write their own telemetry, read nothing.
-- =====================================================================

create policy proctor_events_insert on public.proctor_events
  for insert to authenticated
  with check (public.owns_attempt(attempt_id));

create policy proctor_events_teacher_read on public.proctor_events
  for select to authenticated
  using (public.teaches_attempt(attempt_id));

create policy heartbeats_self_upsert on public.attempt_heartbeats
  for update to authenticated
  using (public.owns_attempt(attempt_id)) with check (public.owns_attempt(attempt_id));

create policy heartbeats_read on public.attempt_heartbeats
  for select to authenticated
  using (public.owns_attempt(attempt_id) or public.teaches_attempt(attempt_id));

create policy warnings_read on public.proctor_warnings
  for select to authenticated
  using (public.owns_attempt(attempt_id) or public.teaches_attempt(attempt_id));

create policy warnings_teacher_write on public.proctor_warnings
  for all to authenticated
  using (public.teaches_attempt(attempt_id)) with check (public.teaches_attempt(attempt_id));

create policy integrity_reports_teacher on public.integrity_reports
  for all to authenticated
  using (public.teaches_attempt(attempt_id)) with check (public.teaches_attempt(attempt_id));

-- =====================================================================
-- Mesh — teacher/admin read only. All writes are service_role.
-- =====================================================================

create policy exam_nodes_read on public.exam_server_nodes
  for select to authenticated
  using (institution_id = public.my_institution() and public.is_teacher());

create policy mesh_devices_read on public.mesh_devices
  for select to authenticated
  using (student_id = (select auth.uid())
         or (public.is_teacher() and institution_id = public.my_institution()));

create policy mesh_batches_read on public.mesh_sync_batches
  for select to authenticated
  using (public.owns_test(test_id));

create policy mesh_packets_read on public.mesh_packets
  for select to authenticated
  using (exists (select 1 from public.mesh_sync_batches b
                 where b.id = mesh_packets.batch_id and public.owns_test(b.test_id)));

create policy mesh_link_metrics_read on public.mesh_link_metrics
  for select to authenticated
  using (exists (select 1 from public.mesh_sync_batches b
                 where b.id = mesh_link_metrics.batch_id and public.owns_test(b.test_id)));

create policy mesh_snapshots_read on public.mesh_node_snapshots
  for select to authenticated
  using (exists (select 1 from public.mesh_sync_batches b
                 where b.id = mesh_node_snapshots.batch_id and public.owns_test(b.test_id)));

create policy mesh_sim_owner_all on public.mesh_simulation_runs
  for all to authenticated
  using (created_by = (select auth.uid()) or public.is_admin())
  with check (created_by = (select auth.uid()));
