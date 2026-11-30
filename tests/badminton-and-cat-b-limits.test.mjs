import test from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

test('Badminton Multi-Group (2x2) and Category B Team Participant Limits', async () => {
  const db = new PGlite()
  const rows = async (sql, args = []) => (await db.query(sql, args)).rows
  const file = async path => db.exec(await readFile(new URL('../' + path, import.meta.url), 'utf8'))
  const command = (cmd, payload) => rows('select meet_command($1,$2)', [cmd, JSON.stringify(payload)])

  const users = Array.from({ length: 4 }, () => randomUUID())
  const admin = users[0]
  const manager1 = users[1]
  const manager2 = users[2]
  const manager3 = users[3]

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

  const migrationDir = new URL('../supabase/migrations/', import.meta.url)
  const migrationFiles = (await readdir(migrationDir)).sort()
  for (const m of migrationFiles) {
    await file('supabase/migrations/' + m)
  }

  await file('supabase/seeds/competition.sql')
  // Re-run latest migrations idempotently after seed (just like production)
  await file('supabase/migrations/2026113002_badminton_and_cat_b_limits.sql')
  await file('supabase/migrations/2026113004_all_cat_b_limit_2.sql')

  await db.exec(`
    insert into public.teams(id, name) values (1, 'Team Alpha'), (2, 'Team Beta'), (3, 'Team Gamma')
      on conflict (id) do nothing;
  `)

  for (let i = 0; i < users.length; i++) {
    await rows('insert into auth.users(id) values ($1)', [users[i]])
    if (i === 0) {
      await rows("insert into public.staff(id, role) values ($1, 'admin')", [users[i]])
    } else {
      await rows("insert into public.staff(id, role, team_id) values ($1, 'leader', $2)", [users[i], i])
    }
  }

  // Create 15 students per team (enough for all tests)
  for (let t = 1; t <= 3; t++) {
    for (let s = 1; s <= 15; s++) {
      await rows(
        'insert into public.students(id, team_id, name, chest_number) values ($1, $2, $3, $4)',
        [randomUUID(), t, `Student T${t}-${s}`, `${t}${String(s).padStart(2, '0')}`]
      )
    }
  }

  await login(admin)
  const allEvents = await rows('select id, name, catalog_name, category, kind, team_limit, group_size, max_groups from events')

  // 1. Verify Badminton configuration
  const badminton = allEvents.find(e => e.catalog_name === 'Badminton (Doubles)' || e.name === 'Badminton (Doubles)')
  assert.ok(badminton, 'Badminton event must exist')
  assert.equal(badminton.category, 'C')
  assert.equal(badminton.kind, 'team')
  assert.equal(badminton.group_size, 2, 'Badminton must require 2 participants per group')
  assert.equal(badminton.max_groups, 2, 'Badminton must allow 2 groups per team')

  // 2. Verify Relay Swimming is still 1 group of 4
  const relaySwim = allEvents.find(e => e.name === 'Relay Swimming')
  assert.ok(relaySwim)
  assert.equal(relaySwim.max_groups, 1)
  assert.equal(relaySwim.group_size, 4)

  // 3. Verify Category B limits: all Category B individual events must allow 2 participants per team
  const catBEvents = allEvents.filter(e => e.category === 'B')
  assert.equal(catBEvents.length, 8)
  for (const ev of catBEvents) {
    assert.equal(ev.team_limit, 2, `${ev.name} must allow 2 participants per team`)
  }

  // 4. Test Badminton multi-group registration across all 3 teams
  const t1Students = (await rows('select id from students where team_id=1 order by name')).map(r => r.id)
  const t2Students = (await rows('select id from students where team_id=2 order by name')).map(r => r.id)
  const t3Students = (await rows('select id from students where team_id=3 order by name')).map(r => r.id)

  await login(manager1)
  // Group A: 2 players
  await command('entry', { event_id: badminton.id, group_label: 'A', members: t1Students.slice(0, 2) })
  // Reject 3 players in Group B
  await assert.rejects(
    command('entry', { event_id: badminton.id, group_label: 'B', members: t1Students.slice(2, 5) }),
    /required number/
  )
  // Reject duplicate student from Group A in Group B
  await assert.rejects(
    command('entry', { event_id: badminton.id, group_label: 'B', members: [t1Students[0], t1Students[2]] }),
    /Already registered in Group A\./
  )
  // Register valid Group B: 2 distinct players
  await command('entry', { event_id: badminton.id, group_label: 'B', members: t1Students.slice(2, 4) })

  // Register Team 2 and Team 3 for Badminton (6 groups total)
  await login(manager2)
  await command('entry', { event_id: badminton.id, group_label: 'A', members: t2Students.slice(0, 2) })
  await command('entry', { event_id: badminton.id, group_label: 'B', members: t2Students.slice(2, 4) })

  await login(manager3)
  await command('entry', { event_id: badminton.id, group_label: 'A', members: t3Students.slice(0, 2) })
  await command('entry', { event_id: badminton.id, group_label: 'B', members: t3Students.slice(2, 4) })

  await login(admin)
  const badmintonEntries = await rows('select id, team_id, group_label from entries where event_id=$1 order by team_id, group_label', [badminton.id])
  assert.equal(badmintonEntries.length, 6, 'Badminton should have 6 registered groups across 3 teams')

  // 5. Test Category B limits enforcement via lineup command
  await login(manager1)
  const sudoku = catBEvents.find(e => e.name === 'Sudoku')
  const swimFree = catBEvents.find(e => e.name === 'Swimming Freestyle')
  const swimBack = catBEvents.find(e => e.name === 'Swimming Backstroke')
  const chess = catBEvents.find(e => e.name === 'Chess')
  const pushUp = catBEvents.find(e => e.name === 'Push Up')

  // Sudoku: incremental saves (1st, then 2nd) must preserve prior participants, 3rd rejected
  await command('lineup', { event_id: sudoku.id, members: t1Students.slice(0, 1), previous: [] })
  assert.equal((await rows('select id from entries where event_id=$1 and team_id=1', [sudoku.id])).length, 1)
  await command('lineup', { event_id: sudoku.id, members: t1Students.slice(0, 2), previous: t1Students.slice(0, 1) })
  assert.equal((await rows('select id from entries where event_id=$1 and team_id=1', [sudoku.id])).length, 2)
  assert.equal((await rows('select student_id from entry_members where event_id=$1 and team_id=1', [sudoku.id])).length, 2)
  await assert.rejects(
    command('lineup', { event_id: sudoku.id, members: t1Students.slice(0, 3), previous: t1Students.slice(0, 2) }),
    /Team participant limit reached/
  )

  // Swimming Freestyle: 2 allowed, 3 rejected
  await command('lineup', { event_id: swimFree.id, members: t1Students.slice(0, 2), previous: [] })
  await assert.rejects(
    command('lineup', { event_id: swimFree.id, members: t1Students.slice(0, 3), previous: t1Students.slice(0, 2) }),
    /Team participant limit reached/
  )

  // Swimming Backstroke: 2 allowed, 3 rejected
  await command('lineup', { event_id: swimBack.id, members: t1Students.slice(0, 2), previous: [] })
  await assert.rejects(
    command('lineup', { event_id: swimBack.id, members: t1Students.slice(0, 3), previous: t1Students.slice(0, 2) }),
    /Team participant limit reached/
  )

  // Chess & Push Up: 2 allowed, 3 rejected (use distinct students to stay under student's 3-event Cat B cap)
  await command('lineup', { event_id: chess.id, members: t1Students.slice(4, 6), previous: [] })
  await assert.rejects(
    command('lineup', { event_id: chess.id, members: t1Students.slice(4, 7), previous: t1Students.slice(4, 6) }),
    /Team participant limit reached/
  )

  await command('lineup', { event_id: pushUp.id, members: t1Students.slice(7, 9), previous: [] })
  await assert.rejects(
    command('lineup', { event_id: pushUp.id, members: t1Students.slice(7, 10), previous: t1Students.slice(7, 9) }),
    /Team participant limit reached/
  )

  // 6. Test newly created Category B event defaults to 2
  await login(admin)
  await command('event', { name: 'Carrom', category: 'B' })
  const [carrom] = await rows("select team_limit from events where name='Carrom'")
  assert.equal(carrom.team_limit, 2, 'New Category B event should default to 2 participants per team')
})
