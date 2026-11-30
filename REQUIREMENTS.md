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

Each team has two places per Category A event, three places for Sudoku and Category B Swimming events (Swimming Freestyle, Swimming Backstroke), and two places for all other Category B events by default.

### Category C Multi-Group Rules (Football, Volleyball & Badminton)
- **Football:** Category C, Group size: 10 students, max 2 groups per main team (Group A and Group B), max 20 distinct students per main team, up to 6 groups across all 3 teams.
- **Volleyball:** Category C, Group size: 8 students, max 2 groups per main team (Group A and Group B), max 16 distinct students per main team, up to 6 groups across all 3 teams.
- **Badminton (Doubles):** Category C, Group size: 2 students, max 2 groups per main team (Group A and Group B), max 4 distinct students per main team, up to 6 groups across all 3 teams.
- **Other Category C events:** Unaltered. Exactly one group per team (Tug of War: 8, 4×100m Relay: 4, 4×200m Relay: 4, Relay Swimming: 4).
- **Single Event Records:** Football and Volleyball remain single event records in `events` (do NOT create Football A/B or Volleyball A/B as separate events).
- **Strict Duplicate Prevention:** A student registered in Group A cannot join Group B of the same event (enforced at frontend, backend, and DB level). A student CAN participate in both Football and Volleyball. If removed from Group A, the student immediately becomes eligible for Group B.
- **Confirmed Overall Championship Scoring:** Both groups from the same parent team are independently eligible to win positions and contribute their Category C points (1st: 30 pts, 2nd: 20 pts, 3rd: 10 pts) to the parent team's total. E.g., 1st + 3rd = 40 pts, 1st + 2nd = 50 pts, 2nd + 3rd = 30 pts. Maximum points a team can earn from one event is 50 pts.
- **Overall Championship Leaderboard:** Continues displaying ONLY the 3 main teams (all points aggregate under the parent team).
- **Individual Championship Tie-Breaks:** Tie-break points (1st: 3 pts, 2nd: 2 pts, 3rd: 1 pt) are awarded ONLY to actual registered members of the winning group.
- **Draws & Fixtures:** Up to 6 competing groups per event. Competitor labels: "Team Name — Group A" and "Team Name — Group B". Both groups can progress independently and can compete against each other if bracket progression requires.

Save incomplete groups privately and score only finalized entries. Meet-wide registration closure takes precedence over event settings. Student event limits remain optional.

## Result publication

Admins can save private corrections, preview the public card, publish one event or an atomic batch of completed drafts, withdraw publication and delete an incorrect result. Track the actor, status, timestamps and changes. Managers and visitors share the official results projection. Unpublished choices and editing metadata stay private.

## Registration control

An event accepts manager changes only inside every applicable time window and while the global, category and event switches are open. Opening is inclusive and closing exclusive. Operators enter times in Asia/Kolkata. Global reopening preserves narrower switches and deadlines. Closed lineups remain visible. Confirmed admin overrides are audited and retain all eligibility, team-scope and official-result protections.

## Opponent fixtures

The DRAW_ADMIN assignment permits fixture work only, after initial password rotation. Default events are Chess, Arm Wrestling, Football, Volleyball, Tug of War and Badminton (Doubles). Super Admin configures knockout or single round robin, authorizes revisions and publishes match advancement. Draws use finalized entries after registration closes. Publication of fixtures or individual match winners never changes championship awards.

Super Admin standings include official, draft-only, projected and comparison modes. A pending correction replaces the published event in projections. All private standings and exports require the current Super Admin assignment. The portal uses dedicated module pages.

Each student has four Category A places excluding Marathon, three Category B places and unlimited Category C places by default. Super Admin may configure limits and exemptions. Saved group selections reserve participation. Existing over-limit students may withdraw or retain entries.

Individual Champion ranks students by eligible Category A points excluding the catalog Marathon, then combined B/C podium credits of 3/2/1 per student. A unique champion requires finalized relevant results and Super Admin publication. Sprinter and Stamina follow the official 100m and Marathon first places automatically.

## Live Individual Championship Leaderboard & Public Visibility

### Competition Rules & Ranking Priority
1. Category A Primary Championship Points: 1st Place: 15 pts, 2nd Place: 10 pts, 3rd Place: 5 pts. Marathon is completely excluded from Individual Championship calculations and continues contributing only to team championship points and the Stamina Award.
2. Category B and C Tie-Breaking Points: When two or more students have equal Category A points, 1st Place: 3 pts, 2nd Place: 2 pts, 3rd Place: 1 pt in Category B and C events. For Category C group events, tie-breaking points are assigned to each registered member. Duplicate points for the same student and event are prevented.
3. Sorting Priority: 1) Category A points descending; 2) Combined Category B & C tie-breaking points descending. Category A and tie-breaking points are never summed into a single score. Lower Category A points never overtake higher Category A points. Students with identical scores share equal ranks and unresolved ties are flagged.

### Super Admin Leaderboard
- A dedicated Individual Championship Leaderboard displays all registered students in ranking order.
- Columns include Rank, Student Profile Photo, Student Name, Chest Number (if available), Team Name, Category A Points, Category B Points, Category C Points, Combined Tie-Breaking Points, 1st/2nd/3rd Place counts, and View Details.
- Top three students are highlighted with refined gold, silver, and bronze accents.
- Features include student name search, chest number search, team filter, pagination, event breakdown, and detailed modal/drawer for each student's contributing events.
- Modes: "All Results" (internal, includes draft results and pending corrections) and "Published Results Only" (official, published results only).

### Public Individual Championship (Top Three Only) & Visibility Control
- A live top-three section on the public homepage immediately below Overall Team Championship and on the public Awards page shows only current 1st, 2nd, and 3rd-ranked students based on published results.
- If fewer than 3 students have eligible Category A points, display only available ranked students. If none have eligible points, show a pending state without artificial leaders.
- A persistent Super Admin ON/OFF toggle controls public visibility. When OFF, public individual leaderboard UI and API access are completely hidden while internal calculations and Super Admin views continue uninterrupted. Default is OFF for fresh setups.
- Live leaderboard standings are ongoing and independent of the final Individual Champion announcement, Sprinter Award, and Stamina Award.

## Official Schedule Management & Automatic Live Programme Tracking

### Meet Period & Official Schedule
- Championship: WCSU CAMPUS SPORTS MEET 2026.
- Official Dates: 28 November 2026 to 13 December 2026.
- Timezone: Asia/Kolkata (Indian Standard Time - IST).
- Official 22 Schedule Entries spanning Sports Competitions, General Programmes, and Deadlines.
- Official instruction: "WCSU SPORTS COMMITTEE • All participants are requested to report on time."

### Schedule Entry Types
1. **Sports Competition:** Track and field events, field games, racket sports, mind games, and combined sessions (e.g., Chess, Plank, Badminton, Push-up, Long Jump, High Jump, Volleyball, Marathon, Cricket & Stump Throw, Swimming, Triple Jump, Football & Penalty Shootout, Athletics).
2. **General Programme:** Official non-scored ceremonies and gatherings (Team Sitting, Team Gathering, Logo Reveal, Jersey Revealing).
3. **Deadline:** Administrative cutoffs with dedicated countdowns (Entry Form Submission Deadline, Replacement Deadline, Athletics Entry Form Deadline). Deadlines never render as live sports competitions and never automatically lock registrations without explicit administrative configuration.

### Status Engine & Time Transitions
- Automatic time-based transitions: `Upcoming`, `Scheduled Today (Time TBA)`, `Live Now`, `Scheduled Ended`, `Awaiting Completion Confirmation`, `Completed`, `Delayed`, `Postponed`, `Cancelled`, `Result Published`.
- Multi-event sessions (e.g., Swimming, Cricket & Stump Throw, Football & Penalty Shootout) allow linking to multiple catalog events. A session only marks Result Published when all linked events are published.
- Simultaneous live events run concurrently (e.g. Chess & Plank on 1 Dec 9:00 PM; Jersey Revealing, Push-up, Long Jump on 7 Dec 4:30 PM).
- End of Day Fallback: If an ending time is unspecified, the programme remains live until manually ended or automatically transitions at the end of the local calendar day (23:59:59 IST) to `Awaiting Completion Confirmation` to prevent lingering live states.
- Manual status overrides take precedence: Start Now, Delayed, Resume, Extend Duration, End Live, Completed, Postpone, Cancel, Restore Automatic.

### Access Control & Visibility
- Super Admin possesses full CRUD, draft/published versioning, manual status overrides, and visibility management.
- Team Managers receive read-only access to published schedule entries with a "My Team Events" registration filter.
- Draw Admin receives read-only access to published schedule entries linked to fixtures.
- Public homepage presents "Live Now", "Coming Up Next", and "Important Deadlines" with persistent ON/OFF visibility controls in `meet_settings`. When OFF, DOM nodes and API exposure are completely eliminated.
- Dedicated public `/schedule` page provides chronological date grouping, category/type filters, search, and links to published results and fixtures.
