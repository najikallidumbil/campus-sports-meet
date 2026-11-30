begin;

-- 1. Events configuration for multi-group
alter table public.events add column if not exists max_groups integer not null default 1 check(max_groups in (1, 2));
grant select(max_groups) on public.events to authenticated;

-- Update Football and Volleyball defaults
update public.events
  set max_groups = 2, group_size = 10
  where (catalog_name = 'Football' or (catalog_name is null and name = 'Football')) and kind = 'team';

update public.events
  set max_groups = 2, group_size = 8
  where (catalog_name = 'Volleyball' or (catalog_name is null and name = 'Volleyball')) and kind = 'team';

create or replace function public.event_registration_defaults() returns trigger language plpgsql set search_path='' as $$
begin
 if new.kind='individual' then
   new.team_limit:=coalesce(new.team_limit,case new.category when 'A' then 2 when 'B' then 3 end);
 else
   new.group_size:=case coalesce(new.catalog_name,new.name)
     when '4×100m Relay' then 4 when '4×200m Relay' then 4 when 'Relay Swimming' then 4
     when 'Tug of War' then 8 when 'Football' then 10 when 'Volleyball' then 8
     when 'Badminton' then 2 when 'Badminton (Doubles)' then 2
     else coalesce(new.group_size, 4) end;
   if coalesce(new.catalog_name, new.name) in ('Football', 'Volleyball') then
     new.max_groups := 2;
   else
     new.max_groups := coalesce(new.max_groups, 1);
   end if;
 end if;
 return new;
end $$;

-- 2. Entries table: add group_label and update unique constraint
alter table public.entries add column if not exists group_label text not null default 'A' check(group_label in ('A','B'));

drop index if exists public.one_team_group_per_event;

create unique index if not exists one_team_group_per_event_and_label
  on public.entries(event_id, team_id, group_label) where kind='team';

-- 3. Meet results view: expose group_label
create or replace view public.meet_results with (security_barrier=true) as
 select e.event_id,e.team_id,a.entry_id,a.place,a.points,
 coalesce((select jsonb_agg(jsonb_build_object('name',s.name,'photo',case when exists(select from public.public_photo_permissions p where p.student_id=s.id) then coalesce(to_jsonb(s)->>'photo_url',to_jsonb(s)->>'profile_photo_url',to_jsonb(s)->>'image_link') end) order by s.name)
 from public.entry_members m join public.students s on s.id=m.student_id where m.entry_id=e.id),'[]'::jsonb) winners,
 e.group_label
 from public.awards a join public.entries e on e.id=a.entry_id;

revoke all on public.meet_results from public;
grant select on public.meet_results to anon,authenticated;

-- Update admin_result_events view to expose max_groups
create or replace view public.admin_result_events with (security_invoker=true,security_barrier=true) as
  select e.id,e.name,e.kind,e.category,e.team_limit,e.group_size,e.registration_open,e.catalog_name,
         sports_reporting.admin_result_version(e.id) as result_version,
         coalesce(s.status,'NOT_ENTERED') status,coalesce(s.pending_edit,false) pending_edit,
         s.updated_at,s.published_at,
         e.max_groups
  from public.events e left join public.result_state s on s.event_id=e.id where public.sports_admin();

revoke all on public.admin_result_events from public, anon, authenticated;
grant select on public.admin_result_events to authenticated;

-- 4. Update meet_command_before_participation
create or replace function public.meet_command_before_participation(command text, payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor public.staff; ev public.events; reg public.entries; rules public.scoring_rules;
 eid uuid := nullif(payload->>'event_id','')::uuid;
 rid uuid := nullif(payload->>'id','')::uuid;
 tid integer; members uuid[]; winners uuid[]; limit_count integer; cat text; athlete uuid; prior uuid[];
 control public.registration_controls; new_open boolean; start_at timestamptz; end_at timestamptz;
 item jsonb; previous_awards jsonb; official boolean; has_draft boolean;
 selected_ids uuid[]; g_label text; other_group text;
begin
 select * into actor from public.staff where id=auth.uid();
 if actor.id is null or (actor.role<>'admin' and command not in ('entry','withdraw','group_draft','lineup')) then
   raise exception 'Access denied';
 end if;
 -- Serialize changes for this single meet, including concurrent rule/registration edits.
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
   if payload ? 'registration_open' and new_open and end_at is not null and end_at<=clock_timestamp() then
     raise exception 'Extend or remove the expired closing time before reopening';
   end if;

   -- Independent updates: updating one scope MUST NEVER affect other scopes
   if control.scope='global' then
     update public.meet_settings set registration_open=new_open,opens_at=start_at,closes_at=end_at where singleton = true;
   elsif control.scope='category' then
     update public.scoring_rules set registration_open=new_open,opens_at=start_at,closes_at=end_at where category=control.target;
   else
     -- Strictly update ONLY the specific event by ID
     if not exists(select from public.events where id=control.target::uuid) then
       raise exception 'Event unavailable';
     end if;
     update public.events set registration_open=new_open,opens_at=start_at,closes_at=end_at where id=control.target::uuid;
   end if;

 elsif command='bulk_event_registration' then
   if actor.role<>'admin' then raise exception 'Access denied'; end if;
   new_open:=coalesce((payload->>'registration_open')::boolean, true);
   if payload->>'mode' = 'all' then
     update public.events set registration_open=new_open where id is not null;
     insert into public.registration_audit(actor,scope,target,action,details)
       values(actor.id,'event','all',case when new_open then 'bulk_open' else 'bulk_close' end,jsonb_build_object('mode','all','open',new_open));
   elsif payload->>'mode' = 'category' then
     cat:=payload->>'category';
     if cat not in ('A','B','C') then raise exception 'Invalid category'; end if;
     update public.events set registration_open=new_open where category=cat;
     insert into public.registration_audit(actor,scope,target,action,details)
       values(actor.id,'category',cat,case when new_open then 'bulk_open' else 'bulk_close' end,jsonb_build_object('category',cat,'open',new_open));
   elsif payload->>'mode' = 'selected' then
     select coalesce(array_agg(value::uuid), array[]::uuid[]) into selected_ids from jsonb_array_elements_text(payload->'event_ids');
     if array_length(selected_ids, 1) is null or array_length(selected_ids, 1) = 0 then
       raise exception 'No events selected';
     end if;
     update public.events set registration_open=new_open where id=any(selected_ids);
     insert into public.registration_audit(actor,scope,target,action,details)
       values(actor.id,'event','selected',case when new_open then 'bulk_open' else 'bulk_close' end,jsonb_build_object('count',array_length(selected_ids,1),'open',new_open,'event_ids',payload->'event_ids'));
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
     insert into public.events(name,category,kind,team_limit,group_size,max_groups,registration_open)
      values(trim(payload->>'name'),cat,case when cat='C' then 'team' else 'individual' end,
       nullif(payload->>'team_limit','')::int,nullif(payload->>'group_size','')::int,
       coalesce(nullif(payload->>'max_groups','')::int, case when trim(payload->>'name') in ('Football','Volleyball') then 2 else 1 end),
       coalesce((payload->>'registration_open')::boolean,true));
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

   if exists(select from public.registration_controls c where
      (scope='global' or (scope='category' and target=ev.category) or (scope='event' and target=eid::text))
      and (not c.registration_open or (c.opens_at is not null and c.opens_at>clock_timestamp()) or (c.closes_at is not null and c.closes_at<=clock_timestamp()))) then
     if actor.role<>'admin' or payload->>'override_confirmed' is distinct from 'true' then
       raise exception 'Registration is currently closed by the Super Admin.'; end if;
     insert into public.registration_audit(actor,scope,target,action,details)
       values(actor.id,'event',eid::text,'override',jsonb_build_object('operation',command,'team_id',tid,'entry_id',rid,'members',payload->'members',
       'previous_members',(select jsonb_agg(student_id) from public.entry_members where event_id=eid and team_id=tid)));
   end if;
   -- A private nomination must never change the response to a manager's edit.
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
         perform public.meet_command_before_participation('entry',jsonb_build_object('event_id',eid,'team_id',tid,'members',jsonb_build_array(athlete),'override_confirmed',payload->>'override_confirmed'));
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

-- 5. Update sports_draw.roster to format multi-group names cleanly
create or replace function sports_draw.roster(eid uuid) returns jsonb language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(row_data) order by id),'[]') from (
 select r.id,r.team_id,
 case when e.kind='team' and coalesce(e.max_groups,1)>1 and r.group_label is not null
      then t.name || ' — Group ' || r.group_label
      else t.name end as team,
 to_jsonb(t)->>'logo_url' logo,coalesce(to_jsonb(t)->>'color_hex',to_jsonb(t)->>'color') color,
 r.group_label,
 coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'photo',coalesce(to_jsonb(s)->>'photo_url',to_jsonb(s)->>'profile_photo_url',to_jsonb(s)->>'image_link')) order by s.id)
 from public.entry_members m join public.students s on s.id=m.student_id where m.entry_id=r.id),'[]') members
 from public.entries r join public.events e on e.id=r.event_id join public.teams t on t.id=r.team_id
 where e.id=eid and not r.is_draft and (r.kind='individual' or e.group_size=(select count(*) from public.entry_members m where m.entry_id=r.id))
 ) row_data
$$;

-- 6. Update sports_draw.generate to avoid same-team clashes in opening round for multi-group entries
create or replace function sports_draw.generate(roster jsonb, fmt text, third_place boolean, individual boolean) returns jsonb
language plpgsql set search_path='' as $$
declare
 ids text[]; teams jsonb; slots text[]; wheel text[]; next_slots text[]; tmp text;
 n int; width int:=2; i int; j int; k int; p int; q int; old_cost int; new_cost int;
 changed boolean; a text; b text; match_no int:=0; rnd int:=1; title text; result jsonb:='[]'; semifinals int[];
 multi_team boolean;
begin
 select array_agg(x->>'id' order by gen_random_uuid()),jsonb_object_agg(x->>'id',x->>'team_id') into ids,teams from jsonb_array_elements(roster)x;
 n:=coalesce(cardinality(ids),0);
 if n<2 then raise exception 'At least two finalized entries are required'; end if;
 if fmt='league' then width:=n+(n%2); else while width<n loop width:=width*2; end loop; end if;
 -- Spread the empty slots across distinct matches, then randomize match order.
 slots:=array_fill(null::text,array[width]); k:=1;
 for i in 1..width/2 loop
   slots[2*i-1]:=ids[k]; k:=k+1;
   if i<=n-width/2 then slots[2*i]:=ids[k]; k:=k+1; end if;
 end loop;

 select count(distinct x->>'team_id') < count(*) into multi_team from jsonb_array_elements(roster) x;

 if individual or multi_team then
 loop
   changed:=false;
   for i in 1..width loop
     p:=case when i%2=0 then i-1 else i+1 end;
     if slots[i] is null or (teams->>slots[i]) is distinct from (teams->>slots[p]) then continue; end if;
     for j in 1..width loop
       q:=case when j%2=0 then j-1 else j+1 end;
       if j in(i,p) or slots[j] is null then continue; end if;
       old_cost:=1+coalesce(((teams->>slots[j])=(teams->>slots[q]))::int,0);
       new_cost:=coalesce(((teams->>slots[j])=(teams->>slots[p]))::int,0)+coalesce(((teams->>slots[i])=(teams->>slots[q]))::int,0);
       if new_cost<old_cost then tmp:=slots[i];slots[i]:=slots[j];slots[j]:=tmp;changed:=true;exit; end if;
     end loop;
   end loop;
   exit when not changed;
 end loop;
 end if;
 select array_agg(v order by seed,pos) into slots from (
 select gen_random_uuid() seed,slots[2*g-1] left_id,slots[2*g] right_id from generate_series(1,width/2) g
 offset 0) pairs cross join lateral (values (1,left_id),(2,right_id)) s(pos,v);
 if fmt='league' then
   wheel:=slots;
   for i in 1..width/2 loop wheel[i]:=slots[2*i-1];wheel[width+1-i]:=slots[2*i]; end loop;
   for rnd in 1..width-1 loop
     for i in 1..width/2 loop
       a:=wheel[i]; b:=wheel[width+1-i];match_no:=match_no+1;
       result:=result||jsonb_build_object('n',match_no,'round','League round '||rnd,'a',coalesce(a,b),'b',case when a is not null then b end);
     end loop;
     wheel:=array[wheel[1],wheel[width]]||wheel[2:width-1];
   end loop;
 else
   while width>=2 loop
     title:=case when width=2 then 'Final' when width=4 then 'Semifinals' when rnd=1 and n<width then 'Preliminary' when width=8 then 'Quarterfinals' else 'Round of '||width end;
     next_slots:='{}';
     for i in 1..width/2 loop
       a:=slots[2*i-1]; b:=slots[2*i];match_no:=match_no+1;
       result:=result||jsonb_build_object('n',match_no,'round',title,'a',a,'b',b);
       next_slots:=array_append(next_slots,case when b is null then a else 'W:'||match_no end);
       if width=4 and b is not null then semifinals:=array_append(semifinals,match_no); end if;
     end loop;
     slots:=next_slots;width:=width/2;rnd:=rnd+1;
   end loop;
   if third_place and cardinality(semifinals)=2 then
     result:=result||jsonb_build_object('n',match_no+1,'round','Third place','a','L:'||semifinals[1],'b','L:'||semifinals[2]);
   end if;
 end if;
 return result;
end $$;

-- 7. Update public.admin_registration_page to display multi-group rows independently
create or replace function public.admin_registration_page(view_name text, team_filter integer, category_filter text, search_term text, page_number integer)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
begin
 if not public.sports_admin() then raise exception 'Super Admin required' using errcode='42501'; end if;
 return (with base_units as (
   select e.id event_id, e.name event, e.category, e.kind, e.group_size, e.team_limit, e.max_groups,
          t.id team_id, t.name base_team, g.label group_label,
          case when e.kind='team' and coalesce(e.max_groups,1)>1
               then t.name || ' — Group ' || g.label
               else t.name end as team
   from public.events e
   cross join public.teams t
   cross join lateral (
     select unnest(case when e.kind='team' and coalesce(e.max_groups,1)>1 then array['A','B'] else array['A'] end) as label
   ) g
   where (team_filter is null or t.id=team_filter) and (category_filter is null or e.category=category_filter)
 ), lineups as (
 select u.event_id, u.event, u.category, u.team_id, u.team, u.group_label,
 case when u.kind='team' then u.group_size else u.team_limit end capacity,
 not exists(select from public.registration_controls c where (c.scope='global' or c.scope='category' and c.target=u.category or c.scope='event' and c.target=u.event_id::text)
 and (not c.registration_open or c.opens_at>now() or c.closes_at<=now())) opened,
 exists(select from public.entries r where r.event_id=u.event_id and r.team_id=u.team_id and (u.kind<>'team' or r.group_label=u.group_label) and not r.is_draft) submitted,
 coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'photo',coalesce(to_jsonb(s)->>'photo_url',to_jsonb(s)->>'profile_photo_url',to_jsonb(s)->>'image_link')) order by s.name,s.id)
 from public.entry_members m join public.entries r on r.id=m.entry_id join public.students s on s.id=m.student_id
 where m.event_id=u.event_id and m.team_id=u.team_id and (u.kind<>'team' or r.group_label=u.group_label)),'[]') people
 from base_units u
 ), list as (
 select l.*,jsonb_array_length(l.people) used,p.member
 from lineups l left join lateral jsonb_array_elements(l.people) p(member) on view_name='student'
 where (view_name<>'student' or p.member is not null)
 and (coalesce(search_term,'')='' or strpos(lower(l.event||' '||l.team||' '||coalesce(p.member->>'name',
 (select string_agg(m->>'name',' ') from jsonb_array_elements(l.people)m),'')),lower(search_term))>0)
 order by case view_name when 'student' then p.member->>'name' when 'team' then l.team else l.event end,
 l.event,l.team_id,l.group_label,p.member->>'id' limit 13 offset (greatest(1,least(page_number,100000))-1)*12
 )
 select jsonb_build_object('teams',(select jsonb_agg(jsonb_build_object('id',id,'name',name) order by id) from public.teams),
 'rows',coalesce((select jsonb_agg((to_jsonb(x)-'member')||jsonb_build_object('people',case when x.member is null then x.people else jsonb_build_array(x.member) end)) from list x),'[]')));
end $$;

commit;
