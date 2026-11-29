import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile,readdir} from 'node:fs/promises'
import {randomUUID} from 'node:crypto'
import {PGlite} from '@electric-sql/pglite'

test('individual awards follow result versions, eligibility, publication and database permissions',async()=>{
 const db=new PGlite()
 const rows=async(q,args=[])=>(await db.query(q,args)).rows
 const one=async(q,args=[])=>Object.values((await rows(q,args))[0])[0]
 const file=async(path)=>db.exec(await readFile(new URL('../'+path,import.meta.url),'utf8'))
 const admin=randomUUID()
 const board=(internal=false,management=false)=>one('select individual_awards($1,$2,false)',[internal,management])
 const announce=(action,id)=>one('select champion_command($1,$2)',[action,id])
 const command=(cmd,p)=>one('select meet_command($1,$2)',[cmd,p])
 try{
 await db.exec("create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.user',true),'')::uuid$$;grant usage on schema auth to authenticated,anon")
 await file('supabase/schema.sql')
 for(const f of (await readdir(new URL('../supabase/migrations/',import.meta.url))).sort())await file('supabase/migrations/'+f)
 await file('supabase/seeds/competition.sql')
 await db.exec("delete from events where catalog_name not in ('100m Race','Marathon','200m Race','Chess','Badminton (Doubles)')")
 await rows('insert into auth.users values($1)',[admin]);await rows("insert into staff values($1,'admin',null)",[admin])
 const students=await rows("insert into students(name,team_id) values ('Runner A',1),('Runner B',2),('Partner',2) returning id,team_id")
 await rows("select set_config('test.user',$1,false)",[admin]);await db.exec('set role authenticated')
 const ev=Object.fromEntries((await rows('select id,catalog_name from events')).map(e=>[e.catalog_name,e.id]))
 async function enter(name,group){await command('entry',{event_id:ev[name],team_id:group[0].team_id,members:group.map(s=>s.id)})
 return one('select id from entries where team_id=$1 and event_id=$2',[group[0].team_id,ev[name]])}
 async function result(action,name,ids){const version=await one('select result_version from admin_result_events where id=$1',[ev[name]])
 await command(action,{event_id:ev[name],version,winners:ids??[]})}
 const [a,b,c]=students
 const race='100m Race',distance='200m Race',mar='Marathon'
 const a1=await enter(race,[a]),b1=await enter(race,[b]),a2=await enter(distance,[a]),b2=await enter(distance,[b]),bm=await enter(mar,[b]),ch=await enter('Chess',[b]),pair=await enter('Badminton (Doubles)',[b,c])
 await result('draft',race,[a1,b1,'']);await result('draft',mar,[bm,'',''])
 assert.equal((await board()).sprinter,null);assert.equal((await board()).stamina,null)
 assert.equal((await board(true,true)).sprinter.name,a.name??'Runner A')
 await result('publish',race,[a1,b1,'']);await result('publish',mar,[bm,'',''])
 assert.equal((await board()).stamina.student_id,b.id)
 await result('publish','Chess',[ch,'','']);await result('publish','Badminton (Doubles)',[pair,'',''])
 assert.equal((await board()).public_leaderboard,false)
 assert.deepEqual((await board()).rows,[])
 const adminView=await board(false,true)
 assert.equal(adminView.rows.length,3)
 assert.equal(adminView.rows[0].student_id,a.id)
 const runner=adminView.rows.find(r=>r.student_id===b.id);assert.deepEqual([runner.a,runner.b,runner.c],[10,3,3]);assert.equal(adminView.rows.find(r=>r.student_id===c.id).c,3)
 await announce('visibility_on','')
 assert.equal((await board()).public_leaderboard,true)
 let data=await board();assert.equal(data.rows[0].student_id,a.id)
 assert.equal(data.rows.length,2)
 await announce('visibility_off','')
 assert.deepEqual((await board()).rows,[])
 await announce('visibility_on','')
 data=await board();assert.equal(data.rows[0].student_id,a.id)
 assert.equal(await one('select show_public_individual_leaderboard from public.meet_settings'),true)
 assert.equal((await board()).public_leaderboard,true)
 await assert.rejects(announce('publish',a.id),/outstanding/)
 await result('publish',distance,[b2,a2,'']);data=await board(false,true);assert.equal(data.candidate.student_id,b.id)
 assert.equal((await board()).champion,null)
 const teamPoints=await one('select points from team_standings where id=2')
 assert.ok(teamPoints>=15+10+15+12+30)
 await announce('draft',b.id);await announce('publish',b.id);assert.equal((await board()).champion.student_id,b.id)
 await announce('unpublish',b.id);assert.equal((await board()).champion,null);await announce('publish',b.id)
 assert.equal(await one('select points from team_standings where id=2'),teamPoints)
 await result('draft',race,[b1,a1,'']);assert.equal((await board()).sprinter.student_id,a.id);assert.equal((await board(true,true)).sprinter.student_id,b.id)
 await result('publish',race,[b1,a1,'']);assert.equal((await board()).sprinter.student_id,b.id)
 await result('unpublish',race);assert.equal((await board()).champion,null);assert.equal((await board()).sprinter,null);assert.equal((await board(false,true)).review,true)
 await result('unpublish',mar);assert.equal((await board()).stamina,null)
 await result('publish',race,[a1,b1,'']);await result('unpublish','Chess');await result('unpublish','Badminton (Doubles)')
 assert.equal((await board(false,true)).tied,true);await assert.rejects(announce('publish',a.id),/tie/)
 await db.exec("reset role;set role anon;select set_config('test.user','',false)");assert.equal((await board()).champion,null)
 assert.ok(!('draft' in await one('select individual_awards(null,null,null)')));await assert.rejects(board(true),/privilege|permission/i);await assert.rejects(announce('publish',a.id),/permission/)
 }finally{await db.close()}
})
