begin;

-- Ensure schema and underlying announcement tables exist
create schema if not exists sports_honours;
revoke all on schema sports_honours from public, anon, authenticated;

create table if not exists sports_honours.announcement (
  singleton boolean primary key default true check(singleton),
  official jsonb,
  draft jsonb,
  review boolean not null default false
);
insert into sports_honours.announcement default values on conflict do nothing;

create table if not exists sports_honours.history (
  id bigint generated always as identity primary key,
  action text not null,
  actor uuid,
  snapshot jsonb,
  at timestamptz not null default now()
);

alter table sports_honours.announcement enable row level security;
alter table sports_honours.history enable row level security;

alter table public.students add column if not exists chest_number text;
alter table sports_honours.announcement add column if not exists public_leaderboard boolean not null default false;
alter table sports_honours.announcement add column if not exists leaderboard_updated_at timestamptz not null default now();
alter table public.meet_settings add column if not exists show_public_individual_leaderboard boolean not null default false;

create or replace function sports_honours.calculate(projected boolean) returns jsonb
language sql stable set search_path='' as $$
 with pending as (
   select event_id from public.result_state where projected and (pending_edit or status='DRAFT')
 ), places as (
   select r.event_id, r.id as entry_id, a.place, a.points
   from public.awards a
   join public.entries r on r.id=a.entry_id
   where not exists(select from pending p where p.event_id=r.event_id)
   union all
   select p.event_id, p.entry_id, p.place, public.place_points(c, p.place)
   from pending
   join public.draft_places p using(event_id)
   join public.events e on e.id=p.event_id
   join public.scoring_rules c using(category)
 ), lines as (
   select distinct on(e.id, m.student_id)
     e.id,
     e.name,
     e.category,
     coalesce(e.catalog_name, e.name) as catalog_name,
     m.student_id,
     p.place,
     case when e.category='A' and coalesce(e.catalog_name, e.name) is distinct from 'Marathon' and e.name is distinct from 'Marathon'
       then (case p.place when 1 then 15 when 2 then 10 when 3 then 5 else 0 end)
       else 0 end as a,
     case when e.category='B'
       then (case p.place when 1 then 3 when 2 then 2 when 3 then 1 else 0 end)
       else 0 end as b,
     case when e.category='C'
       then (case p.place when 1 then 3 when 2 then 2 when 3 then 1 else 0 end)
       else 0 end as c
   from places p
   join public.events e on e.id=p.event_id
   join public.entry_members m on m.entry_id=p.entry_id
   where p.place between 1 and 3
   order by e.id, m.student_id, p.place
 ), totals as (
   select
     student_id,
     coalesce(sum(a), 0)::int as a,
     coalesce(sum(b), 0)::int as b,
     coalesce(sum(c), 0)::int as c,
     count(*) filter (where place=1)::int as firsts,
     count(*) filter (where place=2)::int as seconds,
     count(*) filter (where place=3)::int as thirds,
     jsonb_agg(
       jsonb_build_object(
         'event_id', id,
         'event', name,
         'category', category,
         'place', place,
         'points', case when category='A' then a else (b + c) end,
         'kind', case when category='A' then 'championship' else 'tie_break' end
       ) order by category, name, id
     ) as details
   from lines
   group by student_id
 ), ranked as (
   select
     coalesce(t.a, 0)::int as a,
     coalesce(t.b, 0)::int as b,
     coalesce(t.c, 0)::int as c,
     (coalesce(t.b, 0) + coalesce(t.c, 0))::int as tie_break,
     coalesce(t.firsts, 0)::int as firsts,
     coalesce(t.seconds, 0)::int as seconds,
     coalesce(t.thirds, 0)::int as thirds,
     coalesce(t.details, '[]'::jsonb) as details,
     rank() over(order by coalesce(t.a, 0) desc, (coalesce(t.b, 0) + coalesce(t.c, 0)) desc)::int as rank,
     s.id as student_id,
     s.name,
     to_jsonb(s)->>'chest_number' as chest_number,
     tms.id as team_id,
     tms.name as team,
     to_jsonb(tms)->>'logo_url' as logo,
     coalesce(to_jsonb(tms)->>'color_hex', to_jsonb(tms)->>'color') as color,
     case when projected or public.sports_admin() or exists(select from public.public_photo_permissions pp where pp.student_id=s.id)
       then coalesce(to_jsonb(s)->>'photo_url', to_jsonb(s)->>'profile_photo_url', to_jsonb(s)->>'image_link')
       else null end as photo
   from public.students s
   join public.teams tms on tms.id=s.team_id
   left join totals t on t.student_id=s.id
 ), leaders as (
   select * from ranked where a=(select max(a) from ranked) and a>0
 ), top_three_ranked as (
   select * from ranked where rank <= 3 and a > 0
 ), needed as (
   select e.id from public.events e where (e.category='A' and coalesce(e.catalog_name,e.name) is distinct from 'Marathon' and e.name is distinct from 'Marathon')
   or (e.category in ('B','C') and (select count(*) from leaders)>1 and exists(
     select from public.entry_members m join leaders l using(student_id) join public.entries r on r.id=m.entry_id
     where m.event_id=e.id and not r.is_draft))
 ), sources as (
   select e.id, coalesce(e.catalog_name, e.name) as catalog_name, e.name, rs.status, rs.pending_edit,
   (select case when count(*)=1 then (jsonb_agg(to_jsonb(r)-'details')->0) end from lines l join ranked r using(student_id) where l.id=e.id and l.place=1) as winner
   from public.events e left join public.result_state rs on rs.event_id=e.id where coalesce(e.catalog_name, e.name) in ('Marathon','100m Race') or e.name in ('Marathon','100m Race')
 ), pub_events as (
   select count(distinct e.id)::int as published_count
   from public.awards a
   join public.entries r on r.id=a.entry_id
   join public.events e on e.id=r.event_id
   where (e.category='A' and coalesce(e.catalog_name,e.name) is distinct from 'Marathon' and e.name is distinct from 'Marathon') or e.category in ('B','C')
 )
 select jsonb_build_object(
   'rows', coalesce((select jsonb_agg(to_jsonb(r) order by rank, a desc, tie_break desc, name, student_id) from ranked r), '[]'::jsonb),
   'top_three', coalesce((select jsonb_agg(to_jsonb(r) order by rank, a desc, tie_break desc, name, student_id) from top_three_ranked r), '[]'::jsonb),
   'candidate', (select case when count(*)=1 then (jsonb_agg(to_jsonb(l))->0) end from leaders l where rank=1),
   'tied', (select count(*)>1 from leaders where rank=1),
   'cutoff_tied', (select count(*)>1 from top_three_ranked where rank=3),
   'unfinished', (select count(*) from needed n where not exists(select from public.result_state s where s.event_id=n.id and status='PUBLISHED')),
   'corrections', (select count(*) from needed join public.result_state s on s.event_id=needed.id where s.pending_edit),
   'sources', coalesce((select jsonb_object_agg(catalog_name, to_jsonb(s)) from sources s), '{}'::jsonb),
   'published_contributing', (select published_count from pub_events)
 )
$$;

create or replace function public.individual_awards(internal boolean default false, management boolean default false, compact boolean default false) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
 calc jsonb;
 state sports_honours.announcement;
 winner jsonb;
 is_admin boolean;
begin
 internal:=coalesce(internal, false);
 management:=coalesce(management, false);
 is_admin:=public.sports_admin() is true;
 if (internal or management) and not is_admin then raise insufficient_privilege; end if;

 calc:=sports_honours.calculate(internal);
 select * into state from sports_honours.announcement;

 if not internal and calc->>'unfinished'='0' and state.official->>'student_id'=calc->'candidate'->>'student_id' then
   winner:=calc->'candidate';
 end if;

 if management or internal then
   return calc || jsonb_build_object(
     'champion', winner,
     'draft', state.draft,
     'review', state.review,
     'published', state.official is not null,
     'public_leaderboard', coalesce(state.public_leaderboard, false),
     'leaderboard_updated_at', state.leaderboard_updated_at,
     'sprinter', calc#>'{sources,100m Race,winner}',
     'stamina', calc#>'{sources,Marathon,winner}'
   );
 end if;

 if not coalesce(state.public_leaderboard, false) then
   return jsonb_build_object(
     'champion', winner,
     'public_leaderboard', false,
     'rows', '[]'::jsonb,
     'top_three', '[]'::jsonb,
     'sprinter', calc#>'{sources,100m Race,winner}',
     'stamina', calc#>'{sources,Marathon,winner}'
   );
 end if;

 return jsonb_build_object(
   'champion', winner,
   'public_leaderboard', true,
   'leaderboard_updated_at', state.leaderboard_updated_at,
   'rows', case when compact then '[]'::jsonb else calc->'top_three' end,
   'top_three', calc->'top_three',
   'cutoff_tied', calc->'cutoff_tied',
   'published_contributing', calc->'published_contributing',
   'sprinter', calc#>'{sources,100m Race,winner}',
   'stamina', calc#>'{sources,Marathon,winner}'
 );
end $$;

create or replace function public.champion_command(action text, expected text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 calc jsonb;
 candidate jsonb;
 is_vis boolean;
begin
 if public.sports_admin() is not true then raise insufficient_privilege; end if;
 perform pg_advisory_xact_lock(22112701);

 if action in ('visibility_on', 'visibility_off', 'visibility') then
   is_vis := (action = 'visibility_on' or expected in ('true', 'on', '1'));
   update sports_honours.announcement set
      public_leaderboard = is_vis,
      leaderboard_updated_at = now()
    where singleton = true;
   update public.meet_settings set
      show_public_individual_leaderboard = is_vis
    where singleton = true;
   insert into sports_honours.history(action, actor, snapshot)
     values(case when is_vis then 'visibility_on' else 'visibility_off' end, auth.uid(), jsonb_build_object('public_leaderboard', is_vis));
   return jsonb_build_object('saved', true, 'public_leaderboard', is_vis);
 end if;

 calc:=sports_honours.calculate(action='draft');
 candidate:=calc->'candidate';
 if action in ('publish','draft') and (candidate->>'student_id' is null or candidate->>'student_id' is distinct from expected) then
   raise exception 'Review the current candidate and resolve any tie first';
 end if;

 if action='publish' then
   if calc->>'unfinished'<>'0' or calc->>'corrections'<>'0' then
     raise exception 'Publish the outstanding required event results first';
   end if;
   update sports_honours.announcement set official=candidate, draft=null, review=false where singleton = true;
 elsif action='draft' then
   update sports_honours.announcement set draft=candidate where singleton = true;
 elsif action='unpublish' then
   update sports_honours.announcement set official=null, review=false where singleton = true;
 else
   raise exception 'Invalid award action';
 end if;

 insert into sports_honours.history(action, actor, snapshot) values(action, auth.uid(), candidate);
 return jsonb_build_object('saved', true);
end $$;

create or replace function sports_honours.recheck() returns trigger
language plpgsql security definer set search_path='' as $$
declare
 prior jsonb;
 calc jsonb;
begin
 update sports_honours.announcement set leaderboard_updated_at = now() where singleton = true;
 select official into prior from sports_honours.announcement;
 if prior is not null then
   calc:=sports_honours.calculate(false);
   if calc->>'unfinished'<>'0' or prior->>'student_id' is distinct from calc->'candidate'->>'student_id' then
     update sports_honours.announcement set official=null, review=true where singleton = true;
     insert into sports_honours.history(action, actor, snapshot) values('review', auth.uid(), prior);
   end if;
 end if;
 return null;
end $$;

drop trigger if exists individual_recheck on public.result_state;
create constraint trigger individual_recheck after insert or update or delete on public.result_state deferrable initially deferred for each row execute function sports_honours.recheck();

drop trigger if exists individual_catalog_recheck on public.events;
create constraint trigger individual_catalog_recheck after insert or update or delete on public.events deferrable initially deferred for each row execute function sports_honours.recheck();

drop trigger if exists individual_lineup_recheck on public.entry_members;
create constraint trigger individual_lineup_recheck after insert or update or delete on public.entry_members deferrable initially deferred for each row execute function sports_honours.recheck();

drop trigger if exists individual_entry_recheck on public.entries;
create constraint trigger individual_entry_recheck after update of is_draft on public.entries deferrable initially deferred for each row execute function sports_honours.recheck();

revoke all on all functions in schema sports_honours from public, anon, authenticated;
revoke all on all tables in schema sports_honours from public, anon, authenticated;

commit;
