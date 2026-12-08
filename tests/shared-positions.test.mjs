import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

test('shared result positions (ties for 1st, 2nd, 3rd) across draft, publish, batch, and standings', async () => {
  const db = new PGlite()
  const rows = async (q, args = []) => (await db.query(q, args)).rows
  const file = async p => db.exec(await readFile(new URL('../' + p, import.meta.url), 'utf8'))

  try {
    await db.exec("create role anon; create role authenticated; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.user',true),'')::uuid$$; grant usage on schema auth to authenticated, anon")
    await file('supabase/schema.sql')
    for (const m of (await readdir(new URL('../supabase/migrations/', import.meta.url))).sort()) {
      await file('supabase/migrations/' + m)
    }
    await file('supabase/seeds/competition.sql')

    const admin = randomUUID()
    await rows('insert into auth.users values($1)', [admin])
    await rows("insert into staff values($1, 'admin', null)", [admin])

    await db.exec("insert into students(team_id, name) select t.id, 'Ath '||t.id||' '||n from teams t cross join generate_series(1, 3) n")
    const students = await rows('select id, team_id from students order by team_id, name')
    const [chess] = await rows("select id, result_version from events where name='Chess'")
    const [plank] = await rows("select id, result_version from events where name='Plank'")

    const call = (cmd, payload) => db.transaction(async tx => {
      await tx.exec('set local role authenticated')
      await tx.query("select set_config('test.user', $1, true)", [admin])
      return tx.query('select meet_command($1, $2)', [cmd, payload])
    })

    // Register 4 students across teams in Chess and Plank
    const picks = [students[0], students[1], students[3], students[6]]
    for (const ev of [chess, plank]) {
      for (const s of picks) {
        await call('entry', { event_id: ev.id, team_id: s.team_id, members: [s.id] })
      }
    }

    const chessEntries = await rows('select id, team_id, student_id from entries where event_id=$1 order by team_id, student_id', [chess.id])
    const plankEntries = await rows('select id, team_id, student_id from entries where event_id=$1 order by team_id, student_id', [plank.id])

    // Duplicate entry across two places must be rejected
    await assert.rejects(
      call('draft', {
        event_id: chess.id,
        version: chess.result_version,
        placements: [
          { place: 1, entry_id: chessEntries[0].id },
          { place: 2, entry_id: chessEntries[0].id }
        ]
      }),
      /Choose distinct registered entries/i
    )

    // Save draft with TWO winners tied for 1st, ONE for 2nd, ONE for 3rd
    await call('draft', {
      event_id: chess.id,
      version: chess.result_version,
      placements: [
        { place: 1, entry_id: chessEntries[0].id },
        { place: 1, entry_id: chessEntries[2].id },
        { place: 2, entry_id: chessEntries[1].id },
        { place: 3, entry_id: chessEntries[3].id }
      ]
    })

    const draftRows = await rows('select place, entry_id from draft_places where event_id=$1 order by place, entry_id', [chess.id])
    assert.equal(draftRows.length, 4, 'All 4 tied draft placements saved')
    assert.equal(draftRows.filter(d => d.place === 1).length, 2, 'Two entries share 1st place in draft')

    // Batch publish Chess with shared 1st place
    const [chessAfterDraft] = await rows('select result_version from events where id=$1', [chess.id])
    await call('publish_batch', {
      items: [{ event_id: chess.id, version: chessAfterDraft.result_version }]
    })

    const awards = await rows('select place, points::int as pts from awards a join entries e on e.id=a.entry_id where e.event_id=$1 order by place', [chess.id])
    assert.deepEqual(awards, [
      { place: 1, pts: 12 },
      { place: 1, pts: 12 },
      { place: 2, pts: 8 },
      { place: 3, pts: 4 }
    ], 'Both 1st place winners receive 12 points (Category B)')

    // Public meet_results exposes all 4 tied winners
    const publicResults = await rows('select place, points::int as pts from meet_results where event_id=$1 order by place', [chess.id])
    assert.equal(publicResults.length, 4)

    // Legacy 3-element winners array still works on Plank
    await call('publish', {
      event_id: plank.id,
      version: plank.result_version,
      winners: [plankEntries[0].id, plankEntries[2].id, plankEntries[3].id]
    })
    const plankAwards = await rows('select place from awards a join entries e on e.id=a.entry_id where e.event_id=$1 order by place', [plank.id])
    assert.deepEqual(plankAwards.map(a => a.place), [1, 2, 3])
  } finally {
    await db.close()
  }
})
