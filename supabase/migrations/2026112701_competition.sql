-- Apply once to the existing sports schema. No account or roster provisioning.
begin;
create table public.scoring_rules (
 category text primary key check(category in ('A','B','C')),
 first_points integer not null check(first_points>=0),
 second_points integer not null check(second_points>=0),
 third_points integer not null check(third_points>=0)
);
insert into public.scoring_rules values ('A',15,10,5),('B',12,8,4),('C',30,20,10);
create table public.meet_settings (
 singleton boolean primary key default true check(singleton),
 student_limit integer check(student_limit>0)
);
insert into public.meet_settings default values;
alter table public.events add column category text references public.scoring_rules,
 add column team_limit integer check(team_limit>0), add column group_size integer check(group_size>0),
 add column registration_open boolean not null default true,
 add column catalog_name text unique,
 add column result_version integer not null default 0;
update public.events set category=case when kind='team' then 'C' else 'A' end;
alter table public.events alter column category set not null,
 add check ((category='C')=(kind='team')), add check(kind='team' or group_size is null);
alter table public.entries drop constraint entries_event_id_team_id_student_id_key;
create unique index individual_registration on public.entries(event_id,student_id) where student_id is not null;
alter table public.entries add unique(id,event_id,team_id);
create table public.entry_members (
 entry_id uuid not null,event_id uuid not null,team_id integer not null,student_id uuid not null,
 primary key(event_id,student_id),foreign key(entry_id,event_id,team_id) references public.entries(id,event_id,team_id) on delete cascade,
 foreign key(student_id,team_id) references public.students(id,team_id)
);
insert into public.entry_members select id,event_id,team_id,student_id from public.entries where student_id is not null;
create index entry_members_by_student on public.entry_members(student_id);
create index entry_members_by_entry on public.entry_members(entry_id);
create table public.draft_places (
 event_id uuid not null references public.events, place integer not null check(place between 1 and 3),
 entry_id uuid not null unique references public.entries, primary key(event_id,place)
);
alter table public.awards add column place integer check(place between 1 and 3);
alter table public.entry_members enable row level security;
alter table public.draft_places enable row level security;
alter table public.meet_settings enable row level security;
alter table public.scoring_rules enable row level security;
create policy scoped_members on public.entry_members for select using(public.sports_scope(team_id));
create policy admin_drafts on public.draft_places for select using(public.sports_admin());
create policy staff_rules on public.scoring_rules for select using(exists(select from public.staff where id=auth.uid()));
create policy staff_settings on public.meet_settings for select using(exists(select from public.staff where id=auth.uid()));
revoke all on public.entry_members,public.draft_places,public.meet_settings,public.scoring_rules from public,anon,authenticated;
grant select on public.entry_members,public.draft_places,public.meet_settings,public.scoring_rules to authenticated;
-- All competition writes must pass the transactional checks below.
revoke insert,update,delete on public.entries,public.events,public.awards from authenticated;
revoke update(name) on public.events from authenticated;

create function public.meet_command(command text, payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 actor public.staff; ev public.events; reg public.entries; rules public.scoring_rules;
 eid uuid := nullif(payload->>'event_id','')::uuid;
 rid uuid := nullif(payload->>'id','')::uuid;
 tid integer; members uuid[]; winners uuid[]; limit_count integer; cat text;
begin
 select * into actor from public.staff where id=auth.uid();
 if actor.id is null or (actor.role<>'admin' and command not in ('entry','withdraw')) then raise exception 'Access denied'; end if;
 -- Serialize changes for this single meet, including concurrent rule/registration edits.
 perform pg_advisory_xact_lock(22112701);
 if command='settings' then
   update public.meet_settings set student_limit=nullif(payload->>'student_limit','')::integer;
 elsif command='rules' then
   update public.scoring_rules set first_points=(payload->>'first_points')::int, second_points=(payload->>'second_points')::int,
    third_points=(payload->>'third_points')::int where category=payload->>'category';
   if not found then raise exception 'Unknown category'; end if;
   update public.events set result_version=result_version+1 where category=payload->>'category';
 elsif command='event' then
   cat:=coalesce(payload->>'category',case when payload->>'kind'='team' then 'C' else 'A' end);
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
 elsif command in ('entry','withdraw') then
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
   if ev.id is null or not ev.registration_open then raise exception 'Registration is closed or unavailable'; end if;
   if command='withdraw' then
     delete from public.entries where id=rid;
   else
     select array(select value::uuid from jsonb_array_elements_text(payload->'members')) into members;
     if cardinality(members)=0 or (ev.kind='individual' and cardinality(members)<>1)
       or (ev.group_size is not null and cardinality(members)<>ev.group_size) then raise exception 'Select the required number of members'; end if;
     if (select count(*) from public.students where team_id=tid and id=any(members))<>cardinality(members)
       then raise exception 'Select distinct students from the assigned team'; end if;
     if rid is not null then delete from public.entry_members where entry_id=rid; end if;
     if exists(select from public.entry_members where student_id=any(members) and event_id=eid) then raise exception 'Student already registered for this event'; end if;
     if ev.team_limit is not null and (select count(*) from public.entry_members where team_id=tid and event_id=eid)+cardinality(members)>ev.team_limit then raise exception 'Team participant limit reached'; end if;
     select student_limit into limit_count from public.meet_settings;
     if exists(select from public.entry_members where student_id=any(members) group by student_id having count(*)>=limit_count) then raise exception 'Student event limit reached'; end if;
     if rid is null then
       insert into public.entries(team_id,event_id,kind,student_id) values(tid,eid,ev.kind,case when ev.kind='individual' then members[1] end) returning id into rid;
     else
       update public.entries set student_id=case when ev.kind='individual' then members[1] end where id=rid;
     end if;
     insert into public.entry_members select rid,eid,tid,unnest(members);
   end if;
 elsif command in ('draft','publish','unpublish') then
   select * into ev from public.events where id=eid;
   if ev.id is null or ev.result_version is distinct from (payload->>'version')::int then raise exception 'Results changed. Refresh before saving'; end if;
   if command<>'unpublish' then
     select array(select nullif(value,'')::uuid from jsonb_array_elements_text(payload->'winners')) into winners;
     if cardinality(winners)<>3 or (command='publish' and winners[1] is null) then raise exception 'Select a first-place winner to publish'; end if;
     if (select count(*) from public.entries where event_id=eid and id=any(winners))<>(select count(x) from unnest(winners) x) then raise exception 'Choose distinct registered entries'; end if;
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

create view public.meet_catalog with (security_barrier=true) as
 select ev.id,ev.name,ev.category,exists(select from public.entries e join public.awards a on a.entry_id=e.id where e.event_id=ev.id) completed from public.events ev;
create view public.meet_results with (security_barrier=true) as
 select e.event_id,e.team_id,a.entry_id,a.place,a.points,
 coalesce((select jsonb_agg(jsonb_build_object('name',s.name,'photo',coalesce(to_jsonb(s)->>'photo_url',to_jsonb(s)->>'profile_photo_url',to_jsonb(s)->>'image_link')) order by s.name)
 from public.entry_members m join public.students s on s.id=m.student_id where m.entry_id=e.id),'[]'::jsonb) winners
 from public.awards a join public.entries e on e.id=a.entry_id;
create or replace view public.team_standings with (security_barrier=true) as
 select t.id,t.name,coalesce(sum(a.points),0) points,count(a.entry_id) scored,
 coalesce(sum(a.points) filter(where ev.category='A'),0) a_points,coalesce(sum(a.points) filter(where ev.category='B'),0) b_points,
 coalesce(sum(a.points) filter(where ev.category='C'),0) c_points,count(*) filter(where place=1) firsts,
 count(*) filter(where place=2) seconds,count(*) filter(where place=3) thirds,
 rank() over(order by coalesce(sum(a.points),0) desc) overall_rank,to_jsonb(t)->>'logo_url' logo_url
 from public.teams t left join public.entries e on e.team_id=t.id left join public.awards a on a.entry_id=e.id
 left join public.events ev on ev.id=e.event_id group by t.id;
revoke all on public.meet_catalog,public.meet_results from public,anon,authenticated;
grant select on public.meet_catalog,public.meet_results to anon,authenticated;
commit;
