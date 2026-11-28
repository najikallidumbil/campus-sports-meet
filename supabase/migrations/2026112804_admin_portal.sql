begin;
create function public.place_points(rule public.scoring_rules, place integer)
returns integer language sql immutable strict set search_path='' as $$
 select (array[rule.first_points,rule.second_points,rule.third_points])[place]
$$;
revoke all on function public.place_points(public.scoring_rules,integer) from public,anon;
grant execute on function public.place_points(public.scoring_rules,integer) to authenticated;
-- Keep every existing validation and audit action in the publishing RPC.
-- Refuse to overwrite a deployment with a different publication calculation.
do $upgrade$
declare
 definition text := pg_get_functiondef('public.meet_command(text,jsonb)'::regprocedure);
 old_expression constant text := '(array[rules.first_points,rules.second_points,rules.third_points])[place]';
begin
 if strpos(definition,old_expression)=0 then raise exception 'Review the installed meet_command scoring definition before upgrading'; end if;
 execute replace(definition,old_expression,'public.place_points(rules,place)');
end $upgrade$;
-- Official awards retain the actual points that were published at the time.
create function public.admin_standings(include_winners boolean default false)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
begin
 if not public.sports_admin() then raise exception 'Super Admin required' using errcode='42501'; end if;
 return (
 with pending as (
   select s.event_id,s.pending_edit from public.result_state s
   where (s.status='DRAFT' or s.pending_edit)
     and exists(select from public.draft_places p where p.event_id=s.event_id)
 ), drafts as (
   select e.id event_id,e.name,e.category,r.team_id,p.entry_id,p.place,
     public.place_points(c,p.place) points, pending.pending_edit
   from pending join public.draft_places p using(event_id)
   join public.entries r on r.id=p.entry_id join public.events e on e.id=p.event_id
   join public.scoring_rules c on c.category=e.category
 ), official as (
   select r.event_id,r.team_id,e.category,a.place,a.points from public.awards a
   join public.entries r on r.id=a.entry_id join public.events e on e.id=r.event_id
 ), lines as (
   select 'projected' mode,o.team_id,o.category,o.place,o.points from official o
   where not exists(select from pending p where p.event_id=o.event_id)
   union all select 'projected',team_id,category,place,points from drafts
   union all select 'draft',team_id,category,place,points from drafts
 ), totals as (
   select m.mode,t.id,t.name,to_jsonb(t)->>'logo_url' logo_url,coalesce(to_jsonb(t)->>'color_hex',to_jsonb(t)->>'color') color,
   coalesce(sum(l.points),0) points,coalesce(sum(l.points) filter(where category='A'),0) a_points,
   coalesce(sum(l.points) filter(where category='B'),0) b_points,coalesce(sum(l.points) filter(where category='C'),0) c_points,
   count(*) filter(where place=1) firsts,count(*) filter(where place=2) seconds,count(*) filter(where place=3) thirds,
   coalesce((select sum(d.points) from drafts d where d.team_id=t.id and d.pending_edit),0)
    - coalesce((select sum(o.points) from official o join pending p using(event_id) where o.team_id=t.id and p.pending_edit),0) correction_delta
   from public.teams t cross join (values('projected'),('draft')) m(mode)
   left join lines l on l.team_id=t.id and l.mode=m.mode group by m.mode,t.id
 ), ranked as (select totals.*,rank() over(partition by mode order by points desc) overall_rank from totals)
 select jsonb_build_object(
 'official',(select jsonb_agg(to_jsonb(s)||jsonb_build_object('color',coalesce(to_jsonb(t)->>'color_hex',to_jsonb(t)->>'color')) order by s.points desc,s.id) from public.team_standings s join public.teams t using(id)),
 'projected',(select jsonb_agg(to_jsonb(r) order by overall_rank,id) from ranked r where mode='projected'),
 'draft',(select jsonb_agg(to_jsonb(r) order by overall_rank,id) from ranked r where mode='draft'),
 'pending',(select count(*) from pending),'published',(select count(distinct event_id) from official),
 'winners',case when include_winners then coalesce((select jsonb_agg(to_jsonb(d)||jsonb_build_object('members',
 (select jsonb_agg(s.name order by s.name) from public.entry_members m join public.students s on s.id=m.student_id where m.entry_id=d.entry_id)) order by d.name,d.place) from drafts d),'[]') else '[]'::jsonb end)
 );
end $$;

create function public.admin_portal_summary() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not public.sports_admin() then raise exception 'Super Admin required' using errcode='42501'; end if;
 return (select jsonb_build_object(
 'teams',(select jsonb_agg(jsonb_build_object('id',t.id,'students',(select count(*) from public.students s where s.team_id=t.id),
 'registrations',(select count(*) from public.entries e where e.team_id=t.id),
 'manager',(select coalesce(to_jsonb(u)->>'email',u.id::text) from public.staff a join auth.users u on u.id=a.id where a.team_id=t.id)) order by t.id) from public.teams t),
 'events',(select count(*) from public.events),'notEntered',(select count(*) from public.admin_result_events where status='NOT_ENTERED'),
 'drafts',(select count(*) from public.admin_result_events where status='DRAFT'),
 'registrationOpen',(select registration_open and (opens_at is null or now()>=opens_at) and (closes_at is null or now()<closes_at) from public.meet_settings),
 'pendingDraws',(select count(*) from sports_draw.settings s where enabled and not exists(select from sports_draw.versions v where v.event_id=s.event_id and v.state='published')),
 'publishedDraws',(select count(*) from sports_draw.versions where state='published'),
 'activity',(select coalesce(jsonb_agg(to_jsonb(a) order by at desc),'[]') from (
 select * from (select h.recorded_at at,h.action,e.name from public.result_history h left join public.events e on e.id=h.event_id
 union all select recorded_at,action,target from public.registration_audit
 union all select h.at,h.action,e.name from sports_draw.history h left join public.events e on e.id=h.event_id) history order by at desc limit 8) a)));
end $$;
create function public.admin_assignments() returns table(account text,role text,team_id integer)
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.sports_admin() then raise exception 'Super Admin required' using errcode='42501'; end if;
 return query select coalesce(to_jsonb(u)->>'email',u.id::text),s.role,s.team_id from public.staff s join auth.users u on u.id=s.id
 union all select coalesce(to_jsonb(u)->>'email',u.id::text),'DRAW_ADMIN',null::integer from sports_draw.operators o join auth.users u on u.id=o.user_id;
end $$;
revoke all on function public.admin_standings(boolean),public.admin_portal_summary(),public.admin_assignments() from public,anon;
grant execute on function public.admin_standings(boolean),public.admin_portal_summary(),public.admin_assignments() to authenticated;
commit;

