import {PGlite} from '@electric-sql/pglite'
import {readFile,readdir} from 'node:fs/promises'
import assert from 'node:assert/strict'
const pg=new PGlite()
const file=p=>readFile(new URL('../'+p,import.meta.url),'utf8')
try{
 await pg.exec("create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.user',true),'')::uuid$$;grant usage on schema auth to authenticated,anon")
 await pg.exec(await file('supabase/schema.sql'))
 for(const m of (await readdir(new URL('../supabase/migrations',import.meta.url))).sort())if(m<'2026112805')await pg.exec(await file('supabase/migrations/'+m))
 await pg.exec(await file('supabase/seeds/competition.sql'))
 await pg.exec("insert into auth.users values ('00000000-0000-0000-0000-000000000001');insert into staff values ('00000000-0000-0000-0000-000000000001','leader',1);insert into students(name,team_id) select 'Runner '||n,1+(n%3) from generate_series(1,210)n;analyze students")
 async function plan(){
 await pg.exec("set role authenticated;select set_config('test.user','00000000-0000-0000-0000-000000000001',false)")
 const {rows}=await pg.query('explain (analyze,format json) select id,name from students where team_id=1 order by name,id limit 20')
 const p=rows[0]['QUERY PLAN'][0],nodes=[]
 function walk(n){nodes.push(n['Node Type']+(n['Index Name']?' '+n['Index Name']:''));n.Plans?.forEach(walk)}walk(p.Plan)
 console.log(nodes.join(' → '),'execution ms',p['Execution Time']);await pg.exec('reset role')
 }
 await plan();await pg.exec(await file('supabase/migrations/2026112805_portal_performance.sql'));await plan()
 await pg.exec('set role authenticated')
 assert.equal((await pg.query('select team_overview() s')).rows[0].s.students,70)
 await assert.rejects(pg.query("select admin_registration_page('event',null,null,'',1)"),/Super Admin required/)
 await assert.rejects(pg.query('select draw_directory()'),/denied/)
 await pg.exec("reset role;insert into auth.users values('00000000-0000-0000-0000-000000000002');insert into staff values('00000000-0000-0000-0000-000000000002','admin',null);set role authenticated;select set_config('test.user','00000000-0000-0000-0000-000000000002',false)")
 const entries=(await pg.query("select admin_registration_page('event',1,'A','race',1) s")).rows[0].s
 assert.ok(entries.rows.length>0&&entries.rows.every(r=>r.team_id===1&&r.category==='A'))
 await pg.exec('reset role;set role anon')
 await assert.rejects(pg.query('select team_overview()'),/permission denied/)
}finally{await pg.close()}

