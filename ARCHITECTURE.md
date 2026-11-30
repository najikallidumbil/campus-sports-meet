# Architecture and reference review

## Sports application design

Use a Next.js TypeScript application with separate public, leader and admin route groups and a sports-only Supabase project. Keep a single application and database for the three teams. An authenticated assignment selects each leader's dashboard. Scope every private query and mutation to that assignment on the server and independently in Postgres. Route redirects and sidebar visibility provide navigation only.

Group features by roster, entries, schedule, scoring, publication and reporting. Route handlers or server actions verify the session, validate input, resolve the active assignment and invoke the domain operation using the caller's database identity. Keep invariants involving multiple rows inside a database transaction. Shared presentational components accept scoped view models. Reports and dashboard totals use the same published award records.

Use invite-based Supabase Auth with individual credentials, password recovery and an explicit deactivation flow. Verify the session on every private server entry point. Restrict Auth administration credentials to server-side account provisioning. Require fresh authorization for role changes. Mark private pages and downloads uncached across users. Cache public standings by meet and publication revision; invalidate on correction or withdrawal.

A sports-only preview points to sports staging, and production points to a separately provisioned sports production project. Validate configured project references against an environment allowlist. Collect sanitized request errors, publish failures and latency. Preserve audit events separately from operational logs. Set recovery and retention targets with the organizer.

## Single-meet implementation

The staff workspace embeds event registration, admin configuration and result management. The existing management route verifies the Supabase session, checks role and invokes meet_command with the caller's token. Published awards feed both the existing standings and the public result projections. The signed-out scoreboard refreshes visible pages every 30 seconds. Result versions guard against stale podium edits and scoring-rule changes.

## Individual Championship Leaderboard Architecture

The Individual Championship Leaderboard provides real-time ranking calculations with strict Super Admin visibility control.

1. **Dual Viewing Modes:** The calculation engine supports `projected=true` (internal mode: incorporates latest uncommitted drafts and corrections for admin preview) and `projected=false` (official mode: restricted to published awards).
2. **Access & Boundary Defense:**
   - Database layer: `individual_awards()` and `public_individual_leaderboard()` RPCs enforce that draft rankings and management data require `sports_admin()`. Unauthenticated callers receive only officially published top-three entries when `public_leaderboard` visibility is enabled, or an empty set when disabled.
   - API layer: `/api/admin/leaderboard/individual` requires an active Super Admin session. Public endpoints verify visibility in the database before returning data, and cache tags (`individual-awards`, `official-board`) are invalidated atomically on result mutations and visibility toggles.
   - Frontend layer: When visibility is OFF, the public individual championship section is completely removed from the DOM (no empty shells or placeholder gaps).
3. **Auditability & Persistence:** Public visibility state is stored in `sports_honours.announcement` and `meet_settings` across deployments and server restarts. Every visibility change is logged to `sports_honours.history`.
4. **Decoupled Honours:** Live leaderboard standings are calculated continuously and dynamically from published event results without altering or bypassing the explicit, audited publication workflow for the final Individual Champion, Sprinter, or Stamina awards.

## Schedule Management and Realtime Programme Tracking Architecture

1. **Dual-Layer Versioning:**
   - Schedule entries store published state directly on `schedule_entries`.
   - Editing an already-published entry supports private draft changes without altering public representations until explicitly published.
   - Unpublishing instantly isolates the entry from public and role-scoped read projections.
2. **Synchronized Time Engine & Client Ticking:**
   - Time calculations occur relative to `Asia/Kolkata` (IST).
   - Server returns the verified server timestamp alongside schedule payloads.
   - Client applications calculate status offsets and countdowns using a single global shared interval timer rather than separate per-card timers.
   - Browser visibility change listeners (`document.onvisibilitychange`) immediately recalculate statuses upon tab focus restoration to prevent stale status drifts without hammering backend APIs.
3. **Multi-Event Mapping & Session Grouping:**
   - Combined sessions (e.g. Swimming, Cricket & Stump Throw, Athletics) map through `schedule_entry_events` to one or more catalog sports events.
   - Schedule entries preserve original official titles even when sub-events (Cricket, Penalty Shootout) are flagged as uncatalogued exhibition or recreational components.
4. **Role Isolation & Visibility Defense:**
   - RLS strictly isolates draft entries to Super Admin (`sports_admin()`).
   - Team Managers receive filtered views (`My Team Events` based on `entries` belonging to `staff.team_id`) strictly over published entries.
   - Draw Admins access published entries to cross-link fixtures without modification permissions.
   - Public visibility controls in `meet_settings` gate `/api/schedule` and homepage widgets (`Live Now`, `Coming Up Next`, `Important Deadlines`). When toggled OFF, endpoints return HTTP 404 or empty sets, preventing data leakage through direct URL inspection.

## Arts Fest repository map

The reference uses Next.js App Router route groups for login and the dashboard. Admin and captain pages share a dashboard layout; judges, timers and public schedules have separate entry points. The API tree divides admin publishing and judge management, judge evaluations and public results/schedule. Shared clients and utilities live in lib, database types in types and incremental SQL in supabase/migrations. The root also contains static assets, scratch inspection scripts, TypeScript, ESLint, Tailwind and an npm lockfile. [Reference repository](https://github.com/mohdshuhaib/wafycampusfest)

Admin screens cover teams, students, events, participations, replacements, schedule, scoring, leaderboard, overview and reports. Captain screens distinguish participants, event participations and status. The sports dashboard should preserve the distinction between roster membership and acceptance into a particular event. Payments, topics, seating, code letters and judge assignments are arts-specific workflows outside the stated sports scope.

The component tree separates UI primitives, dashboard sidebar, team cards and dialogs, student forms and CSV import, participant and event status tabs, reporting sheets, team performance and scoring boards. Reuse the table, dialog and status-tab interaction patterns. Rebuild the underlying data adapters against the sports schema. Evaluate import, photo and print requirements before porting those features.

The migration sequence begins with an initial schema, then changes section eligibility, images, landing assets, event categories, scoring and registration locks. Subsequent migrations cover durations, contacts, topics and policies, schedules and multi-slot timers, event visibility, seating, judge evaluations, publication, public participant/team reads, multiple group participations, schedule stage, group labels and results locking. The final migrations show why a sports entry needs its own identity distinct from its team and event. Publication and edit locks serve different purposes. Sports rules and public data access require a fresh baseline.

# Source-level findings

Reviewed snapshot cf5d3b6744dae9e8aaccb0a7539252db92e391f6. Findings below describe the checked-in application and its 24 SQL migrations. Deployed grants, applied migration history, service-key configuration and production behavior were outside this static review. [Pinned source tree](https://github.com/mohdshuhaib/wafycampusfest/tree/cf5d3b6744dae9e8aaccb0a7539252db92e391f6)

**Runtime and dependencies.** The manifest specifies Next ^16.2.10, React 19.2.0, TypeScript 5, Tailwind 4, Supabase JS ^2.86 and Supabase SSR ^0.8. Radix and Lucide provide controls and icons, Recharts drives dashboard charts, and jsPDF, AutoTable and xlsx support reports and spreadsheets. Its scripts cover development, build, start and lint. Treat these as reference version ranges. Review the new lockfile and dependency advisories during implementation.

**Identity and ownership.** The login page calls signInWithPassword, then reads profiles. A profile references auth.users and carries role and team_id. The proxy refreshes cookies, verifies the user and redirects protected page groups by role. In the initial schema, role and team helper functions underpin RLS. Admin manages students; captains initially read students on their team and can insert or remove their team's registrations while open. The later judge feature adds a third authenticated workflow. The sports application restricts student creation and removal to the Super Admin in both the staff API and database policies.

**Roster and registration.** Students carry team, chest number, class and section. Participations join team and event to an optional student; a null student represents a group entry or team result. The baseline has partial unique indexes, a team-consistency trigger, grade settings, section limits, app configuration, finance and asset tables. Later migrations relax the single group constraint and add group labels. The captain event matrix combines category locks, team overrides and section limits, and writes individual or team participations through the browser client.

**Scoring and display.** event-scorer.tsx combines placement and performance-grade points, awards grade-only points to some non-winners, and persists points_earned. Group results are stored on team participation rows while individual rows are reset. The public results route accumulates published entries by team and category, deducts penalties with a floor of zero and builds individual standings. The admin dashboard separately reads team and participation data for medal counts and charts. Sports reports should identify the official publication revision so totals can be reconciled across screens.

| Static finding and source | Consequence | Sports design response |
|---|---|---|
| High. The admin publication handler reads and writes through createAdminClient without a caller role check. The proxy checks page prefixes. See app/api/admin/publish-event/route.ts, lib/supabase-admin.ts and proxy.ts | With a service key configured, publication management can cross the intended privilege boundary | Verify admin identity at the operation and database boundaries. Fail closed on missing credentials |
| High. The November 20 public-select migration adds unconditional anonymous and authenticated SELECT policies on students, teams and participations | Where table grants permit, private roster and unpublished participation rows become readable regardless of earlier team policies | Expose a minimal publication projection and test effective grants and combined policies |
| High. The team scorer deletes group records, resets individual rows and writes replacement awards in separate requests | A failed save can erase prior group entries or leave an event partially scored | Separate entry identity from results and commit complete result revisions atomically |
| Publication helpers merge a JSON asset list and event flags, then rewrite the flags in multiple operations with incomplete error handling | Concurrent publications can overwrite each other. A failed withdrawal can reappear in the union | Use one current revision pointer, transactional writes and conflict detection |
| Captain team withdrawal in the events page removes every null-student row for the team/event and updates local state before checking success | Multiple squads can be removed together, or the screen can show a withdrawal the database rejected | Withdraw by entry ID, verify the affected row and refresh confirmed state |
| The public results route treats a positive net score as evidence of results and assigns rank by array index | A published zero-point meet uses the hard-coded default order. Equal totals receive different ranks without a sporting tie-break | Track publication explicitly and apply organizer-approved tie rules |


## Football & Volleyball Multi-Group Architecture
1. **Dynamic Group Limits & Sizing:**
   - `events` holds `max_groups integer not null default 1 check(max_groups in (1, 2))`.
   - Football and Volleyball configure `max_groups = 2`, with `group_size = 10` (Football) and `group_size = 8` (Volleyball). All other Category C events maintain `max_groups = 1`.
2. **Group Entity & Uniqueness:**
   - `entries` table stores `group_label text not null default 'A' check(group_label in ('A', 'B'))`.
   - Unique constraint `(event_id, team_id, group_label)` ensures each parent team can have at most one Group A and one Group B per event. Events with `max_groups = 1` enforce `group_label = 'A'`.
   - Unique student constraint: `entry_members(event_id, student_id)` composite primary key guarantees in PostgreSQL engine that no student can be registered in both Group A and Group B of the same event.
3. **Draws, Knockouts & Progression:**
   - Up to 6 groups compete per event. `sports_draw.roster` formats multi-group entries as `t.name || ' — Group ' || r.group_label` with distinct `entry_id` as entrant tokens.
   - Bracket generation (`sports_draw.generate`) avoids pairing Group A and Group B of the same parent team in the opening round where width permits.
4. **Scoring Invariant:**
   - Both groups from the same parent team accumulate Category C placement points (1st: 30, 2nd: 20, 3rd: 10) into the parent team's total in the Overall Championship.
   - Tie-break points (3/2/1) are restricted strictly to students who are members of that specific placing group entry.
