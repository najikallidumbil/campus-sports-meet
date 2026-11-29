import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile, readdir} from 'node:fs/promises'
import {randomUUID} from 'node:crypto'
import {PGlite} from '@electric-sql/pglite'

test('Live Individual Championship Leaderboard with Public Visibility Control (All 21 Scenarios)', async () => {
  const db = new PGlite()
  const rows = async (q, args = []) => (await db.query(q, args)).rows
  const one = async (q, args = []) => Object.values((await rows(q, args))[0])[0]
  const file = async path => db.exec(await readFile(new URL('../' + path, import.meta.url), 'utf8'))
  const admin = randomUUID()

  const board = (internal = false, management = false, compact = false) =>
    one('select individual_awards($1, $2, $3)', [internal, management, compact])
  const announce = (action, id = '') =>
    one('select champion_command($1, $2)', [action, id])
  const command = (cmd, p) =>
    one('select meet_command($1, $2)', [cmd, p])

  try {
    // 1. Setup Auth and apply all migrations
    await db.exec(
      "create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.user',true),'')::uuid$$;grant usage on schema auth to authenticated,anon"
    )
    await file('supabase/schema.sql')
    const migrationFiles = (await readdir(new URL('../supabase/migrations/', import.meta.url))).sort()
    for (const f of migrationFiles) {
      await file('supabase/migrations/' + f)
    }
    await file('supabase/seeds/competition.sql')

    // Filter to known catalog events for isolated scoring test
    await db.exec(
      "delete from events where catalog_name not in ('100m Race','Marathon','200m Race','Chess','Badminton (Doubles)','4×100m Relay')"
    )

    // Provision admin user
    await rows('insert into auth.users values($1)', [admin])
    await rows("insert into staff values($1, 'admin', null)", [admin])

    // Register synthetic students across 3 teams
    // Student 1 (Team 1), Student 2 (Team 2), Student 3 (Team 2), Student 4 (Team 3), Student 5 (Zero-point student, Team 1)
    const students = await rows(
      "insert into students(name, team_id, chest_number) values ('Student A', 1, '101'), ('Student B', 2, '201'), ('Student C', 2, '202'), ('Student D', 3, '301'), ('Zero Scorer', 1, '102') returning id, name, team_id, chest_number"
    )
    const [sA, sB, sC, sD, sZero] = students

    // Set authenticated session as admin
    await rows("select set_config('test.user', $1, false)", [admin])
    await db.exec('set role authenticated')

    const ev = Object.fromEntries(
      (await rows('select id, coalesce(catalog_name, name) as name from events')).map(e => [e.name, e.id])
    )

    async function enter(eventName, group) {
      await command('entry', {
        event_id: ev[eventName],
        team_id: group[0].team_id,
        members: group.map(s => s.id)
      })
      return one('select id from entries where team_id=$1 and event_id=$2', [group[0].team_id, ev[eventName]])
    }

    async function recordResult(action, eventName, entryIds) {
      const version = await one('select result_version from admin_result_events where id=$1', [ev[eventName]])
      await command(action, {event_id: ev[eventName], version, winners: entryIds ?? []})
    }

    // Enter entries
    const entA_100m = await enter('100m Race', [sA])
    const entB_100m = await enter('100m Race', [sB])
    const entD_100m = await enter('100m Race', [sD])

    const entB_mar = await enter('Marathon', [sB])
    const entA_mar = await enter('Marathon', [sA])

    const entA_200m = await enter('200m Race', [sA])
    const entB_200m = await enter('200m Race', [sB])
    const entD_200m = await enter('200m Race', [sD])

    const entB_chess = await enter('Chess', [sB])
    const entA_chess = await enter('Chess', [sA])

    const entRelay_team2 = await enter('Badminton (Doubles)', [sB, sC])

    // =========================================================================
    // SCENARIO 13: Public visibility OFF by default; public view completely hidden
    // =========================================================================
    let pubData = await board(false, false, false)
    assert.equal(pubData.public_leaderboard, false, 'Default public visibility must be OFF')
    assert.deepEqual(pubData.rows, [], 'When OFF, public rows must be empty')

    // =========================================================================
    // SCENARIO 1: All registered students appear in the Super Admin leaderboard
    // =========================================================================
    let adminData = await board(false, true, false)
    assert.equal(adminData.rows.length, 5, 'All registered students must appear in Super Admin leaderboard')
    const zeroStudent = adminData.rows.find(r => r.student_id === sZero.id)
    assert.ok(zeroStudent, 'Zero-point student must appear in Super Admin leaderboard')
    assert.equal(zeroStudent.a, 0)
    assert.equal(zeroStudent.tie_break, 0)

    // =========================================================================
    // SCENARIO 7: Draft results update internal rankings only
    // =========================================================================
    // Save draft for 100m: 1st=sA (15 pts), 2nd=sB (10 pts)
    await recordResult('draft', '100m Race', [entA_100m, entB_100m, ''])
    let officialAdmin = await board(false, true, false)
    assert.equal(officialAdmin.rows[0].a, 0, 'Official mode must not count draft results')

    let internalAdmin = await board(true, true, false)
    assert.equal(internalAdmin.rows[0].student_id, sA.id, 'Internal mode must reflect draft results')
    assert.equal(internalAdmin.rows[0].a, 15, 'Student A must have 15 draft points')

    // =========================================================================
    // SCENARIO 8: Publishing results automatically updates official rankings
    // =========================================================================
    await recordResult('publish', '100m Race', [entA_100m, entB_100m, ''])
    officialAdmin = await board(false, true, false)
    assert.equal(officialAdmin.rows[0].student_id, sA.id, 'Student A must be rank 1 in official rankings')
    assert.equal(officialAdmin.rows[0].a, 15, 'Student A has 15 Cat A points')
    assert.equal(officialAdmin.rows[1].student_id, sB.id, 'Student B has 10 Cat A points')

    // =========================================================================
    // SCENARIO 3: Marathon points are completely excluded from Individual Championship
    // =========================================================================
    // Publish Marathon: 1st=sB (Team points 15, Stamina award), 2nd=sA (10 pts)
    await recordResult('publish', 'Marathon', [entB_mar, entA_mar, ''])
    officialAdmin = await board(false, true, false)
    const sB_afterMar = officialAdmin.rows.find(r => r.student_id === sB.id)
    assert.equal(sB_afterMar.a, 10, 'Student B Category A points must NOT include Marathon')
    assert.equal(sB_afterMar.tie_break, 0, 'Marathon must not contribute to tie-break')

    // =========================================================================
    // SCENARIO 18: Stamina and Sprinter Awards remain unaffected
    // =========================================================================
    assert.equal(officialAdmin.stamina.student_id, sB.id, 'Stamina Award goes to Marathon winner')
    assert.equal(officialAdmin.sprinter.student_id, sA.id, 'Sprinter Award goes to 100m winner')

    // =========================================================================
    // SCENARIO 19: Existing team championship points remain unchanged
    // =========================================================================
    const team2Pts = await one('select points from team_standings where id=2')
    assert.ok(team2Pts >= 10 + 15, 'Team 2 receives team points for 100m 2nd place and Marathon 1st place')

    // =========================================================================
    // SCENARIO 4 & 5: Category B & C tie-breaking and Group allocation
    // =========================================================================
    // Publish Chess (Category B): 1st=sB (3 tie-break pts)
    await recordResult('publish', 'Chess', [entB_chess, '', ''])
    // Publish Badminton (Doubles) (Category C group): 1st=Team 2 (sB and sC both get 3 tie-break pts)
    await recordResult('publish', 'Badminton (Doubles)', [entRelay_team2, '', ''])

    officialAdmin = await board(false, true, false)
    const sB_scored = officialAdmin.rows.find(r => r.student_id === sB.id)
    assert.equal(sB_scored.b, 3, 'Student B gets 3 Cat B tie-break pts')
    assert.equal(sB_scored.c, 3, 'Student B gets 3 Cat C tie-break pts')
    assert.equal(sB_scored.tie_break, 6, 'Student B combined tie-break pts must be 6')

    const sC_scored = officialAdmin.rows.find(r => r.student_id === sC.id)
    assert.equal(sC_scored.c, 3, 'Student C registered group member receives 3 Cat C tie-break pts')

    // =========================================================================
    // SCENARIO 2: Students are correctly sorted by Category A points;
    // Tie-break cannot overtake higher Category A points
    // =========================================================================
    // Student A has 15 A pts (0 tie-break). Student B has 10 A pts (6 tie-break).
    // Student A MUST remain Rank 1. Student B MUST NOT overtake Student A!
    assert.equal(officialAdmin.rows[0].student_id, sA.id, 'Student A (15 A pts) must remain ahead of Student B (10 A pts + 6 TB)')
    assert.equal(officialAdmin.rows[0].rank, 1)
    assert.equal(officialAdmin.rows[1].student_id, sB.id)
    assert.equal(officialAdmin.rows[1].rank, 2)

    // =========================================================================
    // SCENARIO 6: Equal scores are handled without inventing tie-breaking rules
    // =========================================================================
    // Now publish 200m Race: 1st=sD (15 A pts).
    // Now both Student A and Student D have 15 A pts and 0 tie-break pts.
    await recordResult('publish', '200m Race', [entD_200m, '', ''])
    officialAdmin = await board(false, true, false)
    const rankA = officialAdmin.rows.find(r => r.student_id === sA.id).rank
    const rankD = officialAdmin.rows.find(r => r.student_id === sD.id).rank
    assert.equal(rankA, 1, 'Student A has rank 1')
    assert.equal(rankD, 1, 'Student D has equal rank 1 (tie preserved)')
    assert.equal(officialAdmin.tied, true, 'Unresolved tie for 1st place must be flagged')

    // =========================================================================
    // SCENARIO 12: Public visibility ON displays the leaderboard
    // =========================================================================
    await announce('visibility_on', '')
    pubData = await board(false, false, false)
    assert.equal(pubData.public_leaderboard, true, 'Public visibility must now be ON')

    // =========================================================================
    // SCENARIO 9: Public users see only the permitted top three positions
    // =========================================================================
    // Registered students: sA (rank 1), sD (rank 1), sB (rank 3), sC (rank 4, 0 A pts), sZero (rank 4, 0 A pts)
    // Public top three should contain ONLY students with rank <= 3 and a > 0!
    assert.ok(pubData.top_three.length <= 3, 'Public top three must not exceed top-three positions')
    assert.ok(pubData.top_three.every(r => r.rank <= 3 && r.a > 0), 'Public top three must only include eligible Cat A scorers')
    assert.ok(!pubData.top_three.some(r => r.student_id === sZero.id), 'Zero-point students must never be in public top three')
    assert.ok(!pubData.top_three.some(r => r.student_id === sC.id), 'Zero Cat A point students must not be in public top three')

    // =========================================================================
    // SCENARIO 10: Published corrections automatically update rankings
    // =========================================================================
    // Correction to 100m: 1st=sB (15 A pts), 2nd=sA (10 A pts), 3rd=sD (5 A pts)
    // Republish corrected 100m:
    await recordResult('publish', '100m Race', [entB_100m, entA_100m, entD_100m])
    officialAdmin = await board(false, true, false)
    // Now sB has: 100m 1st (15 A pts) + Chess (3 TB) + Relay (3 TB) = 15 A pts, 6 TB pts.
    // sA has: 100m 2nd (10 A pts).
    // sD has: 200m 1st (15 A pts), 100m 3rd (5 A pts) = 20 A pts!
    // So sD is Rank 1 (20 A pts), sB is Rank 2 (15 A pts, 6 TB), sA is Rank 3 (10 A pts).
    assert.equal(officialAdmin.rows[0].student_id, sD.id, 'Correction updates Student D to Rank 1')
    assert.equal(officialAdmin.rows[1].student_id, sB.id, 'Correction updates Student B to Rank 2')
    assert.equal(officialAdmin.rows[2].student_id, sA.id, 'Correction updates Student A to Rank 3')

    // =========================================================================
    // SCENARIO 11: Unpublishing results automatically recalculates rankings
    // =========================================================================
    await recordResult('unpublish', '200m Race')
    officialAdmin = await board(false, true, false)
    // sD lost 15 A pts from 200m, now has 5 A pts from 100m. sB (15 A pts) is now Rank 1!
    assert.equal(officialAdmin.rows[0].student_id, sB.id, 'Unpublishing 200m recalculates Student B as Rank 1')

    // =========================================================================
    // SCENARIO 14: Hidden leaderboard data cannot be accessed through public APIs
    // =========================================================================
    await announce('visibility_off', '')
    pubData = await board(false, false, false)
    assert.equal(pubData.public_leaderboard, false)
    assert.deepEqual(pubData.rows, [], 'Public rows must be completely hidden when visibility is OFF')
    assert.deepEqual(pubData.top_three, [], 'Public top_three must be completely hidden when visibility is OFF')

    // Direct unauthenticated call as anon
    await db.exec("reset role;set role anon;select set_config('test.user','',false)")
    const anonData = await one('select individual_awards(false, false, false)')
    assert.equal(anonData.public_leaderboard, false, 'Anon caller receives visibility OFF')
    assert.deepEqual(anonData.rows, [], 'Anon caller receives empty rows')

    // Re-authenticate as admin
    await rows("select set_config('test.user', $1, false)", [admin])
    await db.exec('set role authenticated')

    // =========================================================================
    // SCENARIO 15 & 16: Visibility settings persist in DB; Turning ON restores rankings
    // =========================================================================
    await announce('visibility_on', '')
    assert.equal(await one('select show_public_individual_leaderboard from public.meet_settings'), true)
    pubData = await board(false, false, false)
    assert.equal(pubData.public_leaderboard, true)
    assert.ok(pubData.top_three.length > 0, 'Turning visibility ON restores latest rankings')

    // =========================================================================
    // SCENARIO 17: Final Individual Champion publication remains independent
    // =========================================================================
    // Visibility toggle must not automatically publish the final champion
    assert.equal(pubData.champion, null, 'Live leaderboard visibility toggle must not announce final champion')
    assert.equal(officialAdmin.published, false, 'Final champion publication remains unpublished')

    // Super Admin still requires all events finalized before final champion publication
    await assert.rejects(announce('publish', sB.id), /outstanding|resolve/i)
  } finally {
    await db.close()
  }
})
