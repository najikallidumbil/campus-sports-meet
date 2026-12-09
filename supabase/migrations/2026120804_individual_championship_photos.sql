begin;

-- Display student profile photos in the Live Individual Championship leaderboard
-- without requiring per-student public_photo_permissions rows.
create or replace function sports_honours.calculate(projected boolean) returns jsonb
language sql stable set search_path='' as $$
 with pending as (
   select event_id from public.result_state where projected and (pending_edit or status='DRAFT')
 ), places as (
   select r.event_id, r.id as entry_id, a.place, a.points
   from public.awards a
   join public.entries r on r.id=a.entry_id
   where not exists(select from pending p where p.event_id=r.event_id)
   union all
   select p.event_id, p.entry_id, p.place, public.place_points(c, p.place)
   from pending
   join public.draft_places p using(event_id)
   join public.events e on e.id=p.event_id
   join public.scoring_rules c using(category)
 ), lines as (
   select distinct on(e.id, m.student_id)
     e.id,
     e.name,
     e.category,
     coalesce(e.catalog_name, e.name) as catalog_name,
     m.student_id,
     p.place,
     case when e.category='A' and coalesce(e.catalog_name, e.name) is distinct from 'Marathon' and e.name is distinct from 'Marathon'
       then (case p.place when 1 then 15 when 2 then 10 when 3 then 5 else 0 end)
       else 0 end as a,
     case when e.category='B'
       then (case p.place when 1 then 3 when 2 then 2 when 3 then 1 else 0 end)
       else 0 end as b,
     case when e.category='C'
       then (case p.place when 1 then 3 when 2 then 2 when 3 then 1 else 0 end)
       else 0 end as c
   from places p
   join public.events e on e.id=p.event_id
   join public.entry_members m on m.entry_id=p.entry_id
   where p.place between 1 and 3
   order by e.id, m.student_id, p.place
 ), totals as (
   select
     student_id,
     coalesce(sum(a), 0)::int as a,
     coalesce(sum(b), 0)::int as b,
     coalesce(sum(c), 0)::int as c,
     count(*) filter (where place=1)::int as firsts,
     count(*) filter (where place=2)::int as seconds,
     count(*) filter (where place=3)::int as thirds,
     jsonb_agg(
       jsonb_build_object(
         'event_id', id,
         'event', name,
         'category', category,
         'place', place,
         'points', case when category='A' then a else (b + c) end,
         'kind', case when category='A' then 'championship' else 'tie_break' end
       ) order by category, name, id
     ) as details
   from lines
   group by student_id
 ), ranked as (
   select
     coalesce(t.a, 0)::int as a,
     coalesce(t.b, 0)::int as b,
     coalesce(t.c, 0)::int as c,
     (coalesce(t.b, 0) + coalesce(t.c, 0))::int as tie_break,
     coalesce(t.firsts, 0)::int as firsts,
     coalesce(t.seconds, 0)::int as seconds,
     coalesce(t.thirds, 0)::int as thirds,
     coalesce(t.details, '[]'::jsonb) as details,
     rank() over(order by coalesce(t.a, 0) desc, (coalesce(t.b, 0) + coalesce(t.c, 0)) desc)::int as rank,
     s.id as student_id,
     s.name,
     to_jsonb(s)->>'chest_number' as chest_number,
     tms.id as team_id,
     tms.name as team,
     to_jsonb(tms)->>'logo_url' as logo,
     coalesce(to_jsonb(tms)->>'color_hex', to_jsonb(tms)->>'color') as color,
     coalesce(to_jsonb(s)->>'photo_url', to_jsonb(s)->>'profile_photo_url', to_jsonb(s)->>'image_link') as photo
   from public.students s
   join public.teams tms on tms.id=s.team_id
   left join totals t on t.student_id=s.id
 ), leaders as (
   select * from ranked where a=(select max(a) from ranked) and a>0
 ), top_three_ranked as (
   select * from ranked where rank <= 3 and a > 0
 ), needed as (
   select e.id from public.events e where (e.category='A' and coalesce(e.catalog_name,e.name) is distinct from 'Marathon' and e.name is distinct from 'Marathon')
   or (e.category in ('B','C') and (select count(*) from leaders)>1 and exists(
     select from public.entry_members m join leaders l using(student_id) join public.entries r on r.id=m.entry_id
     where m.event_id=e.id and not r.is_draft))
 ), sources as (
   select e.id, coalesce(e.catalog_name, e.name) as catalog_name, e.name, rs.status, rs.pending_edit,
   (select case when count(*)=1 then (jsonb_agg(to_jsonb(r)-'details')->0) end from lines l join ranked r using(student_id) where l.id=e.id and l.place=1) as winner
   from public.events e left join public.result_state rs on rs.event_id=e.id where coalesce(e.catalog_name, e.name) in ('Marathon','100m Race') or e.name in ('Marathon','100m Race')
 ), pub_events as (
   select count(distinct e.id)::int as published_count
   from public.awards a
   join public.entries r on r.id=a.entry_id
   join public.events e on e.id=r.event_id
   where (e.category='A' and coalesce(e.catalog_name,e.name) is distinct from 'Marathon' and e.name is distinct from 'Marathon') or e.category in ('B','C')
 )
 select jsonb_build_object(
   'rows', coalesce((select jsonb_agg(to_jsonb(r) order by rank, a desc, tie_break desc, name, student_id) from ranked r), '[]'::jsonb),
   'top_three', coalesce((select jsonb_agg(to_jsonb(r) order by rank, a desc, tie_break desc, name, student_id) from top_three_ranked r), '[]'::jsonb),
   'candidate', (select case when count(*)=1 then (jsonb_agg(to_jsonb(l))->0) end from leaders l where rank=1),
   'tied', (select count(*)>1 from leaders where rank=1),
   'cutoff_tied', (select count(*)>1 from top_three_ranked where rank=3),
   'unfinished', (select count(*) from needed n where not exists(select from public.result_state s where s.event_id=n.id and status='PUBLISHED')),
   'corrections', (select count(*) from needed join public.result_state s on s.event_id=needed.id where s.pending_edit),
   'sources', coalesce((select jsonb_object_agg(catalog_name, to_jsonb(s)) from sources s), '{}'::jsonb),
   'published_contributing', (select published_count from pub_events)
 )
$$;

commit;
