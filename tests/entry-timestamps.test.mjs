import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

test('entry registration timestamps preserve historical nulls and auto-track new/updated registrations', async () => {
  const db = new PGlite()
  const rows = async (q, args = []) => (await db.query(q, args)).rows
  const file = async p => db.exec(await readFile(new URL('../' + p, import.meta.url), 'utf8'))

  try {
    await db.exec("create role anon; create role authenticated; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.user',true),'')::uuid$$; grant usage on schema auth to authenticated, anon")
    await file('supabase/schema.sql')
    for (const m of (await readdir(new URL('../supabase/migrations/', import.meta.url))).sort()) {
      if (m === '2026120803_entry_registration_timestamps.sql') continue
      await file('supabase/migrations/' + m)
    }
    await file('supabase/seeds/competition.sql')

    const manager1 = randomUUID()
    await rows('insert into auth.users values($1)', [manager1])
    await rows("insert into staff values($1, 'leader', 1)", [manager1])

    await db.exec('insert into students(team_id, name) select 1, \'Ath \'||n from generate_series(1, 20) n')
    const students = await rows('select id from students where team_id=1 order by name')
    const [football] = await rows("select id from events where name='Football'")
    const [chess] = await rows("select id from events where name='Chess'")

    const callAs = (cmd, payload) => db.transaction(async tx => {
      await tx.exec('set local role authenticated')
      await tx.query("select set_config('test.user', $1, true)", [manager1])
      return tx.query('select meet_command($1, $2)', [cmd, payload])
    })

    // Historical registration before timestamp migration
    await callAs('entry', { event_id: chess.id, members: [students[0].id] })

    // Apply timestamp migration
    await file('supabase/migrations/2026120803_entry_registration_timestamps.sql')

    // Historical entry must remain NULL (not fabricated)
    const [histEntry] = await rows('select created_at, updated_at from entries where event_id=$1', [chess.id])
    assert.equal(histEntry.created_at, null, 'Historical entry created_at must remain null')
    assert.equal(histEntry.updated_at, null, 'Historical entry updated_at must remain null')

    // New Group A and Group B registrations in Football automatically get timestamps
    await callAs('entry', { event_id: football.id, group_label: 'A', members: students.slice(0, 8).map(s => s.id) })
    await new Promise(r => setTimeout(r, 25))
    await callAs('entry', { event_id: football.id, group_label: 'B', members: students.slice(8, 16).map(s => s.id) })

    const [groupA] = await rows("select id, created_at, updated_at from entries where event_id=$1 and team_id=1 and group_label='A'", [football.id])
    const [groupB] = await rows("select id, created_at, updated_at from entries where event_id=$1 and team_id=1 and group_label='B'", [football.id])
    assert.ok(groupA.created_at && groupA.updated_at, 'Group A has timestamps')
    assert.ok(groupB.created_at && groupB.updated_at, 'Group B has timestamps')
    assert.notEqual(new Date(groupA.created_at).getTime(), new Date(groupB.created_at).getTime(), 'Group A and B have independent timestamps')

    // Updating Group B updates Group B updated_at while preserving Group B created_at and leaving Group A untouched
    await new Promise(r => setTimeout(r, 25))
    await callAs('entry', { event_id: football.id, group_label: 'B', members: [...students.slice(8, 15).map(s => s.id), students[16].id] })

    const [groupAAfter] = await rows('select created_at, updated_at from entries where id=$1', [groupA.id])
    const [groupBAfter] = await rows('select created_at, updated_at from entries where id=$1', [groupB.id])
    assert.equal(new Date(groupAAfter.updated_at).getTime(), new Date(groupA.updated_at).getTime(), 'Group A timestamp unchanged')
    assert.equal(new Date(groupBAfter.created_at).getTime(), new Date(groupB.created_at).getTime(), 'Group B created_at preserved')
    assert.ok(new Date(groupBAfter.updated_at).getTime() > new Date(groupB.updated_at).getTime(), 'Group B updated_at advanced on edit')
  } finally {
    await db.close()
  }
})
