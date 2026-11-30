# Delivery plan

The local starter is approved. Its scope and setup are documented in README.md. The full release stages below remain future work, including live verification in a separate sports environment.

| Stage | Work after approval | Exit condition |
|---|---|---|
| 1. Rules and scope | Resolve REQUIREMENTS.md questions. Collect sample entrants, fixtures, a tie, a disqualification and a corrected result. Agree on public fields and first-release sports | Organizer signs off expected entries, points, ranks and visibility for each example |
| 2. Isolated foundation | Create sports-only hosting and Supabase environments, secret stores, CI and preview configuration. Build schema, keys, constraints, grants and RLS in version control | Clean local rebuild succeeds. Environment checks reject an unknown project ID. A staging restore recovers a representative dataset |
| 3. Identity and roster | Provision admin and three unique leaders; implement server session checks, assignment revocation, roster CRUD and archive | Signed-out visitor and all four staff identities pass the permission matrix through UI, server handlers and direct Supabase queries |
| 4. Meet operations | Configure sports and divisions, implement individual and squad submissions, registration locks, withdrawals and scheduling | Race two entries for a final slot, retry a submission, change a lineup and reschedule a start. Constraints and reports agree |
| 5. Official results | Record sport-specific marks, adjudicate placements, publish revisioned awards and expose public standings | Approved worked examples reconcile exactly. Concurrent corrections yield one official revision. Public pages cannot reveal draft data |
| 6. Dashboards and reports | Deliver leader schedules, results, team performance and scoped exports. Complete admin controls and accessible mobile/public views | Each leader completes an end-to-end scenario on a phone. Downloaded totals match published standings. Revoked users lose private access |
| 7. Production readiness | Rehearse a mock meet, peak leaderboard traffic, outage recovery, key rotation, backups and incident response. Review dependency advisories and error telemetry. Decide release owner and support contacts | Organizer accepts staging; operator verifies restore targets, rollback procedure, production project identity and monitoring before release |

## Verification matrix

For every private operation exercise the owning leader, both other leaders, admin, anonymous visitor and revoked session. Include inserts, nested reads, joins, attempted team reassignment, bulk imports if approved, exports, stale requests and caches. Check that rejected actions produce no partial records. Test public visibility before publication, after correction and after withdrawal. Validate keyboard navigation, readable focus, timezone display and empty schedules.

Release against backward-compatible schema changes first. Rehearse application rollback separately from restoring data; a database restore after meet activity requires a reconciliation plan for intervening results. Use a staged cutover with an operator able to pause writes and preserve the audit trail.

## Live Individual Championship Leaderboard Implementation Sequence

1. **Schema & Migration:** Add `chest_number` to `students`, visibility settings to `sports_honours.announcement` and `meet_settings`. Update `sports_honours.calculate` to return all registered students for Super Admin with detailed tie-break and medal tallies. Update `individual_awards` RPC and `champion_command` visibility toggling with audit logging.
2. **Server & APIs:** Add `/api/admin/leaderboard/individual` for Super Admin with internal/official modes and CSV export. Update `app/api/manage/route.ts` to handle visibility toggles and comprehensive cache invalidation for `individual-awards`. Expose public leaderboard endpoint or helper that verifies public visibility.
3. **Super Admin UI:** Build dedicated `/admin/individual-awards/leaderboard` page with gold/silver/bronze highlights, name/chest search, team filter, pagination, event breakdown, and full student details modal/drawer. Add visibility management section with status, published contributing count, last updated time, and top-three preview.
4. **Public UI:** Build live top-three section on homepage and public awards page with podium layout (2nd left, 1st center, 3rd right), responsive mobile layout, official Wafy brand design, and strict empty/partial states. Completely remove section when visibility is OFF.
5. **Verification & Delivery:** Validate all 21 test scenarios with automated tests, ensure `npm test` passes, verify production build with `npm run build`, and capture desktop and mobile screenshots.

## Schedule Management & Live Programme Tracking Implementation Plan

1. **Database Migration & Official Schedule Import Seed:**
   - Create `supabase/migrations/2026112904_schedule_management.sql`.
   - Create tables `schedule_entries`, `schedule_entry_events`, `schedule_audit`, and add visibility columns to `meet_settings`.
   - Implement `schedule_command(action, payload)` and `get_schedule(is_admin, filter_team)` RPCs.
   - Seed all 22 official schedule entries idempotently with timestamps in Asia/Kolkata timezone.
2. **Core Data Services & Types:**
   - Define TypeScript interfaces in `lib/schedule-types.ts` / `lib/types.ts`.
   - Implement schedule helper functions and cache tags (`schedule`, `public-schedule`) in `lib/schedule.ts`.
   - Add status calculation engine with timezones, status transitions, manual overrides, and calendar-day fallback.
3. **API Routes & Permissions:**
   - Create `/api/admin/schedule` for Super Admin operations (CRUD, import, publish, manual status overrides, draft preview).
   - Create `/api/schedule` for public and role-based consumers with visibility checks and caching.
   - Update `app/api/manage/route.ts` to support schedule setting toggles and invalidations.
4. **Super Admin Schedule Management Page:**
   - Build `/admin/schedule` with clean multi-view navigation: Schedule Overview, All Programmes, Today's Schedule, Live Programmes, Upcoming Programmes, Deadlines, Completed, Drafts, Settings.
   - Build Add/Edit Schedule Entry modal/form with validation, multiple event linkers, duration, and status overrides.
   - Add Schedule Overview widget to Super Admin Dashboard (`app/admin/overview.tsx`).
5. **Public Homepage & Navigation:**
   - Create `app/homepage-schedule.tsx` containing:
     - "Live Now" broadcast-style section with red pulse, angular brand art, and simultaneous live event display.
     - "Coming Up Next" section with live countdown.
     - "Important Deadlines" section with live countdown.
   - Add `/schedule` to public navigation in `app/masthead.tsx`.
   - Implement `/schedule` page (`app/schedule/page.tsx`) with date groups, filters, search, and links to results/fixtures.
6. **Portal Integrations:**
   - Add Schedule tab to Team Manager portal (`app/staff/team-portal.tsx`) with "My Team Events" filter.
   - Add Schedule tab to Draw Admin portal (`app/draw/portal.tsx`).
7. **Testing & Visual Review:**
   - Write comprehensive test suite `tests/schedule.test.mjs` verifying all 30 mandatory scenarios.
   - Run full test suite (`npm test`) and typecheck (`npm run typecheck`).
   - Run production build (`npm run build`).
   - Launch application and capture desktop & mobile screenshots across all views.

## Football & Volleyball Multiple Group Registration System Plan

1. **Database Schema & Constraints:**
   - Migration `2026113001_multi_group_registration.sql`.
   - Add `max_groups` to `events` (default 1, Football=2, Volleyball=2, Football group_size=10, Volleyball group_size=8).
   - Update default trigger `event_registration_defaults()`.
   - Add `group_label` to `entries` (default 'A').
   - Replace unique index `one_team_group_per_event` with `one_team_group_per_event_and_label`.
   - Update `meet_command_before_participation` to accept `group_label`, enforce `max_groups`, and validate group sizes.
   - Update `sports_draw.roster` to return `group_label` and competitor name "Team — Group A/B".
   - Update `sports_draw.generate` opening round clash avoidance.
2. **Backend API & Type Definitions:**
   - Update `lib/types.ts` for `SportEvent.max_groups` and `Entry.group_label`.
   - Update `app/api/manage/route.ts` to pass `group_label`.
3. **Team Manager Registration UI:**
   - In `app/staff/registration.tsx` and `app/staff/team-portal.tsx`:
     - Render Group A and Group B sections/tabs for multi-group events.
     - Student selection indicates and prevents selecting students already registered in the other group ("Already registered in Group A").
     - Independent group saving, completion tracking, and management.
4. **Super Admin Management & Scoring:**
   - Admin view displays both groups with status, member counts, and details.
   - Result Desk displays and allows selecting "Team — Group A" and "Team — Group B" on podium.
   - Championship calculations aggregate both group points to the parent team.
   - Tie-break points assign to actual members of placing group.
5. **Testing & Verification:**
   - Automated tests in `tests/multi-group-registration.test.mjs` covering all 20 mandatory scenarios.
   - Run `npm test` and `npm run build`.
