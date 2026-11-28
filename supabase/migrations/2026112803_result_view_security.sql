-- Apply after the sports publication and RLS migrations.
begin;
create schema if not exists sports_reporting;
revoke all on schema sports_reporting from public, anon, authenticated;

-- Keep the existing, published-only calculations and photo-consent filter.
-- The public roles may execute only the four fixed read projections. They
-- receive no access to the source views, registration rows or private rosters.
do $views$
declare
  projection text;
begin
  foreach projection in array array['meet_catalog','meet_results','student_ratings','team_standings'] loop
    if to_regclass(format('sports_reporting.%I',projection)) is null then
      execute format('alter view public.%I set schema sports_reporting',projection);
    end if;
    execute format('alter view sports_reporting.%I set (security_invoker=true)',projection);
    execute format('revoke all on sports_reporting.%I from public, anon, authenticated',projection);
    execute format(
      'create or replace function sports_reporting.read_%1$I()
       returns setof sports_reporting.%1$I language sql stable security definer set search_path = ''''
       as %2$L', projection, format('select * from sports_reporting.%I',projection));
    execute format('revoke all on function sports_reporting.read_%I() from public, anon, authenticated',projection);
    execute format('grant execute on function sports_reporting.read_%I() to anon, authenticated',projection);
    execute format('create or replace view public.%1$I with (security_invoker=true,security_barrier=true)
                    as select * from sports_reporting.read_%1$I()',projection);
    execute format('revoke all on public.%I from public, anon, authenticated',projection);
    execute format('grant select on public.%I to anon, authenticated',projection);
  end loop;
end;
$views$;

-- Staff can read ordinary event fields. Only an admin may read the editorial
-- version, including through this helper. Result state still uses its own RLS.
create or replace function sports_reporting.admin_result_version(event_id uuid)
returns integer language sql stable security definer set search_path='' as $$
  select e.result_version from public.events e where e.id=$1 and public.sports_admin()
$$;
revoke all on function sports_reporting.admin_result_version(uuid) from public, anon, authenticated;
grant execute on function sports_reporting.admin_result_version(uuid) to authenticated;
create or replace view public.admin_result_events with (security_invoker=true,security_barrier=true) as
  select e.id,e.name,e.kind,e.category,e.team_limit,e.group_size,e.registration_open,e.catalog_name,
         sports_reporting.admin_result_version(e.id) as result_version,
         coalesce(s.status,'NOT_ENTERED') as status,coalesce(s.pending_edit,false) as pending_edit,
         s.updated_at,s.published_at
  from public.events e left join public.result_state s on s.event_id=e.id
  where public.sports_admin();
revoke all on public.admin_result_events from public, anon, authenticated;
grant select on public.admin_result_events to authenticated;
commit;
