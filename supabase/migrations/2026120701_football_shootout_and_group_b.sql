begin;

-- 1. Ensure multi-group schema, indexes, and grants are in place for Group A & Group B
alter table public.events add column if not exists max_groups integer not null default 1 check(max_groups in (1, 2));
alter table public.entries add column if not exists group_label text not null default 'A' check(group_label in ('A', 'B'));

drop index if exists public.one_team_group_per_event;
create unique index if not exists one_team_group_per_event_and_label
  on public.entries(event_id, team_id, group_label) where kind = 'team';

grant select(max_groups) on public.events to authenticated;
grant select(group_label) on public.entries to authenticated;

-- 2. Update Football limit from 10 to 8 per group (2 groups => max 16 per team)
-- Do NOT delete any existing registered participants.
update public.events
  set max_groups = 2, group_size = 8
  where (catalog_name = 'Football' or (catalog_name is null and name ilike 'Football'))
    and kind = 'team';

-- 3. Keep event_registration_defaults() trigger aligned with Football=8 (2 groups) and Shoot-out=5
create or replace function public.event_registration_defaults() returns trigger language plpgsql set search_path='' as $$
declare
  eff_name text := coalesce(new.catalog_name, new.name);
begin
  if new.kind = 'individual' then
    if eff_name ilike '%shoot%out%' then
      new.team_limit := 5;
    else
      new.team_limit := coalesce(new.team_limit, case when new.category in ('A','B') then 2 end);
    end if;
  else
    if eff_name ilike '%shoot%out%' then
      new.group_size := 5;
      new.max_groups := 1;
    else
      new.group_size := case eff_name
        when '4×100m Relay' then 4
        when '4×200m Relay' then 4
        when 'Relay Swimming' then 4
        when 'Tug of War' then 8
        when 'Football' then 8
        when 'Volleyball' then 8
        when 'Badminton' then 2
        when 'Badminton (Doubles)' then 2
        else coalesce(new.group_size, 4)
      end;
      if eff_name in ('Football', 'Volleyball', 'Badminton', 'Badminton (Doubles)') then
        new.max_groups := 2;
      else
        new.max_groups := coalesce(new.max_groups, 1);
      end if;
    end if;
  end if;
  return new;
end $$;

-- 4. Update existing Shoot-out / Shootout event (if any) to 5 participants per team,
--    and insert "Shoot-out" if it does not exist yet.
update public.events
  set
    team_limit = case when kind = 'individual' then 5 else team_limit end,
    group_size = case when kind = 'team' then 5 else group_size end,
    max_groups = case when kind = 'team' then 1 else max_groups end
  where coalesce(catalog_name, name) ilike '%shoot%out%';

insert into public.events (name, category, kind, team_limit, catalog_name)
select 'Shoot-out', 'B', 'individual', 5, 'Shoot-out'
where not exists (
  select 1 from public.events
  where name ilike '%shoot%out%' or catalog_name ilike '%shoot%out%'
);

commit;
