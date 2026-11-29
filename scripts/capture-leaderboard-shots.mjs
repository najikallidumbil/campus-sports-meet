import http from 'node:http'
import {once} from 'node:events'
import {spawn} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {mkdir, readFile, readdir, writeFile} from 'node:fs/promises'
import {PGlite} from '@electric-sql/pglite'

const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const outDir = 'design-review/leaderboard'

async function connectCDP(port) {
  // Wait for Chrome remote debugging port and find the page target
  let wsUrl = null
  for (let i = 0; i < 30; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`)
      const list = await res.json()
      const pageTarget = list.find(t => t.type === 'page')
      if (pageTarget) {
        wsUrl = pageTarget.webSocketDebuggerUrl
        break
      }
    } catch {}
    await new Promise(r => setTimeout(r, 200))
  }
  if (!wsUrl) throw new Error('Could not connect to Chrome CDP')

  const ws = new WebSocket(wsUrl)
  await once(ws, 'open')

  let idCounter = 1
  const pending = new Map()

  ws.onmessage = event => {
    const msg = JSON.parse(event.data)
    if (msg.id && pending.has(msg.id)) {
      const {resolve, reject} = pending.get(msg.id)
      pending.delete(msg.id)
      if (msg.error) reject(msg.error)
      else resolve(msg.result)
    }
  }

  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = idCounter++
      pending.set(id, {resolve, reject})
      ws.send(JSON.stringify({id, method, params}))
    })
  }

  return {send, close: () => ws.close()}
}

async function main() {
  await mkdir(outDir, {recursive: true})
  const db = new PGlite()
  const rows = async (q, args = []) => (await db.query(q, args)).rows
  const one = async (q, args = []) => Object.values((await rows(q, args))[0])[0]
  const file = async path => db.exec(await readFile(new URL('../' + path, import.meta.url), 'utf8'))
  const admin = randomUUID()

  console.log('1. Setting up database schema and migrations...')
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

  // Insert students with photos and chest numbers
  const studentRecords = [
    ['Arjun Sharma', 1, '101', 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=120'],
    ['Bilal Ahmed', 2, '201', 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=120'],
    ['Chetan Kumar', 2, '202', 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=120'],
    ['David Roy', 3, '301', 'https://images.unsplash.com/photo-1492562080023-ab3db95bfbce?w=120'],
    ['Eshan Varma', 1, '102', 'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?w=120'],
    ['Farhan Ali', 2, '203', 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=120'],
    ['Gautam Menon', 3, '302', 'https://images.unsplash.com/photo-1522075469751-3a6694fb2f61?w=120'],
    ['Haris Khan', 1, '103', 'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?w=120']
  ]

  const insertedStudents = []
  for (const [name, teamId, chest, photo] of studentRecords) {
    const [s] = await rows(
      'insert into students(name, team_id, chest_number, photo_url) values($1, $2, $3, $4) returning id, name, team_id',
      [name, teamId, chest, photo]
    )
    insertedStudents.push(s)
    await rows('insert into public_photo_permissions(student_id) values($1)', [s.id])
  }

  // Auth setup for admin commands
  await rows("select set_config('test.user', $1, false)", [admin])
  await db.exec('set role authenticated')

  const command = (cmd, p) => one('select meet_command($1, $2)', [cmd, p])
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

  console.log('2. Entering registrations and publishing results...')
  const [s0, s1, s2, s3, s4, s5] = insertedStudents
  const ent0_100m = await enter('100m Race', [s0])
  const ent1_100m = await enter('100m Race', [s1])
  const ent3_100m = await enter('100m Race', [s3])

  const ent1_mar = await enter('Marathon', [s1])
  const ent0_mar = await enter('Marathon', [s0])

  const ent0_200m = await enter('200m Race', [s0])
  const ent1_200m = await enter('200m Race', [s1])
  const ent3_200m = await enter('200m Race', [s3])

  const ent1_chess = await enter('Chess', [s1])
  const ent4_chess = await enter('Chess', [s4])

  const entDoubles_team2 = await enter('Badminton (Doubles)', [s1, s2])

  // Publish 100m: 1st=Arjun (15 A pts), 2nd=Bilal (10 A pts), 3rd=David (5 A pts)
  await recordResult('publish', '100m Race', [ent0_100m, ent1_100m, ent3_100m])
  // Publish Marathon: 1st=Bilal (Stamina Award, excluded from individual pts)
  await recordResult('publish', 'Marathon', [ent1_mar, ent0_mar, ''])
  // Publish Chess: 1st=Bilal (3 TB pts), 2nd=Eshan (2 TB pts)
  await recordResult('publish', 'Chess', [ent1_chess, ent4_chess, ''])
  // Publish Badminton: 1st=Team 2 (Bilal & Chetan each 3 TB pts)
  await recordResult('publish', 'Badminton (Doubles)', [entDoubles_team2, '', ''])
  // Publish 200m: 1st=Bilal (15 A pts), 2nd=Arjun (10 A pts)
  await recordResult('publish', '200m Race', [ent1_200m, ent0_200m, ''])

  // Enable public visibility
  await one("select champion_command('visibility_on', '')")

  console.log('3. Starting mock API gateway and Next.js server...')
  const sessions = new Map([['admin-token', admin], ['admin', admin]])

  const gateway = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost')
    const user = req.headers.authorization?.slice(7)
    const send = (v, status = 200) => {
      res.writeHead(status, {'Content-Type': 'application/json'})
      res.end(JSON.stringify(v))
    }

    try {
      const bytes = []
      for await (const chunk of req) bytes.push(chunk)
      const body = JSON.parse(Buffer.concat(bytes).toString() || '{}')

      if (url.pathname === '/auth/v1/user') {
        const target = user === 'admin' || user === 'admin-token' ? admin : user
        if (!target) return send({}, 401)
        return send({id: target})
      }

      const result = await db.transaction(async tx => {
        const uid = sessions.get(user) || (user === 'admin' ? admin : null)
        await tx.exec(uid ? 'set local role authenticated' : 'set local role anon')
        await tx.query("select set_config('test.user',$1,true)", [uid || ''])

        if (url.pathname === '/rest/v1/rpc/individual_awards') {
          const res = await tx.query(
            'select individual_awards($1, $2, $3) as data',
            [body.internal ?? false, body.management ?? false, body.compact ?? false]
          )
          return res.rows[0].data
        }

        if (url.pathname === '/rest/v1/rpc/official_board') {
          const res = await tx.query('select official_board() as data')
          return res.rows[0].data
        }

        if (url.pathname === '/rest/v1/rpc/meet_public_counts') {
          const res = await tx.query('select meet_public_counts() as data')
          return res.rows[0].data
        }

        if (url.pathname === '/rest/v1/rpc/admin_portal_summary') {
          const res = await tx.query('select admin_portal_summary() as data')
          return res.rows[0].data
        }

        if (url.pathname === '/rest/v1/rpc/admin_standings') {
          const res = await tx.query('select admin_standings($1) as data', [body.include_winners ?? false])
          return res.rows[0].data
        }

        if (url.pathname === '/rest/v1/rpc/champion_command') {
          const res = await tx.query('select champion_command($1, $2) as data', [body.action, body.expected ?? ''])
          return res.rows[0].data
        }

        if (url.pathname === '/rest/v1/rpc/admin_assignments') {
          return [{account: 'admin@wafysports.com', role: 'admin', team_id: null}]
        }

        if (url.pathname === '/rest/v1/staff') {
          return (await tx.query('select id, role, team_id from staff where id=auth.uid()')).rows
        }

        if (url.pathname === '/rest/v1/teams') {
          return (await tx.query('select * from teams order by id')).rows
        }

        if (url.pathname === '/rest/v1/students') {
          return (await tx.query('select * from students order by name')).rows
        }

        if (url.pathname === '/rest/v1/meet_settings') {
          return (await tx.query('select * from meet_settings')).rows
        }

        if (url.pathname === '/rest/v1/scoring_rules') {
          return (await tx.query('select * from scoring_rules')).rows
        }

        if (url.pathname === '/rest/v1/registration_controls') {
          return (await tx.query('select * from registration_controls')).rows
        }

        return {}
      })
      send(result)
    } catch (e) {
      console.error('Gateway error:', e)
      send({message: e.message}, 500)
    }
  })

  gateway.listen(0, '127.0.0.1')
  await once(gateway, 'listening')
  const gatewayPort = gateway.address().port

  const nextPort = 35914
  const baseUrl = `http://127.0.0.1:${nextPort}`
  const nextProcess = spawn(
    process.execPath,
    ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', String(nextPort)],
    {
      stdio: 'inherit',
      env: {
        ...process.env,
        SUPABASE_URL: `http://127.0.0.1:${gatewayPort}`,
        SUPABASE_PUBLISHABLE_KEY: 'test-key'
      }
    }
  )

  const cdpPort = 9223
  const chromeProcess = spawn(
    chromePath,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      `--remote-debugging-port=${cdpPort}`,
      'about:blank'
    ],
    {stdio: 'ignore'}
  )

  try {
    console.log('4. Waiting for Next.js server and Chrome CDP...')
    for (let i = 0; i < 60; i++) {
      try {
        const res = await fetch(`${baseUrl}/api/board`)
        if (res.ok) break
      } catch {}
      await new Promise(r => setTimeout(r, 500))
    }

    const cdp = await connectCDP(cdpPort)
    await cdp.send('Page.enable')
    await cdp.send('Network.enable')

    async function capture(urlPath, filename, width = 1440, height = 900, isAdmin = false) {
      // Set viewport
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width,
        height,
        deviceScaleFactor: 1,
        mobile: width < 600
      })

      // Set cookie if admin
      if (isAdmin) {
        await cdp.send('Network.setCookie', {
          name: 'sports_session',
          value: 'admin',
          domain: '127.0.0.1',
          path: '/'
        })
      } else {
        await cdp.send('Network.clearBrowserCookies')
      }

      await cdp.send('Page.navigate', {url: `${baseUrl}${urlPath}`})
      await new Promise(r => setTimeout(r, 1200)) // Wait for rendering

      const {data: b64} = await cdp.send('Page.captureScreenshot', {format: 'png', captureBeyondViewport: false})
      const targetPath = `${outDir}/${filename}`
      await writeFile(targetPath, Buffer.from(b64, 'base64'))
      console.log(`Saved screenshot: ${targetPath} (${width}x${height})`)
    }

    console.log('5. Capturing visual review screenshots...')

    // 1. Super Admin Individual Leaderboard - Desktop
    await capture('/admin/individual-awards/leaderboard', 'admin-leaderboard-desktop.png', 1440, 1000, true)

    // 2. Super Admin Individual Leaderboard - Mobile
    await capture('/admin/individual-awards/leaderboard', 'admin-leaderboard-mobile.png', 390, 844, true)

    // 3. Super Admin Individual Awards - Public Visibility Management Interface
    await capture('/admin/individual-awards', 'admin-visibility-control.png', 1440, 1000, true)

    // 4. Public Homepage - Live Individual Championship Top Three Visible (Desktop)
    await capture('/', 'public-home-leaderboard-desktop.png', 1440, 1050, false)

    // 5. Public Homepage - Live Individual Championship Top Three Visible (Mobile)
    await capture('/', 'public-home-leaderboard-mobile.png', 390, 844, false)

    // 6. Public Awards Page (Desktop)
    await capture('/awards', 'public-awards-desktop.png', 1440, 1000, false)

    // 7. Public Homepage with Visibility OFF
    await one("select champion_command('visibility_off', '')")
    await capture('/', 'public-visibility-off-home.png', 1440, 1000, false)

    cdp.close()
    console.log('All 7 visual review screenshots successfully created in design-review/leaderboard/!')
  } finally {
    chromeProcess.kill()
    nextProcess.kill()
    gateway.closeAllConnections()
    gateway.close()
    await db.close()
  }
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
