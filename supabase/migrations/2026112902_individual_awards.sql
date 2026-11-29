begin;
create schema sports_honours;
revoke all on schema sports_honours from public,anon,authenticated;
create table sports_honours.announcement (
 singleton boolean primary key default true check(singleton),
 official jsonb, draft jsonb, review boolean not null default false
);
insert into sports_honours.announcement default values;
create table sports_honours.history (
 id bigint generated always as identity primary key, action text not null,
 actor uuid, snapshot jsonb, at timestamptz not null default now()
);
alter table sports_honours.announcement enable row level security;
alter table sports_honours.history enable row level security;

create function sports_honours.calculate(projected boolean) returns jsonb
language sql stable set search_path='' as $$
 with pending as (
 select event_id from public.result_state where projected and (pending_edit or status='DRAFT')
 ), places as (
 select r.event_id,r.id entry_id,a.place,a.points from public.awards a join public.entries r on r.id=a.entry_id
 where not exists(select from pending p where p.event_id=r.event_id)
 union all
 select p.event_id,p.entry_id,p.place,public.place_points(c,p.place) from pending join public.draft_places p using(event_id)
 join public.events e on e.id=p.event_id join public.scoring_rules c using(category)
 ), lines as (
 select distinct on(e.id,m.student_id) e.id,e.name,e.category,e.catalog_name,m.student_id,p.place,
 case when e.category='A' and e.catalog_name is distinct from 'Marathon' then p.points else 0 end a,
 case when e.category='B' then 4-p.place else 0 end b,
 case when e.category='C' then 4-p.place else 0 end c
 from places p join public.events e on e.id=p.event_id join public.entry_members m on m.entry_id=p.entry_id
 where p.place between 1 and 3 order by e.id,m.student_id,p.place
 ), totals as (
 select student_id,sum(a) a,sum(b) b,sum(c) c,jsonb_agg(jsonb_build_object('event',name,'category',category,'place',place,'points',a+b+c) order by category,name,id) details
 from lines group by student_id
 ), ranked as (
 select t.*,rank() over(order by a desc,b+c desc) rank,s.name,tms.id team_id,tms.name team,
 to_jsonb(tms)->>'logo_url' logo,coalesce(to_jsonb(tms)->>'color_hex',to_jsonb(tms)->>'color') color,
 case when projected or exists(select from public.public_photo_permissions pp where pp.student_id=s.id)
 then coalesce(to_jsonb(s)->>'photo_url',to_jsonb(s)->>'profile_photo_url',to_jsonb(s)->>'image_link') end photo
 from totals t join public.students s on s.id=t.student_id join public.teams tms on tms.id=s.team_id
 ), leaders as (select * from ranked where a=(select max(a) from ranked) and a>0),
 needed as (
 select e.id from public.events e where (e.category='A' and e.catalog_name is distinct from 'Marathon')
 or (e.category in ('B','C') and (select count(*) from leaders)>1 and exists(
 select from public.entry_members m join leaders l using(student_id) join public.entries r on r.id=m.entry_id
 where m.event_id=e.id and not r.is_draft))
 ), sources as (
 select e.id,e.catalog_name,e.name,rs.status,rs.pending_edit,
 (select case when count(*)=1 then (jsonb_agg(to_jsonb(r)-'details')->0) end from lines l join ranked r using(student_id) where l.id=e.id and l.place=1) winner
 from public.events e left join public.result_state rs on rs.event_id=e.id where e.catalog_name in ('Marathon','100m Race')
 )
 select jsonb_build_object('rows',coalesce((select jsonb_agg(to_jsonb(r) order by rank,name,student_id) from ranked r),'[]'),
 'candidate',(select case when count(*)=1 then (jsonb_agg(to_jsonb(l))->0) end from leaders l where rank=1),
 'tied',(select count(*)>1 from leaders where rank=1),
 'unfinished',(select count(*) from needed n where not exists(select from public.result_state s where s.event_id=n.id and status='PUBLISHED')),
 'corrections',(select count(*) from needed join public.result_state s on s.event_id=needed.id where s.pending_edit),
 'sources',coalesce((select jsonb_object_agg(catalog_name,to_jsonb(s)) from sources s),'{}'))
$$;
create function public.individual_awards(internal boolean default false, management boolean default false, compact boolean default false) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare calc jsonb; state sports_honours.announcement; winner jsonb;
begin
 internal:=coalesce(internal,false); management:=coalesce(management,false);
 if (internal or management) and public.sports_admin() is not true then raise insufficient_privilege; end if;
 calc:=sports_honours.calculate(internal);
 select * into state from sports_honours.announcement;
 if not internal and calc->>'unfinished'='0' and state.official->>'student_id'=calc->'candidate'->>'student_id' then winner:=calc->'candidate'; end if;
 if not management and not internal then
   return jsonb_build_object('champion',winner,'rows',case when compact then '[]'::jsonb else calc->'rows' end,
   'sprinter',calc#>'{sources,100m Race,winner}','stamina',calc#>'{sources,Marathon,winner}');
 end if;
 return calc||jsonb_build_object('champion',winner,'draft',state.draft,'review',state.review,'published',state.official is not null,
 'sprinter',calc#>'{sources,100m Race,winner}','stamina',calc#>'{sources,Marathon,winner}');
end $$;
create function public.champion_command(action text, expected text) returns jsonb language plpgsql security definer set search_path='' as $$
declare calc jsonb; candidate jsonb;
begin
 if public.sports_admin() is not true then raise insufficient_privilege; end if;
 perform pg_advisory_xact_lock(22112701);
 calc:=sports_honours.calculate(action='draft');candidate:=calc->'candidate';
 if action in ('publish','draft') and (candidate->>'student_id' is null or candidate->>'student_id' is distinct from expected) then raise exception 'Review the current candidate and resolve any tie first'; end if;
 if action='publish' then
   if calc->>'unfinished'<>'0' or calc->>'corrections'<>'0' then raise exception 'Publish the outstanding required event results first'; end if;
   update sports_honours.announcement set official=candidate,draft=null,review=false;
 elsif action='draft' then update sports_honours.announcement set draft=candidate;
 elsif action='unpublish' then update sports_honours.announcement set official=null,review=false;
 else raise exception 'Invalid award action'; end if;
 insert into sports_honours.history(action,actor,snapshot) values(action,auth.uid(),candidate);
 return jsonb_build_object('saved',true);
end $$;
create function sports_honours.recheck() returns trigger language plpgsql security definer set search_path='' as $$
declare prior jsonb; calc jsonb;
begin
 select official into prior from sports_honours.announcement;
 if prior is not null then
 calc:=sports_honours.calculate(false);
 if calc->>'unfinished'<>'0' or prior->>'student_id' is distinct from calc->'candidate'->>'student_id' then
 update sports_honours.announcement set official=null,review=true;
 insert into sports_honours.history(action,actor,snapshot) values('review',auth.uid(),prior);
 end if; end if; return null;
end $$;
create constraint trigger individual_recheck after insert or update or delete on public.result_state deferrable initially deferred for each row execute function sports_honours.recheck();
create constraint trigger individual_catalog_recheck after insert or update or delete on public.events deferrable initially deferred for each row execute function sports_honours.recheck();
create constraint trigger individual_lineup_recheck after insert or update or delete on public.entry_members deferrable initially deferred for each row execute function sports_honours.recheck();
create constraint trigger individual_entry_recheck after update of is_draft on public.entries deferrable initially deferred for each row execute function sports_honours.recheck();
revoke all on all functions in schema sports_honours from public,anon,authenticated;
revoke all on all tables in schema sports_honours from public,anon,authenticated;
revoke all on function public.individual_awards(boolean,boolean,boolean),public.champion_command(text,text) from public,anon,authenticated;
grant execute on function public.individual_awards(boolean,boolean,boolean) to anon,authenticated;
grant execute on function public.champion_command(text,text) to authenticated;
commit;
