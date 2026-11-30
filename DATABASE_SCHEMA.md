# Proposed sports database

Design only. Each entity has an immutable primary key. Foreign keys scope competition records to a meet. The model assumes one team per student per meet and one active leader per team, pending organizer confirmation.

| Relation | Essential columns and constraints |
|---|---|
| meets | id, name, timezone, registration window, status. Opening precedes closing |
| teams | id, meet_id, name, unique name per meet |
| admin_accounts / leader_assignments | Auth user ID, active flag. Leader assignment includes meet and team, unique active user and active team per meet. Admin-only provisioning ensures exactly three teams and leaders at activation |
| students | id, meet_id, team_id, institutional identifier, display name, eligibility fields, archived_at. Unique institutional identifier per meet |
| events | id, meet_id, division, format, entry kind, scoring rule version, eligibility, team quota, lineup bounds and registration window |
| entries | id, meet_id, event_id, team_id, state, submitted_at. One competition unit, whether individual or squad |
| entry_members | entry_id, student_id, team_id, event_id, meet_id, role. Composite foreign keys enforce common meet, team and event. Unique active student per event unless rules allow multiple starts |
| sessions / starts | Sessions hold event, round, venue, start/end and status. Starts link an entry to a session of the same event, with lane or start order |
| scoring_rules / placement_points | Immutable rule versions, placement and numeric points. Retain the version used for each publication |
| result_revisions / result_lines | Revision belongs to event and scoring round. Lines identify eligible starts, recorded mark and unit, official placing, outcome and awarded points. Unique entry per scoring unit and revision |
| publications | Unique current revision pointer per scoring unit. Verify matching event and round. Superseded revisions remain available to admin |
| public_standings | Minimal published projection of meet, team, rank and points. Refresh in the publication transaction. Start from all teams to include zero scores |
| audit_events | Actor, timestamp, action, target, meet and override reason. Append within the same transaction as sensitive changes. Restrict read access to admin |

Use composite unique keys on referenced parent tuples. Index referencing keys, active assignments, team rosters, event entries and schedule times. Archive participants referenced by competition history. Validate per-entry lineup cardinality, division, registration state and per-team quota together under locks on submission. Serialize competing submissions against the same quota and student limits. Recheck state at commit. Fixture sides, field attempts and tie-break fields depend on approved sport formats.

## Implemented single-meet competition schema

The November 27 competition migration extends the checked-in starter schema. Existing events gain a category, optional team participant cap, optional exact group size, registration state and result version. Entries retain their IDs. The entry_members relation links each student to one entry per event and enforces matching teams. Existing individual memberships are backfilled. Draft placements reference entries. The existing awards table holds official point snapshots with nullable placement for legacy awards. The meet_command function serializes mutations, verifies current staff scope and enforces quotas. See the migration for deployed grants and projections after rollout.

The registration upgrade adds meet-wide closure, group draft state, and a unique team/event group index. A single transactional lineup command diffs individual selections while retaining unchanged entry IDs. Public result photos require an explicit student permission record.

## Database access contract

Enable RLS on every exposed relation and restrict grants by operation. Derive rights from auth.uid() and administrator-maintained active assignments. Scope leader SELECT to their own private rows and meet-wide event metadata. Apply ownership to UPDATE/DELETE using existing-row checks and INSERT/UPDATE using new-row checks. Prevent reassignment of tenant keys. For child records verify ownership through parents and enforce composite keys. Leaders cannot grant roles, alter rules, publish, edit awards or write audit records.

Restrict direct writes that could bypass transactional registration or publication checks. Use narrowly granted database commands for those workflows, validating the verified caller and current scope inside each command. For any privileged function fix its search path, qualify objects and revoke default execution. Keep audit and revision history private. Anonymous reads use only approved publication projections. Team reports query user-scoped records. Never expose student tables through public views.

Aggregate awarded points once per scoring entry across current publications. Team entries score once regardless of lineup size. Record disqualifications and ties explicitly. Publish corrections with an expected revision check and a unique request identifier so retries and simultaneous editors preserve one official result.

## Publication state and audit

Migration 2026112703 adds admin-only result_state and result_history. Official awards and working draft places remain separate. Result operations use an event version check and the meet transaction lock. The official_board RPC reads approved public projections in one statement. Public output includes only the official publication timestamp. Draft modification times, author IDs, audit records and working placements are restricted to the admin.

## Registration windows

Migration 2026112704 adds optional timestamptz opening and closing times to the existing meet, category and event settings. The staff-scoped registration_controls view exposes these three layers. meet_command checks them after acquiring the existing meet advisory lock. Registration edits and control writes share that lock. The private registration_audit table records control changes and confirmed administrative overrides within the same transaction.

## Individual Leaderboard and Honours Extension

Migration 2026112903 enhances the sports honours schema and student model:
- `students.chest_number`: Optional student competition identifier for searching and display.
- `sports_honours.announcement.public_leaderboard`: Boolean setting controlling whether the public live top-three individual leaderboard is visible. Defaults to false.
- `sports_honours.announcement.leaderboard_updated_at`: Timestamp recording the most recent visibility or contributing event change.
- `meet_settings.show_public_individual_leaderboard`: Synchronized setting column for public settings exposure.
- `sports_honours.calculate`: Enhanced SQL calculation returning all registered students for Super Admin, calculating Category A points (15/10/5 excluding Marathon), Category B & C tie-breaking (3/2/1), 1st/2nd/3rd medal counts, and detailed contributing lines.
- `public.individual_awards`: Security definer RPC providing full rankings to Super Admin and top-three permitted entries to public users when visibility is enabled.
- `public.champion_command`: Supports `'leaderboard_visibility'` action by Super Admin with advisory locking and audit logging to `sports_honours.history`.

## Schedule Schema & Invariants

Migration 2026112904 introduces schedule management and live programme tracking:

### Tables & Relations:
1. `public.schedule_entries`:
   - `id uuid primary key default gen_random_uuid()`
   - `title text not null`
   - `entry_type text not null check(entry_type in ('sports_competition','general_programme','deadline'))`
   - `scheduled_date date not null`
   - `start_time time` (nullable for TBA)
   - `end_time time` (nullable)
   - `start_at timestamptz` (stored or computed UTC/IST timestamp)
   - `end_at timestamptz` (stored or computed UTC/IST timestamp)
   - `deadline_at timestamptz` (for deadlines)
   - `expected_duration_minutes integer check(expected_duration_minutes > 0)`
   - `venue text`
   - `round_session text`
   - `notes text`
   - `is_published boolean not null default true`
   - `manual_status text check(manual_status in ('live','delayed','postponed','cancelled','completed','ended'))`
   - `actual_start_at timestamptz`
   - `actual_end_at timestamptz`
   - `import_key text unique` (for idempotent import)
   - `flagged_review boolean not null default false`
   - `review_notes text`
   - `draft_changes jsonb` (holds uncommitted drafts for published entries)
   - `created_at timestamptz not null default now()`
   - `updated_at timestamptz not null default now()`
2. `public.schedule_entry_events`:
   - `schedule_entry_id uuid not null references public.schedule_entries(id) on delete cascade`
   - `event_id uuid not null references public.events(id) on delete cascade`
   - `primary key(schedule_entry_id, event_id)`
3. `public.meet_settings` additions:
   - `show_schedule_live boolean not null default true`
   - `show_schedule_next boolean not null default true`
   - `show_schedule_deadlines boolean not null default true`
   - `show_public_schedule boolean not null default true`
4. `public.schedule_audit`:
   - `id uuid primary key default gen_random_uuid()`
   - `actor uuid references auth.users(id)`
   - `action text not null`
   - `schedule_entry_id uuid`
   - `payload jsonb`
   - `created_at timestamptz not null default now()`

### Invariants & Access Controls:
- RLS enabled on `schedule_entries`, `schedule_entry_events`, and `schedule_audit`.
- Read policy: Authenticated staff and anonymous users can only select published records (`is_published = true`) where `show_public_schedule = true`. Super Admin can select all records.
- Write policy: INSERT, UPDATE, DELETE strictly restricted to `sports_admin()`. Deleting a schedule entry cascades only to `schedule_entry_events` and NEVER deletes events, entries, results, or students.
- `public.schedule_command(action text, payload jsonb)`: Advisory locked (`pg_advisory_xact_lock(26112904)`) security definer function for atomic schedule administration, import, draft staging, publication, manual overrides, and audit trail generation.

## Multi-Group & Category B Registration Schema Invariants
- `events`:
  - `max_groups integer not null default 1 check(max_groups in (1, 2))`: Football = 2, Volleyball = 2, Badminton (Doubles) = 2; other events = 1.
  - `group_size`: Football = 10, Volleyball = 8, Badminton (Doubles) = 2.
  - `team_limit` (Category B individual events): Sudoku = 3, Swimming Freestyle = 3, Swimming Backstroke = 3; all other Category B individual events = 2.
- `entries`:
  - `group_label text not null default 'A' check(group_label in ('A', 'B'))`.
  - Unique index: `entries(event_id, team_id, group_label) where kind = 'team'`.
  - Invariant: if `events.max_groups = 1`, `group_label` must be `'A'`.
- `entry_members`:
  - Primary key: `(event_id, student_id)`. Ensures that a student cannot be in both Group A and Group B of the same event.
- `awards` & `draft_places`:
  - Placements reference `entry_id uuid references public.entries(id)`.
  - Parent team points accumulate per parent `team_id` without deduplicating different group placements.
