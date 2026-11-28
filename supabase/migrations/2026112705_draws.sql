begin;
create schema sports_draw;
revoke all on schema sports_draw from public,anon,authenticated;
create table sports_draw.operators (
 user_id uuid primary key references auth.users(id) on delete cascade,
 rotated_at timestamptz
);
-- A true password change in Auth unlocks only sessions issued after the change.
create function sports_draw.password_changed() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.encrypted_password is distinct from old.encrypted_password then
   update sports_draw.operators set rotated_at=clock_timestamp() where user_id=new.id;
 end if;
 return new;
end $$;
create trigger draw_password_updated after update on auth.users for each row execute function sports_draw.password_changed();
create function public.draw_identity() returns text language sql stable security definer set search_path='' as $$
 select case when public.sports_admin() then 'admin' else (
 select case when rotated_at is not null and
 coalesce((nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'iat')::bigint,0)>=ceil(extract(epoch from rotated_at))
 then 'DRAW_ADMIN' when rotated_at is not null then 'RELOGIN' else 'ROTATE' end from sports_draw.operators where user_id=auth.uid()) end
$$;

create table sports_draw.settings (
 event_id uuid primary key references public.events on delete cascade,
 enabled boolean not null default false, format text not null default 'knockout' check(format in ('knockout','league')),
 third_place boolean not null default false, revision_open boolean not null default false,
 generation bigint not null default 0
);
create function sports_draw.default_enabled(n text) returns boolean language sql immutable as $$
 select n in ('Chess','Arm Wrestling','Football','Volleyball','Tug of War','Badminton','Badminton (Doubles)')
$$;
insert into sports_draw.settings(event_id,enabled) select id,sports_draw.default_enabled(coalesce(catalog_name,name)) from public.events;
create function sports_draw.event_added() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into sports_draw.settings(event_id,enabled) values(new.id,sports_draw.default_enabled(coalesce(new.catalog_name,new.name)));
 return new;
end $$;
create trigger draw_new_event after insert on public.events for each row execute function sports_draw.event_added();
create function sports_draw.roster_changed() returns trigger language plpgsql security definer set search_path='' as $$
begin
 update sports_draw.settings set generation=generation+1 where event_id=coalesce(new.event_id,old.event_id);
 return null;
end $$;
create trigger draw_entry_change after insert or update or delete on public.entries for each row execute function sports_draw.roster_changed();
create trigger draw_member_change after insert or update or delete on public.entry_members for each row execute function sports_draw.roster_changed();
create table sports_draw.versions (
 id uuid primary key default gen_random_uuid(),event_id uuid not null references public.events,
 state text not null check(state in ('preview','draft','published','archived')), generation bigint not null,
 format text not null, third_place boolean not null, roster jsonb not null, matches jsonb not null,
 outcomes jsonb not null default '{}',created_at timestamptz not null default now(), published_at timestamptz
);
create unique index draw_one_working on sports_draw.versions(event_id) where state in ('preview','draft');
create unique index draw_one_official on sports_draw.versions(event_id) where state='published';
create table sports_draw.history (
 id bigint generated always as identity primary key, event_id uuid not null, version_id uuid,
 actor uuid not null, action text not null, details jsonb not null, at timestamptz not null default now()
);

create function sports_draw.closed(eid uuid) returns boolean language sql volatile set search_path='' as $$
 select exists(select from public.events e join public.registration_controls c on
 (c.scope='global' or c.scope='category' and c.target=e.category or c.scope='event' and c.target=e.id::text)
 where e.id=eid and (not c.registration_open or c.closes_at<=clock_timestamp()))
$$;
create function sports_draw.roster(eid uuid) returns jsonb language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(row_data) order by id),'[]') from (
 select r.id,r.team_id,t.name team,to_jsonb(t)->>'logo_url' logo,coalesce(to_jsonb(t)->>'color_hex',to_jsonb(t)->>'color') color,
 coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'photo',coalesce(to_jsonb(s)->>'photo_url',to_jsonb(s)->>'profile_photo_url',to_jsonb(s)->>'image_link')) order by s.id)
 from public.entry_members m join public.students s on s.id=m.student_id where m.entry_id=r.id),'[]') members
 from public.entries r join public.events e on e.id=r.event_id join public.teams t on t.id=r.team_id
 where e.id=eid and not r.is_draft and (r.kind='individual' or e.group_size=(select count(*) from public.entry_members m where m.entry_id=r.id))
 ) row_data
$$;
-- Shuffle by independent cryptographic UUID keys. Random entry order breaks all ties.
-- Start with random byes; exchange entrants only when it reduces opening-round
-- same-team clashes. Empty slots never move or pair with another empty slot.
create function sports_draw.generate(roster jsonb, fmt text, third_place boolean, individual boolean) returns jsonb
language plpgsql set search_path='' as $$
declare
 ids text[]; teams jsonb; slots text[]; wheel text[]; next_slots text[]; tmp text;
 n int; width int:=2; i int; j int; k int; p int; q int; old_cost int; new_cost int;
 changed boolean; a text; b text; match_no int:=0; rnd int:=1; title text; result jsonb:='[]'; semifinals int[];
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
 if individual then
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

create function sports_draw.resolve_slot(slot text,outcomes jsonb) returns text language sql immutable as $$
 select case when slot like 'W:%' then outcomes->split_part(slot,':',2)->>'winner'
 when slot like 'L:%' then outcomes->split_part(slot,':',2)->>'loser' else slot end
$$;
create function public.draw_command(action text,eid uuid,payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare role_name text:=public.draw_identity(); cfg sports_draw.settings; working sports_draw.versions; official sports_draw.versions;
 source jsonb; matches jsonb; m jsonb; a text;b text;winner text; vid uuid; group_event boolean;
begin
 if role_name is null or role_name not in ('admin','DRAW_ADMIN') then raise exception 'Draw access denied'; end if;
 if action in ('configure','revision','advance') and role_name<>'admin' then raise exception 'Super Admin approval required'; end if;
 perform pg_advisory_xact_lock(22112701);
 select * into cfg from sports_draw.settings where event_id=eid;
 if not found then raise exception 'Unknown event'; end if;
 select * into working from sports_draw.versions where event_id=eid and state in ('preview','draft');
 select * into official from sports_draw.versions where event_id=eid and state='published';
 if action='configure' then
   update sports_draw.settings set enabled=(payload->>'enabled')::boolean,format=payload->>'format',third_place=(payload->>'third_place')::boolean,
   generation=generation+case when (format,third_place) is distinct from (payload->>'format',(payload->>'third_place')::boolean) then 1 else 0 end where event_id=eid;
 elsif action='revision' then
   if official.id is null or official.id is distinct from (payload->>'version')::uuid then raise exception 'Refresh the published draw'; end if;
   update sports_draw.settings set revision_open=true where event_id=eid;
 elsif action='generate' then
   if not cfg.enabled or not sports_draw.closed(eid) then raise exception 'Enable the draw and close registration first'; end if;
   if official.id is not null and not cfg.revision_open then raise exception 'Published fixtures are locked'; end if;
   if working.id is distinct from nullif(payload->>'version','')::uuid then raise exception 'Draw changed. Refresh first'; end if;
   source:=sports_draw.roster(eid);
   select kind='team' into group_event from public.events where id=eid;
   matches:=sports_draw.generate(source,cfg.format,cfg.third_place,not group_event);
   update sports_draw.versions set state='archived' where id=working.id;
   insert into sports_draw.versions(event_id,state,generation,format,third_place,roster,matches)
   values(eid,'preview',cfg.generation,cfg.format,cfg.third_place,source,matches) returning id into vid;
 elsif action in ('save','publish') then
   if working.id is null or working.id is distinct from (payload->>'version')::uuid then raise exception 'Draw changed. Refresh first'; end if;
   if not cfg.enabled or not sports_draw.closed(eid) or working.generation<>cfg.generation then raise exception 'Review registrations and regenerate the draw'; end if;
   vid:=working.id;
   if action='save' then update sports_draw.versions set state='draft' where id=vid;
   else
     if official.id is not null and (role_name<>'admin' or not cfg.revision_open) then raise exception 'Super Admin must approve this replacement'; end if;
     update sports_draw.versions set state='archived' where id=official.id;
     update sports_draw.versions set state='published',published_at=now() where id=vid;
     update sports_draw.settings set revision_open=false where event_id=eid;
   end if;
 elsif action='advance' then
   vid:=official.id;
   if vid is null or vid is distinct from (payload->>'version')::uuid or official.generation<>cfg.generation then raise exception 'Review the current published version first'; end if;
   select x into m from jsonb_array_elements(official.matches)x where x->>'n'=payload->>'match';
   a:=sports_draw.resolve_slot(m->>'a',official.outcomes); b:=sports_draw.resolve_slot(m->>'b',official.outcomes);
   winner:=payload->>'winner';
   if a is null or b is null or winner is null or winner not in(a,b) or official.outcomes ? (m->>'n') then raise exception 'Choose a participant in an unresolved playable match'; end if;
   update sports_draw.versions set outcomes=outcomes||jsonb_build_object(m->>'n',jsonb_build_object('winner',winner,'loser',case when winner=a then b else a end)) where id=vid;
 else raise exception 'Unknown fixture action'; end if;
 insert into sports_draw.history(event_id,version_id,actor,action,details) values(eid,coalesce(vid,official.id),auth.uid(),action,payload);
 return '{}'::jsonb;
end $$;

create function sports_draw.group_size_changed() returns trigger language plpgsql security definer set search_path='' as $$
begin
 update sports_draw.settings set generation=generation+1 where event_id=new.id;
 return null;
end $$;
create trigger draw_group_size after update of group_size,kind on public.events for each row
 when ((new.group_size,new.kind) is distinct from (old.group_size,old.kind)) execute function sports_draw.group_size_changed();

create function public.draw_workspace() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare role_name text:=public.draw_identity();
begin
 if role_name is null or role_name not in ('admin','DRAW_ADMIN') then raise exception 'Draw access denied'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'name',e.name,'category',e.category,'kind',e.kind,
 'enabled',c.enabled,'format',c.format,'third_place',c.third_place,'revision_open',c.revision_open,'generation',c.generation,
 'closed',sports_draw.closed(e.id),'entries',case when c.enabled then sports_draw.roster(e.id) else '[]'::jsonb end,
 'working',(select to_jsonb(v) from sports_draw.versions v where v.event_id=e.id and state in ('preview','draft')),
 'official',(select to_jsonb(v) from sports_draw.versions v where v.event_id=e.id and state='published')) order by e.category,e.name)
 from sports_draw.settings c join public.events e on e.id=c.event_id where c.enabled or role_name='admin'),'[]');
end $$;

create function public.published_fixtures() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',v.id,'event_id',e.id,'name',e.name,'category',e.category,'kind',e.kind,
 'format',v.format,'published_at',v.published_at,'outdated',v.generation<>c.generation,'matches',v.matches,'outcomes',v.outcomes,
 'roster',(select jsonb_agg((r-'members') || jsonb_build_object('members',(select coalesce(jsonb_agg(jsonb_build_object('name',m->>'name','photo',
 case when exists(select from public.public_photo_permissions p where p.student_id=(m->>'id')::uuid) then m->>'photo' end)),'[]')
 from jsonb_array_elements(r->'members')m))) from jsonb_array_elements(v.roster)r)) order by e.name),'[]')
 from sports_draw.versions v join public.events e on e.id=v.event_id join sports_draw.settings c on c.event_id=e.id where v.state='published'
$$;
alter table sports_draw.operators enable row level security;
alter table sports_draw.settings enable row level security;
alter table sports_draw.versions enable row level security;
alter table sports_draw.history enable row level security;
revoke all on all tables in schema sports_draw from public,anon,authenticated;
revoke all on all functions in schema sports_draw from public,anon,authenticated;
revoke all on function public.draw_identity(), public.draw_workspace(),public.draw_command(text,uuid,jsonb),public.published_fixtures() from public,anon,authenticated;
grant execute on function public.draw_identity(),public.draw_workspace(),public.draw_command(text,uuid,jsonb) to authenticated;
grant execute on function public.published_fixtures() to anon,authenticated;
commit;
