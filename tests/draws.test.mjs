import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile,readdir} from 'node:fs/promises'
import {randomUUID} from 'node:crypto'
import {PGlite} from '@electric-sql/pglite'

test('draw permissions, fair brackets, drafts, revision approval and progression',async()=>{
 const db=new PGlite()
 const rows=async(sql,args=[])=>(await db.query(sql,args)).rows
 const scalar=async(sql,args=[])=>Object.values((await rows(sql,args))[0])[0]
 const file=async(path)=>db.exec(await readFile(new URL('../'+path,import.meta.url),'utf8'))
 const admin=randomUUID(),manager=randomUUID(),operator=randomUUID()
 async function login(id){
   await db.exec('reset role;set role authenticated')
   await rows("select set_config('test.uid',$1,false),set_config('request.jwt.claims',$2,false)",[id,JSON.stringify({iat:Math.ceil(Date.now()/1000)+1})])
 }
 const draw=(action,eid,payload={})=>rows('select draw_command($1,$2,$3)',[action,eid,payload])
 const meet=(command,payload)=>rows('select meet_command($1,$2)',[command,payload])
 const desk=async(id)=>scalar('select draw_event_detail($1)',[id])
 try{
 await db.exec("create role anon; create role authenticated; create schema auth; create table auth.users(id uuid primary key,encrypted_password text); create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;grant usage on schema auth to authenticated,anon")
 await file('supabase/schema.sql')
 for(const name of (await readdir(new URL('../supabase/migrations/',import.meta.url))).sort())await file('supabase/migrations/'+name)
 await file('supabase/seeds/competition.sql')
 for(const id of [admin,manager,operator])await rows('insert into auth.users(id) values($1)',[id])
 await rows("insert into staff values($1,'admin',null),($2,'leader',1)",[admin,manager])
 await rows('insert into sports_draw.operators(user_id) values($1)',[operator])
 await login(operator)
 assert.equal(await scalar('select draw_identity()'),'ROTATE')
 await assert.rejects(scalar('select draw_directory()'),/denied/)
 await assert.rejects(scalar('select draw_workspace()'),/denied/)
 await db.exec('reset role')
 await rows("update auth.users set encrypted_password='rotated-test-hash' where id=$1",[operator])
 await login(operator)
 assert.equal(await scalar('select draw_identity()'),'DRAW_ADMIN')
 const catalog=await scalar('select draw_workspace()')
 assert.deepEqual(catalog.map(e=>e.name).sort(),['Chess','Arm Wrestling','Football','Volleyball','Tug of War','Badminton (Doubles)'].sort())
 const chess=catalog.find(e=>e.name==='Chess').id
 const arm=catalog.find(e=>e.name==='Arm Wrestling').id
 const football=catalog.find(e=>e.name==='Football').id
 await assert.rejects(meet('entry',{event_id:chess}),/denied/i)
 await assert.rejects(meet('publish',{event_id:chess}),/denied/i)
 await assert.rejects(draw('configure',chess),/Super Admin/)
 await assert.rejects(rows('select * from sports_draw.versions'),/permission denied/)
 assert.equal((await rows('select * from draft_places')).length,0)
 await login(admin)
 for(const team of [1,2,3]){
   const students=await rows("insert into students(name,team_id) select 'Player '||n,$1 from generate_series(1,11)n returning id",[team])
   for(const s of students.slice(0,3))await meet('entry',{event_id:chess,team_id:team,members:[s.id]})
   for(const s of students.slice(0,team===3?1:2))await meet('entry',{event_id:arm,team_id:team,members:[s.id]})
   await meet('entry',{event_id:football,team_id:team,members:students.slice(0,10).map(s=>s.id)})
 }
 await assert.rejects(draw('generate',chess),/close registration/)
 await meet('global_registration',{registration_open:false})
 if(process.env.DRAW_BROWSER_TEST==='1'){
   await db.exec('reset role')
   const {verifyDrawBrowser}=await import('./draw-browser.mjs')
   await verifyDrawBrowser(db,{operator,manager,chess})
 }
 await login(operator)
 await draw('generate',chess)
 const directory=await scalar('select draw_directory()')
 assert.equal(directory.find(e=>e.id===chess).count,9)
 assert.ok(directory.every(e=>e.entries===undefined))
 let v=(await desk(chess)).working
 const prelim=v.matches.filter(m=>m.round==='Preliminary')
 assert.equal(prelim.length,8)
 assert.equal(prelim.filter(m=>!m.b).length,7)
 assert.equal(new Set(prelim.flatMap(m=>[m.a,m.b]).filter(Boolean)).size,9)
 const pairing=prelim.find(m=>m.b)
 const team=id=>v.roster.find(r=>r.id===id).team_id
 assert.notEqual(team(pairing.a),team(pairing.b))
 await draw('save',chess,{version:v.id})
 await draw('generate',chess,{version:v.id})
 v=(await desk(chess)).working
 assert.equal((await scalar('select published_fixtures()')).length,0)
 await draw('publish',chess,{version:v.id})
 await assert.rejects(draw('generate',chess),/locked/)
 await draw('generate',arm)
 assert.equal((await desk(arm)).working.roster.length,5)
 await draw('generate',football)
 let f=(await desk(football)).working
 assert.equal(f.matches.length,3)
 const bye=f.matches.find(m=>!m.b),semi=f.matches.find(m=>m.b&&!m.a.startsWith('W:')&&!m.b.startsWith('W:'))
 assert.ok(bye&&semi)
 await draw('publish',football,{version:f.id})
 await assert.rejects(draw('advance',football,{version:f.id}),/Super Admin/)
 await login(admin)
 await draw('advance',football,{version:f.id,match:String(semi.n),winner:semi.a})
 const final=f.matches.at(-1)
 await draw('advance',football,{version:f.id,match:String(final.n),winner:bye.a})
 assert.ok((await rows('select * from awards')).length===0)
 await draw('configure',football,{enabled:true,format:'league',third_place:false})
 await draw('revision',football,{version:f.id})
 await login(operator)
 await draw('generate',football)
 const revision=(await desk(football)).working
 const games=revision.matches.filter(m=>m.b)
 assert.equal(games.length,3)
 assert.equal(new Set(games.map(m=>[m.a,m.b].sort().join())).size,3)
 await assert.rejects(draw('publish',football,{version:revision.id}),/approve/)
 await login(admin)
 await draw('publish',football,{version:revision.id})
 await meet('global_registration',{registration_open:true})
 const [student]=await rows("insert into students(name,team_id) values('Sixth',3) returning id")
 await meet('entry',{event_id:arm,team_id:3,members:[student.id]})
 await meet('global_registration',{registration_open:false})
 let armEvent=await desk(arm)
 assert.notEqual(armEvent.generation,armEvent.working.generation)
 await assert.rejects(draw('publish',arm,{version:armEvent.working.id}),/regenerate/)
 await draw('generate',arm,{version:armEvent.working.id})
 assert.equal((await desk(arm)).working.roster.length,6)
 await login(manager)
 await assert.rejects(scalar('select draw_workspace()'),/denied/)
 await assert.rejects(draw('generate',arm),/denied/)
 const official=await scalar('select published_fixtures()')
 assert.equal(official.length,2)
 assert.ok(!official.some(e=>e.event_id===arm))
 await db.exec('reset role;set role anon')
 assert.deepEqual(await scalar('select published_fixtures()'),official)
 const page=await scalar('select fixture_page($1)',[official[1].event_id])
 assert.equal(page.events.length,2)
 assert.deepEqual(page.fixture,official[1])
 assert.ok(!page.events.some(e=>e.id===arm))
 await assert.rejects(scalar('select draw_workspace()'),/permission denied/)
 }finally{await db.close()}
})
