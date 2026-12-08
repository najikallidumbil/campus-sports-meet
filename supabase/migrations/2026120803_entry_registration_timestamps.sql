begin;

-- 1. Add nullable created_at / updated_at columns to public.entries.
-- Existing rows intentionally remain NULL (no fabricated backfill timestamps).
alter table public.entries
  add column if not exists created_at timestamptz,
  add column if not exists updated_at timestamptz;

-- 2. Automatically set created_at / updated_at on future inserts and updates
create or replace function public.set_entry_timestamps()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := coalesce(new.created_at, now());
    new.updated_at := coalesce(new.updated_at, new.created_at);
  elsif tg_op = 'UPDATE' then
    new.created_at := old.created_at;
    new.updated_at := now();
  end if;
  return new;
end $$;

drop trigger if exists entries_set_timestamps on public.entries;
create trigger entries_set_timestamps
  before insert or update on public.entries
  for each row
  execute function public.set_entry_timestamps();

-- 3. Also touch entries.updated_at when entry_members are added/changed/removed
create or replace function public.touch_entry_updated_at()
returns trigger language plpgsql set search_path = '' as $$
declare
  target_entry_id uuid := coalesce(new.entry_id, old.entry_id);
begin
  if target_entry_id is not null then
    update public.entries
      set updated_at = now()
      where id = target_entry_id;
  end if;
  return null;
end $$;

drop trigger if exists entry_members_touch_updated_at on public.entry_members;
create trigger entry_members_touch_updated_at
  after insert or update or delete on public.entry_members
  for each row
  execute function public.touch_entry_updated_at();

commit;
