begin;

-- 1. Update sync_schedule_event_links() for the new official schedule import keys
create or replace function public.sync_schedule_event_links()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  item record;
begin
  for item in
    select se.id, se.import_key, se.title from public.schedule_entries se
  loop
    if item.import_key = 'schedule_20261201_chess' then
      insert into public.schedule_entry_events (schedule_entry_id, event_id)
      select item.id, id from public.events where name = 'Chess' or catalog_name = 'Chess'
      on conflict do nothing;
    elsif item.import_key = 'schedule_20261201_plank' then
      insert into public.schedule_entry_events (schedule_entry_id, event_id)
      select item.id, id from public.events where name = 'Plank' or catalog_name = 'Plank'
      on conflict do nothing;
    elsif item.import_key = 'schedule_20261202_sudoku' then
      insert into public.schedule_entry_events (schedule_entry_id, event_id)
      select item.id, id from public.events where name = 'Sudoku' or catalog_name = 'Sudoku'
      on conflict do nothing;
    elsif item.import_key = 'schedule_20261202_armwrestling' then
      insert into public.schedule_entry_events (schedule_entry_id, event_id)
      select item.id, id from public.events where name = 'Arm Wrestling' or catalog_name = 'Arm Wrestling'
      on conflict do nothing;
    elsif item.import_key = 'schedule_20261207_long_jump' then
      insert into public.schedule_entry_events (schedule_entry_id, event_id)
      select item.id, id from public.events where name = 'Long Jump' or catalog_name = 'Long Jump'
      on conflict do nothing;
    elsif item.import_key = 'schedule_20261207_high_jump' then
      insert into public.schedule_entry_events (schedule_entry_id, event_id)
      select item.id, id from public.events where name = 'High Jump' or catalog_name = 'High Jump'
      on conflict do nothing;
    elsif item.import_key = 'schedule_20261207_pushup' then
      insert into public.schedule_entry_events (schedule_entry_id, event_id)
      select item.id, id from public.events where name in ('Push Up', 'Push-up', 'Pushup') or catalog_name in ('Push Up', 'Push-up', 'Pushup')
      on conflict do nothing;
    elsif item.import_key = 'schedule_20261208_volleyball' then
      insert into public.schedule_entry_events (schedule_entry_id, event_id)
      select item.id, id from public.events where name = 'Volleyball' or catalog_name = 'Volleyball'
      on conflict do nothing;
    elsif item.import_key = 'schedule_20261209_marathon' then
      insert into public.schedule_entry_events (schedule_entry_id, event_id)
      select item.id, id from public.events where name = 'Marathon' or catalog_name = 'Marathon'
      on conflict do nothing;
    elsif item.import_key in ('schedule_20261209_cricket_stump_throw', 'schedule_20261211_cricket_stump_throw') then
      insert into public.schedule_entry_events (schedule_entry_id, event_id)
      select item.id, id from public.events where name = 'Stump Throw' or catalog_name = 'Stump Throw'
      on conflict do nothing;
    elsif item.import_key in ('schedule_20261209_swimming', 'schedule_20261211_swimming') then
      insert into public.schedule_entry_events (schedule_entry_id, event_id)
      select item.id, id from public.events where name in ('Swimming Freestyle', 'Swimming Backstroke', 'Relay Swimming')
        or catalog_name in ('Swimming Freestyle', 'Swimming Backstroke', 'Relay Swimming')
      on conflict do nothing;
    elsif item.import_key in ('schedule_20261209_triple_jump', 'schedule_20261210_triple_jump') then
      insert into public.schedule_entry_events (schedule_entry_id, event_id)
      select item.id, id from public.events where name = 'Triple Jump' or catalog_name = 'Triple Jump'
      on conflict do nothing;
    elsif item.import_key = 'schedule_20261210_shoot_out_football' then
      insert into public.schedule_entry_events (schedule_entry_id, event_id)
      select item.id, id from public.events
      where name = 'Football' or catalog_name = 'Football'
         or name ilike '%shoot%out%' or catalog_name ilike '%shoot%out%'
      on conflict do nothing;
    elsif item.import_key = 'schedule_20261211_badminton' then
      insert into public.schedule_entry_events (schedule_entry_id, event_id)
      select item.id, id from public.events where name in ('Badminton', 'Badminton (Doubles)') or catalog_name in ('Badminton', 'Badminton (Doubles)')
      on conflict do nothing;
    end if;
  end loop;
end;
$$;

-- 2. Replace old official schedule entries with the new schedule
do $replace_schedule$
declare
  item record;
  v_entry_id uuid;
  v_ev_id uuid;
begin
  delete from public.schedule_entries where import_key is not null;

  for item in
    select * from (values
      ('schedule_20261130_first_phase_ends', 'Registration First phase ends', 'deadline', '2026-11-30'::date, '23:30:00'::time, null::timestamptz, '2026-11-30 23:30:00+05:30'::timestamptz, false, null::text, 'Phase 1 registration deadline: 11:30 PM IST.', array[]::text[]),
      ('schedule_20261201_replacement_without_fine', 'Registration Replacement without fine ends', 'deadline', '2026-12-01'::date, '13:00:00'::time, null::timestamptz, '2026-12-01 13:00:00+05:30'::timestamptz, false, null::text, 'Phase 1 replacement without fine deadline: 1:00 PM IST.', array[]::text[]),
      ('schedule_20261201_chess', 'Chess', 'sports_competition', '2026-12-01'::date, '14:00:00'::time, '2026-12-01 14:00:00+05:30'::timestamptz, null::timestamptz, false, null::text, 'WCSU SPORTS COMMITTEE • All participants are requested to report on time.', array['Chess']),
      ('schedule_20261201_plank', 'Plank', 'sports_competition', '2026-12-01'::date, '21:00:00'::time, '2026-12-01 21:00:00+05:30'::timestamptz, null::timestamptz, false, null::text, 'WCSU SPORTS COMMITTEE • All participants are requested to report on time.', array['Plank']),
      ('schedule_20261202_sudoku', 'Sudoku', 'sports_competition', '2026-12-02'::date, '14:00:00'::time, '2026-12-02 14:00:00+05:30'::timestamptz, null::timestamptz, false, null::text, 'WCSU SPORTS COMMITTEE • All participants are requested to report on time.', array['Sudoku']),
      ('schedule_20261202_armwrestling', 'Armwrestling', 'sports_competition', '2026-12-02'::date, '21:00:00'::time, '2026-12-02 21:00:00+05:30'::timestamptz, null::timestamptz, false, null::text, 'WCSU SPORTS COMMITTEE • All participants are requested to report on time.', array['Arm Wrestling']),
      ('schedule_20261204_second_phase_ends', 'Registration Second phase (Starts 12 PM, Ends 10 PM)', 'deadline', '2026-12-04'::date, '22:00:00'::time, null::timestamptz, '2026-12-04 22:00:00+05:30'::timestamptz, false, null::text, 'Second phase registration opens at 12:00 PM and ends on 04-12-2026 at 10:00 PM IST.', array[]::text[]),
      ('schedule_20261205_second_phase_replacement', 'Registration Replacement without fine ends (Second phase)', 'deadline', '2026-12-05'::date, '22:00:00'::time, null::timestamptz, '2026-12-05 22:00:00+05:30'::timestamptz, false, null::text, 'Second phase replacement without fine ends on 05-12-2026 at 10:00 PM IST.', array[]::text[]),
      ('schedule_20261207_jersey_revealing', 'Jersey Revealing', 'general_programme', '2026-12-07'::date, null::time, null::timestamptz, null::timestamptz, false, null::text, 'WCSU SPORTS COMMITTEE • Timing to be announced.', array[]::text[]),
      ('schedule_20261207_long_jump', 'Long Jump', 'sports_competition', '2026-12-07'::date, '16:30:00'::time, '2026-12-07 16:30:00+05:30'::timestamptz, null::timestamptz, false, null::text, 'WCSU SPORTS COMMITTEE • All participants are requested to report on time.', array['Long Jump']),
      ('schedule_20261207_high_jump', 'High Jump', 'sports_competition', '2026-12-07'::date, '17:30:00'::time, '2026-12-07 17:30:00+05:30'::timestamptz, null::timestamptz, false, null::text, 'WCSU SPORTS COMMITTEE • All participants are requested to report on time.', array['High Jump']),
      ('schedule_20261207_pushup', 'Pushup', 'sports_competition', '2026-12-07'::date, '21:00:00'::time, '2026-12-07 21:00:00+05:30'::timestamptz, null::timestamptz, false, null::text, 'WCSU SPORTS COMMITTEE • All participants are requested to report on time.', array['Push Up']),
      ('schedule_20261207_third_phase_ends', 'Third phase Registration (Starts 06.12.2026 7:00 AM, Ends 07.12.2026 12:30 PM)', 'deadline', '2026-12-07'::date, '12:30:00'::time, '2026-12-06 07:00:00+05:30'::timestamptz, '2026-12-07 12:30:00+05:30'::timestamptz, false, null::text, 'Third phase registration starts 06.12.2026 at 7:00 AM and ends 07.12.2026 at 12:30 PM IST.', array[]::text[]),
      ('schedule_20261208_third_phase_replacement', 'Registration Replacement without fine ends (Third phase)', 'deadline', '2026-12-08'::date, '12:30:00'::time, null::timestamptz, '2026-12-08 12:30:00+05:30'::timestamptz, false, null::text, 'Third phase replacement without fine ends on 08.12.2026 at 12:30 PM IST.', array[]::text[]),
      ('schedule_20261208_volleyball', 'Volleyball', 'sports_competition', '2026-12-08'::date, '16:00:00'::time, '2026-12-08 16:00:00+05:30'::timestamptz, null::timestamptz, false, null::text, 'WCSU SPORTS COMMITTEE • All participants are requested to report on time.', array['Volleyball']),
      ('schedule_20261209_marathon', 'Marathon', 'sports_competition', '2026-12-09'::date, '06:30:00'::time, '2026-12-09 06:30:00+05:30'::timestamptz, null::timestamptz, false, null::text, 'WCSU SPORTS COMMITTEE • All participants are requested to report on time.', array['Marathon']),
      ('schedule_20261210_athletics_reg_ends', 'Athletics Registration (Starts 07/12/2026 7:00 AM, Ends 10/12/2026 10:00 PM)', 'deadline', '2026-12-10'::date, '22:00:00'::time, '2026-12-07 07:00:00+05:30'::timestamptz, '2026-12-10 22:00:00+05:30'::timestamptz, false, null::text, 'Athletics registration starts 07/12/2026 at 7:00 AM and ends 10/12/2026 at 10:00 PM IST.', array[]::text[]),
      ('schedule_20261210_triple_jump', 'Triple Jump', 'sports_competition', '2026-12-10'::date, '06:30:00'::time, '2026-12-10 06:30:00+05:30'::timestamptz, null::timestamptz, false, null::text, 'WCSU SPORTS COMMITTEE • All participants are requested to report on time.', array['Triple Jump']),
      ('schedule_20261210_shoot_out_football', 'Shoot out & Football', 'sports_competition', '2026-12-10'::date, '15:00:00'::time, '2026-12-10 15:00:00+05:30'::timestamptz, null::timestamptz, false, null::text, 'WCSU SPORTS COMMITTEE • All participants are requested to report on time.', array['Shoot-out', 'Football']),
      ('schedule_20261211_athletics_replacement', 'Registration Replacement without fine ends (Athletics)', 'deadline', '2026-12-11'::date, '22:00:00'::time, null::timestamptz, '2026-12-11 22:00:00+05:30'::timestamptz, false, null::text, 'Athletics replacement without fine ends on 11/12/2026 at 10:00 PM IST.', array[]::text[]),
      ('schedule_20261211_cricket_stump_throw', 'Cricket & Stump throw', 'sports_competition', '2026-12-11'::date, '08:00:00'::time, '2026-12-11 08:00:00+05:30'::timestamptz, null::timestamptz, true, 'Cricket is an uncatalogued combined component. Preserved in schedule title with Stump Throw linked.', 'WCSU SPORTS COMMITTEE • All participants are requested to report on time.', array['Stump Throw']),
      ('schedule_20261211_swimming', 'Swimming', 'sports_competition', '2026-12-11'::date, '15:00:00'::time, '2026-12-11 15:00:00+05:30'::timestamptz, null::timestamptz, false, null::text, 'WCSU SPORTS COMMITTEE • All participants are requested to report on time.', array['Swimming Freestyle', 'Swimming Backstroke', 'Relay Swimming']),
      ('schedule_20261211_badminton', 'Badminton', 'sports_competition', '2026-12-11'::date, '16:00:00'::time, '2026-12-11 16:00:00+05:30'::timestamptz, null::timestamptz, false, null::text, 'WCSU SPORTS COMMITTEE • All participants are requested to report on time.', array['Badminton (Doubles)']),
      ('schedule_20261212_rest', 'Rest Day', 'general_programme', '2026-12-12'::date, null::time, null::timestamptz, null::timestamptz, false, null::text, 'Official rest day before Athletics.', array[]::text[]),
      ('schedule_20261213_athletics', 'Athletics', 'sports_competition', '2026-12-13'::date, null::time, null::timestamptz, null::timestamptz, true, 'Combined Athletics day session. Specific event links pending Super Admin confirmation.', 'WCSU SPORTS COMMITTEE • Track and field schedule.', array[]::text[])
    ) as t(import_key, title, entry_type, scheduled_date, start_time, start_at, deadline_at, flagged_review, review_notes, notes, event_names)
  loop
    insert into public.schedule_entries (
      import_key, title, entry_type, scheduled_date, start_time, start_at, deadline_at,
      flagged_review, review_notes, is_published, notes
    ) values (
      item.import_key, item.title, item.entry_type, item.scheduled_date, item.start_time, item.start_at, item.deadline_at,
      item.flagged_review, item.review_notes, true, item.notes
    )
    on conflict (import_key) do update set
      title = excluded.title,
      entry_type = excluded.entry_type,
      scheduled_date = excluded.scheduled_date,
      start_time = excluded.start_time,
      start_at = excluded.start_at,
      deadline_at = excluded.deadline_at,
      flagged_review = excluded.flagged_review,
      review_notes = excluded.review_notes,
      notes = excluded.notes
    returning id into v_entry_id;

    delete from public.schedule_entry_events where schedule_entry_id = v_entry_id;

    if item.event_names is not null and cardinality(item.event_names) > 0 then
      for v_ev_id in
        select id from public.events where name = any(item.event_names) or catalog_name = any(item.event_names)
      loop
        insert into public.schedule_entry_events (schedule_entry_id, event_id)
        values (v_entry_id, v_ev_id)
        on conflict do nothing;
      end loop;
    end if;
  end loop;
end;
$replace_schedule$;

commit;
