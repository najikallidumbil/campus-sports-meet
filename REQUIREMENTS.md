# Campus Sports Meet requirements

## Approved starter scope

Build one meet lasting one or two days. Start with Team 1, Team 2 and Team 3 and allow admin renaming without changing logins. Provide separate email/password accounts for each leader and one Super Admin. Implement student and event creation and individual and team registration. Publish team standings and student top scorers. Defer sport-specific rules and points configuration. The remaining operational requirements below describe later milestones.

## Users and acceptance criteria

| Actor | Required workflow | Observable acceptance condition |
|---|---|---|
| Super Admin | Provision and revoke leaders, administer all teams and students, configure events and rules, manage entries, schedules, results, publication and reporting | An admin can correct an entry or result, identify who changed it and reconcile the standings |
| Team Leader | Sign in with a distinct account, view own roster, enter individuals and team lineups, review schedules, results, reports and performance | Each of three leaders sees their team dashboard. Changing a URL, form value, export filter or database request cannot expose or change another team's private records |
| Visitor | View public leaderboard without signing in | Published totals and ranks are visible in a signed-out browser. Draft scores and private student details stay restricted |

## Meet operations

The proposed leader dashboard opens with registration status, upcoming events and current team points. Only the Super Admin can add or remove students. Removing a participant from an event leaves the student on the team roster. Roster edits must preserve historical entries. Registration must validate event eligibility, deadlines, quotas, duplicate entries and lineup size on submission. The dashboard must explain rejection and permit correction while entries are open. Admin overrides require a reason and audit record.

Leaders read their own entries, event times and venues, result status, points by event and a team report. Super Admin controls schedule changes and result publication. Pair provisional results with their round and status. Replacing a published result must update points once and preserve the earlier decision. Show tied ranks according to the approved rule. Distinguish a completed zero-point event from one awaiting results.

## Questions for the meet organizer

1. What are the three teams, who owns each login and who provisions, recovers or replaces leader and admin accounts? Is MFA required?
2. Which sports, divisions and formats are in scope (timed finals, field attempts, heats, relays, knockout or league fixtures)? Which units, precision, advancement and scheduling rules apply?
3. Which student identifiers, eligibility categories, cross-event limits, roster sizes, substitutes, entry deadlines and approval or withdrawal rules apply?
4. What placement points, relay multipliers, tie breaks, DNS/DNF/disqualification and appeal or correction rules govern official standings? Supply one worked tie and one team-event example.
5. Which names, schedules and results may be public? Which report columns and formats, languages, accessibility requirements, retention period and export permissions are required?
6. Is this a single meet or a recurring series? Confirm meet timezone, expected peak traffic, hosting owner, budget, launch date and acceptable downtime/data loss.

These answers govern scope and acceptance fixtures. Proposed defaults in the design await organizer approval.

## Approved competition rules

Categories A and B are individual and C is team-based. Initial podium points are 15/10/5, 12/8/4 and 30/20/10 respectively. Limits are administrator settings. Only official awards count, once per winning entry. Equal totals share rank. Public result cards use existing winner names and photos.

## Registration policy

Each team has two places per A event and three per B event by default. With three existing teams this gives six and nine places respectively. A team may enter one group per C event. Relay groups have four players, Tug of War eight, Football eleven, Volleyball six and Badminton (Doubles) two. Save incomplete groups privately and score only finalized entries. Meet-wide registration closure takes precedence over event settings. Student event limits remain optional.

## Result publication

Admins can save private corrections, preview the public card, publish one event or an atomic batch of completed drafts, withdraw publication and delete an incorrect result. Track the actor, status, timestamps and changes. Managers and visitors share the official results projection. Unpublished choices and editing metadata stay private.

## Registration control

An event accepts manager changes only inside every applicable time window and while the global, category and event switches are open. Opening is inclusive and closing exclusive. Operators enter times in Asia/Kolkata. Global reopening preserves narrower switches and deadlines. Closed lineups remain visible. Confirmed admin overrides are audited and retain all eligibility, team-scope and official-result protections.

## Opponent fixtures

The DRAW_ADMIN assignment permits fixture work only, after initial password rotation. Default events are Chess, Arm Wrestling, Football, Volleyball, Tug of War and Badminton (Doubles). Super Admin configures knockout or single round robin, authorizes revisions and publishes match advancement. Draws use finalized entries after registration closes. Publication of fixtures or individual match winners never changes championship awards.

Super Admin standings include official, draft-only, projected and comparison modes. A pending correction replaces the published event in projections. All private standings and exports require the current Super Admin assignment. The portal uses dedicated module pages.

Each student has four Category A places excluding Marathon, three Category B places and unlimited Category C places by default. Super Admin may configure limits and exemptions. Saved group selections reserve participation. Existing over-limit students may withdraw or retain entries.

Individual Champion ranks students by eligible Category A points excluding the catalog Marathon, then combined B/C podium credits of 3/2/1 per student. A unique champion requires finalized relevant results and Super Admin publication. Sprinter and Stamina follow the official 100m and Marathon first places automatically.
