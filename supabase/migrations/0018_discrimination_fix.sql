-- =====================================================================
-- Parakh — 0018: discrimination index grouping
--
-- 0016's question_discrimination() used ntile(100). With fewer than 100
-- attempts ntile only produces buckets 1..n, so with a class of 41 the
-- "top 27%" (bucket > 73) was always empty and every item looked negatively
-- discriminating. percent_rank() is defined for any class size.
-- =====================================================================

create or replace function public.question_discrimination(p_test_id uuid)
returns table (test_question_id uuid, discrimination numeric)
language sql stable security definer set search_path = ''
as $$
  with ranked as (
    select a.id, percent_rank() over (order by a.score) as pr
    from public.attempts a
    where a.test_id = p_test_id and not a.is_preview and a.status in ('submitted', 'auto_submitted')
      and public.owns_test(p_test_id)
  ), grp as (
    select id, case when pr >= 0.73 then 'top' when pr <= 0.27 then 'bottom' end as band from ranked
  )
  select gr.test_question_id,
         round(coalesce(avg(case when grp.band = 'top' then (gr.is_correct is true)::int end), 0)
             - coalesce(avg(case when grp.band = 'bottom' then (gr.is_correct is true)::int end), 0), 3)
  from public.grades gr join grp on grp.id = gr.attempt_id
  where grp.band is not null
  group by gr.test_question_id
  having count(*) filter (where grp.band = 'top') > 0 and count(*) filter (where grp.band = 'bottom') > 0;
$$;
