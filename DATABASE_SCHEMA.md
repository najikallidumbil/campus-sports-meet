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
