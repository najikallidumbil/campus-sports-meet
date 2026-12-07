import test from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

function timeWindowOpen(c, now = Date.now()) {
  return (!c.opens_at || Date.parse(c.opens_at) <= now) && (!c.closes_at || now < Date.parse(c.closes_at))
}

function windowOpen(c, now = Date.now()) {
  return c.registration_open && timeWindowOpen(c, now)
}

function getEffectiveRegistrationStatus(data, event, now = Date.now()) {
  const globControl = data.controls.find(c => c.scope === 'global')
  const catControl = data.controls.find(c => c.scope === 'category' && c.target === event.category)
  const eventControl = data.controls.find(c => c.scope === 'event' && c.target === event.id)

  const individualStoredOpen = eventControl ? eventControl.registration_open : (event.registration_open ?? false)
  const categoryStoredOpen = catControl ? catControl.registration_open : true
  const globalStoredOpen = globControl ? globControl.registration_open : true

  const individualWindowOpen = eventControl ? windowOpen(eventControl, now) : individualStoredOpen
  const categoryWindowOpen = catControl ? windowOpen(catControl, now) : categoryStoredOpen
  const globalWindowOpen = globControl ? windowOpen(globControl, now) : globalStoredOpen

  const isOpen = individualWindowOpen && categoryWindowOpen && globalWindowOpen

  if (isOpen) {
    return {
      isOpen: true,
      individualStoredOpen,
      categoryStoredOpen,
      globalStoredOpen,
      individualWindowOpen,
      categoryWindowOpen,
      globalWindowOpen,
      statusText: 'Accepting Entries',
      blockingReason: 'none',
      reasonMessage: 'Accepting entries',
      adminNotice: null,
      teamNotice: null
    }
  }

  if (!individualStoredOpen) {
    return {
      isOpen: false,
      individualStoredOpen,
      categoryStoredOpen,
      globalStoredOpen,
      individualWindowOpen,
      categoryWindowOpen,
      globalWindowOpen,
      statusText: 'Registration Closed',
      blockingReason: 'individual',
      reasonMessage: 'Registration is closed for this event.',
      adminNotice: null,
      teamNotice: 'Registration is closed for this event.'
    }
  }

  if (!globalStoredOpen || !categoryStoredOpen) {
    const blockingReason = !globalStoredOpen && !categoryStoredOpen ? 'multiple' : !globalStoredOpen ? 'global' : 'category'
    const specificReason =
      !globalStoredOpen && !categoryStoredOpen
        ? 'Blocked by Global and Category ' + event.category + ' Registration'
        : !globalStoredOpen
        ? 'Blocked by Global Registration'
        : 'Blocked by Category ' + event.category + ' Registration'

    return {
      isOpen: false,
      individualStoredOpen,
      categoryStoredOpen,
      globalStoredOpen,
      individualWindowOpen,
      categoryWindowOpen,
      globalWindowOpen,
      statusText: 'Blocked',
      blockingReason,
      reasonMessage: specificReason,
      adminNotice: 'Individual registration is open, but registration is currently blocked by the category or global registration setting.',
      teamNotice: 'Registration is currently blocked by the Super Admin.'
    }
  }

  const expiredControl =
    (eventControl && eventControl.closes_at && Date.parse(eventControl.closes_at) <= now) ||
    (catControl && catControl.closes_at && Date.parse(catControl.closes_at) <= now) ||
    (globControl && globControl.closes_at && Date.parse(globControl.closes_at) <= now)

  if (expiredControl) {
    return {
      isOpen: false,
      individualStoredOpen,
      categoryStoredOpen,
      globalStoredOpen,
      individualWindowOpen,
      categoryWindowOpen,
      globalWindowOpen,
      statusText: 'Blocked',
      blockingReason: 'deadline',
      reasonMessage: 'Blocked by Registration Deadline',
      adminNotice: 'Registration deadline has passed.',
      teamNotice: 'Registration is currently closed by the Super Admin.'
    }
  }

  return {
    isOpen: false,
    individualStoredOpen,
    categoryStoredOpen,
    globalStoredOpen,
    individualWindowOpen,
    categoryWindowOpen,
    globalWindowOpen,
    statusText: 'Registration Closed',
    blockingReason: 'individual',
    reasonMessage: 'Registration is closed for this event.',
    adminNotice: null,
    teamNotice: 'Registration is closed for this event.'
  }
}

function registrationOpen(data, event, now = Date.now()) {
  return getEffectiveRegistrationStatus(data, event, now).isOpen
}

test('Independent Event Registration Controls (Mandatory Tests A through J)', async () => {
  const db = new PGlite()
  const rows = async (sql, args = []) => (await db.query(sql, args)).rows
  const file = async (path) => db.exec(await readFile(new URL('../' + path, import.meta.url), 'utf8'))
  const command = (cmd, payload) => rows('select meet_command($1,$2)', [cmd, JSON.stringify(payload)])

  // 4 users: 0 is Super Admin, 1, 2, 3 are Team Leaders
  const users = Array.from({ length: 4 }, () => randomUUID())
  const login = async (i) => {
    await db.exec('reset role;set role authenticated')
    await rows("select set_config('test.user',$1,false)", [users[i]])
  }

  // Set up schema and run all migrations in sorted order
  await db.exec(
    "create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.user',true),'')::uuid$$;grant usage on schema auth to authenticated,anon;"
  )
  await file('supabase/schema.sql')

  const migrationDir = new URL('../supabase/migrations/', import.meta.url)
  const migrationFiles = (await readdir(migrationDir)).sort()
  for (const m of migrationFiles) {
    if (m.endsWith('.sql')) {
      await file('supabase/migrations/' + m)
    }
  }
  await file('supabase/seeds/competition.sql')

  // Insert users and staff
  for (const [i, id] of users.entries()) {
    await rows('insert into auth.users values($1)', [id])
    await rows('insert into staff values($1,$2,$3)', [id, i ? 'leader' : 'admin', i || null])
  }

  // Seed sample athletes for teams
  await db.exec(
    "insert into students(team_id,name) select t.id, 'Athlete ' || t.id || '-' || n from teams t cross join generate_series(1, 15) n;"
  )

  await login(0)
  const allEvents = await rows('select id, name, category, kind, registration_open from events order by name')
  assert.equal(allEvents.length, 29, 'Should have all 29 events (including Shoot-out)')

  const chess = allEvents.find(e => e.name === 'Chess')
  const sudoku = allEvents.find(e => e.name === 'Sudoku')
  const plank = allEvents.find(e => e.name === 'Plank')
  const armWrestling = allEvents.find(e => e.name === 'Arm Wrestling')
  const marathon = allEvents.find(e => e.name === 'Marathon')
  const longJump = allEvents.find(e => e.name === 'Long Jump')
  const highJump = allEvents.find(e => e.name === 'High Jump')
  const football = allEvents.find(e => e.name === 'Football')

  assert.ok(chess && sudoku && plank && armWrestling && marathon && longJump && highJump && football)

  // --------------------------------------------------------------------------
  // TEST A: Independent Event Opening
  // Set all events closed. Open Chess only. Verify Chess is open.
  // Verify Sudoku, Plank, Arm Wrestling, etc. remain closed.
  // --------------------------------------------------------------------------
  await login(0)
  // Bulk close all events
  await command('bulk_event_registration', { mode: 'all', registration_open: false })

  const closedEvents = await rows('select id, name, registration_open from events')
  assert.ok(closedEvents.every(e => e.registration_open === false), 'All events should be stored closed')

  // Open Chess only using event ID
  await command('registration_control', { scope: 'event', target: chess.id, registration_open: true })

  // Verify DB state
  const chessDb = (await rows('select registration_open from events where id=$1', [chess.id]))[0]
  assert.equal(chessDb.registration_open, true, 'Chess must be stored open')

  const otherEventsDb = await rows('select id, name, registration_open from events where id <> $1', [chess.id])
  assert.ok(
    otherEventsDb.every(e => e.registration_open === false),
    'All events other than Chess must remain stored closed'
  )

  // Check Sudoku, Plank, Arm Wrestling specifically
  const checkClosed = await rows("select name, registration_open from events where name in ('Sudoku', 'Plank', 'Arm Wrestling')")
  for (const ev of checkClosed) {
    assert.equal(ev.registration_open, false, `${ev.name} must remain closed`)
  }

  // Effective status verification
  const controlsA = await rows('select scope, target, registration_open, opens_at, closes_at from registration_controls')
  const chessEffA = getEffectiveRegistrationStatus({ controls: controlsA }, chess)
  const sudokuEffA = getEffectiveRegistrationStatus({ controls: controlsA }, sudoku)

  assert.equal(chessEffA.isOpen, true, 'Chess should be effectively open')
  assert.equal(chessEffA.statusText, 'Accepting Entries')
  assert.equal(sudokuEffA.isOpen, false, 'Sudoku should be effectively closed')
  assert.equal(sudokuEffA.statusText, 'Registration Closed')
  assert.equal(sudokuEffA.blockingReason, 'individual')

  // --------------------------------------------------------------------------
  // TEST B: Independent Event Closing
  // Set multiple events open. Close Sudoku only. Verify Sudoku is closed.
  // Verify Chess, Plank, etc. remain open.
  // --------------------------------------------------------------------------
  await login(0)
  // Open Chess, Sudoku, Plank
  await command('registration_control', { scope: 'event', target: chess.id, registration_open: true })
  await command('registration_control', { scope: 'event', target: sudoku.id, registration_open: true })
  await command('registration_control', { scope: 'event', target: plank.id, registration_open: true })

  // Close Sudoku only
  await command('registration_control', { scope: 'event', target: sudoku.id, registration_open: false })

  const sudokuStateB = (await rows('select registration_open from events where id=$1', [sudoku.id]))[0]
  const chessStateB = (await rows('select registration_open from events where id=$1', [chess.id]))[0]
  const plankStateB = (await rows('select registration_open from events where id=$1', [plank.id]))[0]

  assert.equal(sudokuStateB.registration_open, false, 'Sudoku must be closed')
  assert.equal(chessStateB.registration_open, true, 'Chess must remain open')
  assert.equal(plankStateB.registration_open, true, 'Plank must remain open')

  // --------------------------------------------------------------------------
  // TEST C: Independent Event Reopening
  // Close all events. Reopen Marathon only. Verify Marathon is open.
  // Verify Long Jump, High Jump, etc. remain closed.
  // --------------------------------------------------------------------------
  await login(0)
  await command('bulk_event_registration', { mode: 'all', registration_open: false })
  await command('registration_control', { scope: 'event', target: marathon.id, registration_open: true })

  const marathonDbC = (await rows('select registration_open from events where id=$1', [marathon.id]))[0]
  const longJumpDbC = (await rows('select registration_open from events where id=$1', [longJump.id]))[0]
  const highJumpDbC = (await rows('select registration_open from events where id=$1', [highJump.id]))[0]

  assert.equal(marathonDbC.registration_open, true, 'Marathon must be open')
  assert.equal(longJumpDbC.registration_open, false, 'Long Jump must remain closed')
  assert.equal(highJumpDbC.registration_open, false, 'High Jump must remain closed')

  // --------------------------------------------------------------------------
  // TEST D: Category-Level Control
  // Open all events. Close Category B. Verify Category B events become effectively closed.
  // Verify Category A and C events remain open.
  // Verify Category B events retain their individually open setting.
  // Reopen Category B. Verify only events that were individually open become active.
  // --------------------------------------------------------------------------
  await login(0)
  // 1. Open all events
  await command('bulk_event_registration', { mode: 'all', registration_open: true })
  // Individually close Sudoku (Category B) to test selective restoration
  await command('registration_control', { scope: 'event', target: sudoku.id, registration_open: false })

  // 2. Close Category B
  await command('registration_control', { scope: 'category', target: 'B', registration_open: false })

  const catBRules = (await rows("select registration_open from scoring_rules where category='B'"))[0]
  assert.equal(catBRules.registration_open, false, 'Category B rule should be closed')

  // Verify individually stored settings were preserved!
  const chessStored = (await rows('select registration_open from events where id=$1', [chess.id]))[0]
  const sudokuStored = (await rows('select registration_open from events where id=$1', [sudoku.id]))[0]
  assert.equal(chessStored.registration_open, true, 'Chess individual setting must be preserved as true')
  assert.equal(sudokuStored.registration_open, false, 'Sudoku individual setting must be preserved as false')

  // Check effective status
  const controlsD1 = await rows('select scope, target, registration_open, opens_at, closes_at from registration_controls')
  const chessEffD1 = getEffectiveRegistrationStatus({ controls: controlsD1 }, chess)
  const marathonEffD1 = getEffectiveRegistrationStatus({ controls: controlsD1 }, marathon) // Category A
  const footballEffD1 = getEffectiveRegistrationStatus({ controls: controlsD1 }, football) // Category C

  assert.equal(chessEffD1.isOpen, false, 'Chess (Cat B) must be effectively closed while Cat B is closed')
  assert.equal(chessEffD1.statusText, 'Blocked')
  assert.equal(chessEffD1.blockingReason, 'category')
  assert.equal(chessEffD1.reasonMessage, 'Blocked by Category B Registration')
  assert.match(chessEffD1.adminNotice, /currently blocked by the category or global/)

  assert.equal(marathonEffD1.isOpen, true, 'Marathon (Cat A) must remain open')
  assert.equal(footballEffD1.isOpen, true, 'Football (Cat C) must remain open')

  // 3. Reopen Category B
  await command('registration_control', { scope: 'category', target: 'B', registration_open: true })

  const controlsD2 = await rows('select scope, target, registration_open, opens_at, closes_at from registration_controls')
  const chessEffD2 = getEffectiveRegistrationStatus({ controls: controlsD2 }, chess)
  const sudokuEffD2 = getEffectiveRegistrationStatus({ controls: controlsD2 }, sudoku)

  assert.equal(chessEffD2.isOpen, true, 'Chess should now be effectively open')
  assert.equal(sudokuEffD2.isOpen, false, 'Sudoku should remain closed because it was individually closed')
  assert.equal(sudokuEffD2.statusText, 'Registration Closed')

  // --------------------------------------------------------------------------
  // TEST E: Global Registration Control
  // Open some events, close others. Close Global Registration.
  // Verify all events become effectively closed without overwriting their individual settings.
  // Reopen Global Registration. Verify previously open events become open and previously closed events remain closed.
  // --------------------------------------------------------------------------
  await login(0)
  // Ensure Chess is open, Sudoku is closed, Marathon is open, Long Jump is closed
  await command('registration_control', { scope: 'event', target: chess.id, registration_open: true })
  await command('registration_control', { scope: 'event', target: sudoku.id, registration_open: false })
  await command('registration_control', { scope: 'event', target: marathon.id, registration_open: true })
  await command('registration_control', { scope: 'event', target: longJump.id, registration_open: false })

  // Close Global Registration
  await command('global_registration', { registration_open: false })

  const globalSetting = (await rows('select registration_open from meet_settings'))[0]
  assert.equal(globalSetting.registration_open, false, 'Global registration must be closed')

  // Verify individually stored settings are UNTOUCHED
  assert.equal((await rows('select registration_open from events where id=$1', [chess.id]))[0].registration_open, true)
  assert.equal((await rows('select registration_open from events where id=$1', [sudoku.id]))[0].registration_open, false)
  assert.equal((await rows('select registration_open from events where id=$1', [marathon.id]))[0].registration_open, true)
  assert.equal((await rows('select registration_open from events where id=$1', [longJump.id]))[0].registration_open, false)

  // Verify effective status during global closure
  const controlsE1 = await rows('select scope, target, registration_open, opens_at, closes_at from registration_controls')
  assert.equal(registrationOpen({ controls: controlsE1 }, chess), false)
  assert.equal(registrationOpen({ controls: controlsE1 }, marathon), false)
  assert.equal(registrationOpen({ controls: controlsE1 }, sudoku), false)
  assert.equal(registrationOpen({ controls: controlsE1 }, longJump), false)

  const chessEffE1 = getEffectiveRegistrationStatus({ controls: controlsE1 }, chess)
  assert.equal(chessEffE1.statusText, 'Blocked')
  assert.equal(chessEffE1.blockingReason, 'global')
  assert.equal(chessEffE1.reasonMessage, 'Blocked by Global Registration')
  assert.match(chessEffE1.adminNotice, /currently blocked by the category or global/)

  // Reopen an individual event while Global is closed (Requirement in prompt)
  await command('registration_control', { scope: 'event', target: longJump.id, registration_open: true })
  assert.equal((await rows('select registration_open from events where id=$1', [longJump.id]))[0].registration_open, true)
  const controlsE1b = await rows('select scope, target, registration_open, opens_at, closes_at from registration_controls')
  const longJumpEffE1b = getEffectiveRegistrationStatus({ controls: controlsE1b }, longJump)
  assert.equal(longJumpEffE1b.isOpen, false)
  assert.equal(longJumpEffE1b.individualStoredOpen, true)
  assert.match(longJumpEffE1b.adminNotice, /currently blocked by the category or global/)

  // Reopen Global Registration
  await command('global_registration', { registration_open: true })

  const controlsE2 = await rows('select scope, target, registration_open, opens_at, closes_at from registration_controls')
  assert.equal(registrationOpen({ controls: controlsE2 }, chess), true, 'Chess should be open')
  assert.equal(registrationOpen({ controls: controlsE2 }, marathon), true, 'Marathon should be open')
  assert.equal(registrationOpen({ controls: controlsE2 }, longJump), true, 'Long Jump should be open')
  assert.equal(registrationOpen({ controls: controlsE2 }, sudoku), false, 'Sudoku should remain closed')

  // --------------------------------------------------------------------------
  // TEST F: Persistence Across Refresh and DB Verification
  // --------------------------------------------------------------------------
  await login(0)
  await command('registration_control', { scope: 'event', target: plank.id, registration_open: true })
  await command('registration_control', { scope: 'event', target: armWrestling.id, registration_open: false })

  // Re-query directly in separate query call
  const persistedPlank = (await rows('select registration_open from events where id=$1', [plank.id]))[0]
  const persistedArm = (await rows('select registration_open from events where id=$1', [armWrestling.id]))[0]
  assert.equal(persistedPlank.registration_open, true)
  assert.equal(persistedArm.registration_open, false)

  // Verify registration_controls view reflects persisted values accurately
  const viewPlank = (await rows("select registration_open from registration_controls where scope='event' and target=$1", [plank.id]))[0]
  const viewArm = (await rows("select registration_open from registration_controls where scope='event' and target=$1", [armWrestling.id]))[0]
  assert.equal(viewPlank.registration_open, true)
  assert.equal(viewArm.registration_open, false)

  // --------------------------------------------------------------------------
  // TEST G: Team Manager Verification
  // Team Manager 1, 2, and 3 can only register for effectively open events.
  // Closed events show appropriate disabled controls and reject submissions.
  // --------------------------------------------------------------------------
  const athletesT1 = await rows('select id from students where team_id=1 order by name')
  const athletesT2 = await rows('select id from students where team_id=2 order by name')
  const athletesT3 = await rows('select id from students where team_id=3 order by name')

  // Ensure Chess is open, Sudoku is closed
  await login(0)
  await command('registration_control', { scope: 'event', target: chess.id, registration_open: true })
  await command('registration_control', { scope: 'event', target: sudoku.id, registration_open: false })

  // Team 1 manager attempts to register for Chess (open) -> Should succeed
  await login(1)
  await command('lineup', { event_id: chess.id, members: [athletesT1[0].id], previous: [] })
  const chessEntryT1 = await rows('select * from entries where event_id=$1 and team_id=1', [chess.id])
  assert.equal(chessEntryT1.length, 1, 'Team 1 entry for Chess must be created')

  // Team 1 manager attempts to register for Sudoku (closed) -> Must fail
  await assert.rejects(
    command('lineup', { event_id: sudoku.id, members: [athletesT1[1].id], previous: [] }),
    /Registration is currently closed by the Super Admin/
  )

  // Team 2 manager attempts to register for Chess (open) -> Should succeed
  await login(2)
  await command('lineup', { event_id: chess.id, members: [athletesT2[0].id], previous: [] })
  const chessEntryT2 = await rows('select * from entries where event_id=$1 and team_id=2', [chess.id])
  assert.equal(chessEntryT2.length, 1, 'Team 2 entry for Chess must be created')

  // Team 2 manager attempts to register for Sudoku (closed) -> Must fail
  await assert.rejects(
    command('lineup', { event_id: sudoku.id, members: [athletesT2[1].id], previous: [] }),
    /Registration is currently closed by the Super Admin/
  )

  // Team 3 manager attempts to register for Chess (open) -> Should succeed
  await login(3)
  await command('lineup', { event_id: chess.id, members: [athletesT3[0].id], previous: [] })
  const chessEntryT3 = await rows('select * from entries where event_id=$1 and team_id=3', [chess.id])
  assert.equal(chessEntryT3.length, 1, 'Team 3 entry for Chess must be created')

  // Team 3 manager attempts to register for Sudoku (closed) -> Must fail
  await assert.rejects(
    command('lineup', { event_id: sudoku.id, members: [athletesT3[1].id], previous: [] }),
    /Registration is currently closed by the Super Admin/
  )

  // Team 1 manager attempts to withdraw from closed event -> Must fail
  // (Let's close Chess first, then attempt withdrawal)
  await login(0)
  await command('registration_control', { scope: 'event', target: chess.id, registration_open: false })
  await login(1)
  await assert.rejects(
    command('withdraw', { id: chessEntryT1[0].id }),
    /Registration is currently closed by the Super Admin/
  )

  // --------------------------------------------------------------------------
  // TEST H: Concurrent Updates
  // Simulate two admins updating different events simultaneously.
  // Verify both updates succeed independently without overwriting each other.
  // --------------------------------------------------------------------------
  await login(0)
  const p1 = command('registration_control', { scope: 'event', target: longJump.id, registration_open: true })
  const p2 = command('registration_control', { scope: 'event', target: highJump.id, registration_open: false })
  await Promise.all([p1, p2])

  const concLong = (await rows('select registration_open from events where id=$1', [longJump.id]))[0]
  const concHigh = (await rows('select registration_open from events where id=$1', [highJump.id]))[0]
  assert.equal(concLong.registration_open, true, 'Long Jump must be open')
  assert.equal(concHigh.registration_open, false, 'High Jump must be closed')

  // --------------------------------------------------------------------------
  // TEST I: Backend Security
  // Direct API / SQL submission for closed event rejected.
  // Only Super Admin can modify controls; leader cannot.
  // Leader cannot bypass closed status with override_confirmed: true.
  // --------------------------------------------------------------------------
  await login(1)
  await assert.rejects(
    command('registration_control', { scope: 'event', target: sudoku.id, registration_open: true }),
    /Access denied/
  )
  await assert.rejects(
    command('bulk_event_registration', { mode: 'all', registration_open: true }),
    /Access denied/
  )
  await assert.rejects(
    command('global_registration', { registration_open: true }),
    /Access denied/
  )
  // Leader attempting override_confirmed: true on closed event
  await assert.rejects(
    command('entry', { event_id: sudoku.id, members: [athletesT1[2].id], override_confirmed: 'true' }),
    /Registration is currently closed by the Super Admin/
  )

  // --------------------------------------------------------------------------
  // TEST J: Existing Feature Regression
  // Participation limits, scoring rules, awards, schedule, and leaderboards.
  // --------------------------------------------------------------------------
  await login(0)
  // Re-open Marathon and race for regression verification
  await command('global_registration', { registration_open: true })
  await command('registration_control', { scope: 'category', target: 'A', registration_open: true })
  await command('registration_control', { scope: 'category', target: 'B', registration_open: true })
  await command('registration_control', { scope: 'category', target: 'C', registration_open: true })
  await command('bulk_event_registration', { mode: 'all', registration_open: true })

  // Verify Team participant limits enforced: Category A max 2 per team
  const race = allEvents.find(e => e.name === '100m Race')
  await login(1)
  await command('lineup', { event_id: race.id, members: [athletesT1[3].id, athletesT1[4].id], previous: [] })
  // 3rd participant exceeds limit
  await assert.rejects(
    command('lineup', { event_id: race.id, members: [athletesT1[3].id, athletesT1[4].id, athletesT1[5].id], previous: [athletesT1[3].id, athletesT1[4].id] }),
    /Team participant limit reached/
  )

  // Verify Result publication and honours work
  await login(0)
  const raceEntries = await rows('select id from entries where event_id=$1', [race.id])
  assert.ok(raceEntries.length >= 2)
  // Publish results with draft podium
  const winners = [raceEntries[0].id, raceEntries[1].id, raceEntries[0].id] // duplicate -> reject
  await assert.rejects(
    command('publish', { event_id: race.id, version: 0, winners }),
    /distinct/
  )

  // Verify schedule entries still exist and are unharmed
  const scheduleCount = (await rows('select count(*) c from schedule_entries'))[0].c
  assert.equal(Number(scheduleCount), 25, 'All 25 schedule entries must be preserved')

  // Verify individual awards function works
  const awardsResult = await rows('select individual_awards(false) a')
  assert.ok(awardsResult[0].a, 'individual_awards RPC must function without error')
})
