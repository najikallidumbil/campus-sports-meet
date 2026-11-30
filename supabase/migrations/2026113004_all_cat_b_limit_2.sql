begin;

-- 1. Set team_limit = 2 for all Category B individual events
update public.events
  set team_limit = 2
  where category = 'B' and kind = 'individual';

-- 2. Update event_registration_defaults() trigger function so all Category B individual events default to 2
create or replace function public.event_registration_defaults() returns trigger language plpgsql set search_path='' as $$
begin
 if new.kind='individual' then
   new.team_limit:=coalesce(new.team_limit, case when new.category in ('A','B') then 2 end);
 else
   new.group_size:=case coalesce(new.catalog_name,new.name)
     when '4×100m Relay' then 4 when '4×200m Relay' then 4 when 'Relay Swimming' then 4
     when 'Tug of War' then 8 when 'Football' then 10 when 'Volleyball' then 8
     when 'Badminton' then 2 when 'Badminton (Doubles)' then 2
     else coalesce(new.group_size, 4) end;
   if coalesce(new.catalog_name, new.name) in ('Football', 'Volleyball', 'Badminton', 'Badminton (Doubles)') then
     new.max_groups := 2;
   else
     new.max_groups := coalesce(new.max_groups, 1);
   end if;
 end if;
 return new;
end $$;

commit;
