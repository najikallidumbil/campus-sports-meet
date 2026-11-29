import http from 'node:http'
import {once} from 'node:events'
import {spawn} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {mkdir, readFile, readdir, writeFile} from 'node:fs/promises'
import {PGlite} from '@electric-sql/pglite'

const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const outDir = 'design-review/schedule'

async function connectCDP(port) {
  let wsUrl = null
  for (let i = 0; i < 40; i++) {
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
  if (!wsUrl) throw new Error('Could not connect to Chrome CDP on port ' + port)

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
  const manager = randomUUID()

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

  // Setup staff accounts
  await rows('insert into auth.users values($1)', [admin])
  await rows("insert into staff values($1, 'admin', null)", [admin])

  await rows('insert into auth.users values($1)', [manager])
  await rows("insert into staff values($1, 'leader', 1)", [manager])

  // Setup some students
  const studentRecords = [
    ['Arjun Sharma', 1, '101', 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=120'],
    ['Bilal Ahmed', 2, '201', 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=120'],
    ['Chetan Kumar', 2, '202', 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=120'],
    ['David Roy', 3, '301', 'https://images.unsplash.com/photo-1492562080023-ab3db95bfbce?w=120']
  ]

  for (const [name, teamId, chest, photo] of studentRecords) {
    const [s] = await rows(
      'insert into students(name, team_id, chest_number, photo_url) values($1, $2, $3, $4) returning id',
      [name, teamId, chest, photo]
    )
    await rows('insert into public_photo_permissions(student_id) values($1)', [s.id])
  }

  // Set Chess & Plank to manual_status = 'live' for the live demonstration broadcast
  await rows("update schedule_entries set manual_status = 'live' where import_key in ('schedule_20261201_chess', 'schedule_20261201_plank')")

  console.log('2. Starting mock API gateway and Next.js server...')
  const sessions = new Map([
    ['admin', admin],
    ['manager', manager]
  ])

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
        const target = user === 'admin' ? admin : (user === 'manager' ? manager : user)
        if (!target) return send({}, 401)
        return send({id: target})
      }

      const result = await db.transaction(async tx => {
        const uid = sessions.get(user) || (user === 'admin' ? admin : (user === 'manager' ? manager : null))
        await tx.exec(uid ? 'set local role authenticated' : 'set local role anon')
        await tx.query("select set_config('test.user',$1,true)", [uid || ''])

        if (url.pathname === '/rest/v1/rpc/get_schedule') {
          const res = await tx.query(
            'select get_schedule($1, $2) as data',
            [body.p_admin ?? false, body.p_team ?? null]
          )
          return res.rows[0].data
        }

        if (url.pathname === '/rest/v1/rpc/schedule_command') {
          const res = await tx.query(
            'select schedule_command($1, $2) as data',
            [body.action, body.payload ?? {}]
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

        if (url.pathname === '/rest/v1/rpc/individual_awards') {
          const res = await tx.query(
            'select individual_awards($1, $2, $3) as data',
            [body.internal ?? false, body.management ?? false, body.compact ?? false]
          )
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

  const nextPort = 35925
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

  const cdpPort = 9225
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
    console.log('3. Waiting for Next.js server and Chrome CDP...')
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

    async function capture(urlPath, filename, width = 1440, height = 900, sessionRole = null) {
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width,
        height,
        deviceScaleFactor: 1,
        mobile: width < 600
      })

      if (sessionRole) {
        await cdp.send('Network.setCookie', {
          name: 'sports_session',
          value: sessionRole,
          domain: '127.0.0.1',
          path: '/'
        })
      } else {
        await cdp.send('Network.clearBrowserCookies')
      }

      await cdp.send('Page.navigate', {url: `${baseUrl}${urlPath}`})
      await new Promise(r => setTimeout(r, 1500))

      const {data: b64} = await cdp.send('Page.captureScreenshot', {format: 'png', captureBeyondViewport: false})
      const targetPath = `${outDir}/${filename}`
      await writeFile(targetPath, Buffer.from(b64, 'base64'))
      console.log(`Saved screenshot: ${targetPath} (${width}x${height})`)
    }

    console.log('4. Capturing schedule visual review screenshots...')

    // 1. Homepage Live Now broadcast section, Coming Up Next, and Deadlines - Desktop
    await capture('/', 'homepage-live-desktop.png', 1440, 1100, null)

    // 2. Homepage Live Now broadcast section - Mobile
    await capture('/', 'homepage-live-mobile.png', 390, 844, null)

    // 3. Public Schedule page - Desktop
    await capture('/schedule', 'public-schedule-desktop.png', 1440, 1050, null)

    // 4. Public Schedule page - Mobile
    await capture('/schedule', 'public-schedule-mobile.png', 390, 844, null)

    // 5. Super Admin Schedule Management - Desktop
    await capture('/admin/schedule', 'admin-schedule-desktop.png', 1440, 1050, 'admin')

    // 6. Super Admin Schedule Management - Mobile
    await capture('/admin/schedule', 'admin-schedule-mobile.png', 390, 844, 'admin')

    // 7. Team Manager Published Schedule tab
    await capture('/staff/schedule', 'team-manager-schedule.png', 1440, 950, 'manager')

    cdp.close()
    console.log('All 7 schedule visual review screenshots successfully created in design-review/schedule/!')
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
