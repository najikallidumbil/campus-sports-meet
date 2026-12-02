import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

test('sequential team chest number allocation (300 Shareea, 600 Usool-u-dheen, 900 Luga Wal Halara)', async () => {
  const db = new PGlite()
  const rows = async (q, args = []) => (await db.query(q, args)).rows
  const file = async p => db.exec(await readFile(new URL('../' + p, import.meta.url), 'utf8'))

  try {
    await db.exec("create role anon; create role authenticated; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.user',true),'')::uuid$$; grant usage on schema auth to authenticated, anon")
    await file('supabase/schema.sql')
    const migrations = (await readdir(new URL('../supabase/migrations/', import.meta.url))).sort()
    for (const m of migrations) {
      if (m === '2026120203_chest_number_allocation.sql') continue
      await file('supabase/migrations/' + m)
    }

    // Rename teams to the three official team names (in non-trivial order)
    await db.exec("update public.teams set name='Usool-u-dheen' where id=1; update public.teams set name='Shareea' where id=2; update public.teams set name='Luga Wal Halara' where id=3;")

    // Insert 3 existing students per team before running chest number allocation
    await db.exec(`
      insert into public.students (team_id, name) values
        (2, 'Alice'), (2, 'Bob'), (2, 'Charlie'),
        (1, 'Dawood'), (1, 'Ebrahim'), (1, 'Farhan'),
        (3, 'Ghalib'), (3, 'Hamza'), (3, 'Ibrahim');
    `)

    // Create an entry and award to verify they remain untouched
    await file('supabase/seeds/competition.sql')
    const [chess] = await rows("select id from public.events where name='Chess'")
    const [alice] = await rows("select id, team_id from public.students where name='Alice'")
    const [entry] = await rows("insert into public.entries(team_id, event_id, kind, student_id) values($1, $2, 'individual', $3) returning id", [alice.team_id, chess.id, alice.id])
    await rows("insert into public.entry_members(entry_id, event_id, team_id, student_id) values($1, $2, $3, $4)", [entry.id, chess.id, alice.team_id, alice.id])
    await rows("insert into public.awards(entry_id, place, points) values($1, 1, 12)", [entry.id])

    // Apply chest number allocation migration
    await file('supabase/migrations/2026120203_chest_number_allocation.sql')

    const shareea = await rows("select name, chest_number from public.students where team_id=2 order by chest_number")
    assert.deepEqual(shareea.map(r => r.chest_number), ['300', '301', '302'])

    const usool = await rows("select name, chest_number from public.students where team_id=1 order by chest_number")
    assert.deepEqual(usool.map(r => r.chest_number), ['600', '601', '602'])

    const luga = await rows("select name, chest_number from public.students where team_id=3 order by chest_number")
    assert.deepEqual(luga.map(r => r.chest_number), ['900', '901', '902'])

    // Insert new members and verify automatic sequential assignment
    const [newS] = await rows("insert into public.students(team_id, name) values(2, 'Zaid') returning chest_number")
    const [newU] = await rows("insert into public.students(team_id, name) values(1, 'Ziyad') returning chest_number")
    const [newL] = await rows("insert into public.students(team_id, name) values(3, 'Zubair') returning chest_number")
    assert.equal(newS.chest_number, '303')
    assert.equal(newU.chest_number, '603')
    assert.equal(newL.chest_number, '903')

    // Duplicate chest number is rejected
    await assert.rejects(
      rows("insert into public.students(team_id, name, chest_number) values(2, 'Dup', '300')"),
      /duplicate key|unique/i
    )

    // Existing registrations and awards remain intact
    const [awardAfter] = await rows("select entry_id, place, points from public.awards where entry_id=$1", [entry.id])
    assert.deepEqual(awardAfter, { entry_id: entry.id, place: 1, points: '12.00' })
  } finally {
    await db.close()
  }
})
