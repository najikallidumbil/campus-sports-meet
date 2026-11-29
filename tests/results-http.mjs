// Run after npm run build. Set PLAYWRIGHT_MODULE and CHROME_PATH for viewport checks.
import assert from 'node:assert/strict'
import http from 'node:http'
import {once} from 'node:events'
import {spawn} from 'node:child_process'
import {createRequire} from 'node:module'

const teams=[1,2,3].map((id,i)=>({id,name:'Team '+id,points:30-i*10,overall_rank:id,a_points:0,b_points:0,c_points:30-i*10,firsts:i===0?1:0,seconds:i===1?1:0,thirds:i===2?1:0,scored:1}))
const event={id:'10000000-0000-4000-8000-000000000001',name:'4×100m Relay',kind:'team',category:'C',registration_open:true,team_limit:null,group_size:4}
const result={event_id:'10000000-0000-4000-8000-000000000001',team_id:1,entry_id:'group',place:1,points:30,winners:Array.from({length:4},(_,i)=>({name:'Runner '+(i+1),photo:null}))}
const board={teams,results:[result],students:[],totalEvents:28,events:[{...event,completed:true,published_at:'2026-11-27T08:00:00Z'}]}
const studentId='00000000-0000-4000-8000-000000000001'
const fixture={id:'official-draw',event_id:event.id,name:'Chess',kind:'individual',category:'B',format:'knockout',published_at:'2026-11-27T08:00:00Z',outcomes:{},roster:[1,2].map(i=>({id:'r'+i,team_id:i,team:'Team '+i,members:[{name:'Player '+i,photo:'https://images.example.invalid/athlete.png'}]})),matches:[{n:1,round:'Final',a:'r1',b:'r2'}]}
let legacy=false
let empty=false
let mutationCalls=0
let registrationOpen=true
const gateway=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost')
 const user=req.headers.authorization?.slice(7)
 const send=(data,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data))}
 if(url.pathname==='/auth/v1/token'){
   let raw='';req.on('data',p=>raw+=p);req.on('end',()=>{
     const {email,password}=JSON.parse(raw),account=email.split('@')[0]
     if(password!=='synthetic-test'||!['manager','manager2','manager3','draw','admin'].includes(account))return send({},401)
     send({access_token:account,expires_in:3600,user:{id:account}})
   });return
 }
 if(legacy){
   if(url.pathname==='/rest/v1/team_standings')return send(teams.map(({id,name,points,scored})=>({id,name,points,scored})))
   if(url.pathname==='/rest/v1/student_ratings')return send([])
   if(url.pathname.includes('/rpc/')||['meet_catalog','registration_controls','meet_results','scoring_rules','draft_places','admin_result_events'].includes(url.pathname.split('/').at(-1)))return send({code:url.pathname.includes('/rpc/')?'PGRST202':'PGRST205'},404)
 }
 if(url.pathname.endsWith('/rpc/individual_awards')){
   let raw='';req.on('data',part=>raw+=part);req.on('end',()=>{
     const options=JSON.parse(raw)
     if((options.internal||options.management)&&user!=='admin')return send({},403)
     const runner={student_id:studentId,rank:1,name:'Test athlete',team_id:1,team:'Team 1',a:15,b:3,c:0,details:[{event:'100m Race',category:'A',place:1,points:15}]}
     send({champion:null,sprinter:empty?null:runner,stamina:null,public_leaderboard:true,top_three:empty?[]:[runner],rows:empty?[]:[runner],...(options.management?{candidate:runner,unfinished:1,corrections:0,sources:{}}:{})})
   });return
 }
 if(url.pathname.endsWith('/rpc/participation_snapshot'))return send({limits:{A:4,B:3,C:null},events:[event],members:{}})
 if(url.pathname.endsWith('/rpc/meet_public_counts'))return send({students:210,categories:{A:13,B:8,C:7}})
 if(url.pathname.endsWith('/rpc/fixture_page'))return send(empty?{events:[],fixture:null}:{events:[{id:event.id,name:'Chess'}],fixture})
 if(url.pathname==='/rest/v1/rpc/published_fixtures')return send([])
 if(url.pathname==='/auth/v1/user')return send({id:user})
 if(url.pathname.startsWith('/rest/v1/rpc/admin_')){
   if(user!=='admin')return send({},403)
   if(url.pathname.endsWith('admin_standings'))return send({official:teams,projected:teams.map(t=>({...t,correction_delta:0})),draft:teams,published:1,pending:1,winners:[]})
   if(url.pathname.endsWith('admin_assignments'))return send([])
   if(url.pathname.endsWith('admin_registration_page'))return send({teams,rows:[]})
   return send({teams:teams.map(t=>({id:t.id,students:0,registrations:0})),events:1,notEntered:0,drafts:0,registrationOpen:true,pendingDraws:0,publishedDraws:0,activity:[]})
 }
 if(url.pathname.endsWith('/rpc/draw_identity'))return send(user==='admin'?'admin':user==='draw'?'DRAW_ADMIN':null)
 if(url.pathname.endsWith('/rpc/team_overview'))return send({name:'Team 1',students:1,registrations:0,events:1,points:30,registration_open:true})
 if(url.pathname.endsWith('/rpc/draw_directory'))return send([{id:event.id,name:'Chess',format:'knockout',category:'B',enabled:true,closed:true,working:false,official:true,count:2,matches:1}])
 if(url.pathname.endsWith('/rpc/draw_workspace'))return send([])
 if(url.pathname==='/rest/v1/rpc/official_board')return send(empty?{...board,results:[],events:[],teams:teams.map(t=>({...t,scored:0,points:0,a_points:0,b_points:0,c_points:0,firsts:0,seconds:0,thirds:0,overall_rank:1}))}:board)
 if(url.pathname==='/rest/v1/rpc/meet_command'){
   mutationCalls++
   let raw=''
   req.on('data',part=>raw+=part)
   req.on('end',()=>{const body=JSON.parse(raw);if(user==='admin'&&body.command==='registration_control')registrationOpen=body.payload.registration_open==='true';send({})})
   return
 }
 if(user==='draw'&&url.pathname==='/rest/v1/staff')return send([])
 if(!['manager','manager2','manager3','admin'].includes(user))return send({},401)
 const staff={id:user,role:user==='admin'?'admin':'leader',team_id:user==='admin'?null:Number(user.slice(-1))||1}
 const privateTables=['admin_result_events','draft_places','result_history','awards','public_photo_permissions']
 const table=url.pathname.split('/').at(-1)
 if(table==='students'&&url.searchParams.get('id')==='eq.'+studentId)return send([{id:studentId,team_id:1,name:'Test Student'}])
 if(user==='manager'&&privateTables.includes(table))return send({},403)
 const controls=[['global','meet'],['category','A'],['category','B'],['category','C'],['event','10000000-0000-4000-8000-000000000001']].map(([scope,target])=>({scope,target,registration_open:scope==='global'?registrationOpen:true,opens_at:null,closes_at:null}))
 const data={registration_controls:controls,registration_audit:[],staff:[staff],teams,events:[event],admin_result_events:[{...event,status:'PUBLISHED',result_version:1,pending_edit:true}],students:[],entries:[],entry_members:[],scoring_rules:[{category:'C',first_points:30,second_points:20,third_points:10}],meet_settings:[{registration_open:true,student_limit:null}],draft_places:[{event_id:'10000000-0000-4000-8000-000000000001',entry_id:'private-nomination',place:1}],result_history:[],awards:[],public_photo_permissions:[]}
 send((data[table]??[]).slice(Number(url.searchParams.get('offset'))||0))
})
gateway.listen(0,'127.0.0.1')
await once(gateway,'listening')
const port=Number(process.env.RESULT_TEST_PORT||34985)
const base='http://127.0.0.1:'+port
const server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(port)],{stdio:'pipe',env:{...process.env,SUPABASE_URL:'http://127.0.0.1:'+gateway.address().port,SUPABASE_PUBLISHABLE_KEY:'test'}})
let browser
try{
 for(let i=0;i<100;i++){try{await fetch(base+'/api/board');break}catch{await new Promise(r=>setTimeout(r,100))}}
 for(const [account,destination] of [['admin','/admin'],['manager','/staff'],['manager2','/staff'],['manager3','/staff'],['draw','/draw']]){
  const login=await fetch(base+'/api/login',{method:'POST',headers:{origin:base,'Content-Type':'application/json'},body:JSON.stringify({email:account+'@example.invalid',password:'synthetic-test'})})
  assert.equal(login.status,200,account);assert.equal((await login.json()).destination,destination)
  assert.match(login.headers.get('set-cookie'),/HttpOnly/i)
 }
 for(const audience of ['public','manager','admin']){
   const headers=audience==='public'?{}:{cookie:'sports_session='+audience}
   const r=await fetch(base+'/api/dashboard',{headers})
   assert.equal(r.status,audience==='public'?401:200)
   assert.equal((await r.text()).includes('private-nomination'),audience==='admin')
   if(audience==='admin')continue
   for(const action of ['student','delete_student','champion_publish','draft','publish','publish_batch','unpublish','delete_result']){
     const req=await fetch(base+'/api/manage',{method:'POST',headers:{...headers,origin:base,'Content-Type':'application/json'},body:JSON.stringify({action})})
     assert.equal(req.status,audience==='public'?401:403)
   }
 }
 assert.equal(mutationCalls,0)
 assert.ok(!(await (await fetch(base+'/api/board')).text()).includes('private-nomination'))
 assert.match(await (await fetch(base+'/staff/results',{headers:{cookie:'sports_session=manager'}})).text(),/Team 1(?:<!-- -->)? results/)
 const adminHeaders={cookie:'sports_session=admin'}
 assert.equal((await fetch(base+'/staff',{headers:adminHeaders})).url,base+'/admin')
 for(const [path,marker] of [['','Quick actions'],['teams','Team 1'],['teams/1','Rename team'],['students','Search students'],['students/'+studentId,'Event participation'],['events','Add new event'],['events/new','Create event'],['registrations','All categories'],['registration-control','Open All Registrations'],['results','Batch publication'],['leaderboard','Internal Overall'],['reports','Download CSV'],['draws','Fixture Management'],['settings','Participation limits'],['users','User Management'],['logout','Sign out']]){
  const r=await fetch(base+'/admin/'+path,{headers:adminHeaders})
  assert.match(r.headers.get('cache-control')??'',/no-store/,path);assert.equal(r.status,200,path);assert.ok((await r.text()).includes(marker),path)
 }
 for(const audience of ['public','manager','draw']){
  const headers=audience==='public'?{}:{cookie:'sports_session='+audience}
  assert.equal((await fetch(base+'/admin/events/new',{headers,redirect:'manual'})).status,307)
  const create=await fetch(base+'/api/manage',{method:'POST',headers:{...headers,origin:base,'Content-Type':'application/json'},body:JSON.stringify({action:'event',name:'Test event',category:'A',team_limit:'2'})})
  assert.equal(create.status,audience==='public'?401:403)
  for(const suffix of ['','?export=csv'])assert.equal((await fetch(base+'/api/admin/leaderboard'+suffix,{headers})).status,audience==='public'?401:403)
  assert.equal((await fetch(base+'/admin/leaderboard',{headers,redirect:'manual'})).status,307)
 }
 const csv=await fetch(base+'/api/admin/leaderboard?export=csv&mode=comparison',{headers:adminHeaders})
 assert.match(csv.headers.get('cache-control'),/no-store/)
 assert.match(await csv.text(),/PRIVATE — UNPUBLISHED RESULTS/)
 legacy=true
 assert.equal((await (await fetch(base+'/api/board')).json()).teams.length,3)
 assert.deepEqual(await (await fetch(base+'/api/fixtures')).json(),[])
 for(const audience of ['admin','manager']){
   const page=await fetch(base+'/staff',{headers:{cookie:'sports_session='+audience}})
   assert.ok((await page.text()).includes(audience==='admin'?'requires the sports database migrations':'Events and registrations'))
 }
 assert.ok(!(await (await fetch(base+'/fixtures')).text()).includes('temporarily unavailable'))
 legacy=false
 const rename=await fetch(base+'/api/manage',{method:'POST',headers:{...adminHeaders,origin:base,'Content-Type':'application/json'},body:JSON.stringify({action:'rename',team_id:1,name:'Team 1'})})
 assert.equal(rename.status,200)
 console.log('Production API and role-specific dashboard checks passed.')
 if(process.env.PLAYWRIGHT_MODULE){
   const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE)
   browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH})
   const page=await browser.newPage()
   await page.route('https://images.example.invalid/athlete.png',route=>route.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZ6kAAAAASUVORK5CYII=','base64')}))
   await page.goto(base+'/fixtures')
   const image=page.locator('.opponent img').first()
   await image.scrollIntoViewIfNeeded()
   await page.waitForFunction(()=>document.querySelector('.opponent img')?.naturalWidth===1)
   for(const width of [375,768,1440]){
     await page.setViewportSize({width,height:900})
     await page.goto(base)
     await page.getByRole('heading',{name:'Overall championship'}).waitFor()
     assert.equal(await page.locator('.race-card').count(),1)
     assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'overflow at '+width)
     if(width>500){
       const cards=await page.locator('.team-block').allTextContents()
       assert.match(cards[0],/Team 2/);assert.match(cards[1],/Team 1/);assert.match(cards[2],/Team 3/)
     }
     await page.getByRole('link',{name:/^Category A\b/}).click()
     await page.getByText('No published results match these filters.').waitFor()
     await page.getByRole('link',{name:'All results',exact:true}).click()
     await page.getByText('4 group members').click()
     await page.locator('.group-member').filter({hasText:'Runner 1'}).first().waitFor()
   }
   const context=page.context()
   await context.addCookies([{name:'sports_session',value:'admin',url:base}])
   await page.goto(base+'/admin/registration-control')
   const controls=page.locator('#registration-control')
   await controls.getByRole('button',{name:'Close All Registrations'}).waitFor()
   for(const width of [375,768,1440]){
     await page.setViewportSize({width,height:900})
     assert.ok(await controls.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Control panel overflow at '+width)
     await page.getByRole('button',{name:'Toggle navigation'}).click()
     if(width<=800){
       await page.locator('aside').getByRole('link',{name:'Overall Leaderboard'}).click()
       await page.waitForURL('**/admin/leaderboard')
       await page.reload()
       await page.getByRole('heading',{name:'Internal Overall — Includes Unpublished Results'}).waitFor()
       assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Admin standings overflow at '+width)
       await page.goBack();await page.goto(base+'/admin/registration-control')
     }else{
       assert.ok(await page.locator('aside').isHidden())
       await page.getByRole('button',{name:'Toggle navigation'}).click()
     }
   }
   page.once('dialog',dialog=>dialog.accept())
   await controls.getByRole('button',{name:'Close All Registrations'}).click()
   await page.getByText('Changes saved.',{exact:true}).waitFor()
   await controls.getByRole('button',{name:'Reopen All Registrations'}).waitFor()
   await context.addCookies([{name:'sports_session',value:'manager',url:base}])
   await page.setViewportSize({width:360,height:800})
   await page.goto(base+'/staff')
   await page.getByRole('link',{name:'Register participants'}).waitFor()
   await page.locator('.mobile-menu summary').click()
   await page.locator('.mobile-menu').getByRole('link',{name:'Event Registration',exact:true}).click()
   await page.waitForURL('**/staff/register')
   await page.getByRole('link',{name:'All events',exact:true}).waitFor()
   await page.goto(base+'/staff/register?event='+event.id)
   await page.getByText('Registration is currently closed by the Super Admin.',{exact:true}).waitFor()
   assert.ok(await page.getByRole('button',{name:'Save group draft'}).isDisabled())
   registrationOpen=true
   await page.waitForFunction(()=>Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='Save group draft'&&!b.disabled),{},{timeout:25000})
   if(process.env.DESIGN_SHOTS){
    const {mkdir}=await import('node:fs/promises')
    const out=process.env.DESIGN_SHOTS;await mkdir(out,{recursive:true})
    const race={...event,id:studentId,name:'100m Race',category:'A',kind:'individual',completed:true,published_at:'2026-11-27T09:00:00Z'}
    board.events.unshift(race)
    board.results.push(...teams.map(t=>({event_id:race.id,team_id:t.id,entry_id:'test-'+t.id,place:t.id,points:[15,10,5][t.id-1],winners:[{name:'Test athlete '+t.id,photo:null}]})))
    await fetch(base+'/api/manage',{method:'POST',headers:{...adminHeaders,origin:base,'Content-Type':'application/json'},body:JSON.stringify({action:'publish',event_id:race.id})})
    for(const [name,url,user,width] of [
     ['awards-desktop','/awards','',1440],['awards-mobile','/awards','',390],['awards-admin','/admin/individual-awards?mode=internal','admin',1024],['home-desktop','/','',1440],['home-mobile','/','',390],['home-tablet','/','',768],['leaderboard','/leaderboard','',1280],['individual','/results/A','',1280],['group','/results/C','',1280],['fixtures','/fixtures','',1280],['login','/staff','',1280],['admin','/admin','admin',1280],['manager','/staff','manager',1280],['draw','/draw','draw',1280],['registration','/staff/register?event='+event.id,'manager',390],['result-entry','/admin/results?event='+event.id,'admin',1280]
    ]){
      await context.clearCookies();if(user)await context.addCookies([{name:'sports_session',value:user,url:base}])
      await page.setViewportSize({width,height:850});await page.goto(base+url);if(name==='admin')await page.getByRole('heading',{name:'Quick actions'}).waitFor();await page.waitForLoadState('networkidle');await page.screenshot({path:out+'/'+name+'.png',fullPage:true})
    }
    board.events.shift();board.results.splice(1)
   }
   empty=true
   const changed=await fetch(base+'/api/manage',{method:'POST',headers:{cookie:'sports_session=admin',origin:base,'Content-Type':'application/json'},body:JSON.stringify({action:'unpublish',event_id:event.id})})
   assert.equal(changed.status,200)
   await page.goto(base)
   await page.reload()
   await page.getByText('Official results will appear here once published.').waitFor()
   assert.equal(await page.locator('.team-block.neutral').count(),3)
   if(process.env.DESIGN_SHOTS){
     await fetch(base+'/api/manage',{method:'POST',headers:{...adminHeaders,origin:base,'Content-Type':'application/json'},body:JSON.stringify({action:'entry',event_id:event.id})})
     for(const width of [1440,768,390]){
       await page.setViewportSize({width,height:850})
       await page.goto(base)
       await page.getByRole('heading',{name:'The challenge awaits.'}).waitFor()
       assert.equal(await page.locator('.position').count(),0)
       await page.screenshot({path:process.env.DESIGN_SHOTS+'/opening-'+width+'.png',fullPage:true})
     }
     await page.locator('.small-nav summary').click()
     await page.screenshot({path:process.env.DESIGN_SHOTS+'/mobile-navigation.png'})
   }
   for(const [audience,paths] of [
     ['public',['/','/awards','/leaderboard','/teams','/results','/results/A','/results/B','/results/C','/fixtures','/staff']],
     ['manager',['/staff','/staff/awards','/staff/students','/staff/team','/staff/register','/staff/register?event='+event.id,'/staff/registrations','/staff/fixtures','/staff/results','/staff/leaderboard','/staff/profile']],
     ['draw',['/draw','/draw/events','/draw/generate','/draw/drafts','/draw/published','/draw/brackets','/draw/export']],
     ['admin',['/admin','/admin/individual-awards','/admin/teams','/admin/teams/1','/admin/students','/admin/students/'+studentId,'/admin/events','/admin/registrations','/admin/registration-control','/admin/results','/admin/draws','/admin/leaderboard?mode=comparison','/admin/reports','/admin/users','/admin/settings','/admin/logout']]
   ]){
    await context.clearCookies();if(audience!=='public')await context.addCookies([{name:'sports_session',value:audience,url:base}])
    for(const path of paths){
      assert.equal((await page.goto(base+path)).status(),200,path)
      for(const width of [320,360,375,390,430,768,1024,1280,1440,1920]){
        await page.setViewportSize({width,height:850})
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,path+' overflow at '+width)
      }
    }
   }
   console.log('All four audiences, 41 routes and ten viewport widths passed.')
   console.log('Phone, tablet, desktop, filters, group expansion and neutral empty state passed.')
 }
} finally {await browser?.close();server.kill();gateway.closeAllConnections();gateway.close()}


