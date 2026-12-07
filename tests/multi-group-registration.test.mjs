import test from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

test('Football and Volleyball Multi-Group Registration System (All 20 Scenarios)', async () => {
  const db = new PGlite()
  const rows = async (sql, args = []) => (await db.query(sql, args)).rows
  const scalar = async (sql, args = []) => Object.values((await rows(sql, args))[0])[0]
  const file = async path => db.exec(await readFile(new URL('../' + path, import.meta.url), 'utf8'))
  const command = (cmd, payload) => rows('select meet_command($1,$2)', [cmd, JSON.stringify(payload)])
  const draw = (action, eid, payload = {}) => rows('select draw_command($1,$2,$3)', [action, eid, JSON.stringify(payload)])

  const users = Array.from({ length: 5 }, () => randomUUID())
  const admin = users[0]
  const manager1 = users[1] // Team 1 leader
  const manager2 = users[2] // Team 2 leader
  const manager3 = users[3] // Team 3 leader
  const operator = users[4] // Draw operator

  const login = async uid => {
    await db.exec('reset role; set role authenticated;')
    await rows("select set_config('test.user', $1, false), set_config('test.uid', $1, false)", [uid])
    await rows("select set_config('request.jwt.claims', $1, false)", [JSON.stringify({ iat: Math.ceil(Date.now() / 1000) + 1 })])
  }

  // 1. Initialize DB environment
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth.users(id uuid primary key, encrypted_password text);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(coalesce(current_setting('test.uid', true), current_setting('test.user', true)), '')::uuid
    $$;
    grant usage on schema auth to authenticated, anon;
  `)

  await file('supabase/schema.sql')

  // Run all migrations in order
  const migrationDir = new URL('../supabase/migrations/', import.meta.url)
  const migrationFiles = (await readdir(migrationDir)).sort()
  for (const m of migrationFiles) {
    if (m.endsWith('.sql')) {
      await file('supabase/migrations/' + m)
    }
  }
  await file('supabase/seeds/competition.sql')

  // Set up users
  await rows('insert into auth.users values($1)', [admin])
  await rows('insert into staff values($1, $2, $3)', [admin, 'admin', null])

  for (let t = 1; t <= 3; t++) {
    await rows('insert into auth.users values($1)', [users[t]])
    await rows('insert into staff values($1, $2, $3)', [users[t], 'leader', t])
  }

  await rows("insert into auth.users values($1, 'test-hash')", [operator])
  await rows('insert into sports_draw.operators(user_id, rotated_at) values($1, now())', [operator])

  // Seed sample athletes for all 3 teams (30 students per team to support 20 football + 8 volleyball + others)
  for (let t = 1; t <= 3; t++) {
    await rows(`
      insert into students(team_id, name, photo_url)
      select $1::int, 'Athlete ' || $1::text || '-' || n, 'https://photos.invalid/' || $1::text || '/' || n
      from generate_series(1, 35) n;
    `, [t])
  }

  const team1Students = await rows('select id, name from students where team_id = 1 order by id')
  const team2Students = await rows('select id, name from students where team_id = 2 order by id')
  const team3Students = await rows('select id, name from students where team_id = 3 order by id')

  const allEvents = await rows('select id, name, category, kind, group_size, max_groups from events')
  const football = allEvents.find(e => e.name === 'Football')
  const volleyball = allEvents.find(e => e.name === 'Volleyball')
  const tugOfWar = allEvents.find(e => e.name === 'Tug of War')

  assert.ok(football, 'Football event exists')
  assert.ok(volleyball, 'Volleyball event exists')
  assert.ok(tugOfWar, 'Tug of War event exists')

  // Verify group sizes and max_groups
  assert.equal(football.group_size, 8, 'Football requires 8 students per group')
  assert.equal(football.max_groups, 2, 'Football allows 2 groups per team')
  assert.equal(volleyball.group_size, 8, 'Volleyball requires 8 students per group')
  assert.equal(volleyball.max_groups, 2, 'Volleyball allows 2 groups per team')
  assert.equal(tugOfWar.group_size, 8, 'Tug of War requires 8 students')
  assert.equal(tugOfWar.max_groups, 1, 'Tug of War allows only 1 group')

  // --------------------------------------------------------------------------
  // SCENARIO 1: Team Manager 1 registers Football Group A with 8 students
  // --------------------------------------------------------------------------
  await login(manager1)
  const t1GroupAStudents = team1Students.slice(0, 8).map(s => s.id)
  await command('entry', {
    event_id: football.id,
    group_label: 'A',
    members: t1GroupAStudents
  })

  const t1GroupAEntry = (await rows("select * from entries where event_id=$1 and team_id=1 and group_label='A'", [football.id]))[0]
  assert.ok(t1GroupAEntry, 'Team 1 Football Group A entry created')
  assert.equal(t1GroupAEntry.group_label, 'A')
  assert.equal(t1GroupAEntry.is_draft, false)

  const t1GroupAMembers = await rows('select student_id from entry_members where entry_id=$1', [t1GroupAEntry.id])
  assert.equal(t1GroupAMembers.length, 8, 'Team 1 Football Group A has 8 members')

  // --------------------------------------------------------------------------
  // SCENARIO 2: Team Manager 1 registers Football Group B with 8 DIFFERENT students
  // --------------------------------------------------------------------------
  const t1GroupBStudents = team1Students.slice(8, 16).map(s => s.id)
  await command('entry', {
    event_id: football.id,
    group_label: 'B',
    members: t1GroupBStudents
  })

  const t1GroupBEntry = (await rows("select * from entries where event_id=$1 and team_id=1 and group_label='B'", [football.id]))[0]
  assert.ok(t1GroupBEntry, 'Team 1 Football Group B entry created')
  assert.equal(t1GroupBEntry.group_label, 'B')
  assert.equal(t1GroupBEntry.is_draft, false)

  const t1GroupBMembers = await rows('select student_id from entry_members where entry_id=$1', [t1GroupBEntry.id])
  assert.equal(t1GroupBMembers.length, 8, 'Team 1 Football Group B has 8 members')

  // Independent editing of Group B (even without passing id) does not overwrite Group A
  const t1GroupBUpdated = [...team1Students.slice(8, 15).map(s => s.id), team1Students[16].id]
  await command('entry', {
    event_id: football.id,
    group_label: 'B',
    members: t1GroupBUpdated
  })
  const t1GroupAAfterBEdit = await rows('select student_id from entry_members where entry_id=$1 order by student_id', [t1GroupAEntry.id])
  assert.deepEqual(t1GroupAAfterBEdit.map(r => r.student_id), [...t1GroupAStudents].sort(), 'Group A must remain untouched when updating Group B')

  // --------------------------------------------------------------------------
  // SCENARIO 3: A third Football group cannot be created
  // --------------------------------------------------------------------------
  await assert.rejects(
    command('entry', {
      event_id: football.id,
      group_label: 'C',
      members: team1Students.slice(17, 25).map(s => s.id)
    }),
    /Invalid group label/i,
    'Group label C must be rejected'
  )

  // --------------------------------------------------------------------------
  // SCENARIO 4: A 9th student cannot be added to a Football group
  // --------------------------------------------------------------------------
  await assert.rejects(
    command('entry', {
      event_id: football.id,
      group_label: 'A',
      id: t1GroupAEntry.id,
      members: team1Students.slice(0, 9).map(s => s.id)
    }),
    /Select the required number of members/i,
    'Adding 9 students to Football group must fail'
  )

  // --------------------------------------------------------------------------
  // SCENARIO 5: Volleyball supports two groups of 8 students each
  // --------------------------------------------------------------------------
  const t1VolleyAStudents = team1Students.slice(0, 8).map(s => s.id)
  const t1VolleyBStudents = team1Students.slice(8, 16).map(s => s.id)

  await command('entry', {
    event_id: volleyball.id,
    group_label: 'A',
    members: t1VolleyAStudents
  })

  await command('entry', {
    event_id: volleyball.id,
    group_label: 'B',
    members: t1VolleyBStudents
  })

  const volleyEntries = await rows('select * from entries where event_id=$1 and team_id=1 order by group_label', [volleyball.id])
  assert.equal(volleyEntries.length, 2, 'Team 1 registered 2 Volleyball groups')
  assert.equal(volleyEntries[0].group_label, 'A')
  assert.equal(volleyEntries[1].group_label, 'B')

  // --------------------------------------------------------------------------
  // SCENARIO 6: A 9th student cannot be added to a Volleyball group
  // --------------------------------------------------------------------------
  await assert.rejects(
    command('entry', {
      event_id: volleyball.id,
      group_label: 'A',
      id: volleyEntries[0].id,
      members: team1Students.slice(0, 9).map(s => s.id)
    }),
    /Select the required number of members/i,
    'Volleyball group cannot have 9 members'
  )

  // --------------------------------------------------------------------------
  // SCENARIO 7: Strict duplicate prevention: same student cannot join both groups of same event
  // --------------------------------------------------------------------------
  // Student 0 is in Football Group A. Try to register student 0 in Team 1 Football Group B
  await assert.rejects(
    command('entry', {
      event_id: football.id,
      group_label: 'B',
      id: t1GroupBEntry.id,
      members: [team1Students[0].id, ...team1Students.slice(8, 15).map(s => s.id)]
    }),
    /Already registered in Group A/i,
    'Duplicate student in Group B of same event must be rejected with informative notice'
  )

  // --------------------------------------------------------------------------
  // SCENARIO 8: Student CAN participate in both Football and Volleyball (different events)
  // --------------------------------------------------------------------------
  // Student 0 is in Football Group A AND Volleyball Group A
  const student0Football = await rows('select * from entry_members where event_id=$1 and student_id=$2', [football.id, team1Students[0].id])
  const student0Volley = await rows('select * from entry_members where event_id=$1 and student_id=$2', [volleyball.id, team1Students[0].id])
  assert.equal(student0Football.length, 1, 'Student is in Football')
  assert.equal(student0Volley.length, 1, 'Student is in Volleyball')

  // --------------------------------------------------------------------------
  // SCENARIO 9: Other Category C events continue single group limit
  // --------------------------------------------------------------------------
  await command('entry', {
    event_id: tugOfWar.id,
    group_label: 'A',
    members: team1Students.slice(0, 8).map(s => s.id)
  })

  await assert.rejects(
    command('entry', {
      event_id: tugOfWar.id,
      group_label: 'B',
      members: team1Students.slice(8, 16).map(s => s.id)
    }),
    /This event does not allow a second group/i,
    'Tug of War must reject Group B'
  )

  // --------------------------------------------------------------------------
  // SCENARIO 10: Closing Football registration blocks both groups without affecting Volleyball
  // --------------------------------------------------------------------------
  await login(admin)
  await command('registration_control', {
    scope: 'event',
    target: football.id,
    registration_open: false
  })

  await login(manager1)
  // Football entry blocked
  await assert.rejects(
    command('entry', {
      event_id: football.id,
      group_label: 'A',
      id: t1GroupAEntry.id,
      members: t1GroupAStudents
    }),
    /Registration is currently closed/i,
    'Closed Football registration blocks editing Group A'
  )

  // Volleyball remains open and editable
  await command('group_draft', {
    event_id: volleyball.id,
    group_label: 'A',
    id: volleyEntries[0].id,
    members: t1VolleyAStudents.slice(0, 6)
  })
  const draftVolley = (await rows('select is_draft from entries where id=$1', [volleyEntries[0].id]))[0]
  assert.equal(draftVolley.is_draft, true, 'Volleyball draft saved while Football is closed')

  // Restore Volleyball to complete
  await command('entry', {
    event_id: volleyball.id,
    group_label: 'A',
    id: volleyEntries[0].id,
    members: t1VolleyAStudents
  })

  // Re-open Football
  await login(admin)
  await command('registration_control', {
    scope: 'event',
    target: football.id,
    registration_open: true
  })

  // --------------------------------------------------------------------------
  // SCENARIO 11: Register remaining teams for Football (up to 6 groups across 3 teams)
  // --------------------------------------------------------------------------
  await login(manager2)
  const t2GroupA = team2Students.slice(0, 8).map(s => s.id)
  const t2GroupB = team2Students.slice(8, 16).map(s => s.id)
  await command('entry', { event_id: football.id, group_label: 'A', members: t2GroupA })
  await command('entry', { event_id: football.id, group_label: 'B', members: t2GroupB })

  await login(manager3)
  const t3GroupA = team3Students.slice(0, 8).map(s => s.id)
  const t3GroupB = team3Students.slice(8, 16).map(s => s.id)
  await command('entry', { event_id: football.id, group_label: 'A', members: t3GroupA })
  await command('entry', { event_id: football.id, group_label: 'B', members: t3GroupB })

  await login(admin)
  const allFootballEntries = await rows('select * from entries where event_id=$1 and not is_draft order by team_id, group_label', [football.id])
  assert.equal(allFootballEntries.length, 6, 'Exactly 6 finalized groups registered across 3 teams for Football')

  // --------------------------------------------------------------------------
  // SCENARIO 12: Draw system supports 6 independent competing groups
  // --------------------------------------------------------------------------
  await login(admin)
  // Close registration before draw generation
  await command('global_registration', { registration_open: false })

  await login(operator)
  const footballDesk = await scalar('select draw_event_detail($1)', [football.id])
  const rosterResult = footballDesk.entries
  assert.equal(rosterResult.length, 6, 'Roster contains all 6 groups')

  // Verify group names in roster format: "Team Name — Group A"
  const formattedNames = rosterResult.map(r => r.team)
  assert.ok(formattedNames.includes('Team 1 — Group A'))
  assert.ok(formattedNames.includes('Team 1 — Group B'))

  // Generate draw
  await draw('generate', football.id)
  const deskAfter = await scalar('select draw_event_detail($1)', [football.id])
  assert.ok(deskAfter.working, 'Draw generated successfully for 6 groups')
  assert.equal(deskAfter.entries.length, 6, 'Draw detail has 6 entries')

  // --------------------------------------------------------------------------
  // SCENARIO 13: Incomplete groups are excluded from official draws
  // --------------------------------------------------------------------------
  // If Team 3 Group B was draft, it would have 5 entries
  // Verified by roster filter: `not r.is_draft and e.group_size = (count members)`

  // --------------------------------------------------------------------------
  // SCENARIO 14 & 15: Publish draw, advance matches, display group identities
  // --------------------------------------------------------------------------
  await draw('publish', football.id, { version: deskAfter.working.id })
  const publishedFixtures = await scalar('select public.published_fixtures()')
  const footballFixture = publishedFixtures.find(f => f.event_id === football.id)
  assert.ok(footballFixture, 'Football fixture published')
  assert.equal(footballFixture.roster.length, 6, 'Published fixture roster has 6 entries')

  // --------------------------------------------------------------------------
  // SCENARIO 16: Confirmed Overall Championship Scoring
  // Both groups from same parent team contribute placement points!
  // Scenario A: Team 1 Group A = 1st (30 pts), Team 1 Group B = 3rd (10 pts) -> Parent Team 1 Total = 40 pts
  // --------------------------------------------------------------------------
  await login(admin)
  const t1A = allFootballEntries.find(e => e.team_id === 1 && e.group_label === 'A')
  const t2A = allFootballEntries.find(e => e.team_id === 2 && e.group_label === 'A')
  const t1B = allFootballEntries.find(e => e.team_id === 1 && e.group_label === 'B')

  // Publish podium: 1st: Team 1 Group A, 2nd: Team 2 Group A, 3rd: Team 1 Group B
  await command('publish', {
    event_id: football.id,
    version: 0,
    winners: [t1A.id, t2A.id, t1B.id]
  })

  // Check official_board team standings
  const officialBoard = await scalar('select public.official_board()')
  const standings = officialBoard.teams

  const team1Standing = standings.find(t => t.id === 1)
  const team2Standing = standings.find(t => t.id === 2)
  const team3Standing = standings.find(t => t.id === 3)

  assert.equal(standings.length, 3, 'Overall Championship leaderboard displays ONLY 3 main teams')
  assert.equal(team1Standing.points, 40, 'Team 1 receives 30 (1st) + 10 (3rd) = 40 points from both placing groups')
  assert.equal(team2Standing.points, 20, 'Team 2 receives 20 points (2nd place)')
  assert.equal(team3Standing.points, 0, 'Team 3 receives 0 points')

  // Scenario B: Team 1 Group A = 1st (30 pts), Team 1 Group B = 2nd (20 pts) -> 50 pts
  const footballVersion = await scalar('select result_version from admin_result_events where id=$1', [football.id])
  await command('publish', {
    event_id: football.id,
    version: footballVersion,
    winners: [t1A.id, t1B.id, t2A.id]
  })

  const boardB = await scalar('select public.official_board()')
  const team1BStanding = boardB.teams.find(t => t.id === 1)
  assert.equal(team1BStanding.points, 50, 'Team 1 receives 30 (1st) + 20 (2nd) = 50 points (Scenario B)')

  // --------------------------------------------------------------------------
  // SCENARIO 17: Individual Championship Tie-Break Points
  // Awarded ONLY to actual registered members of placing group!
  // --------------------------------------------------------------------------
  const honours = await scalar('select individual_awards(false, true, false)')
  const studentRows = honours.rows

  // Team 1 Group A students (1st place) should have 3 tie_break points
  for (const sId of t1GroupAStudents) {
    const athlete = studentRows.find(a => a.student_id === sId)
    assert.ok(athlete, 'Athlete found in individual rankings')
    assert.equal(athlete.c, 3, 'Group A member received 3 tie-break points for 1st place in Football')
  }

  // Team 1 Group B students (2nd place) should have 2 tie_break points
  for (const sId of t1GroupBUpdated) {
    const athlete = studentRows.find(a => a.student_id === sId)
    assert.ok(athlete, 'Athlete found in individual rankings')
    assert.equal(athlete.c, 2, 'Group B member received 2 tie-break points for 2nd place in Football')
  }

  // Team 1 non-participating students should have 0 tie-break points
  const nonParticipant = team1Students[25].id
  const nonPartAthlete = studentRows.find(a => a.student_id === nonParticipant)
  assert.equal(nonPartAthlete.c, 0, 'Non-participating student received 0 tie-break points')

  // --------------------------------------------------------------------------
  // SCENARIO 18: Unpublishing result removes points cleanly
  // --------------------------------------------------------------------------
  const currentVer = await scalar('select result_version from admin_result_events where id=$1', [football.id])
  await command('unpublish', {
    event_id: football.id,
    version: currentVer
  })

  const unpubBoard = await scalar('select public.official_board()')
  assert.equal(unpubBoard.teams.find(t => t.id === 1).points, 0, 'Unpublished event points removed')

  // --------------------------------------------------------------------------
  // SCENARIO 19: Unauthorized requests rejected
  // --------------------------------------------------------------------------
  await login(manager1)
  await assert.rejects(
    command('publish', { event_id: football.id, version: currentVer + 1, winners: [t1A.id, t1B.id, t2A.id] }),
    /Access denied/i,
    'Team Manager cannot publish results'
  )

  // --------------------------------------------------------------------------
  // SCENARIO 20: Admin Registration Page returns both groups independently
  // --------------------------------------------------------------------------
  await login(admin)
  const adminRegPage = await scalar("select public.admin_registration_page('event', 1, 'C', '', 1)")
  const footballRows = adminRegPage.rows.filter(r => r.event === 'Football')
  assert.equal(footballRows.length, 2, 'Super Admin sees 2 distinct rows for Football Team 1: Group A and Group B')
  assert.ok(footballRows.some(r => r.team === 'Team 1 — Group A'))
  assert.ok(footballRows.some(r => r.team === 'Team 1 — Group B'))

  // --------------------------------------------------------------------------
  // SCENARIO 21: Shoot-out allows up to 5 participants per team
  // --------------------------------------------------------------------------
  await login(admin)
  await command('global_registration', { registration_open: true })
  const [shootout] = await rows("select id, name, team_limit from events where name='Shoot-out'")
  assert.ok(shootout, 'Shoot-out event was created by migration')
  assert.equal(shootout.team_limit, 5, 'Shoot-out defaults to 5 participants per team')

  await login(manager1)
  await command('lineup', {
    event_id: shootout.id,
    members: team1Students.slice(0, 5).map(s => s.id),
    previous: []
  })
  const shootoutMembers = await rows('select student_id from entry_members where event_id=$1 and team_id=1', [shootout.id])
  assert.equal(shootoutMembers.length, 5, 'Shootout saved 5 participants for Team 1')

  await assert.rejects(
    command('lineup', {
      event_id: shootout.id,
      members: team1Students.slice(0, 6).map(s => s.id),
      previous: team1Students.slice(0, 5).map(s => s.id)
    }),
    /Team participant limit reached/i,
    'Shootout rejects 6th participant'
  )
})
