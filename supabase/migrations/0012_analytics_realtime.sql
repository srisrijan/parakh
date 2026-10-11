-- =====================================================================
-- Nikash — 0012: analytics views, realtime, storage
-- =====================================================================

-- Per-test summary for the teacher dashboard (preview attempts excluded)
create or replace view public.test_analytics as
select
  t.id as test_id,
  t.title,
  t.owner_id,
  count(a.id) filter (where a.status in ('submitted','auto_submitted'))          as submissions,
  count(a.id) filter (where a.status = 'in_progress')                            as in_progress,
  round(avg(a.percentage) filter (where a.status in ('submitted','auto_submitted')), 2) as avg_percentage,
  max(a.percentage)                                                              as highest,
  min(a.percentage)                                                              as lowest,
  round(avg(a.time_spent_seconds) filter (where a.submitted_at is not null))     as avg_seconds,
  count(*) filter (where a.percentage >= (t.passing_marks / nullif(t.total_marks,0) * 100)) as passed,
  count(*) filter (where a.integrity_risk in ('medium','high'))                  as flagged
from public.tests t
left join public.attempts a on a.test_id = t.id and not a.is_preview
group by t.id;

-- Item analysis per question within a test
create or replace view public.question_performance as
select
  tq.test_id,
  tq.id as test_question_id,
  q.id  as question_id,
  q.stem,
  q.topic,
  q.difficulty,
  q.bloom,
  count(g.*)                                    as graded_count,
  count(*) filter (where g.is_correct)          as correct_count,
  round(
    count(*) filter (where g.is_correct)::numeric / nullif(count(g.*), 0), 4
  )                                             as facility_index,
  round(avg(g.awarded_marks), 2)                as avg_marks,
  count(*) filter (where g.is_correct is null)  as unattempted
from public.test_questions tq
join public.questions q on q.id = tq.question_id
left join public.grades g on g.test_question_id = tq.id
left join public.attempts a on a.id = g.attempt_id and not a.is_preview
group by tq.test_id, tq.id, q.id;

-- Student-facing progress across every test they've taken
create or replace view public.student_progress as
select
  a.student_id,
  a.test_id,
  t.title,
  t.course_id,
  a.id as attempt_id,
  a.status,
  a.score,
  a.max_score,
  a.percentage,
  a.submitted_at,
  a.grading_status
from public.attempts a
join public.tests t on t.id = a.test_id
where not a.is_preview;

-- Topic mastery rollup — powers the "revise these next" recommendation
create or replace view public.student_topic_mastery as
select
  a.student_id,
  ats.topic,
  sum(ats.questions_correct)                                                 as correct,
  sum(ats.questions_total)                                                   as total,
  round(sum(ats.questions_correct)::numeric / nullif(sum(ats.questions_total),0) * 100, 2) as mastery_pct,
  max(a.submitted_at)                                                        as last_assessed_at
from public.attempt_topic_scores ats
join public.attempts a on a.id = ats.attempt_id
where not a.is_preview
group by a.student_id, ats.topic;

alter view public.test_analytics         set (security_invoker = on);
alter view public.question_performance    set (security_invoker = on);
alter view public.student_progress        set (security_invoker = on);
alter view public.student_topic_mastery   set (security_invoker = on);

-- ---------------------------------------------------------------------
-- Realtime: only what the UI actually subscribes to. Every stream still
-- passes through RLS, so a student cannot subscribe to another student's
-- rows.
-- ---------------------------------------------------------------------

alter publication supabase_realtime add table public.live_sessions;
alter publication supabase_realtime add table public.live_participants;
alter publication supabase_realtime add table public.live_answers;
alter publication supabase_realtime add table public.attempts;
alter publication supabase_realtime add table public.proctor_warnings;

-- REPLICA IDENTITY FULL is needed for DELETE payloads and for filtering
-- realtime subscriptions on columns other than the primary key.
alter table public.live_participants replica identity full;
alter table public.live_answers      replica identity full;

-- ---------------------------------------------------------------------
-- Storage buckets
-- ---------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('materials', 'materials', false, 52428800,
   array['application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
         'application/vnd.openxmlformats-officedocument.presentationml.presentation','text/plain','text/markdown']),
  ('question-media', 'question-media', false, 10485760,
   array['image/png','image/jpeg','image/webp','image/svg+xml']),
  ('avatars', 'avatars', true, 2097152,
   array['image/png','image/jpeg','image/webp'])
on conflict (id) do nothing;

-- Teachers can only touch objects under their own uid prefix:
--   materials/{auth.uid()}/{material_id}/{filename}
create policy "materials owner rw" on storage.objects
  for all to authenticated
  using (bucket_id = 'materials' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'materials' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "question media owner rw" on storage.objects
  for all to authenticated
  using (bucket_id = 'question-media' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'question-media' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "avatars public read" on storage.objects
  for select to public using (bucket_id = 'avatars');

create policy "avatars owner write" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
