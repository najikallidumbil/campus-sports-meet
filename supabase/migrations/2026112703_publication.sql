begin;
create table public.result_state (
 event_id uuid primary key references public.events on delete cascade,
 status text not null check(status in ('NOT_ENTERED','DRAFT','PUBLISHED')),
 pending_edit boolean not null default false, updated_at timestamptz, published_at timestamptz, published_by uuid
);
create table public.result_history (
 id bigint generated always as identity primary key,event_id uuid not null, actor uuid not null,
 action text not null, recorded_at timestamptz not null default now(),details jsonb not null
);
alter table public.result_state enable row level security;
alter table public.result_history enable row level security;
create policy private_result_state on public.result_state for select using(public.sports_admin());
create policy private_result_history on public.result_history for select using(public.sports_admin());
revoke all on public.result_state,public.result_history from public,anon,authenticated;
grant select on public.result_state,public.result_history to authenticated;
insert into public.result_state(event_id,status) select id,case when completed then 'PUBLISHED' else 'DRAFT' end
 from public.meet_catalog c where completed or exists(select from public.draft_places where event_id=c.id);
-- Keep old timestamps unknown. Historical rows were never timestamped.
revoke select on public.events from authenticated;
grant select(id,name,kind,category,group_size,registration_open,team_limit,catalog_name) on public.events to authenticated;
create view public.admin_result_events with(security_barrier=true) as
 select e.*,coalesce(s.status,'NOT_ENTERED') status,coalesce(s.pending_edit,false) pending_edit,s.updated_at,s.published_at
 from public.events e left join public.result_state s on s.event_id=e.id where public.sports_admin();
revoke all on public.admin_result_events from public,anon,authenticated;
grant select on public.admin_result_events to authenticated;
create or replace function public.meet_command(command text, payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 actor public.staff; ev public.events; reg public.entries; rules public.scoring_rules;
 eid uuid := nullif(payload->>'event_id','')::uuid;
 rid uuid := nullif(payload->>'id','')::uuid;
 tid integer; members uuid[]; winners uuid[]; limit_count integer; cat text; athlete uuid; prior uuid[]; item jsonb; previous_awards jsonb; official boolean; has_draft boolean;
begin
 select * into actor from public.staff where id=auth.uid();
 if actor.id is null or (actor.role<>'admin' and command not in ('entry','withdraw','group_draft','lineup')) then raise exception 'Access denied'; end if;
 -- Serialize changes for this single meet, including concurrent rule/registration edits.
 perform pg_advisory_xact_lock(22112701);
 if command='global_registration' then
   update public.meet_settings set registration_open=(payload->>'registration_open')::boolean;
 elsif command='settings' then
   update public.meet_settings set student_limit=nullif(payload->>'student_limit','')::integer;
 elsif command='rules' then
   update public.scoring_rules set first_points=(payload->>'first_points')::int, second_points=(payload->>'second_points')::int,
    third_points=(payload->>'third_points')::int where category=payload->>'category';
   if not found then raise exception 'Unknown category'; end if;
   update public.events set result_version=result_version+1 where category=payload->>'category';
 elsif command='event' then
   cat:=coalesce(payload->>'category',case when payload->>'kind'='team' then 'C' else 'A' end);
   if cat='C' and nullif(payload->>'group_size','') is null then raise exception 'Set the number of players per group'; end if;
   if eid is null then
     insert into public.events(name,category,kind,team_limit,group_size,registration_open)
      values(trim(payload->>'name'),cat,case when cat='C' then 'team' else 'individual' end,
       nullif(payload->>'team_limit','')::int,nullif(payload->>'group_size','')::int,coalesce((payload->>'registration_open')::boolean,true));
   else
     if exists(select from public.entries where event_id=eid) and cat<>(select category from public.events where id=eid)
       then raise exception 'Withdraw entries before changing category'; end if;
     update public.events set name=trim(payload->>'name'),category=cat,kind=case when cat='C' then 'team' else 'individual' end,
      team_limit=nullif(payload->>'team_limit','')::int,group_size=nullif(payload->>'group_size','')::int,
      registration_open=(payload->>'registration_open')::boolean where id=eid;
     if not found then raise exception 'Event unavailable'; end if;
   end if;
 elsif command='delete_event' then
   if exists(select from public.entries where event_id=eid) then raise exception 'Withdraw registrations before deleting the event'; end if;
   delete from public.events where id=eid;
 elsif command in ('entry','withdraw','group_draft','lineup') then
   if rid is not null then
     select * into reg from public.entries where id=rid;
     if reg.id is null or (actor.role='leader' and reg.team_id<>actor.team_id) then raise exception 'Registration unavailable'; end if;
     eid:=reg.event_id; tid:=reg.team_id;
     if exists(select from public.awards where entry_id=rid)
       then raise exception 'Remove the result before changing this registration'; end if;
   else
     tid:=case when actor.role='leader' then actor.team_id else (payload->>'team_id')::int end;
   end if;
   select * into ev from public.events where id=eid;
   if ev.id is null or not ev.registration_open or not (select registration_open from public.meet_settings) then raise exception 'Registration is closed or unavailable'; end if;
   -- A private nomination must never change the response to a manager's edit.
   delete from public.draft_places where entry_id=rid;
   if found then
     update public.events set result_version=result_version+1 where id=eid;
     update public.result_state set updated_at=now(),status=case when status='PUBLISHED' then status
       when exists(select from public.draft_places where event_id=eid) then 'DRAFT' else 'NOT_ENTERED' end where event_id=eid;
     insert into public.result_history(event_id,actor,action,details) values(eid,actor.id,'registration_changed',jsonb_build_object('entry',rid));
   end if;
   if command='lineup' then
     if ev.kind<>'individual' or rid is not null then raise exception 'Select an individual event'; end if;
     select array(select value::uuid from jsonb_array_elements_text(payload->'members')) into members;
     select array(select student_id from public.entries where event_id=eid and team_id=tid order by student_id) into prior;
     if prior is distinct from array(select value::uuid from jsonb_array_elements_text(payload->'previous') order by 1)
       then raise exception 'The saved lineup changed. Refresh before editing'; end if;
     if cardinality(members)>ev.team_limit then raise exception 'Team participant limit reached'; end if;
     if (select count(*) from public.students where team_id=tid and id=any(members))<>cardinality(members)
       then raise exception 'Select distinct students from the assigned team'; end if;
     for reg in select * from public.entries where team_id=tid and event_id=eid and not(student_id=any(members)) loop
       perform public.meet_command('withdraw',jsonb_build_object('id',reg.id));
     end loop;
     foreach athlete in array members loop
       if not athlete=any(prior) then
         perform public.meet_command('entry',jsonb_build_object('event_id',eid,'team_id',tid,'members',jsonb_build_array(athlete)));
       end if;
     end loop;
   elsif command='withdraw' then
     delete from public.entries where id=rid;
   else
     select array(select value::uuid from jsonb_array_elements_text(payload->'members')) into members;
     if ev.kind='team' then
       if ev.group_size is null then raise exception 'Configure the group size first'; end if;
       if cardinality(members)>ev.group_size or (command<>'group_draft' and cardinality(members)<>ev.group_size)
         then raise exception 'Select the required number of members'; end if;
       if rid is null and exists(select from public.entries where event_id=eid and team_id=tid)
         then raise exception 'Edit the existing group for this team'; end if;
     elsif command='group_draft' or cardinality(members)<>1 then raise exception 'Select one student'; end if;
     if (select count(*) from public.students where team_id=tid and id=any(members))<>cardinality(members)
       then raise exception 'Select distinct students from the assigned team'; end if;
     if rid is not null then delete from public.entry_members where entry_id=rid; end if;
     if exists(select from public.entry_members where student_id=any(members) and event_id=eid) then raise exception 'Student already registered for this event'; end if;
     if ev.kind='individual' and ev.team_limit is not null and (select count(*) from public.entry_members where team_id=tid and event_id=eid)+cardinality(members)>ev.team_limit then raise exception 'Team participant limit reached'; end if;
     select student_limit into limit_count from public.meet_settings;
     if exists(select from public.entry_members where student_id=any(members) group by student_id having count(*)>=limit_count) then raise exception 'Student event limit reached'; end if;
     if rid is null then
       insert into public.entries(team_id,event_id,kind,student_id) values(tid,eid,ev.kind,case when ev.kind='individual' then members[1] end) returning id into rid;
     else
       update public.entries set student_id=case when ev.kind='individual' then members[1] end where id=rid;
     end if;
     update public.entries set is_draft=(command='group_draft') where id=rid;
     insert into public.entry_members select rid,eid,tid,unnest(members);
   end if;
 elsif command='publish_batch' then
   if jsonb_typeof(payload->'items') is distinct from 'array' or jsonb_array_length(payload->'items')=0 then raise exception 'Select completed drafts'; end if;
   for item in select value from jsonb_array_elements(payload->'items') loop
     eid:=(item->>'event_id')::uuid;
     select array(select d.entry_id from generate_series(1,3) p left join public.draft_places d on d.event_id=eid and d.place=p order by p) into winners;
     if array_position(winners,null) is not null then raise exception 'Batch publishing requires a complete podium'; end if;
     perform public.meet_command('publish',item||jsonb_build_object('winners',winners));
   end loop;
 elsif command in ('draft','publish','unpublish','delete_result') then
   select * into ev from public.events where id=eid;
   if ev.id is null or ev.result_version is distinct from (payload->>'version')::int then raise exception 'Results changed. Refresh before saving'; end if;
   if command in ('draft','publish') then
     select array(select nullif(value,'')::uuid from jsonb_array_elements_text(payload->'winners')) into winners;
     if cardinality(winners)<>3 or (command='publish' and winners[1] is null) then raise exception 'Select a first-place winner to publish'; end if;
     if (select count(*) from public.entries where event_id=eid and not is_draft and id=any(winners) and (ev.kind<>'team' or ev.group_size=(select count(*) from public.entry_members m where m.entry_id=entries.id)))<>(select count(x) from unnest(winners) x) then raise exception 'Choose distinct registered entries'; end if;
     delete from public.draft_places where event_id=eid;
     insert into public.draft_places select eid,i,winners[i] from generate_series(1,3) i where winners[i] is not null;
   end if;
   select jsonb_agg(to_jsonb(a) order by place) into previous_awards
     from public.awards a join public.entries e on e.id=a.entry_id where e.event_id=eid;
   if command in ('publish','unpublish','delete_result') then
     delete from public.awards a using public.entries e where a.entry_id=e.id and e.event_id=eid;
     if command='publish' then
       select * into rules from public.scoring_rules where category=ev.category;
       insert into public.awards(entry_id,points,place)
        select entry_id,(array[rules.first_points,rules.second_points,rules.third_points])[place],place from public.draft_places where event_id=eid;
     end if;
   end if;
   if command='delete_result' then delete from public.draft_places where event_id=eid; end if;
   select exists(select from public.awards a join public.entries e on e.id=a.entry_id where e.event_id=eid),
          exists(select from public.draft_places where event_id=eid) into official,has_draft;
   insert into public.result_state(event_id,status,updated_at,published_at,published_by,pending_edit)
    values(eid,case when official then 'PUBLISHED' when has_draft then 'DRAFT' else 'NOT_ENTERED' end,now(),
      case when command='publish' then now() end,case when command='publish' then actor.id end,official and command='draft')
    on conflict(event_id) do update set status=excluded.status,updated_at=excluded.updated_at,
      pending_edit=excluded.pending_edit,published_at=case when command='draft' then result_state.published_at else excluded.published_at end,
      published_by=case when command='draft' then result_state.published_by else excluded.published_by end;
   insert into public.result_history(event_id,actor,action,details) values(eid,actor.id,command,jsonb_build_object(
     'version',ev.result_version+1,'previous_awards',previous_awards,'places',(select jsonb_agg(to_jsonb(d) order by place) from public.draft_places d where event_id=eid),
     'awards',(select jsonb_agg(to_jsonb(a) order by place) from public.awards a join public.entries e on e.id=a.entry_id where e.event_id=eid)));
   update public.events set result_version=result_version+1 where id=eid;
 else raise exception 'Unknown competition action';
 end if;
 return '{}'::jsonb;
end $$;
revoke all on function public.meet_command(text,jsonb) from public,anon;
grant execute on function public.meet_command(text,jsonb) to authenticated;


-- One statement snapshot across all public cards, medals and rankings.
create function public.official_board() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
 'teams',coalesce((select jsonb_agg(to_jsonb(t)||jsonb_build_object('color',coalesce(to_jsonb(team)->>'color_hex',to_jsonb(team)->>'color')) order by points desc,t.id) from public.team_standings t join public.teams team using(id)),'[]'::jsonb),
 'students',coalesce((select jsonb_agg(to_jsonb(s) order by points desc,name) from public.student_ratings s),'[]'::jsonb),
 'totalEvents',(select count(*) from public.events),
 'events',coalesce((select jsonb_agg(to_jsonb(c)||jsonb_build_object('published_at',s.published_at) order by s.published_at desc nulls last,c.name)
 from public.meet_catalog c left join public.result_state s on s.event_id=c.id where c.completed),'[]'::jsonb),
 'results',coalesce((select jsonb_agg(to_jsonb(r) order by r.place) from public.meet_results r),'[]'::jsonb))
$$;
revoke all on function public.official_board() from public;
grant execute on function public.official_board() to anon,authenticated;
commit;
