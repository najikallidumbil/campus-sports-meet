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
