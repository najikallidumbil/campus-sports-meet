-- Run this entire statement in the sports project's SQL Editor.
do $catalog$
declare
  item record;
begin
  lock table public.events in share row exclusive mode;
  for item in
    select * from (values
('A','100m Race'),
 ('A','200m Race'),
 ('A','400m Race'),
 ('A','800m Race'),
 ('A','1500m Race'),
 ('A','1000m Walking'),
 ('A','Long Jump'),
 ('A','High Jump'),
 ('A','Triple Jump'),
 ('A','Shot Put'),
 ('A','Discus Throw'),
 ('A','Javelin Throw'),
 ('A','Marathon'),
 ('B','Push Up'),
 ('B','Chess'),
 ('B','Arm Wrestling'),
 ('B','Sudoku'),
 ('B','Plank'),
 ('B','Stump Throw'),
 ('B','Swimming Freestyle'),
 ('B','Swimming Backstroke'),
 ('C','4×100m Relay'),
 ('C','4×200m Relay'),
 ('C','Relay Swimming'),
 ('C','Tug of War'),
 ('C','Football'),
 ('C','Volleyball'),
 ('C','Badminton (Doubles)')
    ) as catalog(category, name)
  loop
    if exists (select from public.events where catalog_name = item.name) then
      continue;
    end if;

    if exists (select from public.events where name = item.name and catalog_name is null
               and (kind = 'team') <> (item.category = 'C')) then
      raise exception 'Conflicting entry type for %. Review this event before importing.', item.name;
    end if;

    update public.events set category = item.category, catalog_name = item.name
      where name = item.name and catalog_name is null;
    if not found then
      insert into public.events (name, category, kind, catalog_name)
        values (item.name, item.category,
                case when item.category = 'C' then 'team' else 'individual' end, item.name);
    end if;
  end loop;
end;
$catalog$;
