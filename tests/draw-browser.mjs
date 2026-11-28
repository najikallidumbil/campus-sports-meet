import assert from 'node:assert/strict'
import http from 'node:http'
import {once} from 'node:events'
import {spawn} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {createRequire} from 'node:module'
import {PGlite} from '@electric-sql/pglite'
import defaults from '../scripts/draw-identity.json' with {type:'json'}

// Exercises the production app with the real migrated SQL and an isolated Auth adapter.
export async function verifyDrawBrowser(source,{operator,manager,chess}){
 const db=new PGlite({loadDataDir:await source.dumpDataDir()})
 await db.query('update sports_draw.operators set rotated_at=null where user_id=$1',[operator])
 const sessions=new Map()
 let initial=process.env.TEST_DRAW_INITIAL_PASSWORD||randomUUID(),secret=initial
 const managerToken=randomUUID()
 sessions.set(managerToken,manager)
 const rpc={
   draw_identity:['draw_identity',[]],draw_directory:['draw_directory',[]],
   draw_event_detail:['draw_event_detail',['eid']],draw_command:['draw_command',['action','eid','payload']],
   fixture_page:['fixture_page',['selected_event']],published_fixtures:['published_fixtures',[]]
 }
 const gateway=http.createServer(async(req,res)=>{
   const url=new URL(req.url,'http://localhost'),id=sessions.get(req.headers.authorization?.slice(7))
   const send=(v,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(v))}
   try{
     const bytes=[];for await(const part of req)bytes.push(part)
     const body=JSON.parse(Buffer.concat(bytes).toString()||'{}')
     if(url.pathname==='/auth/v1/token'){
       if(body.email!==defaults.email||body.password!==secret)return send({},400)
       const token=randomUUID();sessions.set(token,operator);return send({user:{id:operator},access_token:token,expires_in:3600})
     }
     if(url.pathname==='/auth/v1/user'){
       if(!id)return send({},401)
       if(req.method==='PUT'){secret=body.password;await db.query('update auth.users set encrypted_password=$1 where id=$2',[randomUUID(),id]);sessions.clear();sessions.set(managerToken,manager)}
       return send({id})
     }
     const result=await db.transaction(async tx=>{
       await tx.exec(id?'set local role authenticated':'set local role anon')
       await tx.query("select set_config('test.uid',$1,true),set_config('request.jwt.claims',$2,true)",[id||'',JSON.stringify({iat:Math.ceil(Date.now()/1000)})])
       if(url.pathname==='/rest/v1/staff')return (await tx.query('select id,role,team_id from staff where id=auth.uid()')).rows
       const endpoint=url.pathname.split('/').at(-1),spec=rpc[endpoint]
       if(!spec)throw Error('Unsupported fixture route')
       const args=spec[1].map(key=>body[key]);return (await tx.query('select '+spec[0]+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') as data',args)).rows[0].data
     });send(result)
   }catch{send({},403)}
 })
 gateway.listen(0,'127.0.0.1');await once(gateway,'listening')
 const port=34997,base='http://127.0.0.1:'+port
 const server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(port)],{stdio:'ignore',env:{...process.env,DRAW_AUTH_EMAIL:defaults.email,DRAW_LOGIN_USERNAME:defaults.username,SUPABASE_URL:'http://127.0.0.1:'+gateway.address().port,SUPABASE_PUBLISHABLE_KEY:'test'}})
 let browser
 try{
   for(let i=0;i<100;i++){try{await fetch(base+'/staff');break}catch{await new Promise(r=>setTimeout(r,100))}}
   const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE)
   browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH})
   const page=await browser.newPage({viewport:{width:390,height:844}})
   async function signIn(password){
     await page.goto(base+'/staff');await page.getByLabel('Username or email').fill(defaults.username)
     await page.getByLabel('Password',{exact:true}).fill(password);await page.getByRole('button',{name:'Sign in',exact:true}).click();await page.waitForURL('**/draw')
   }
   await signIn(initial)
   const replacement=randomUUID()
   await page.getByLabel('Choose a new password').fill(replacement)
   await page.getByRole('button',{name:'Change password and sign in again'}).click();await page.waitForURL('**/staff')
   await signIn(replacement)
   await page.goto(base+'/staff');await page.waitForURL('**/draw')
   await page.getByRole('link',{name:'Generate a draw ↗'}).click()
   await page.locator('article').filter({has:page.getByRole('heading',{name:'Chess',exact:true})}).getByRole('link').click()
   await page.getByText('Registered entries (9)').waitFor()
   await page.getByRole('button',{name:'Generate random draw'}).click()
   await page.getByRole('button',{name:'Save draft'}).click()
   await page.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent==='Save draft'&&b.disabled)&&!document.querySelector('fieldset:disabled'))
   assert.deepEqual(await(await fetch(base+'/api/fixtures')).json(),[])
   page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Publish fixtures'}).click()
   await page.waitForFunction(()=>!document.querySelector('fieldset:disabled')&&![...document.querySelectorAll('button')].some(b=>b.textContent==='Publish fixtures'))
   const official=await(await fetch(base+'/api/fixtures')).json();assert.equal(official[0].event_id,chess);assert.equal(official[0].roster.length,9)
   const denied=await page.evaluate(async()=>(await fetch('/api/admin/leaderboard')).status);assert.equal(denied,403)
   for(const width of [320,768,1440]){await page.setViewportSize({width,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))}
   await page.goto(base+'/fixtures');await page.getByRole('heading',{name:'Chess',exact:true}).waitFor()
   await page.context().clearCookies();await page.context().addCookies([{name:'sports_session',value:managerToken,url:base}])
   await page.goto(base+'/staff/fixtures');await page.getByRole('heading',{name:'Chess',exact:true}).waitFor()
   console.log('Draw browser workflow passed: alias, rotation, nine Chess entries, draft privacy, publication, public and manager fixtures, restricted access and responsive layouts.')
 }finally{await browser?.close();server.kill();gateway.closeAllConnections();gateway.close();await db.close()}
}
