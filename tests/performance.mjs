import http from 'node:http'
import {once} from 'node:events'
import {spawn} from 'node:child_process'
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'

const teams=[1,2,3].map(id=>({id,name:'Team '+id,overall_rank:id,points:40-id,scored:4,firsts:2,seconds:1,thirds:1,a_points:10,b_points:10,c_points:20-id}))
const events=Array.from({length:28},(_,i)=>({id:'10000000-0000-4000-8000-'+String(i+1).padStart(12,'0'),category:i<13?'A':i<21?'B':'C',name:'Meet event '+(i+1),kind:i<21?'individual':'team',team_limit:2,group_size:4,registration_open:true,completed:true}))
const results=events.flatMap(e=>teams.map(t=>({event_id:e.id,team_id:t.id,entry_id:e.id+t.id,place:t.id,points:5,winners:Array.from({length:e.kind==='team'?4:1},(_,i)=>({name:'Athlete '+i,photo:null}))})))
const students=Array.from({length:210},(_,i)=>({id:'athlete-'+i,name:'Athlete '+i,team_id:i%3+1}))
const board={teams,events,students:[],results,totalEvents:28}
let calls=0
const gateway=http.createServer(async(req,res)=>{
 calls++; await new Promise(r=>setTimeout(r,35))
 const u=new URL(req.url,'http://local'),path=u.pathname.split('/').pop(),user=req.headers.authorization?.slice(7)
 const tid=Number(user?.slice(-1))||1
 const tables={teams,students:students.filter(s=>s.team_id===tid),events,entries:[],entry_members:[],registration_controls:[],scoring_rules:[],meet_settings:[{}],staff:[{id:user,role:'leader',team_id:tid}]}
 let data=path==='official_board'?board:path==='published_fixtures'?[]:path==='user'?{id:user}:tables[path]??[]
 if(path==='meet_public_counts')data={students:210,categories:{A:13,B:8,C:7}}
 if(path==='fixture_page')data={events:[],fixture:null}
 if(path==='team_overview')data={name:'Team '+tid,students:70,registrations:0,events:28,points:20,registration_open:true}
 if(Array.isArray(data)){const offset=Number(u.searchParams.get('offset'));data=data.slice(offset,offset+Number(u.searchParams.get('limit')||1000))}
 res.setHeader('content-type','application/json');res.end(JSON.stringify(data))
})
gateway.listen(0,'127.0.0.1');await once(gateway,'listening')
const port=34992,base='http://127.0.0.1:'+port
const server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-p',String(port),'-H','127.0.0.1'],{stdio:'ignore',env:{...process.env,SUPABASE_URL:'http://127.0.0.1:'+gateway.address().port,SUPABASE_PUBLISHABLE_KEY:'synthetic'}})
const median=a=>a.sort((x,y)=>x-y)[Math.floor(a.length/2)]
let browser
try{
 for(let n=0;n<100;n++){try{await fetch(base+'/api/board');break}catch{await new Promise(r=>setTimeout(r,100))}}
 for(const path of ['/','/staff','/api/board']){
 const times=[],bytes=[],requests=[]
 for(let i=0;i<5;i++){const begin=performance.now(),start=calls;const r=await fetch(base+path,{headers:{cookie:'sports_session=manager1'}})
 assert.equal(r.status,200);bytes.push((await r.arrayBuffer()).byteLength);times.push(Math.round(performance.now()-begin));requests.push(calls-start)}
 console.log(path,{median_ms:median(times),html_or_json_bytes:median(bytes),upstream:median(requests)})
 }
 const start=performance.now(),before=calls
 await Promise.all(Array.from({length:24},(_,i)=>fetch(base+(i<3?'/staff':'/api/board'),{headers:i<3?{cookie:'sports_session=manager'+(i+1)}:{}}).then(async r=>{assert.equal(r.status,200);await r.arrayBuffer()})))
 console.log('24 simultaneous requests',{elapsed_ms:Math.round(performance.now()-start),upstream:calls-before})
 if(process.env.PLAYWRIGHT_MODULE){
 const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE)
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:process.env.LIGHTHOUSE_CLI?['--remote-debugging-port=34994']:[]})
 const ctx=await browser.newContext({viewport:{width:375,height:800}});await ctx.addCookies([{name:'sports_session',value:'manager1',url:base}])
 for(const path of ['/','/staff']){
 const page=await ctx.newPage(),cdp=await ctx.newCDPSession(page);await cdp.send('Network.enable');await cdp.send('Network.setCacheDisabled',{cacheDisabled:true});await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:80,downloadThroughput:200000,uploadThroughput:100000})
 await page.addInitScript(()=>{window.metrics={CLS:0,LCP:0};new PerformanceObserver(l=>{for(const e of l.getEntries())if(!e.hadRecentInput)window.metrics.CLS+=e.value}).observe({type:'layout-shift',buffered:true});new PerformanceObserver(l=>{for(const e of l.getEntries())window.metrics.LCP=e.startTime}).observe({type:'largest-contentful-paint',buffered:true})})
 await page.goto(base+path);await page.waitForLoadState('networkidle');console.log('mobile '+path,await page.evaluate(()=>({...window.metrics,js_encoded_bytes:performance.getEntriesByType('resource').filter(r=>r.name.split('?')[0].endsWith('.js')).reduce((n,r)=>n+r.encodedBodySize,0),nodes:document.querySelectorAll('*').length})));if(path==='/'){
 const origin=await page.evaluate(()=>performance.timeOrigin),start=performance.now()
 await page.getByRole('link',{name:/^All results/}).click();await page.waitForURL('**/results')
 await page.getByRole('heading',{name:'Official results',exact:true}).waitFor()
 assert.equal(await page.evaluate(()=>performance.timeOrigin),origin)
 await page.evaluate(()=>{window.eventTimes=[];new PerformanceObserver(l=>{for(const e of l.getEntries())if(e.interactionId)window.eventTimes.push(e.duration)}).observe({type:'event',durationThreshold:16})})
 const transition=Math.round(performance.now()-start)
 await page.getByRole('searchbox').pressSequentially('Meet event 1',{delay:30})
 await page.waitForTimeout(200)
 console.log('Client results transition ms',transition,'observed input event durations ms',await page.evaluate(()=>window.eventTimes))
 }
 await page.close()}
 }
 if(process.env.LIGHTHOUSE_CLI){
 for(const route of ['/','/staff']){
 const job=spawn(process.execPath,[process.env.LIGHTHOUSE_CLI,base+route,'--port=34994','--quiet','--output=json','--output-path=stdout','--only-categories=performance,accessibility','--chrome-flags=--headless','--extra-headers='+JSON.stringify(route==='/staff'?{Cookie:'sports_session=manager1'}:{})],{stdio:['ignore','pipe','inherit']})
 let raw='';job.stdout.on('data',data=>raw+=data)
 const [code]=await once(job,'exit');assert.equal(code,0)
 const audit=JSON.parse(raw)
 console.log('Lighthouse',route,{performance:audit.categories.performance.score,accessibility:audit.categories.accessibility.score,lcp:audit.audits['largest-contentful-paint'].displayValue,cls:audit.audits['cumulative-layout-shift'].displayValue,failures:audit.categories.accessibility.auditRefs.filter(a=>audit.audits[a.id].score===0).map(a=>a.id)})
 }
 }
}finally{await browser?.close();server.kill();gateway.closeAllConnections();gateway.close()}
