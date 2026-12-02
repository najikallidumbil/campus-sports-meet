import test from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import { getEffectiveRegistrationStatus } from '../lib/registration-policy.ts'

test('Registration Lifecycle Statuses (Coming Soon, Open, Closed, Replacement Open, Replacement Closed)', async () => {
  const db = new PGlite()
  const rows = async (sql, args = []) => (await db.query(sql, args)).rows
  const file = async path => db.exec(await readFile(new URL('../' + path, import.meta.url), 'utf8'))
  const command = (cmd, payload) => rows('select meet_command($1,$2)', [cmd, JSON.stringify(payload)])

  const admin = randomUUID()
  const manager1 = randomUUID()
  const manager2 = randomUUID()

  const login = async uid => {
    await db.exec('reset role; set role authenticated;')
    await rows("select set_config('test.user', $1, false), set_config('test.uid', $1, false)", [uid])
    await rows("select set_config('request.jwt.claims', $1, false)", [JSON.stringify({ iat: Math.ceil(Date.now() / 1000) + 1 })])
  }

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
  const migrationFiles = (await readdir(new URL('../supabase/migrations/', import.meta.url))).sort()
  for (const m of migrationFiles) {
    await file('supabase/migrations/' + m)
  }
  await file('supabase/seeds/competition.sql')

  await db.exec(`
    insert into public.teams(id, name) values (1, 'Team Alpha'), (2, 'Team Beta'), (3, 'Team Gamma')
      on conflict (id) do nothing;
  `)

  for (const [id, role, tid] of [
    [admin, 'admin', null],
    [manager1, 'leader', 1],
    [manager2, 'leader', 2]
  ]) {
    await rows('insert into auth.users(id) values ($1)', [id])
    await rows('insert into public.staff(id, role, team_id) values ($1, $2, $3)', [id, role, tid])
  }

  for (let t = 1; t <= 2; t++) {
    for (let s = 1; s <= 6; s++) {
      await rows('insert into public.students(id, team_id, name) values ($1, $2, $3)', [
        randomUUID(),
        t,
        `Athlete T${t}-${s}`
      ])
    }
  }

  const t1Students = (await rows('select id from students where team_id=1 order by name')).map(r => r.id)
  const t2Students = (await rows('select id from students where team_id=2 order by name')).map(r => r.id)

  await login(admin)
  // Create a brand new event that has never been opened (Coming Soon)
  await command('event', { name: 'Table Tennis', category: 'B', registration_open: false })
  const [tt] = await rows("select id, name, kind, category, registration_open, registration_status, team_limit, group_size, max_groups from events where name='Table Tennis'")
  assert.equal(tt.registration_status, 'coming_soon')
  assert.equal(tt.registration_open, false)

  let controls = await rows('select * from registration_controls')
  let eff = getEffectiveRegistrationStatus({ controls }, tt)
  assert.equal(eff.lifecycleStatus, 'coming_soon')
  assert.equal(eff.lifecycleLabel, 'Coming Soon')
  assert.equal(eff.isOpen, false)

  // Cannot jump straight from Coming Soon to Replacement Open
  await assert.rejects(
    command('registration_control', {
      scope: 'event',
      target: tt.id,
      registration_status: 'replacement_open'
    }),
    /Open registration first/
  )

  // Team Manager cannot register while Coming Soon
  await login(manager1)
  await assert.rejects(
    command('lineup', { event_id: tt.id, members: [t1Students[0]], previous: [] }),
    /closed/i
  )

  // 2. Super Admin opens registration -> registration_open
  await login(admin)
  await command('registration_control', {
    scope: 'event',
    target: tt.id,
    registration_status: 'registration_open'
  })
  controls = await rows('select * from registration_controls')
  eff = getEffectiveRegistrationStatus({ controls }, tt)
  assert.equal(eff.lifecycleStatus, 'registration_open')
  assert.equal(eff.lifecycleLabel, 'Registration Open')
  assert.equal(eff.isOpen, true)

  // Team 1 registers 2 participants; Team 2 leaves 0 participants
  await login(manager1)
  await command('lineup', { event_id: tt.id, members: t1Students.slice(0, 2), previous: [] })

  // 3. Super Admin closes registration -> registration_closed (existing data intact!)
  await login(admin)
  await command('registration_control', {
    scope: 'event',
    target: tt.id,
    registration_status: 'registration_closed'
  })
  controls = await rows('select * from registration_controls')
  eff = getEffectiveRegistrationStatus({ controls }, tt)
  assert.equal(eff.lifecycleStatus, 'registration_closed')
  assert.equal(eff.lifecycleLabel, 'Registration Closed')
  assert.equal(eff.isOpen, false)

  const afterClose = await rows('select student_id from entries where event_id=$1 and team_id=1', [tt.id])
  assert.equal(afterClose.length, 2, 'Existing participants must remain intact when closing')

  await login(manager1)
  await assert.rejects(
    command('lineup', { event_id: tt.id, members: [t1Students[0], t1Students[2]], previous: t1Students.slice(0, 2) }),
    /closed/i
  )

  // 4. Super Admin opens Replacement Open -> replacement_open
  await login(admin)
  await command('registration_control', {
    scope: 'event',
    target: tt.id,
    registration_status: 'replacement_open'
  })
  controls = await rows('select * from registration_controls')
  eff = getEffectiveRegistrationStatus({ controls }, tt)
  assert.equal(eff.lifecycleStatus, 'replacement_open')
  assert.equal(eff.lifecycleLabel, 'Replacement Open')
  assert.equal(eff.isOpen, true)
  assert.equal(eff.isReplacementOnly, true)

  // Team 1 CAN replace student[1] with student[2] (stays within team_limit = 2)
  await login(manager1)
  await command('lineup', {
    event_id: tt.id,
    members: [t1Students[0], t1Students[2]],
    previous: t1Students.slice(0, 2)
  })
  const replaced = (await rows('select student_id from entries where event_id=$1 and team_id=1 order by student_id', [tt.id])).map(r => r.student_id)
  assert.deepEqual(replaced, [t1Students[0], t1Students[2]].sort())

  // Team 1 CANNOT exceed permitted participant limit (3 rejected)
  await assert.rejects(
    command('lineup', {
      event_id: tt.id,
      members: [t1Students[0], t1Students[2], t1Students[3]],
      previous: [t1Students[0], t1Students[2]]
    }),
    /Team participant limit reached/
  )

  // Team 2 (which had 0 existing participants) CANNOT do brand-new registration during Replacement Open
  await login(manager2)
  await assert.rejects(
    command('lineup', { event_id: tt.id, members: [t2Students[0]], previous: [] }),
    /Replacement window only allows replacing existing registered participants/
  )

  // 5. Super Admin closes replacement -> replacement_closed (replaced data intact!)
  await login(admin)
  await command('registration_control', {
    scope: 'event',
    target: tt.id,
    registration_status: 'replacement_closed'
  })
  controls = await rows('select * from registration_controls')
  eff = getEffectiveRegistrationStatus({ controls }, tt)
  assert.equal(eff.lifecycleStatus, 'replacement_closed')
  assert.equal(eff.lifecycleLabel, 'Replacement Closed')
  assert.equal(eff.isOpen, false)

  const afterRepClose = (await rows('select student_id from entries where event_id=$1 and team_id=1 order by student_id', [tt.id])).map(r => r.student_id)
  assert.deepEqual(afterRepClose, [t1Students[0], t1Students[2]].sort(), 'Replaced participants must remain intact after closing replacement')

  await login(manager1)
  await assert.rejects(
    command('lineup', {
      event_id: tt.id,
      members: [t1Students[0], t1Students[3]],
      previous: [t1Students[0], t1Students[2]]
    }),
    /closed/i
  )

  // 6. Super Admin marks event as completed -> event_completed (entries intact, team managers blocked)
  await login(admin)
  await command('registration_control', {
    scope: 'event',
    target: tt.id,
    registration_status: 'event_completed'
  })
  controls = await rows('select * from registration_controls')
  eff = getEffectiveRegistrationStatus({ controls }, tt)
  assert.equal(eff.lifecycleStatus, 'event_completed')
  assert.equal(eff.lifecycleLabel, 'Event Completed')
  assert.equal(eff.isOpen, false)
  assert.match(eff.teamNotice, /completed/i)

  const afterCompleted = (await rows('select student_id from entries where event_id=$1 and team_id=1 order by student_id', [tt.id])).map(r => r.student_id)
  assert.deepEqual(afterCompleted, [t1Students[0], t1Students[2]].sort(), 'Participants must remain intact after marking event completed')

  await login(manager1)
  await assert.rejects(
    command('lineup', {
      event_id: tt.id,
      members: [t1Students[0], t1Students[3]],
      previous: [t1Students[0], t1Students[2]]
    }),
    /closed/i
  )

  // 7. Super Admin undoes completion -> registration_closed (entries intact)
  await login(admin)
  await command('registration_control', {
    scope: 'event',
    target: tt.id,
    registration_status: 'registration_closed'
  })
  controls = await rows('select * from registration_controls')
  eff = getEffectiveRegistrationStatus({ controls }, tt)
  assert.equal(eff.lifecycleStatus, 'registration_closed')
  assert.equal(eff.lifecycleLabel, 'Registration Closed')
  assert.equal(eff.isOpen, false)
})
