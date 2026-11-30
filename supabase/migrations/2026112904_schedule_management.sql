-- Schedule Management, Official Schedule Import and Realtime Programme Tracking
begin;

create table if not exists public.schedule_entries (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  entry_type text not null check(entry_type in ('sports_competition','general_programme','deadline')),
  scheduled_date date not null,
  start_time time,
  end_time time,
  start_at timestamptz,
  end_at timestamptz,
  deadline_at timestamptz,
  expected_duration_minutes integer check(expected_duration_minutes is null or expected_duration_minutes > 0),
  venue text,
  round_session text,
  notes text default 'WCSU SPORTS COMMITTEE • All participants are requested to report on time.',
  is_published boolean not null default true,
  manual_status text check(manual_status is null or manual_status in ('live','delayed','postponed','cancelled','completed','ended')),
  actual_start_at timestamptz,
  actual_end_at timestamptz,
  import_key text unique,
  flagged_review boolean not null default false,
  review_notes text,
  draft_changes jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.schedule_entry_events (
  schedule_entry_id uuid not null references public.schedule_entries(id) on delete cascade,
  event_id uuid not null references public.events(id) on delete cascade,
  primary key(schedule_entry_id, event_id)
);

create table if not exists public.schedule_audit (
  id uuid primary key default gen_random_uuid(),
  actor uuid references auth.users(id),
  action text not null,
  entry_id uuid,
  payload jsonb,
  created_at timestamptz not null default now()
);

alter table public.meet_settings
  add column if not exists show_schedule_live boolean not null default true,
  add column if not exists show_schedule_next boolean not null default true,
  add column if not exists show_schedule_deadlines boolean not null default true,
  add column if not exists show_public_schedule boolean not null default true;

-- Indexes
create index if not exists idx_schedule_entries_date on public.schedule_entries(scheduled_date);
create index if not exists idx_schedule_entries_type on public.schedule_entries(entry_type);
create index if not exists idx_schedule_entries_start on public.schedule_entries(start_at);
create index if not exists idx_schedule_entries_deadline on public.schedule_entries(deadline_at);
create index if not exists idx_schedule_entries_published on public.schedule_entries(is_published);
create index if not exists idx_schedule_entry_events_ev on public.schedule_entry_events(event_id);

-- RLS
alter table public.schedule_entries enable row level security;
alter table public.schedule_entry_events enable row level security;
alter table public.schedule_audit enable row level security;

-- Admin full access
drop policy if exists admin_all_schedule on public.schedule_entries;
create policy admin_all_schedule on public.schedule_entries for all to authenticated using(public.sports_admin());

drop policy if exists admin_all_schedule_events on public.schedule_entry_events;
create policy admin_all_schedule_events on public.schedule_entry_events for all to authenticated using(public.sports_admin());

drop policy if exists admin_all_schedule_audit on public.schedule_audit;
create policy admin_all_schedule_audit on public.schedule_audit for all to authenticated using(public.sports_admin());

-- Staff read access on published entries
drop policy if exists staff_view_schedule on public.schedule_entries;
create policy staff_view_schedule on public.schedule_entries for select to authenticated using(
  is_published and coalesce((select show_public_schedule from public.meet_settings limit 1), true)
);

drop policy if exists staff_view_schedule_events on public.schedule_entry_events;
create policy staff_view_schedule_events on public.schedule_entry_events for select to authenticated using(
  exists(select 1 from public.schedule_entries se where se.id = schedule_entry_id and se.is_published and coalesce((select show_public_schedule from public.meet_settings limit 1), true))
);

drop policy if exists public_view_schedule on public.schedule_entries;
drop policy if exists public_view_schedule_events on public.schedule_entry_events;

revoke all on public.schedule_entries, public.schedule_entry_events, public.schedule_audit from public, anon, authenticated;
grant select on public.schedule_entries, public.schedule_entry_events to authenticated;
grant all on public.schedule_entries, public.schedule_entry_events, public.schedule_audit to authenticated;

-- Function: Compute / sync timestamps from date and times (Asia/Kolkata)
create or replace function public.calc_schedule_timestamp(p_date date, p_time time)
returns timestamptz language sql immutable as $$
  select case when p_date is not null and p_time is not null
    then (p_date::text || ' ' || p_time::text || '+05:30')::timestamptz
    else null end;
$$;

-- Function: Synchronize schedule entry event linkages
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
    elsif item.import_key = 'schedule_20261202_badminton' then
      insert into public.schedule_entry_events (schedule_entry_id, event_id)
      select item.id, id from public.events where name = 'Badminton (Doubles)' or catalog_name = 'Badminton (Doubles)'
      on conflict do nothing;
    elsif item.import_key = 'schedule_20261202_sudoku' then
      insert into public.schedule_entry_events (schedule_entry_id, event_id)
      select item.id, id from public.events where name = 'Sudoku' or catalog_name = 'Sudoku'
      on conflict do nothing;
    elsif item.import_key = 'schedule_20261202_arm_wrestling' then
      insert into public.schedule_entry_events (schedule_entry_id, event_id)
      select item.id, id from public.events where name = 'Arm Wrestling' or catalog_name = 'Arm Wrestling'
      on conflict do nothing;
    elsif item.import_key = 'schedule_20261207_push_up' then
      insert into public.schedule_entry_events (schedule_entry_id, event_id)
      select item.id, id from public.events where name in ('Push Up', 'Push-up') or catalog_name in ('Push Up', 'Push-up')
      on conflict do nothing;
    elsif item.import_key = 'schedule_20261207_long_jump' then
      insert into public.schedule_entry_events (schedule_entry_id, event_id)
      select item.id, id from public.events where name = 'Long Jump' or catalog_name = 'Long Jump'
      on conflict do nothing;
    elsif item.import_key = 'schedule_20261207_high_jump' then
      insert into public.schedule_entry_events (schedule_entry_id, event_id)
      select item.id, id from public.events where name = 'High Jump' or catalog_name = 'High Jump'
      on conflict do nothing;
    elsif item.import_key = 'schedule_20261208_volleyball' then
      insert into public.schedule_entry_events (schedule_entry_id, event_id)
      select item.id, id from public.events where name = 'Volleyball' or catalog_name = 'Volleyball'
      on conflict do nothing;
    elsif item.import_key = 'schedule_20261209_marathon' then
      insert into public.schedule_entry_events (schedule_entry_id, event_id)
      select item.id, id from public.events where name = 'Marathon' or catalog_name = 'Marathon'
      on conflict do nothing;
    elsif item.import_key = 'schedule_20261209_cricket_stump_throw' then
      insert into public.schedule_entry_events (schedule_entry_id, event_id)
      select item.id, id from public.events where name = 'Stump Throw' or catalog_name = 'Stump Throw'
      on conflict do nothing;
    elsif item.import_key = 'schedule_20261209_swimming' then
      insert into public.schedule_entry_events (schedule_entry_id, event_id)
      select item.id, id from public.events where name in ('Swimming Freestyle', 'Swimming Backstroke', 'Relay Swimming')
        or catalog_name in ('Swimming Freestyle', 'Swimming Backstroke', 'Relay Swimming')
      on conflict do nothing;
    elsif item.import_key = 'schedule_20261209_triple_jump' then
      insert into public.schedule_entry_events (schedule_entry_id, event_id)
      select item.id, id from public.events where name = 'Triple Jump' or catalog_name = 'Triple Jump'
      on conflict do nothing;
    elsif item.import_key = 'schedule_20261210_football_penalty_shootout' then
      insert into public.schedule_entry_events (schedule_entry_id, event_id)
      select item.id, id from public.events where name = 'Football' or catalog_name = 'Football'
      on conflict do nothing;
    end if;
  end loop;
end;
$$;

revoke all on function public.sync_schedule_event_links() from public, anon;
grant execute on function public.sync_schedule_event_links() to authenticated;

-- Function: Security definer schedule reader returning full enriched data
create or replace function public.get_schedule(
  p_admin boolean default false,
  p_team integer default null
)
returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  v_is_admin boolean;
  v_show_public boolean;
  v_show_live boolean;
  v_show_next boolean;
  v_show_deadlines boolean;
  v_items jsonb;
begin
  -- Self-heal event mappings if events table is populated
  if exists (
    select 1 from public.schedule_entries se
    where se.entry_type = 'sports_competition'
      and not se.flagged_review
      and not exists (select 1 from public.schedule_entry_events see where see.schedule_entry_id = se.id)
      and exists (select 1 from public.events)
  ) then
    perform public.sync_schedule_event_links();
  end if;

  v_is_admin := p_admin and public.sports_admin();
  
  select coalesce(show_public_schedule, true),
         coalesce(show_schedule_live, true),
         coalesce(show_schedule_next, true),
         coalesce(show_schedule_deadlines, true)
  into v_show_public, v_show_live, v_show_next, v_show_deadlines
  from public.meet_settings limit 1;

  if not v_is_admin and not v_show_public then
    return jsonb_build_object(
      'visible', false,
      'settings', jsonb_build_object(
        'show_public_schedule', false,
        'show_schedule_live', v_show_live,
        'show_schedule_next', v_show_next,
        'show_schedule_deadlines', v_show_deadlines
      ),
      'server_time', now(),
      'entries', '[]'::jsonb
    );
  end if;

  select coalesce(jsonb_agg(entry order by (entry->>'scheduled_date') asc, (entry->>'start_at') nulls last, (entry->>'title') asc), '[]'::jsonb)
  into v_items
  from (
    select jsonb_build_object(
      'id', se.id,
      'title', se.title,
      'entry_type', se.entry_type,
      'scheduled_date', se.scheduled_date,
      'start_time', se.start_time,
      'end_time', se.end_time,
      'start_at', se.start_at,
      'end_at', se.end_at,
      'deadline_at', se.deadline_at,
      'expected_duration_minutes', se.expected_duration_minutes,
      'venue', se.venue,
      'round_session', se.round_session,
      'notes', se.notes,
      'is_published', se.is_published,
      'manual_status', se.manual_status,
      'actual_start_at', se.actual_start_at,
      'actual_end_at', se.actual_end_at,
      'import_key', se.import_key,
      'flagged_review', se.flagged_review,
      'review_notes', se.review_notes,
      'draft_changes', case when v_is_admin then se.draft_changes else null end,
      'created_at', se.created_at,
      'updated_at', se.updated_at,
      'events', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', ev.id,
          'name', ev.name,
          'category', ev.category,
          'kind', ev.kind,
          'result_published', exists(
            select 1 from public.entries ent
            join public.awards aw on aw.entry_id = ent.id
            where ent.event_id = ev.id
          ),
          'my_team_registered', case when p_team is not null then exists(
            select 1 from public.entries ent
            where ent.event_id = ev.id and ent.team_id = p_team
          ) else false end,
          'has_fixtures', exists(
            select 1 from sports_draw.versions dv
            where dv.event_id = ev.id and dv.state = 'published'
          )
        ))
        from public.schedule_entry_events see
        join public.events ev on ev.id = see.event_id
        where see.schedule_entry_id = se.id
      ), '[]'::jsonb)
    ) as entry
    from public.schedule_entries se
    where (v_is_admin or se.is_published)
  ) q;

  return jsonb_build_object(
    'visible', v_is_admin or v_show_public,
    'settings', jsonb_build_object(
      'show_public_schedule', v_show_public,
      'show_schedule_live', v_show_live,
      'show_schedule_next', v_show_next,
      'show_schedule_deadlines', v_show_deadlines
    ),
    'server_time', now(),
    'entries', v_items
  );
end;
$$;

revoke all on function public.get_schedule(boolean, integer) from public, anon, authenticated;
grant execute on function public.get_schedule(boolean, integer) to anon, authenticated;

-- Centralized schedule command for Super Admin
create or replace function public.schedule_command(
  action text,
  payload jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  v_actor public.staff;
  v_id uuid;
  v_title text;
  v_entry_type text;
  v_date date;
  v_start_time time;
  v_end_time time;
  v_start_at timestamptz;
  v_end_at timestamptz;
  v_deadline_at timestamptz;
  v_duration integer;
  v_venue text;
  v_round text;
  v_notes text;
  v_published boolean;
  v_manual_status text;
  v_event_ids uuid[];
  v_entry public.schedule_entries%rowtype;
  v_eid uuid;
begin
  select * into v_actor from public.staff where id = auth.uid();
  if v_actor.id is null or v_actor.role <> 'admin' then
    raise exception 'Super Admin authorization required';
  end if;

  perform pg_advisory_xact_lock(26112904);

  if action = 'visibility' then
    update public.meet_settings set
      show_schedule_live = coalesce((payload->>'show_schedule_live')::boolean, show_schedule_live),
      show_schedule_next = coalesce((payload->>'show_schedule_next')::boolean, show_schedule_next),
      show_schedule_deadlines = coalesce((payload->>'show_schedule_deadlines')::boolean, show_schedule_deadlines),
      show_public_schedule = coalesce((payload->>'show_public_schedule')::boolean, show_public_schedule) where singleton = true;

    insert into public.schedule_audit(actor, action, payload)
    values (v_actor.id, 'visibility_changed', payload);

    return jsonb_build_object('success', true);
  end if;

  if action in ('create', 'update') then
    v_id := nullif(payload->>'id', '')::uuid;
    if action = 'update' then
      select * into v_entry from public.schedule_entries where id = v_id;
      if v_entry.id is null then raise exception 'Entry not found'; end if;
      v_title := coalesce(nullif(trim(payload->>'title'), ''), v_entry.title);
      v_entry_type := coalesce(payload->>'entry_type', v_entry.entry_type);
      v_date := coalesce(nullif(payload->>'scheduled_date', '')::date, v_entry.scheduled_date);
      v_start_time := case when payload ? 'start_time' then nullif(payload->>'start_time', '')::time else v_entry.start_time end;
      v_end_time := case when payload ? 'end_time' then nullif(payload->>'end_time', '')::time else v_entry.end_time end;
      v_duration := case when payload ? 'expected_duration_minutes' then nullif(payload->>'expected_duration_minutes', '')::integer else v_entry.expected_duration_minutes end;
      v_venue := case when payload ? 'venue' then nullif(trim(payload->>'venue'), '') else v_entry.venue end;
      v_round := case when payload ? 'round_session' then nullif(trim(payload->>'round_session'), '') else v_entry.round_session end;
      v_notes := case when payload ? 'notes' then nullif(trim(payload->>'notes'), '') else v_entry.notes end;
      v_published := case when payload ? 'is_published' then (payload->>'is_published')::boolean else v_entry.is_published end;
      v_manual_status := case when payload ? 'manual_status' then nullif(payload->>'manual_status', '') else v_entry.manual_status end;
    else
      v_title := trim(payload->>'title');
      v_entry_type := coalesce(payload->>'entry_type', 'sports_competition');
      v_date := (payload->>'scheduled_date')::date;
      v_start_time := nullif(payload->>'start_time', '')::time;
      v_end_time := nullif(payload->>'end_time', '')::time;
      v_duration := nullif(payload->>'expected_duration_minutes', '')::integer;
      v_venue := nullif(trim(payload->>'venue'), '');
      v_round := nullif(trim(payload->>'round_session'), '');
      v_notes := coalesce(nullif(trim(payload->>'notes'), ''), 'WCSU SPORTS COMMITTEE • All participants are requested to report on time.');
      v_published := coalesce((payload->>'is_published')::boolean, true);
      v_manual_status := nullif(payload->>'manual_status', '');
    end if;

    if v_title is null or v_title = '' then
      raise exception 'Programme title is required';
    end if;
    if v_date is null then
      raise exception 'Scheduled date is required';
    end if;

    -- Compute timestamps
    if v_entry_type = 'deadline' then
      if payload->>'deadline_at' is not null and payload->>'deadline_at' <> '' then
        v_deadline_at := (payload->>'deadline_at')::timestamptz;
      elsif v_start_time is not null then
        v_deadline_at := public.calc_schedule_timestamp(v_date, v_start_time);
      else
        v_deadline_at := public.calc_schedule_timestamp(v_date, '23:59:59'::time);
      end if;
    else
      v_start_at := public.calc_schedule_timestamp(v_date, v_start_time);
      if v_end_time is not null then
        v_end_at := public.calc_schedule_timestamp(v_date, v_end_time);
        -- Support overnight if end_time < start_time
        if v_end_time < v_start_time then
          v_end_at := v_end_at + interval '1 day';
        end if;
      elsif v_duration is not null and v_start_at is not null then
        v_end_at := v_start_at + (v_duration || ' minutes')::interval;
      end if;
    end if;

    if action = 'create' then
      insert into public.schedule_entries(
        title, entry_type, scheduled_date, start_time, end_time,
        start_at, end_at, deadline_at, expected_duration_minutes,
        venue, round_session, notes, is_published, manual_status,
        flagged_review, review_notes
      ) values (
        v_title, v_entry_type, v_date, v_start_time, v_end_time,
        v_start_at, v_end_at, v_deadline_at, v_duration,
        v_venue, v_round, v_notes, v_published, v_manual_status,
        coalesce((payload->>'flagged_review')::boolean, false),
        nullif(payload->>'review_notes', '')
      ) returning id into v_id;

      if payload->'event_ids' is not null then
        for v_eid in select value::uuid from jsonb_array_elements_text(payload->'event_ids') loop
          insert into public.schedule_entry_events(schedule_entry_id, event_id)
          values (v_id, v_eid) on conflict do nothing;
        end loop;
      end if;

      insert into public.schedule_audit(actor, action, entry_id, payload)
      values (v_actor.id, 'entry_created', v_id, payload);

      return jsonb_build_object('success', true, 'id', v_id);
    else
      -- Update
      select * into v_entry from public.schedule_entries where id = v_id;
      if v_entry.id is null then raise exception 'Schedule entry not found'; end if;

      if coalesce((payload->>'save_as_draft')::boolean, false) and v_entry.is_published then
        -- Preserve published state publicly; save changes as draft
        update public.schedule_entries set
          draft_changes = payload,
          updated_at = now()
        where id = v_id;

        insert into public.schedule_audit(actor, action, entry_id, payload)
        values (v_actor.id, 'draft_saved', v_id, payload);
      else
        update public.schedule_entries set
          title = v_title,
          entry_type = v_entry_type,
          scheduled_date = v_date,
          start_time = v_start_time,
          end_time = v_end_time,
          start_at = v_start_at,
          end_at = v_end_at,
          deadline_at = v_deadline_at,
          expected_duration_minutes = v_duration,
          venue = v_venue,
          round_session = v_round,
          notes = v_notes,
          is_published = v_published,
          manual_status = v_manual_status,
          flagged_review = coalesce((payload->>'flagged_review')::boolean, false),
          review_notes = nullif(payload->>'review_notes', ''),
          draft_changes = null,
          updated_at = now()
        where id = v_id;

        if payload->'event_ids' is not null then
          delete from public.schedule_entry_events where schedule_entry_id = v_id;
          for v_eid in select value::uuid from jsonb_array_elements_text(payload->'event_ids') loop
            insert into public.schedule_entry_events(schedule_entry_id, event_id)
            values (v_id, v_eid) on conflict do nothing;
          end loop;
        end if;

        insert into public.schedule_audit(actor, action, entry_id, payload)
        values (v_actor.id, 'entry_updated', v_id, payload);
      end if;

      return jsonb_build_object('success', true, 'id', v_id);
    end if;
  end if;

  if action = 'publish_draft' then
    v_id := (payload->>'id')::uuid;
    select * into v_entry from public.schedule_entries where id = v_id;
    if v_entry.id is null then raise exception 'Entry not found'; end if;
    if v_entry.draft_changes is not null then
      perform public.schedule_command('update', v_entry.draft_changes || jsonb_build_object('id', v_id, 'save_as_draft', false, 'is_published', true));
    else
      update public.schedule_entries set is_published = true, updated_at = now() where id = v_id;
    end if;
    return jsonb_build_object('success', true, 'id', v_id);
  end if;

  if action = 'discard_draft' then
    v_id := (payload->>'id')::uuid;
    update public.schedule_entries set draft_changes = null, updated_at = now() where id = v_id;
    return jsonb_build_object('success', true, 'id', v_id);
  end if;

  if action in ('publish', 'unpublish') then
    v_id := (payload->>'id')::uuid;
    update public.schedule_entries set
      is_published = (action = 'publish'),
      updated_at = now()
    where id = v_id;

    insert into public.schedule_audit(actor, action, entry_id, payload)
    values (v_actor.id, action, v_id, payload);

    return jsonb_build_object('success', true, 'id', v_id);
  end if;

  if action = 'delete' then
    v_id := (payload->>'id')::uuid;
    delete from public.schedule_entries where id = v_id;

    insert into public.schedule_audit(actor, action, entry_id, payload)
    values (v_actor.id, 'entry_deleted', v_id, payload);

    return jsonb_build_object('success', true, 'id', v_id);
  end if;

  if action = 'manual_status' then
    v_id := (payload->>'id')::uuid;
    v_manual_status := nullif(payload->>'status', '');
    
    update public.schedule_entries set
      manual_status = v_manual_status,
      actual_start_at = case
        when v_manual_status = 'live' then coalesce(actual_start_at, now())
        when v_manual_status is null then null
        else actual_start_at end,
      actual_end_at = case
        when v_manual_status in ('completed', 'ended') then coalesce(actual_end_at, now())
        when v_manual_status is null then null
        else actual_end_at end,
      expected_duration_minutes = case
        when payload->>'extend_minutes' is not null
        then coalesce(expected_duration_minutes, 60) + (payload->>'extend_minutes')::int
        else expected_duration_minutes end,
      updated_at = now()
    where id = v_id;

    insert into public.schedule_audit(actor, action, entry_id, payload)
    values (v_actor.id, 'manual_status_' || coalesce(v_manual_status, 'cleared'), v_id, payload);

    return jsonb_build_object('success', true, 'id', v_id);
  end if;

  raise exception 'Unknown schedule action: %', action;
end;
$$;

revoke all on function public.schedule_command(text, jsonb) from public, anon;
grant execute on function public.schedule_command(text, jsonb) to authenticated;

-- Seed / Idempotent Import of all 22 Official Schedule Entries
do $import_schedule$
declare
  item record;
  v_entry_id uuid;
  v_ev_id uuid;
begin
  for item in
    select * from (values
      -- 1. Saturday, 28 Nov: Team Sitting
      ('schedule_20261128_team_sitting', 'Team Sitting', 'general_programme', '2026-11-28'::date, null::time, null::timestamptz, null::timestamptz, false, null::text, array[]::text[]),
      
      -- 2. Sunday, 29 Nov: 9:00 PM - Team Gathering
      ('schedule_20261129_team_gathering', 'Team Gathering', 'general_programme', '2026-11-29'::date, '21:00:00'::time, '2026-11-29 21:00:00+05:30'::timestamptz, null::timestamptz, false, null::text, array[]::text[]),
      
      -- 3. Sunday, 29 Nov: 11:00 PM - Entry Form Submission Deadline
      ('schedule_20261129_entry_form_submission_deadline', 'Entry Form Submission Deadline', 'deadline', '2026-11-29'::date, '23:00:00'::time, null::timestamptz, '2026-11-29 23:00:00+05:30'::timestamptz, false, null::text, array[]::text[]),
      
      -- 4. Monday, 30 Nov: Logo Reveal
      ('schedule_20261130_logo_reveal', 'Logo Reveal', 'general_programme', '2026-11-30'::date, null::time, null::timestamptz, null::timestamptz, false, null::text, array[]::text[]),
      
      -- 5. Monday, 30 Nov: 11:00 PM - Replacement Deadline
      ('schedule_20261130_replacement_deadline', 'Replacement Deadline', 'deadline', '2026-11-30'::date, '23:00:00'::time, null::timestamptz, '2026-11-30 23:00:00+05:30'::timestamptz, false, null::text, array[]::text[]),
      
      -- 6. Tuesday, 1 Dec: 9:00 PM - Chess
      ('schedule_20261201_chess', 'Chess', 'sports_competition', '2026-12-01'::date, '21:00:00'::time, '2026-12-01 21:00:00+05:30'::timestamptz, null::timestamptz, false, null::text, array['Chess']),
      
      -- 7. Tuesday, 1 Dec: 9:00 PM - Plank
      ('schedule_20261201_plank', 'Plank', 'sports_competition', '2026-12-01'::date, '21:00:00'::time, '2026-12-01 21:00:00+05:30'::timestamptz, null::timestamptz, false, null::text, array['Plank']),
      
      -- 8. Wednesday, 2 Dec: 4:30 PM - Badminton
      ('schedule_20261202_badminton', 'Badminton', 'sports_competition', '2026-12-02'::date, '16:30:00'::time, '2026-12-02 16:30:00+05:30'::timestamptz, null::timestamptz, false, null::text, array['Badminton (Doubles)']),
      
      -- 9. Wednesday, 2 Dec: 9:00 PM - Sudoku
      ('schedule_20261202_sudoku', 'Sudoku', 'sports_competition', '2026-12-02'::date, '21:00:00'::time, '2026-12-02 21:00:00+05:30'::timestamptz, null::timestamptz, false, null::text, array['Sudoku']),
      
      -- 10. Wednesday, 2 Dec: 9:00 PM - Arm Wrestling
      ('schedule_20261202_arm_wrestling', 'Arm Wrestling', 'sports_competition', '2026-12-02'::date, '21:00:00'::time, '2026-12-02 21:00:00+05:30'::timestamptz, null::timestamptz, false, null::text, array['Arm Wrestling']),
      
      -- 11. Monday, 7 Dec: 12:00 PM - Athletics Entry Form Deadline
      ('schedule_20261207_athletics_entry_form_deadline', 'Athletics Entry Form Deadline', 'deadline', '2026-12-07'::date, '12:00:00'::time, null::timestamptz, '2026-12-07 12:00:00+05:30'::timestamptz, false, null::text, array[]::text[]),
      
      -- 12. Monday, 7 Dec: 4:30 PM - Jersey Revealing
      ('schedule_20261207_jersey_revealing', 'Jersey Revealing', 'general_programme', '2026-12-07'::date, '16:30:00'::time, '2026-12-07 16:30:00+05:30'::timestamptz, null::timestamptz, false, null::text, array[]::text[]),
      
      -- 13. Monday, 7 Dec: 4:30 PM - Push-up
      ('schedule_20261207_push_up', 'Push-up', 'sports_competition', '2026-12-07'::date, '16:30:00'::time, '2026-12-07 16:30:00+05:30'::timestamptz, null::timestamptz, false, null::text, array['Push Up']),
      
      -- 14. Monday, 7 Dec: 4:30 PM - Long Jump
      ('schedule_20261207_long_jump', 'Long Jump', 'sports_competition', '2026-12-07'::date, '16:30:00'::time, '2026-12-07 16:30:00+05:30'::timestamptz, null::timestamptz, false, null::text, array['Long Jump']),
      
      -- 15. Monday, 7 Dec: 5:00 PM - High Jump
      ('schedule_20261207_high_jump', 'High Jump', 'sports_competition', '2026-12-07'::date, '17:00:00'::time, '2026-12-07 17:00:00+05:30'::timestamptz, null::timestamptz, false, null::text, array['High Jump']),
      
      -- 16. Tuesday, 8 Dec: 4:30 PM - Volleyball
      ('schedule_20261208_volleyball', 'Volleyball', 'sports_competition', '2026-12-08'::date, '16:30:00'::time, '2026-12-08 16:30:00+05:30'::timestamptz, null::timestamptz, false, null::text, array['Volleyball']),
      
      -- 17. Wednesday, 9 Dec: 6:30 AM - Marathon
      ('schedule_20261209_marathon', 'Marathon', 'sports_competition', '2026-12-09'::date, '06:30:00'::time, '2026-12-09 06:30:00+05:30'::timestamptz, null::timestamptz, false, null::text, array['Marathon']),
      
      -- 18. Wednesday, 9 Dec: 8:00 AM - Cricket & Stump Throw
      ('schedule_20261209_cricket_stump_throw', 'Cricket & Stump Throw', 'sports_competition', '2026-12-09'::date, '08:00:00'::time, '2026-12-09 08:00:00+05:30'::timestamptz, null::timestamptz, true, 'Cricket is an uncatalogued combined component. Preserved in schedule title with Stump Throw linked.', array['Stump Throw']),
      
      -- 19. Wednesday, 9 Dec: 2:30 PM - Swimming
      ('schedule_20261209_swimming', 'Swimming', 'sports_competition', '2026-12-09'::date, '14:30:00'::time, '2026-12-09 14:30:00+05:30'::timestamptz, null::timestamptz, false, null::text, array['Swimming Freestyle', 'Swimming Backstroke', 'Relay Swimming']),
      
      -- 20. Wednesday, 9 Dec: 4:30 PM - Triple Jump
      ('schedule_20261209_triple_jump', 'Triple Jump', 'sports_competition', '2026-12-09'::date, '16:30:00'::time, '2026-12-09 16:30:00+05:30'::timestamptz, null::timestamptz, false, null::text, array['Triple Jump']),
      
      -- 21. Thursday, 10 Dec: 6:30 PM - Football & Penalty Shootout
      ('schedule_20261210_football_penalty_shootout', 'Football & Penalty Shootout', 'sports_competition', '2026-12-10'::date, '18:30:00'::time, '2026-12-10 18:30:00+05:30'::timestamptz, null::timestamptz, true, 'Penalty Shootout is an uncatalogued combined component. Preserved in schedule title with Football linked.', array['Football']),
      
      -- 22. Sunday, 13 Dec: Athletics
      ('schedule_20261213_athletics', 'Athletics', 'sports_competition', '2026-12-13'::date, null::time, null::timestamptz, null::timestamptz, true, 'Combined Athletics day session. Specific event links pending Super Admin confirmation.', array[]::text[])
    ) as t(import_key, title, entry_type, scheduled_date, start_time, start_at, deadline_at, flagged_review, review_notes, event_names)
  loop
    -- Upsert schedule entry idempotently
    insert into public.schedule_entries (
      import_key, title, entry_type, scheduled_date, start_time, start_at, deadline_at,
      flagged_review, review_notes, is_published, notes
    ) values (
      item.import_key, item.title, item.entry_type, item.scheduled_date, item.start_time, item.start_at, item.deadline_at,
      item.flagged_review, item.review_notes, true, 'WCSU SPORTS COMMITTEE • All participants are requested to report on time.'
    )
    on conflict (import_key) do nothing
    returning id into v_entry_id;

    if v_entry_id is null then
      select id into v_entry_id from public.schedule_entries where import_key = item.import_key;
    end if;

    -- Link matched events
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
$import_schedule$;

commit;
