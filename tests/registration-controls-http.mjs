// Run after npm run build. The Next.js handler uses the real migrated SQL function
// through a loopback Auth/PostgREST adapter and a disposable PostgreSQL database.
import assert from 'node:assert/strict'
import http from 'node:http'
import {once} from 'node:events'
import {spawn} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {readFile,readdir} from 'node:fs/promises'
import {PGlite} from '@electric-sql/pglite'

const db=new PGlite()
const users=['admin','one','two','three'].map((session,i)=>({session,id:randomUUID(),role:i?'leader':'admin',team_id:i||null}))
const rows=async(q,args=[])=>(await db.query(q,args)).rows
const file=async p=>db.exec(await readFile(new URL('../'+p,import.meta.url),'utf8'))
const gateway=http.createServer(async(req,res)=>{
 const user=users.find(u=>u.session===req.headers.authorization?.slice(7))
 function send(data,status=200){res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data))}
 if(!user)return send({},401)
 const path=new URL(req.url,'http://localhost').pathname
 if(path==='/auth/v1/user')return send({id:user.id})
 if(path==='/rest/v1/staff')return send([user])
 if(path!=='/rest/v1/rpc/meet_command')return send({},404)
 let raw=''
 for await(const part of req)raw+=part
 const {command,payload}=JSON.parse(raw)
 try{
   await db.transaction(async tx=>{
     await tx.exec('set local role authenticated')
     await tx.query("select set_config('test.user',$1,true)",[user.id])
     await tx.query('select meet_command($1,$2)',[command,payload])
   })
   send({})
 }catch(error){send({code:error.code,message:error.message},400)}
})
let server
try{
 await db.exec("create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.user',true),'')::uuid$$;grant usage on schema auth to authenticated,anon")
 await file('supabase/schema.sql')
 for(const name of (await readdir(new URL('../supabase/migrations/',import.meta.url))).sort()) await file('supabase/migrations/'+name)
 await file('supabase/seeds/competition.sql')
 for(const u of users){await rows('insert into auth.users values($1)',[u.id]);await rows('insert into staff values($1,$2,$3)',[u.id,u.role,u.team_id])}
 const athletes=await rows("insert into students(name,team_id) select 'Runner '||n,t.id from teams t cross join generate_series(1,3)n returning *")
 const [a,b]=athletes.filter(s=>s.team_id===1)
 const [race]=await rows("select * from events where name='100m Race'")
 const [chess]=await rows("select * from events where name='Chess'")
 const [relay]=await rows("select * from events where name='Football'")
 gateway.listen(0,'127.0.0.1');await once(gateway,'listening')
 const port=Number(process.env.CONTROL_TEST_PORT||34986),base='http://127.0.0.1:'+port
 server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(port)],{stdio:'pipe',env:{...process.env,SUPABASE_URL:'http://127.0.0.1:'+gateway.address().port,SUPABASE_PUBLISHABLE_KEY:'fixture'}})
 for(let i=0;i<100;i++){try{await fetch(base+'/api/dashboard');break}catch{await new Promise(r=>setTimeout(r,100))}}
 async function post(session,action,fields,expected=200){
   const r=await fetch(base+'/api/manage',{method:'POST',headers:{origin:base,'Content-Type':'application/json',cookie:'sports_session='+session},body:JSON.stringify({action,...fields})})
   const body=await r.json()
   assert.equal(r.status,expected,action+' '+JSON.stringify(body))
   return body.error
 }
 const control=(scope,target,fields,status=200)=>post('admin','registration_control',{scope,target,...fields},status)
 const lineup={event_id:race.id,members:a.id,previous:''}
 await post('one','lineup',lineup)
 const [entry]=await rows('select * from entries')
 await control('global','meet',{registration_open:false})
 await post('one','registration_control',{scope:'global',target:'meet',registration_open:true},403)
 for(const user of users.slice(1)){
   const student=athletes.find(s=>s.team_id===user.team_id)
   assert.match(await post(user.session,'entry',{event_id:chess.id,members:student.id,override_confirmed:'true'},400),/closed/)
 }
 for(const [action,fields] of [['withdraw',{id:entry.id}],['lineup',{...lineup,members:b.id,previous:a.id}],['entry',{id:entry.id,members:b.id}],['group_draft',{event_id:relay.id,members:a.id}]]){
   assert.match(await post('one',action,fields,400),/closed/)
 }
 assert.deepEqual(await rows('select * from entries'),[entry])
 await post('admin','entry',{id:entry.id,members:b.id},400)
 await post('admin','lineup',{event_id:race.id,team_id:1,members:b.id,previous:a.id,override_confirmed:'true'})
 assert.ok((await rows("select * from registration_audit where action='override'")).length)
 await control('category','A',{registration_open:false})
 await control('global','meet',{registration_open:true})
 await post('one','lineup',{...lineup,previous:b.id},400)
 await post('one','entry',{event_id:chess.id,members:a.id})
 await control('event',race.id,{registration_open:false})
 await control('category','A',{registration_open:true})
 await post('one','lineup',{...lineup,previous:b.id},400)
 await control('event',race.id,{registration_open:true})
 await post('one','lineup',{...lineup,previous:b.id})
 for(const [scope,target] of [['global','meet'],['category','A'],['event',race.id]]){
   await control(scope,target,{opens_at:'2099-01-01T10:00'})
   await post('one','lineup',{...lineup,previous:a.id},400)
   await control(scope,target,{opens_at:'',closes_at:'2020-01-01T10:00'})
   const [setting]=await rows('select * from registration_controls where scope=$1 and target=$2',[scope,target])
   assert.equal(new Date(setting.closes_at).toISOString(),'2020-01-01T04:30:00.000Z')
   await post('one','lineup',{...lineup,previous:a.id},400)
   await control(scope,target,{registration_open:true},400)
   await control(scope,target,{registration_open:true,closes_at:'2099-01-01T10:00'})
   await post('one','lineup',{...lineup,previous:a.id})
   await control(scope,target,{closes_at:''})
 }
 // The window expires on the database clock without a subsequent settings write.
 const expires=Date.now()+1800
 const istInput=new Date(expires+330*60_000).toISOString().slice(0,-1)
 await control('event',race.id,{closes_at:istInput})
 await post('one','lineup',{...lineup,previous:a.id})
 await new Promise(done=>setTimeout(done,Math.max(0,expires-Date.now()+50)))
 await post('one','lineup',{...lineup,previous:a.id},400)
 await control('event',race.id,{closes_at:''})
 // Two parallel HTTP requests compete for the last A slot.
 async function contender(s){
   const r=await fetch(base+'/api/manage',{method:'POST',headers:{origin:base,'Content-Type':'application/json',cookie:'sports_session=one'},
     body:JSON.stringify({action:'entry',event_id:race.id,members:s.id})})
   return r.status
 }
 const competitors=athletes.filter(s=>s.team_id===1&&s.id!==a.id)
 assert.deepEqual((await Promise.all(competitors.map(contender))).sort(),[200,400])
 assert.equal((await rows('select id from entries where event_id=$1 and team_id=1',[race.id])).length,2)
 const [winner]=await rows('select * from entries where event_id=$1',[race.id])
 await post('admin','publish',{event_id:race.id,version:'0',first:winner.id})
 const official=await rows('select official_board() board')
 await control('global','meet',{registration_open:false})
 assert.match(await post('admin','withdraw',{id:winner.id,override_confirmed:'true'},400),/result/)
 assert.deepEqual(await rows('select official_board() board'),official)
 const [runner,sub]=athletes.filter(s=>s.team_id===3)
 const catalog=await rows('select * from events order by name')
 const regular=catalog.filter(e=>e.category==='A'&&!e.participation_exempt&&e.id!==race.id)
 const marathon=catalog.find(e=>e.catalog_name==='Marathon')
 const individual=(e,student=runner)=>post('three','entry',{event_id:e.id,members:student.id})
 await control('global','meet',{registration_open:true,opens_at:'',closes_at:''})
 await individual(marathon,sub)
 for(const e of regular.slice(0,3)){await individual(e);await individual(e,sub)}
 const attempts=await Promise.allSettled(regular.slice(3,5).map(e=>individual(e)))
 assert.equal(attempts.filter(r=>r.status==='fulfilled').length,1)
 const fifth=regular[attempts[0].status==='fulfilled'?4:3]
 await individual(fifth,sub)
 await individual(marathon)
 assert.match(await post('admin','entry',{team_id:3,event_id:fifth.id,members:runner.id},400),/4 Category A/)
 const [replace]=await rows('select id from entries where student_id=$1 and event_id=$2',[sub.id,fifth.id])
 assert.match(await post('three','entry',{id:replace.id,members:runner.id},400),/4 Category A/)
 const [drop]=await rows('select id from entries where student_id=$1 and event_id=$2',[runner.id,regular[0].id])
 await post('three','withdraw',{id:drop.id});await post('three','entry',{id:replace.id,members:runner.id})
 const bs=catalog.filter(e=>e.category==='B'&&e.id!==chess.id)
 for(const e of bs.slice(0,3))await individual(e)
 assert.match(await post('three','entry',{event_id:bs[3].id,members:runner.id},400),/3 Category B/)
 for(const e of catalog.filter(e=>e.category==='C'&&e.group_size===4).slice(0,2)){
 await post('three','group_draft',{event_id:e.id,members:runner.id})
 }
 await post('one','participation_rules',{category:'A',limit:2},403)
 await post('admin','participation_rules',{category:'A',limit:2,exempt:marathon.id})
 const [saved]=await rows('select count(*)::int n from entry_members m join events e on e.id=m.event_id where student_id=$1 and category=$2 and not participation_exempt',[runner.id,'A'])
 assert.equal(saved.n,4)
 await db.transaction(async tx=>{
   await tx.exec('set local role authenticated')
   await tx.query("select set_config('test.user',$1,true)",[users[0].id])
   const [{snapshot}]=(await tx.query('select participation_snapshot() snapshot')).rows
   assert.equal(snapshot.limits.A,2)
   const enrolled=snapshot.events.filter(e=>snapshot.members[runner.id].includes(e.id))
   assert.equal(enrolled.filter(e=>e.category==='A'&&!e.exempt).length,4)
   assert.ok(enrolled.some(e=>e.marathon&&e.exempt))
 })

 console.log('Direct HTTP checks passed: three managers, all mutation types, hierarchical controls, IST windows, extension, preservation, override audit and published-result protection.')
}finally{server?.kill();gateway.closeAllConnections();gateway.close();await db.close()}
