begin;

-- 1. Update Badminton (Doubles) / Badminton to support 2 groups per team, 2 participants per group
update public.events
  set max_groups = 2, group_size = 2
  where coalesce(catalog_name, name) in ('Badminton', 'Badminton (Doubles)')
    and kind = 'team';

-- 2. Update Category B individual event limits:
--    - Sudoku: 3 participants per team
--    - Swimming (individual events): 3 participants per team
--    - All other Category B individual events: 2 participants per team
update public.events
  set team_limit = case
    when coalesce(catalog_name, name) = 'Sudoku' or coalesce(catalog_name, name) ilike '%Swimming%' then 3
    else 2
  end
  where category = 'B' and kind = 'individual';

-- 3. Update event_registration_defaults() trigger function for future inserts/updates
create or replace function public.event_registration_defaults() returns trigger language plpgsql set search_path='' as $$
begin
 if new.kind='individual' then
   new.team_limit:=coalesce(new.team_limit,
     case new.category
       when 'A' then 2
       when 'B' then
         case
           when coalesce(new.catalog_name, new.name) = 'Sudoku' or coalesce(new.catalog_name, new.name) ilike '%Swimming%' then 3
           else 2
         end
     end
   );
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
