begin;
alter table public.scoring_rules add column participation_limit integer check(participation_limit>0);
update public.scoring_rules set participation_limit=case category when 'A' then 4 when 'B' then 3 end;
alter table public.events add column participation_exempt boolean not null default false;
grant select(participation_exempt) on public.events to authenticated;
update public.events set participation_exempt=true where catalog_name='Marathon';
create function public.seed_marathon_exemption() returns trigger language plpgsql set search_path='' as $$
begin
 if new.catalog_name='Marathon' and (tg_op='INSERT' or old.catalog_name is distinct from new.catalog_name) then new.participation_exempt:=true; end if;
 return new;
end $$;
create trigger marathon_catalog before insert or update of catalog_name on public.events for each row execute function public.seed_marathon_exemption();

-- All registration writes already pass through this transaction boundary.
alter function public.meet_command(text,jsonb) rename to meet_command_before_participation;
revoke all on function public.meet_command_before_participation(text,jsonb) from public,anon,authenticated;
create function public.meet_command(command text,payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare eid uuid; category_code text; cap integer; prior uuid[]; result jsonb;
begin
 if not exists(select from public.staff where id=auth.uid()) then raise exception 'Access denied'; end if;
 perform pg_advisory_xact_lock(22112701);
 if command='participation_rules' then
   if not public.sports_admin() then raise exception 'Access denied'; end if;
   if payload->>'category' not in ('A','B','C') or nullif(payload->>'category','') is null then raise exception 'Invalid category'; end if;
   update public.scoring_rules set participation_limit=nullif(payload->>'limit','')::int where category=payload->>'category';
   update public.events e set participation_exempt=e.id::text=any(string_to_array(coalesce(payload->>'exempt',''),',')) where e.category=payload->>'category';
   return '{}'::jsonb;
 end if;
 if command in ('entry','lineup','group_draft') then
   if nullif(payload->>'id','') is not null then
     select event_id into eid from public.entries where id=(payload->>'id')::uuid;
   else eid:=nullif(payload->>'event_id','')::uuid; end if;
   select e.category,r.participation_limit into category_code,cap from public.events e join public.scoring_rules r using(category) where e.id=eid and not e.participation_exempt;
   if cap is not null then select array(select student_id from public.entry_members where event_id=eid) into prior; end if;
 end if;
 result:=public.meet_command_before_participation(command,payload);
 if cap is not null and exists(
   select m.student_id from public.entry_members m join public.events e on e.id=m.event_id
   where e.category=category_code and not e.participation_exempt and m.student_id in
   (select student_id from public.entry_members where event_id=eid and not(student_id=any(prior)))
   group by m.student_id having count(distinct m.event_id)>cap
 ) then raise exception 'This student has already reached the maximum limit of % Category % events.',cap,category_code; end if;
 return result;
end $$;
revoke all on function public.meet_command(text,jsonb) from public,anon;
grant execute on function public.meet_command(text,jsonb) to authenticated;

create function public.participation_snapshot(ids uuid[] default null) returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('limits',(select jsonb_object_agg(category,participation_limit) from public.scoring_rules),
 'events',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'category',category,'exempt',participation_exempt,'marathon',catalog_name='Marathon') order by name) from public.events),'[]'),
 'issues',case when ids is null and public.sports_admin() then (
 select jsonb_object_agg(student_id,notes) from (
 select m.student_id,jsonb_agg(distinct e.name||': '||v.issue) notes
 from public.entry_members m join public.entries r on r.id=m.entry_id join public.events e on e.id=m.event_id
 join (select event_id,team_id,count(*) n from public.entries group by event_id,team_id)t on t.event_id=m.event_id and t.team_id=m.team_id
 cross join lateral (select case
 when e.kind='individual' and t.n>e.team_limit then 'team exceeds limit of '||e.team_limit
 when e.kind='team' and t.n>1 then 'multiple groups for team'
 when e.kind='team' and not r.is_draft and (select count(*) from public.entry_members x where x.entry_id=r.id)<>e.group_size then 'group must contain '||e.group_size||' students'
 end issue)v where v.issue is not null group by m.student_id) audit) end,
 'members',coalesce((select jsonb_object_agg(student_id,events) from (select student_id,jsonb_agg(event_id) events from public.entry_members where ids is null or student_id=any(ids) group by student_id)m),'{}'))
 where exists(select from public.staff where id=auth.uid())
$$;
revoke all on function public.participation_snapshot(uuid[]) from public,anon;
grant execute on function public.participation_snapshot(uuid[]) to authenticated;
commit;
