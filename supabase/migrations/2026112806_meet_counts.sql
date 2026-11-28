begin;
create function public.meet_public_counts() returns jsonb language sql stable security definer set search_path='' as $$
select jsonb_build_object('students',(select count(*) from public.students),'categories',(select jsonb_object_agg(category,n) from (select category,count(*) n from public.events group by category)c))
$$;
revoke all on function public.meet_public_counts() from public;
grant execute on function public.meet_public_counts() to anon,authenticated;
create or replace function public.team_overview() returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('name',t.name,'students',(select count(*) from public.students where team_id=t.id),
 'registrations',(select count(*) from public.entries where team_id=t.id),'events',(select count(*) from public.events),
 'entered_events',(select count(distinct event_id) from public.entries where team_id=t.id),'points',s.points,'registration_open',(select registration_open and (opens_at is null or opens_at<=now())
 and (closes_at is null or closes_at>now()) from public.meet_settings))
 from public.staff a join public.teams t on t.id=a.team_id join public.team_standings s on s.id=t.id where a.id=auth.uid() and a.role='leader'
$$;
commit;
