import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {randomUUID} from 'node:crypto'
import {PGlite} from '@electric-sql/pglite'

test('registration caps, group drafts, privacy and all podium scores', async()=>{
 const db=new PGlite()
 const rows=async(sql,args=[])=>(await db.query(sql,args)).rows
 const file=async(path)=>db.exec(await readFile(new URL('../'+path,import.meta.url),'utf8'))
 const command=(command,payload)=>rows('select meet_command($1,$2)',[command,JSON.stringify(payload)])
 const users=Array.from({length:4},()=>randomUUID())
 const login=async(i)=>{
   await db.exec('reset role;set role authenticated')
   await rows("select set_config('test.user',$1,false)",[users[i]])
 }
 try {
   await db.exec("create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.user',true),'')::uuid$$;grant usage on schema auth to authenticated,anon")
   await file('supabase/schema.sql')
   for(const [i,id] of users.entries()){
     await rows('insert into auth.users values($1)',[id])
     await rows('insert into staff values($1,$2,$3)',[id,i?'leader':'admin',i||null])
   }
   await db.exec("alter table students add column photo_url text; insert into students(team_id,name,photo_url) select t.id,'Athlete '||n,'https://photos.invalid/'||t.id||'/'||n from teams t cross join generate_series(1,12) n")
   const snapshot=async()=>Promise.all(['teams','students','staff','auth.users'].map(t=>rows('select * from '+t+' order by id')))
   const before=await snapshot()
   await file('supabase/migrations/2026112701_competition.sql')
   await file('supabase/migrations/2026112702_registration.sql')
   await file('supabase/migrations/2026112703_publication.sql')
   await file('supabase/migrations/2026112704_registration_controls.sql')
   await file('supabase/seeds/competition.sql')
   await file('supabase/seeds/competition.sql')
   assert.deepEqual(await snapshot(),before)
   const catalog=await rows('select * from events')
   assert.equal(catalog.length,28)
   const groups={'4×100m Relay':4,'4×200m Relay':4,'Relay Swimming':4,'Tug of War':8,Football:11,Volleyball:6,'Badminton (Doubles)':2}
   const roster=before[1]
   const ids=(team,n)=>roster.filter(s=>s.team_id===team).slice(0,n).map(s=>s.id)
   const publish=async(e,winners,version=0)=>command('publish',{event_id:e.id,winners,version})
   for(const e of catalog.filter(e=>e.category==='C')){
     const size=groups[e.name]
     assert.equal(e.group_size,size)
     const members=ids(1,size)
     await login(1)
     await command('group_draft',{event_id:e.id,members:members.slice(1)})
     const [group]=await rows('select * from entries where event_id=$1',[e.id])
     assert.equal(group.is_draft,true)
     await assert.rejects(command('entry',{id:group.id,members:members.slice(1)}),/required number/)
     await assert.rejects(command('group_draft',{id:group.id,members:ids(1,size+1)}),/required number/)
     await assert.rejects(command('entry',{id:group.id,members:members.map(()=>members[0])}),/distinct/)
     await assert.rejects(command('entry',{event_id:e.id,members}),/existing group/)
     await login(0)
     await assert.rejects(publish(e,[group.id,'','']),/distinct registered/)
     await login(1)
     await command('entry',{id:group.id,members})
   }
   for(const [category,cap,points] of [['A',2,[15,10,5]],['B',3,[12,8,4]]]){
     const events=catalog.filter(e=>e.category===category)
     assert.equal(events.length,category==='A'?13:8)
     assert.ok(events.every(e=>e.team_limit===cap))
     const e=events[0]
     for(const team of [1,2,3]){
       await login(team)
       const lineup=(members,previous=[])=>command('lineup',{event_id:e.id,members,previous})
       await assert.rejects(lineup(ids(team,cap+1)),/participant limit/)
       await assert.rejects(lineup([ids(team,1)[0],ids(team,1)[0]]),/distinct/)
       await assert.rejects(lineup(ids(team===1?2:1,1)),/assigned team/)
       const members=ids(team,cap)
       await lineup(members.slice(0,1))
       await lineup(members,members.slice(0,1))
       await assert.rejects(lineup([],[]),/Refresh/)
       await assert.rejects(command('entry',{event_id:e.id,members:[ids(team,cap+1).at(-1)]}),/participant limit/)
     }
     await login(0)
     const entries=await rows('select id from entries where event_id=$1 order by team_id,id',[e.id])
     assert.equal(entries.length,cap*3)
     await publish(e,entries.slice(0,3).map(r=>r.id))
     assert.deepEqual((await rows('select points::int n from meet_results where event_id=$1 order by place',[e.id])).map(r=>r.n),points)
   }
   const relay=catalog.find(e=>e.name==='4×100m Relay')
   for(const team of [2,3]){
     await login(team)
     await command('entry',{event_id:relay.id,members:ids(team,4)})
   }
   await login(0)
   const entries=await rows('select id from entries where event_id=$1 order by team_id',[relay.id])
   const winners=entries.map(r=>r.id)
   await command('draft',{event_id:relay.id,winners,version:0})
   const batchEvent=catalog.find(e=>e.category==='A'&&e.id!==catalog.find(x=>x.category==='A').id)
   const extra=[]
   for(const team of [1,2,3]){
     await command('entry',{event_id:batchEvent.id,team_id:team,members:ids(team,1)})
     extra.push((await rows('select id from entries where event_id=$1 and team_id=$2',[batchEvent.id,team]))[0].id)
   }
   await command('draft',{event_id:batchEvent.id,winners:extra,version:0})
   const items=[{event_id:relay.id,version:1},{event_id:batchEvent.id,version:1}]
   await assert.rejects(command('publish_batch',{items:[items[0],{...items[1],version:0}]}),/Refresh/)
   assert.equal((await rows('select * from meet_results where event_id=$1',[relay.id])).length,0)
   await command('publish_batch',{items})
   await assert.rejects(command('publish_batch',{items}),/Refresh/)
   assert.deepEqual((await rows('select c_points::int n from team_standings order by id')).map(r=>r.n),[30,20,10])
   await publish(relay,winners.reverse(),2)
   assert.deepEqual((await rows('select c_points::int n from team_standings order by id')).map(r=>r.n),[10,20,30])
   await command('global_registration',{registration_open:false})
   await login(2)
   await assert.rejects(command('withdraw',{id:entries[1].id}),/result|closed/)
   await assert.rejects(command('entry',{event_id:catalog.find(e=>e.name==='Chess').id,members:ids(2,1)}),/closed/)
   await assert.rejects(command('global_registration',{registration_open:true}),/Access denied/)
   await login(0)
   await command('global_registration',{registration_open:true})
   await rows('insert into public_photo_permissions values($1)',[ids(1,1)[0]])
   await db.exec('reset role; set role anon')
   const publicRows=await rows('select winners from meet_results where event_id=$1',[relay.id])
   assert.equal(publicRows.flatMap(r=>r.winners).filter(w=>w.photo).length,1)
   await assert.rejects(rows('select * from public_photo_permissions'),/permission denied/)
 } finally {await db.close()}
})
