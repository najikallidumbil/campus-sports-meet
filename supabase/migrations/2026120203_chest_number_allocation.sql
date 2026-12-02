begin;

-- 1. Ensure chest_number column exists on public.students
alter table public.students add column if not exists chest_number text;

-- 2. Team-based starting chest number helper (300 Shareea, 600 Usool-u-dheen, 900 Luga Wal Halara)
create or replace function public.team_chest_base(tid integer)
returns integer language sql stable set search_path='' as $$
  select case
    when exists(select 1 from public.teams t where t.id = tid and (t.name ilike '%shareea%' or t.name ilike '%sharia%')) then 300
    when exists(select 1 from public.teams t where t.id = tid and (t.name ilike '%usool%' or t.name ilike '%usul%')) then 600
    when exists(select 1 from public.teams t where t.id = tid and (t.name ilike '%luga%' or t.name ilike '%lugha%' or t.name ilike '%halara%')) then 900
    else coalesce(tid, 1) * 300
  end
$$;

-- 3. Drop old index if re-running before backfill
drop index if exists public.students_chest_number_unique;

-- 4. Sequentially allocate chest numbers to all existing students per team
with numbered as (
  select
    s.id,
    (public.team_chest_base(s.team_id) + row_number() over (partition by s.team_id order by s.name, s.id) - 1)::text as next_chest
  from public.students s
)
update public.students s
set chest_number = n.next_chest
from numbered n
where s.id = n.id;

-- 5. Enforce uniqueness on non-null chest numbers
create unique index students_chest_number_unique
  on public.students(chest_number)
  where chest_number is not null;

-- 6. Automatically assign the next available sequential chest number on new student insert
create or replace function public.assign_student_chest_number()
returns trigger language plpgsql set search_path='' as $$
declare
  base_num integer;
  candidate integer;
begin
  if new.chest_number is not null and trim(new.chest_number) <> '' then
    new.chest_number := trim(new.chest_number);
    return new;
  end if;

  perform pg_advisory_xact_lock(22120201, coalesce(new.team_id, 0));
  base_num := public.team_chest_base(new.team_id);

  select greatest(
    base_num,
    coalesce(
      max(case when s.chest_number ~ '^\d+$' and s.chest_number::int >= base_num then s.chest_number::int end) + 1,
      base_num
    )
  )
  into candidate
  from public.students s
  where s.team_id = new.team_id;

  while exists(select 1 from public.students s where s.chest_number = candidate::text) loop
    candidate := candidate + 1;
  end loop;

  new.chest_number := candidate::text;
  return new;
end $$;

drop trigger if exists assign_student_chest_number_trigger on public.students;
create trigger assign_student_chest_number_trigger
  before insert on public.students
  for each row
  execute function public.assign_student_chest_number();

commit;
