import assert from 'node:assert/strict'
import {readFile, readdir} from 'node:fs/promises'
import {randomUUID} from 'node:crypto'
import {PGlite} from '@electric-sql/pglite'
import {
  calculateEntryStatus,
  formatTimeIST,
  formatDateIST,
  getISTDateString,
  getScheduleImportSummary
} from '../lib/schedule.ts'

const PDF_ENTRIES = [
  {date: '2026-11-28', title: 'Team Sitting', type: 'general_programme', time: null},
  {date: '2026-11-29', title: 'Team Gathering', type: 'general_programme', time: '21:00:00'},
  {date: '2026-11-29', title: 'Entry Form Submission Deadline', type: 'deadline', time: '23:00:00'},
  {date: '2026-11-30', title: 'Logo Reveal', type: 'general_programme', time: null},
  {date: '2026-11-30', title: 'Replacement Deadline', type: 'deadline', time: '23:00:00'},
  {date: '2026-12-01', title: 'Chess', type: 'sports_competition', time: '21:00:00'},
  {date: '2026-12-01', title: 'Plank', type: 'sports_competition', time: '21:00:00'},
  {date: '2026-12-02', title: 'Badminton', type: 'sports_competition', time: '16:30:00'},
  {date: '2026-12-02', title: 'Sudoku', type: 'sports_competition', time: '21:00:00'},
  {date: '2026-12-02', title: 'Arm Wrestling', type: 'sports_competition', time: '21:00:00'},
  {date: '2026-12-07', title: 'Athletics Entry Form Deadline', type: 'deadline', time: '12:00:00'},
  {date: '2026-12-07', title: 'Jersey Revealing', type: 'general_programme', time: '16:30:00'},
  {date: '2026-12-07', title: 'Push-up', type: 'sports_competition', time: '16:30:00'},
  {date: '2026-12-07', title: 'Long Jump', type: 'sports_competition', time: '16:30:00'},
  {date: '2026-12-07', title: 'High Jump', type: 'sports_competition', time: '17:00:00'},
  {date: '2026-12-08', title: 'Volleyball', type: 'sports_competition', time: '16:30:00'},
  {date: '2026-12-09', title: 'Marathon', type: 'sports_competition', time: '06:30:00'},
  {date: '2026-12-09', title: 'Cricket & Stump Throw', type: 'sports_competition', time: '08:00:00'},
  {date: '2026-12-09', title: 'Swimming', type: 'sports_competition', time: '14:30:00'},
  {date: '2026-12-09', title: 'Triple Jump', type: 'sports_competition', time: '16:30:00'},
  {date: '2026-12-10', title: 'Football & Penalty Shootout', type: 'sports_competition', time: '18:30:00'},
  {date: '2026-12-13', title: 'Athletics', type: 'sports_competition', time: null}
]

async function run() {
  console.log('=== VERIFYING SCHEDULE DATABASE AGAINST OFFICIAL PDF ===\n')
  const db = new PGlite()
  const rows = async (q, args = []) => (await db.query(q, args)).rows
  const one = async (q, args = []) => Object.values((await rows(q, args))[0])[0]
  const file = async path => db.exec(await readFile(new URL('../' + path, import.meta.url), 'utf8'))
  const admin = randomUUID()

  // Setup schema
  await db.exec(
    "create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.user',true),'')::uuid$$;grant usage on schema auth to authenticated,anon"
  )
  await file('supabase/schema.sql')
  const migrationFiles = (await readdir(new URL('../supabase/migrations/', import.meta.url))).sort()
  for (const f of migrationFiles) {
    await file('supabase/migrations/' + f)
  }
  await file('supabase/seeds/competition.sql')

  await rows('insert into auth.users values($1)', [admin])
  await rows("insert into staff values($1, 'admin', null)", [admin])

  await rows("select set_config('test.user', $1, false)", [admin])
  await db.exec('set role authenticated')

  // 1. Total entries in database
  const entries = await rows('select * from schedule_entries order by scheduled_date, coalesce(start_time, deadline_at::time, \'23:59:59\')')
  console.log(`1. Total Schedule Entries in Database: ${entries.length} (Expected: 22)`)
  assert.equal(entries.length, 22, 'Database must have exactly 22 schedule entries')

  // 2. Duplicate Detection
  const duplicates = await rows(`
    select import_key, count(*) from schedule_entries
    group by import_key having count(*) > 1
  `)
  console.log(`2. Duplicate Import Keys: ${duplicates.length}`)
  assert.equal(duplicates.length, 0, 'No duplicate import keys allowed')

  const titleDateDups = await rows(`
    select title, scheduled_date, count(*) from schedule_entries
    group by title, scheduled_date having count(*) > 1
  `)
  console.log(`   Duplicate (Title + Date) Entries: ${titleDateDups.length}`)
  assert.equal(titleDateDups.length, 0, 'No duplicate title/date entries allowed')

  // 3. Line-by-Line Comparison with PDF
  console.log('\n3. Comparing Database Records with PDF:')
  let matchedCount = 0
  let missingCount = 0
  let discrepancyCount = 0

  for (const pdfItem of PDF_ENTRIES) {
    const match = entries.find(e => {
      const dbDate = e.scheduled_date instanceof Date
        ? e.scheduled_date.toISOString().slice(0, 10)
        : String(e.scheduled_date).slice(0, 10)
      return dbDate === pdfItem.date && e.title.toLowerCase() === pdfItem.title.toLowerCase()
    })

    if (!match) {
      console.error(`   [MISSING] ${pdfItem.date} ${pdfItem.title}`)
      missingCount++
      continue
    }

    // Check type
    if (match.entry_type !== pdfItem.type) {
      console.error(`   [TYPE MISMATCH] ${pdfItem.title}: DB=${match.entry_type}, PDF=${pdfItem.type}`)
      discrepancyCount++
    }

    // Check time
    const dbTime = match.start_time ? String(match.start_time).slice(0, 8) : null
    const pdfTime = pdfItem.time ? String(pdfItem.time).slice(0, 8) : null

    if (pdfItem.type === 'deadline') {
      // Deadline time is in deadline_at or start_time
      const deadlineTime = match.deadline_at ? new Date(match.deadline_at).toLocaleTimeString('en-GB', {timeZone: 'Asia/Kolkata', hour12: false}) : dbTime
      if (deadlineTime && pdfTime && !deadlineTime.startsWith(pdfTime.slice(0, 5))) {
        console.error(`   [DEADLINE TIME MISMATCH] ${pdfItem.title}: DB=${deadlineTime}, PDF=${pdfTime}`)
        discrepancyCount++
      }
    } else {
      if (dbTime !== pdfTime) {
        console.error(`   [TIME MISMATCH] ${pdfItem.title}: DB=${dbTime}, PDF=${pdfTime}`)
        discrepancyCount++
      }
    }

    matchedCount++
    console.log(`   [MATCHED] ${pdfItem.date} | ${pdfItem.time || 'Time TBA'} | ${pdfItem.title} (${pdfItem.type})`)
  }

  assert.equal(matchedCount, 22, 'All 22 entries must match')
  assert.equal(missingCount, 0, 'No entries should be missing')
  assert.equal(discrepancyCount, 0, 'No discrepancies with PDF allowed')

  // 4. Missing schedule information inventory
  const tbaEntries = entries.filter(e => !e.start_time && e.entry_type !== 'deadline')
  console.log(`\n4. Verified Missing Schedule Information in Official PDF (Time TBA): ${tbaEntries.length}`)
  for (const tba of tbaEntries) {
    const dStr = tba.scheduled_date instanceof Date ? tba.scheduled_date.toISOString().slice(0, 10) : String(tba.scheduled_date).slice(0, 10)
    console.log(`   - ${dStr}: ${tba.title} (${tba.entry_type}) -> Explicitly preserved as Time TBA without inventing timing`)
  }

  // 5. Official Instruction Footer
  const footerNote = 'WCSU SPORTS COMMITTEE • All participants are requested to report on time.'
  const notesMatch = entries.every(e => e.notes === footerNote)
  console.log(`\n5. Official Schedule Footer Note: "${footerNote}"`)
  console.log(`   Verified across all entries: ${notesMatch}`)
  assert.ok(notesMatch, 'All entries must preserve the official footer instructions')

  // 6. Linked Sports Events Verification
  console.log('\n6. Checking Linked Sports Events in Database:')
  await db.query('select sync_schedule_event_links()')
  const linked = await rows(`
    select se.title, count(see.event_id) as event_count,
           string_agg(ev.name, ', ') as linked_events,
           se.flagged_review, se.review_notes
    from schedule_entries se
    left join schedule_entry_events see on see.schedule_entry_id = se.id
    left join events ev on ev.id = see.event_id
    where se.entry_type = 'sports_competition'
    group by se.id, se.title, se.flagged_review, se.review_notes
    order by se.title
  `)
  for (const l of linked) {
    console.log(`   - ${l.title}: ${l.event_count} linked events (${l.linked_events || 'None'}) | Flagged: ${l.flagged_review}`)
  }

  // 7. Verify Idempotency of Repeated Migration Run
  console.log('\n7. Verifying Idempotent Import (Running migration import block a second time)...')
  const countBefore = await one('select count(*) from schedule_entries')
  // Run migration again with superuser privileges
  await db.exec('reset role')
  await file('supabase/migrations/2026112904_schedule_management.sql')
  await db.exec('set role authenticated')
  const countAfter = await one('select count(*) from schedule_entries')
  console.log(`   Count Before: ${countBefore}, Count After: ${countAfter}`)
  assert.equal(countBefore, countAfter, 'Repeated import must be strictly idempotent')

  // 8. Super Admin Management Verification (CRUD & Overrides)
  console.log('\n8. Verifying Super Admin Management Capabilities:')
  const command = (action, payload) => one('select schedule_command($1, $2)', [action, payload])

  // A. Create
  const createRes = await command('create', {
    title: 'Special Closing Ceremony',
    entry_type: 'general_programme',
    scheduled_date: '2026-12-14',
    start_time: '18:00:00',
    is_published: true
  })
  console.log(`   - Super Admin Create: Success (ID: ${createRes.id})`)

  // B. Update
  await command('update', {
    id: createRes.id,
    title: 'Official Closing Ceremony',
    venue: 'Main Stadium',
    save_as_draft: false
  })
  const updated = await rows('select title, venue from schedule_entries where id=$1', [createRes.id])
  assert.equal(updated[0].title, 'Official Closing Ceremony')
  assert.equal(updated[0].venue, 'Main Stadium')
  console.log(`   - Super Admin Update: Success (${updated[0].title} at ${updated[0].venue})`)

  // C. Manual Status Override
  await command('manual_status', {id: createRes.id, status: 'live'})
  let statusRow = await rows('select manual_status from schedule_entries where id=$1', [createRes.id])
  assert.equal(statusRow[0].manual_status, 'live')
  console.log(`   - Super Admin Status Override (Start Now / Live): Success`)

  // D. Restore Automatic Status
  await command('manual_status', {id: createRes.id, status: ''})
  statusRow = await rows('select manual_status from schedule_entries where id=$1', [createRes.id])
  assert.equal(statusRow[0].manual_status, null)
  console.log(`   - Super Admin Status Restore: Success`)

  // E. Delete
  await command('delete', {id: createRes.id})
  const deletedCount = await one('select count(*) from schedule_entries where id=$1', [createRes.id])
  assert.equal(deletedCount, 0)
  console.log(`   - Super Admin Delete: Success`)

  // 9. Automatic Live Status & Simultaneous Programmes
  console.log('\n9. Verifying Automatic Live Status & Simultaneous Events:')
  const refIST = new Date('2026-12-01T15:30:00.000Z') // 2026-12-01 21:00:00 IST
  const chessEntry = entries.find(e => e.title === 'Chess')
  const plankEntry = entries.find(e => e.title === 'Plank')

  const chessStatus = calculateEntryStatus(chessEntry, refIST)
  const plankStatus = calculateEntryStatus(plankEntry, refIST)
  console.log(`   - Chess at 1 Dec 9:00 PM IST: ${chessStatus}`)
  console.log(`   - Plank at 1 Dec 9:00 PM IST: ${plankStatus}`)
  assert.equal(chessStatus, 'live_now', 'Chess should be live_now at 9:00 PM IST')
  assert.equal(plankStatus, 'live_now', 'Plank should be live_now at 9:00 PM IST')
  console.log('   - Simultaneous live programmes confirmed')

  // Deadlines behavior
  const deadlineEntry = entries.find(e => e.title === 'Entry Form Submission Deadline')
  const deadlineStatus = calculateEntryStatus(deadlineEntry, refIST)
  console.log(`   - Deadline Status: ${deadlineStatus} (Never live_now)`)
  assert.notEqual(deadlineStatus, 'live_now', 'Deadlines must never be live_now')

  console.log('\n=== ALL SCHEDULE CHECKS SUCCESSFULLY VERIFIED ===')
}

run().catch(err => {
  console.error(err)
  process.exit(1)
})
