-- New, empty sports project only. Run once, before accounts.sql.
begin;
create table public.teams (
 id integer primary key check(id between 1 and 3),
 name text not null unique check(length(trim(name)) between 1 and 80)
);
insert into public.teams values (1,'Team 1'),(2,'Team 2'),(3,'Team 3');
create table public.staff (
 id uuid primary key references auth.users on delete cascade,
 role text not null check(role in ('admin','leader')),
 team_id integer unique references public.teams,
 check((role='leader')=(team_id is not null))
);
create table public.students (
 id uuid primary key default gen_random_uuid(), team_id integer not null references public.teams,
 name text not null check(length(trim(name)) between 1 and 80), unique(id,team_id)
);
create table public.events (
 id uuid primary key default gen_random_uuid(), name text not null unique check(length(trim(name)) between 1 and 80),
 kind text not null check(kind in ('individual','team')), unique(id,kind)
);
create table public.entries (
 id uuid primary key default gen_random_uuid(), team_id integer not null references public.teams,
 event_id uuid not null, kind text not null, student_id uuid,
 foreign key(event_id,kind) references public.events(id,kind),
 foreign key(student_id,team_id) references public.students(id,team_id),
 check((kind='individual')=(student_id is not null)),
 unique nulls not distinct(event_id,team_id,student_id)
);
-- Only official, public awards are stored here. Formula to be agreed later.
create table public.awards (
 entry_id uuid primary key references public.entries(id), points numeric(10,2) not null check(points>=0)
);
alter table public.staff enable row level security;
alter table public.teams enable row level security;
alter table public.students enable row level security;
alter table public.events enable row level security;
alter table public.entries enable row level security;
alter table public.awards enable row level security;
revoke all on public.staff,public.teams,public.students,public.events,public.entries,public.awards from anon,authenticated;
grant select on public.staff,public.teams,public.students,public.events,public.entries,public.awards to authenticated;
grant update(name) on public.teams to authenticated;
grant insert,delete on public.students,public.events,public.entries to authenticated;
grant update(name) on public.students,public.events to authenticated;
grant insert,update,delete on public.awards to authenticated;
create policy own_profile on public.staff for select to authenticated using(id=auth.uid());
create function public.sports_admin() returns boolean language sql stable security invoker set search_path='' as $$
 select exists(select 1 from public.staff where id=auth.uid() and role='admin')
$$;
create function public.sports_scope(t integer) returns boolean language sql stable security invoker set search_path='' as $$
 select exists(select 1 from public.staff where id=auth.uid() and (role='admin' or team_id=t))
$$;
create policy team_names on public.teams for select to authenticated using(exists(select 1 from public.staff where id=auth.uid()));
create policy rename_team on public.teams for update to authenticated using(public.sports_admin()) with check(public.sports_admin());
create policy roster on public.students for all to authenticated using(public.sports_scope(team_id)) with check(public.sports_scope(team_id));
create policy roster_admin_insert on public.students as restrictive for insert to authenticated with check (public.sports_admin());
create policy roster_admin_delete on public.students as restrictive for delete to authenticated using (public.sports_admin());
create policy read_events on public.events for select to authenticated using(exists(select 1 from public.staff where id=auth.uid()));
create policy manage_events on public.events for all to authenticated using(public.sports_admin()) with check(public.sports_admin());
create policy registration on public.entries for all to authenticated using(public.sports_scope(team_id)) with check(public.sports_scope(team_id));
create policy official_awards on public.awards for all to authenticated using(public.sports_admin()) with check(public.sports_admin());
-- Owner-executed projections intentionally expose only these public fields.
create view public.team_standings with (security_barrier=true) as
 select t.id,t.name,coalesce(sum(a.points),0) points,count(a.entry_id) scored
 from public.teams t left join public.entries e on e.team_id=t.id left join public.awards a on a.entry_id=e.id group by t.id;
create view public.student_ratings with (security_barrier=true) as
 select s.id,s.name,t.name team,sum(a.points) points
 from public.awards a join public.entries e on e.id=a.entry_id join public.students s on s.id=e.student_id join public.teams t on t.id=s.team_id group by s.id,t.name;
revoke all on public.team_standings,public.student_ratings from public,anon,authenticated;
grant select on public.team_standings,public.student_ratings to anon,authenticated;
commit;
