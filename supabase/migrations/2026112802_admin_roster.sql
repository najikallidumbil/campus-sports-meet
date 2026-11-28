begin;
alter table public.students enable row level security;
drop policy if exists roster_admin_insert on public.students;
drop policy if exists roster_admin_delete on public.students;
create policy roster_admin_insert on public.students as restrictive for insert to authenticated with check (public.sports_admin());
create policy roster_admin_delete on public.students as restrictive for delete to authenticated using (public.sports_admin());
commit;
