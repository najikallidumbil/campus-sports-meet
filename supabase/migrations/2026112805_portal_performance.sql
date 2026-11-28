begin;
create index if not exists students_team_name_id on public.students(team_id,name,id);
create index if not exists students_name_id on public.students(name,id);
create index if not exists entries_team_event on public.entries(team_id,event_id);
create index if not exists members_team_event_student on public.entry_members(team_id,event_id,student_id);

create function public.team_overview() returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('name',t.name,'students',(select count(*) from public.students where team_id=t.id),
 'registrations',(select count(*) from public.entries where team_id=t.id),'events',(select count(*) from public.events),
 'points',s.points,'registration_open',(select registration_open and (opens_at is null or opens_at<=now())
 and (closes_at is null or closes_at>now()) from public.meet_settings))
 from public.staff a join public.teams t on t.id=a.team_id join public.team_standings s on s.id=t.id where a.id=auth.uid() and a.role='leader'
$$;

create function public.draw_directory() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor text:=public.draw_identity();
begin
 if actor is null or actor not in ('admin','DRAW_ADMIN') then raise exception 'Draw access denied' using errcode='42501'; end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('id',e.id,'name',e.name,'category',e.category,'format',c.format,
 'enabled',c.enabled,'closed',sports_draw.closed(e.id),'working',w.id is not null,'official',p.id is not null,
 'matches',(select count(*) from jsonb_array_elements(coalesce(w.matches,p.matches,'[]')) m where m->>'b' is not null),
 'count',(select count(*) from public.entries r where r.event_id=e.id and not r.is_draft and
 (r.kind='individual' or e.group_size=(select count(*) from public.entry_members m where m.entry_id=r.id)))) order by e.category,e.name),'[]')
 from public.events e join sports_draw.settings c on c.event_id=e.id
 left join sports_draw.versions w on w.event_id=e.id and w.state in ('preview','draft')
 left join sports_draw.versions p on p.event_id=e.id and p.state='published' where c.enabled or actor='admin');
end $$;
create function public.draw_event_detail(eid uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor text:=public.draw_identity();
begin
 if actor is null or actor not in ('admin','DRAW_ADMIN') then raise exception 'Draw access denied' using errcode='42501'; end if;
 return (select jsonb_build_object('id',e.id,'name',e.name,'category',e.category,'kind',e.kind,'enabled',c.enabled,'format',c.format,
 'third_place',c.third_place,'revision_open',c.revision_open,'generation',c.generation,'closed',sports_draw.closed(e.id),
 'entries',case when c.enabled then sports_draw.roster(e.id) else '[]'::jsonb end,
 'working',(select to_jsonb(v) from sports_draw.versions v where v.event_id=e.id and state in ('preview','draft')),
 'official',(select to_jsonb(v) from sports_draw.versions v where v.event_id=e.id and state='published'))
 from sports_draw.settings c join public.events e on e.id=c.event_id where e.id=eid and (c.enabled or actor='admin'));
end $$;
revoke all on function public.team_overview(),public.draw_directory(),public.draw_event_detail(uuid) from public,anon;
grant execute on function public.team_overview(),public.draw_directory(),public.draw_event_detail(uuid) to authenticated;
create function sports_draw.fixture_cards(eid uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',v.id,'event_id',e.id,'name',e.name,'category',e.category,'kind',e.kind,
 'format',v.format,'published_at',v.published_at,'outdated',v.generation<>c.generation,'matches',v.matches,'outcomes',v.outcomes,
 'roster',(select jsonb_agg((r-'members') || jsonb_build_object('members',(select coalesce(jsonb_agg(jsonb_build_object('name',m->>'name','photo',
 case when exists(select from public.public_photo_permissions p where p.student_id=(m->>'id')::uuid) then m->>'photo' end)),'[]')
 from jsonb_array_elements(r->'members')m))) from jsonb_array_elements(v.roster)r)) order by e.name),'[]')
 from sports_draw.versions v join public.events e on e.id=v.event_id join sports_draw.settings c on c.event_id=e.id where v.state='published' and (eid is null or e.id=eid)
$$;
revoke all on function sports_draw.fixture_cards(uuid) from public,anon,authenticated;
create or replace function public.published_fixtures() returns jsonb language sql stable security definer set search_path='' as $$
 select sports_draw.fixture_cards(null)
$$;
create function public.fixture_page(selected_event uuid default null) returns jsonb language sql stable security definer set search_path='' as $$
 with directory as (select e.id,e.name from public.events e join sports_draw.versions v on v.event_id=e.id where v.state='published'),
 chosen as (select id from directory order by (id=selected_event) desc nulls last,name,id limit 1)
 select jsonb_build_object('events',coalesce((select jsonb_agg(to_jsonb(d) order by name,id) from directory d),'[]'),
 'fixture',(select sports_draw.fixture_cards(id)->0 from chosen))
$$;
revoke all on function public.fixture_page(uuid) from public;
grant execute on function public.fixture_page(uuid) to anon,authenticated;
-- Paginate before returning participant photos to the admin registration list.
create function public.admin_registration_page(view_name text, team_filter integer, category_filter text, search_term text, page_number integer)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
begin
 if not public.sports_admin() then raise exception 'Super Admin required' using errcode='42501'; end if;
 return (with lineups as (
 select e.id event_id,e.name event,e.category,t.id team_id,t.name team,
 case when e.kind='team' then e.group_size else e.team_limit end capacity,
 not exists(select from public.registration_controls c where (c.scope='global' or c.scope='category' and c.target=e.category or c.scope='event' and c.target=e.id::text)
 and (not c.registration_open or c.opens_at>now() or c.closes_at<=now())) opened,
 exists(select from public.entries r where r.event_id=e.id and r.team_id=t.id and not r.is_draft) submitted,
 coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'photo',coalesce(to_jsonb(s)->>'photo_url',to_jsonb(s)->>'profile_photo_url',to_jsonb(s)->>'image_link')) order by s.name,s.id)
 from public.entry_members m join public.students s on s.id=m.student_id where m.event_id=e.id and m.team_id=t.id),'[]') people
 from public.events e cross join public.teams t
 where (team_filter is null or t.id=team_filter) and (category_filter is null or e.category=category_filter)
 ), list as (
 select l.*,jsonb_array_length(l.people) used,p.member
 from lineups l left join lateral jsonb_array_elements(l.people) p(member) on view_name='student'
 where (view_name<>'student' or p.member is not null)
 and (coalesce(search_term,'')='' or strpos(lower(l.event||' '||l.team||' '||coalesce(p.member->>'name',
 (select string_agg(m->>'name',' ') from jsonb_array_elements(l.people)m),'')),lower(search_term))>0)
 order by case view_name when 'student' then p.member->>'name' when 'team' then l.team else l.event end,
 l.event,l.team_id,p.member->>'id' limit 13 offset (greatest(1,least(page_number,100000))-1)*12
 )
 select jsonb_build_object('teams',(select jsonb_agg(jsonb_build_object('id',id,'name',name) order by id) from public.teams),
 'rows',coalesce((select jsonb_agg((to_jsonb(x)-'member')||jsonb_build_object('people',case when x.member is null then x.people else jsonb_build_array(x.member) end)) from list x),'[]')));
end $$;
revoke all on function public.admin_registration_page(text,integer,text,text,integer) from public,anon;
grant execute on function public.admin_registration_page(text,integer,text,text,integer) to authenticated;
commit;
