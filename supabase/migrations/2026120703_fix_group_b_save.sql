begin;

-- 1. Ensure multi-group unique index & grants are clean
alter table public.events add column if not exists max_groups integer not null default 1 check(max_groups in (1, 2));
alter table public.entries add column if not exists group_label text not null default 'A' check(group_label in ('A', 'B'));

drop index if exists public.one_team_group_per_event;
create unique index if not exists one_team_group_per_event_and_label
  on public.entries(event_id, team_id, group_label) where kind = 'team';

grant select(max_groups) on public.events to authenticated;
grant select(group_label) on public.entries to authenticated;

-- 2. Update meet_command_before_participation to auto-resolve existing team group entry by (event_id, team_id, group_label)
--    so saving/updating Group A or Group B never fails due to a missing or stale entry id.
create or replace function public.meet_command_before_participation(command text, payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor public.staff; ev public.events; reg public.entries; rules public.scoring_rules;
 eid uuid := nullif(payload->>'event_id','')::uuid;
 rid uuid := nullif(payload->>'id','')::uuid;
 tid integer; members uuid[]; winners uuid[]; limit_count integer; cat text; athlete uuid; prior uuid[];
 control public.registration_controls; new_open boolean; new_status text; start_at timestamptz; end_at timestamptz;
 item jsonb; previous_awards jsonb; official boolean; has_draft boolean;
 selected_ids uuid[]; g_label text; other_group text;
begin
 select * into actor from public.staff where id=auth.uid();
 if actor.id is null or (actor.role<>'admin' and command not in ('entry','withdraw','group_draft','lineup')) then
   raise exception 'Access denied';
 end if;
 perform pg_advisory_xact_lock(22112701);

 if command in ('registration_control','global_registration') then
   select * into control from public.registration_controls
    where scope=case when command='global_registration' then 'global' else payload->>'scope' end
    and target=case when command='global_registration' then 'meet' else payload->>'target' end;
   if not found then raise exception 'Unknown registration scope'; end if;

   new_open:=coalesce(nullif(payload->>'registration_open','')::boolean,control.registration_open);
   start_at:=control.opens_at; end_at:=control.closes_at;
   if payload ? 'opens_at' then start_at:=nullif(payload->>'opens_at','')::timestamp at time zone 'Asia/Kolkata'; end if;
   if payload ? 'closes_at' then end_at:=nullif(payload->>'closes_at','')::timestamp at time zone 'Asia/Kolkata'; end if;
   if (payload ? 'opens_at' or payload ? 'closes_at') and start_at is not null and end_at is not null and end_at<=start_at then
     raise exception 'Closing time must be after opening time';
   end if;

   if control.scope='event' then
     select * into ev from public.events where id=control.target::uuid;
     if ev.id is null then raise exception 'Event unavailable'; end if;

     if payload ? 'registration_status' then
       new_status := payload->>'registration_status';
       if new_status not in ('coming_soon','registration_open','registration_closed','replacement_open','replacement_closed','event_completed') then
         raise exception 'Invalid registration status';
       end if;
       if new_status = 'replacement_open' and ev.registration_status = 'coming_soon' then
         raise exception 'Open registration first before enabling replacement';
       end if;
       new_open := new_status in ('registration_open','replacement_open');
     elsif payload ? 'registration_open' then
       if new_open then
         new_status := 'registration_open';
       else
         new_status := case
           when ev.registration_status = 'event_completed' then 'event_completed'
           when ev.registration_status = 'coming_soon' then 'coming_soon'
           when ev.registration_status in ('replacement_open','replacement_closed') then 'replacement_closed'
           else 'registration_closed'
         end;
       end if;
     else
       new_status := ev.registration_status;
     end if;

     if (payload ? 'registration_open' or payload ? 'registration_status') and new_open and end_at is not null and end_at<=clock_timestamp() then
       raise exception 'Extend or remove the expired closing time before reopening';
     end if;

     update public.events
       set registration_open=new_open, registration_status=new_status, opens_at=start_at, closes_at=end_at
       where id=control.target::uuid;

     if new_status is distinct from ev.registration_status then
       insert into public.registration_audit(actor,scope,target,action,details)
         values(actor.id,'event',control.target,'status_change',jsonb_build_object('from',ev.registration_status,'to',new_status,'open',new_open));
     end if;
   else
     if payload ? 'registration_open' and new_open and end_at is not null and end_at<=clock_timestamp() then
       raise exception 'Extend or remove the expired closing time before reopening';
     end if;
     if control.scope='global' then
       update public.meet_settings set registration_open=new_open,opens_at=start_at,closes_at=end_at where singleton = true;
     else
       update public.scoring_rules set registration_open=new_open,opens_at=start_at,closes_at=end_at where category=control.target;
     end if;
   end if;

 elsif command='bulk_event_registration' then
   if actor.role<>'admin' then raise exception 'Access denied'; end if;
   new_status := nullif(payload->>'registration_status','');
   if new_status is not null then
     if new_status not in ('coming_soon','registration_open','registration_closed','replacement_open','replacement_closed','event_completed') then
       raise exception 'Invalid registration status';
     end if;
     new_open := new_status in ('registration_open','replacement_open');
   else
     new_open:=coalesce((payload->>'registration_open')::boolean, true);
   end if;

   if payload->>'mode' = 'all' then
     update public.events set
       registration_open = case when new_status = 'replacement_open' and registration_status = 'coming_soon' then registration_open else new_open end,
       registration_status = case
         when new_status = 'replacement_open' then case when registration_status = 'coming_soon' then 'coming_soon' else 'replacement_open' end
         when new_status is not null then new_status
         when new_open then 'registration_open'
         when registration_status = 'event_completed' then 'event_completed'
         when registration_status = 'coming_soon' then 'coming_soon'
         when registration_status in ('replacement_open','replacement_closed') then 'replacement_closed'
         else 'registration_closed'
       end
       where id is not null;
     insert into public.registration_audit(actor,scope,target,action,details)
       values(actor.id,'event','all',case when new_open then 'bulk_open' else 'bulk_close' end,jsonb_build_object('mode','all','open',new_open,'status',new_status));
   elsif payload->>'mode' = 'category' then
     cat:=payload->>'category';
     if cat not in ('A','B','C') then raise exception 'Invalid category'; end if;
     update public.events set
       registration_open = case when new_status = 'replacement_open' and registration_status = 'coming_soon' then registration_open else new_open end,
       registration_status = case
         when new_status = 'replacement_open' then case when registration_status = 'coming_soon' then 'coming_soon' else 'replacement_open' end
         when new_status is not null then new_status
         when new_open then 'registration_open'
         when registration_status = 'event_completed' then 'event_completed'
         when registration_status = 'coming_soon' then 'coming_soon'
         when registration_status in ('replacement_open','replacement_closed') then 'replacement_closed'
         else 'registration_closed'
       end
       where category=cat;
     insert into public.registration_audit(actor,scope,target,action,details)
       values(actor.id,'category',cat,case when new_open then 'bulk_open' else 'bulk_close' end,jsonb_build_object('category',cat,'open',new_open,'status',new_status));
   elsif payload->>'mode' = 'selected' then
     select coalesce(array_agg(value::uuid), array[]::uuid[]) into selected_ids from jsonb_array_elements_text(payload->'event_ids');
     if array_length(selected_ids, 1) is null or array_length(selected_ids, 1) = 0 then
       raise exception 'No events selected';
     end if;
     update public.events set
       registration_open = case when new_status = 'replacement_open' and registration_status = 'coming_soon' then registration_open else new_open end,
       registration_status = case
         when new_status = 'replacement_open' then case when registration_status = 'coming_soon' then 'coming_soon' else 'replacement_open' end
         when new_status is not null then new_status
         when new_open then 'registration_open'
         when registration_status = 'event_completed' then 'event_completed'
         when registration_status = 'coming_soon' then 'coming_soon'
         when registration_status in ('replacement_open','replacement_closed') then 'replacement_closed'
         else 'registration_closed'
       end
       where id=any(selected_ids);
     insert into public.registration_audit(actor,scope,target,action,details)
       values(actor.id,'event','selected',case when new_open then 'bulk_open' else 'bulk_close' end,jsonb_build_object('count',array_length(selected_ids,1),'open',new_open,'status',new_status,'event_ids',payload->'event_ids'));
   else
     raise exception 'Invalid bulk registration mode';
   end if;

 elsif command='settings' then
   update public.meet_settings set student_limit=nullif(payload->>'student_limit','')::integer where singleton = true;
 elsif command='rules' then
   update public.scoring_rules set first_points=(payload->>'first_points')::int, second_points=(payload->>'second_points')::int,
    third_points=(payload->>'third_points')::int where category=payload->>'category';
   if not found then raise exception 'Unknown category'; end if;
   update public.events set result_version=result_version+1 where category=payload->>'category';
 elsif command='event' then
   cat:=coalesce(payload->>'category',case when payload->>'kind'='team' then 'C' else 'A' end);
   if cat='C' and nullif(payload->>'group_size','') is null then raise exception 'Set the number of players per group'; end if;
   if eid is null then
     new_open := coalesce((payload->>'registration_open')::boolean, true);
     new_status := coalesce(nullif(payload->>'registration_status',''), case when new_open then 'registration_open' else 'coming_soon' end);
     insert into public.events(name,category,kind,team_limit,group_size,max_groups,registration_open,registration_status)
      values(trim(payload->>'name'),cat,case when cat='C' then 'team' else 'individual' end,
       nullif(payload->>'team_limit','')::int,nullif(payload->>'group_size','')::int,
       coalesce(nullif(payload->>'max_groups','')::int, case when trim(payload->>'name') in ('Football','Volleyball','Badminton','Badminton (Doubles)') then 2 else 1 end),
       new_status in ('registration_open','replacement_open'), new_status);
   else
     if exists(select from public.entries where event_id=eid) and cat<>(select category from public.events where id=eid)
       then raise exception 'Withdraw entries before changing category'; end if;
     update public.events set name=trim(payload->>'name'),category=cat,kind=case when cat='C' then 'team' else 'individual' end,
      team_limit=nullif(payload->>'team_limit','')::int,group_size=nullif(payload->>'group_size','')::int,
      max_groups=coalesce(nullif(payload->>'max_groups','')::int, max_groups),
      registration_open=coalesce((payload->>'registration_open')::boolean,registration_open) where id=eid;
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
     g_label:=coalesce(nullif(payload->>'group_label',''), reg.group_label, 'A');
     if exists(select from public.awards where entry_id=rid)
       then raise exception 'Remove the result before changing this registration'; end if;
   else
     tid:=case when actor.role='leader' then actor.team_id else (payload->>'team_id')::int end;
     g_label:=coalesce(nullif(payload->>'group_label',''), 'A');
   end if;
   select * into ev from public.events where id=eid;
   if ev.id is null then raise exception 'Event unavailable'; end if;

   if g_label not in ('A', 'B') then raise exception 'Invalid group label'; end if;

   -- Auto-resolve existing team group entry if rid wasn't supplied
   if rid is null and ev.kind = 'team' and command in ('entry', 'group_draft') then
     select id into rid from public.entries
      where event_id = eid and team_id = tid and group_label = g_label
      limit 1;
     if rid is not null and exists(select from public.awards where entry_id = rid) then
       raise exception 'Remove the result before changing this registration';
     end if;
   end if;

   if exists(select from public.registration_controls c where
      (scope='global' or (scope='category' and target=ev.category) or (scope='event' and target=eid::text))
      and (not c.registration_open or (c.opens_at is not null and c.opens_at>clock_timestamp()) or (c.closes_at is not null and c.closes_at<=clock_timestamp()))) then
     if actor.role<>'admin' or payload->>'override_confirmed' is distinct from 'true' then
       raise exception 'Registration is currently closed by the Super Admin.'; end if;
     insert into public.registration_audit(actor,scope,target,action,details)
       values(actor.id,'event',eid::text,'override',jsonb_build_object('operation',command,'team_id',tid,'entry_id',rid,'members',payload->'members',
       'previous_members',(select jsonb_agg(student_id) from public.entry_members where event_id=eid and team_id=tid)));
   end if;

   -- Enforce replacement-only mode for Team Managers when registration_status = 'replacement_open'
   if ev.registration_status = 'replacement_open' and actor.role <> 'admin' then
     if command = 'lineup' then
       if not exists(select 1 from public.entries where event_id=eid and team_id=tid) then
         raise exception 'Replacement window only allows replacing existing registered participants';
       end if;
     elsif command in ('entry','group_draft') and ev.kind = 'team' then
       if rid is null then
         raise exception 'Replacement window only allows replacing participants in existing registered groups';
       end if;
     elsif command = 'entry' and ev.kind = 'individual' and payload->>'from_lineup' is distinct from 'true' then
       if not exists(select 1 from public.entries where event_id=eid and team_id=tid) then
         raise exception 'Replacement window only allows replacing existing registered participants';
       end if;
     end if;
   end if;

   delete from public.draft_places where entry_id=rid;
   if found then
     update public.events set result_version=result_version+1 where id=eid;
     update public.result_state set updated_at=now(),status=case when status='PUBLISHED' then status
       when exists(select from public.draft_places where event_id=eid) then 'DRAFT' else 'NOT_ENTERED' end where event_id=eid;
     insert into public.result_history(event_id,actor,action,details) values(eid,actor.id,command,jsonb_build_object('entry',rid));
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
       perform public.meet_command_before_participation('withdraw',jsonb_build_object('id',reg.id,'override_confirmed',payload->>'override_confirmed'));
     end loop;
     foreach athlete in array members loop
       if not athlete=any(prior) then
         perform public.meet_command_before_participation('entry',jsonb_build_object('event_id',eid,'team_id',tid,'members',jsonb_build_array(athlete),'override_confirmed',payload->>'override_confirmed','from_lineup','true'));
       end if;
     end loop;
   elsif command='withdraw' then
     delete from public.entries where id=rid;
   else
     select array(select value::uuid from jsonb_array_elements_text(payload->'members')) into members;
     if ev.kind='team' then
       if ev.group_size is null then raise exception 'Configure the group size first'; end if;
       if g_label = 'B' and coalesce(ev.max_groups, 1) < 2 then
         raise exception 'This event does not allow a second group';
       end if;
       if cardinality(members)>ev.group_size or (command<>'group_draft' and cardinality(members)<>ev.group_size)
         then raise exception 'Select the required number of members'; end if;
       if rid is null then
         if exists(select from public.entries where event_id=eid and team_id=tid and group_label=g_label) then
           raise exception 'Edit the existing % for this team', case when coalesce(ev.max_groups,1)>1 then 'Group '||g_label else 'group' end;
         end if;
         if (select count(*) from public.entries where event_id=eid and team_id=tid) >= coalesce(ev.max_groups, 1) then
           raise exception 'Maximum groups reached for this team';
         end if;
       end if;
     elsif command='group_draft' or cardinality(members)<>1 then raise exception 'Select one student'; end if;
     if (select count(*) from public.students where team_id=tid and id=any(members))<>cardinality(members)
       then raise exception 'Select distinct students from the assigned team'; end if;
     if rid is not null then delete from public.entry_members where entry_id=rid; end if;

     if exists(select from public.entry_members where student_id=any(members) and event_id=eid) then
       select en.group_label into other_group
       from public.entry_members em
       join public.entries en on en.id = em.entry_id
       where em.student_id = any(members) and em.event_id = eid
       limit 1;
       if other_group is not null and coalesce(ev.max_groups, 1) > 1 then
         raise exception 'Already registered in Group %.', other_group;
       else
         raise exception 'Student already registered for this event';
       end if;
     end if;

     if ev.kind='individual' and ev.team_limit is not null and (select count(*) from public.entry_members where team_id=tid and event_id=eid)+cardinality(members)>ev.team_limit then raise exception 'Team participant limit reached'; end if;
     select student_limit into limit_count from public.meet_settings;
     if exists(select from public.entry_members where student_id=any(members) group by student_id having count(*)>=limit_count) then raise exception 'Student event limit reached'; end if;
     if rid is null then
       insert into public.entries(team_id,event_id,kind,student_id,group_label)
        values(tid,eid,ev.kind,case when ev.kind='individual' then members[1] end,case when ev.kind='team' then g_label else 'A' end)
        returning id into rid;
     else
       update public.entries set student_id=case when ev.kind='individual' then members[1] end,
        group_label=case when ev.kind='team' then g_label else 'A' end where id=rid;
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
     perform public.meet_command_before_participation('publish',item||jsonb_build_object('winners',winners));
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

-- 3. Ensure public.meet_command delegates to public.meet_command_before_participation
create or replace function public.meet_command(command text, payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 eid uuid; category_code text; cap integer; prior uuid[]; result jsonb;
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

revoke all on function public.meet_command_before_participation(text,jsonb) from public,anon,authenticated;
revoke all on function public.meet_command(text,jsonb) from public,anon;
grant execute on function public.meet_command(text,jsonb) to authenticated;

-- 4. Fix event_registration_defaults() so explicit Super Admin edits on UPDATE are never overwritten
create or replace function public.event_registration_defaults() returns trigger language plpgsql set search_path='' as $$
declare
  eff_name text := coalesce(new.catalog_name, new.name);
begin
  if tg_op = 'UPDATE' then
    return new;
  end if;
  if new.kind = 'individual' then
    if eff_name ilike '%shoot%out%' then
      new.team_limit := coalesce(new.team_limit, 5);
    else
      new.team_limit := coalesce(new.team_limit, case when new.category in ('A','B') then 2 end);
    end if;
  else
    if eff_name ilike '%shoot%out%' then
      new.group_size := coalesce(new.group_size, 5);
      new.max_groups := coalesce(new.max_groups, 2);
    else
      new.group_size := coalesce(new.group_size, case eff_name
        when '4×100m Relay' then 4
        when '4×200m Relay' then 4
        when 'Relay Swimming' then 4
        when 'Tug of War' then 8
        when 'Football' then 8
        when 'Volleyball' then 8
        when 'Badminton' then 2
        when 'Badminton (Doubles)' then 2
        else 4
      end);
      if eff_name in ('Football', 'Volleyball', 'Badminton', 'Badminton (Doubles)') then
        new.max_groups := 2;
      else
        new.max_groups := coalesce(new.max_groups, 1);
      end if;
    end if;
  end if;
  return new;
end $$;

commit;
