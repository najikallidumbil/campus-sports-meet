begin;
alter table public.meet_settings add column registration_open boolean not null default true;
alter table public.entries add column is_draft boolean not null default false;
-- Abort atomically if earlier rules allowed multiple existing groups. Never discard a lineup.
create unique index one_team_group_per_event on public.entries(event_id,team_id) where kind='team';

create function public.event_registration_defaults() returns trigger language plpgsql set search_path='' as $$
begin
 if new.kind='individual' then
   new.team_limit:=coalesce(new.team_limit,case new.category when 'A' then 2 when 'B' then 3 end);
 else
   new.group_size:=coalesce(new.group_size,case coalesce(new.catalog_name,new.name)
     when '4×100m Relay' then 4 when '4×200m Relay' then 4 when 'Relay Swimming' then 4
     when 'Tug of War' then 8 when 'Football' then 11 when 'Volleyball' then 6
     when 'Badminton' then 2 when 'Badminton (Doubles)' then 2 end);
 end if;
 return new;
end $$;
create trigger registration_defaults before insert or update of category,team_limit,group_size,catalog_name on public.events
 for each row execute function public.event_registration_defaults();
update public.events set team_limit=team_limit where (kind='individual' and team_limit is null) or (kind='team' and group_size is null);
update public.events set catalog_name='Badminton (Doubles)',name=case when name='Badminton' then 'Badminton (Doubles)' else name end
 where coalesce(catalog_name,name)='Badminton' and kind='team';
create table public.public_photo_permissions(student_id uuid primary key references public.students(id) on delete cascade);
alter table public.public_photo_permissions enable row level security;
revoke all on public.public_photo_permissions from public,anon,authenticated;
grant select,insert,delete on public.public_photo_permissions to authenticated;
create policy admin_photo_permissions on public.public_photo_permissions for all to authenticated
 using(public.sports_admin()) with check(public.sports_admin());
create or replace function public.meet_command(command text, payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 actor public.staff; ev public.events; reg public.entries; rules public.scoring_rules;
 eid uuid := nullif(payload->>'event_id','')::uuid;
 rid uuid := nullif(payload->>'id','')::uuid;
 tid integer; members uuid[]; winners uuid[]; limit_count integer; cat text; athlete uuid; prior uuid[];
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
     if exists(select from public.awards where entry_id=rid) or exists(select from public.draft_places where entry_id=rid)
       then raise exception 'Remove the result before changing this registration'; end if;
   else
     tid:=case when actor.role='leader' then actor.team_id else (payload->>'team_id')::int end;
   end if;
   select * into ev from public.events where id=eid;
   if ev.id is null or not ev.registration_open or not (select registration_open from public.meet_settings) then raise exception 'Registration is closed or unavailable'; end if;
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
 elsif command in ('draft','publish','unpublish') then
   select * into ev from public.events where id=eid;
   if ev.id is null or ev.result_version is distinct from (payload->>'version')::int then raise exception 'Results changed. Refresh before saving'; end if;
   if command<>'unpublish' then
     select array(select nullif(value,'')::uuid from jsonb_array_elements_text(payload->'winners')) into winners;
     if cardinality(winners)<>3 or (command='publish' and winners[1] is null) then raise exception 'Select a first-place winner to publish'; end if;
     if (select count(*) from public.entries where event_id=eid and not is_draft and id=any(winners) and (ev.kind<>'team' or ev.group_size=(select count(*) from public.entry_members m where m.entry_id=entries.id)))<>(select count(x) from unnest(winners) x) then raise exception 'Choose distinct registered entries'; end if;
     delete from public.draft_places where event_id=eid;
     insert into public.draft_places select eid,i,winners[i] from generate_series(1,3) i where winners[i] is not null;
   end if;
   if command in ('publish','unpublish') then
     delete from public.awards a using public.entries e where a.entry_id=e.id and e.event_id=eid;
     if command='publish' then
       select * into rules from public.scoring_rules where category=ev.category;
       insert into public.awards(entry_id,points,place)
        select entry_id,(array[rules.first_points,rules.second_points,rules.third_points])[place],place from public.draft_places where event_id=eid;
     end if;
   end if;
   update public.events set result_version=result_version+1 where id=eid;
 else raise exception 'Unknown competition action';
 end if;
 return '{}'::jsonb;
end $$;
revoke all on function public.meet_command(text,jsonb) from public,anon;
grant execute on function public.meet_command(text,jsonb) to authenticated;

create or replace view public.meet_results with (security_barrier=true) as
 select e.event_id,e.team_id,a.entry_id,a.place,a.points,
 coalesce((select jsonb_agg(jsonb_build_object('name',s.name,'photo',case when exists(select from public.public_photo_permissions p where p.student_id=s.id) then coalesce(to_jsonb(s)->>'photo_url',to_jsonb(s)->>'profile_photo_url',to_jsonb(s)->>'image_link') end) order by s.name)
 from public.entry_members m join public.students s on s.id=m.student_id where m.entry_id=e.id),'[]'::jsonb) winners
 from public.awards a join public.entries e on e.id=a.entry_id;
commit;
