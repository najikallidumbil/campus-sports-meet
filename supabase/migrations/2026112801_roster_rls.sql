-- For the existing sports project. Preserve current grants and role policies.
begin;
alter table public.students add column if not exists photo_url text;
do $rls$
declare
  target record;
begin
  for target in
    select n.nspname, c.relname
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('public', 'sports_draw') and c.relkind in ('r', 'p')
      and not c.relrowsecurity
      and not exists (select from pg_depend d where d.classid = 'pg_class'::regclass
                      and d.objid = c.oid and d.deptype = 'e')
    order by n.nspname, c.relname
  loop
    execute format('alter table %I.%I enable row level security', target.nspname, target.relname);
  end loop;
end;
$rls$;
commit;
