import {loadParticipation} from '@/lib/participation-server'
import {ParticipationSummary} from './participation-summary'
import AwardSection from '../awards/section'
import Link from 'next/link'
import {drawSession} from '@/lib/draw-server'
import {MatchHighlight} from '../championship-sections'
import {TeamHome,ManagerNav,type Summary} from './team-home'
import './manager.css'
import {notFound,redirect} from 'next/navigation'
import {missingSchema,optionalSchema,scoreboard,session,SportsError} from '@/lib/sports'
import type {Dashboard,Student,Team,SportEvent,Entry,Member,RegistrationControl} from '@/lib/types'
import {StudentPhoto} from './registration'
import {teamState} from '@/lib/team-state'
import {getEffectiveRegistrationStatus} from '@/lib/registration-policy'
import {pageNumber,uuid} from '@/lib/admin-data'
import Results from '../results'
import FixtureBrowser from '../fixtures/browser'
import TeamEditor from './team-editor'
import StaffLogin from './workspace'
import {getSchedule} from '@/lib/schedule-server'
import ScheduleView from '../schedule/schedule-view'
import type {Params} from '@/lib/admin-data'
const items=[['','Dashboard'],['team','My Team'],['students','Students'],['register','Event Registration'],['registrations','My Registrations'],['schedule','Published Schedule'],['fixtures','Draws & Fixtures'],['results','Published Results'],['leaderboard','Overall Leaderboard'],['awards','Individual Awards'],['profile','Profile and Settings']]
export default async function TeamPortal({section='',q={}}:{section?:string;q?:Params}){
 if(!items.some(([slug])=>slug===section))notFound()
 const ctx=await session().catch(e=>{if(e instanceof SportsError&&e.status===401)return null;
   if(e instanceof SportsError&&e.status===403)return 'unassigned' as const;throw e})
 if(ctx==='unassigned'){
   const draw=await drawSession().catch(e=>{
     if(missingSchema(e)||e instanceof SportsError&&[401,403].includes(e.status))return null
     throw e
   })
   if(draw)redirect('/draw')
   return <StaffLogin/>
 }
 if(!ctx)return <StaffLogin/>
 if(ctx.staff.role==='admin')redirect('/admin')
 const {staff,db}=ctx,team=staff.team_id
 const scope='team_id=eq.'+team
 async function paged<T>(query:string){
 const list:T[]=[];for(;;){const p=await db<T[]>(query+'&limit=250&offset='+list.length);list.push(...p);if(p.length<250)return list}
 }
 async function content(){
 if(section==="awards")return <AwardSection q={q} team={team}/>
 if(section==='schedule'){
   const data=await getSchedule(false,team)
   return <ScheduleView initialData={data} teamScope={team}/>
 }
 if(section===''||section==='team'){
 const [summary,board]=await Promise.all([optionalSchema(db<Summary|null>('rpc/team_overview','POST',{}),null),scoreboard().catch(()=>null)])
 const identity=board?.teams.find(t=>t.id===team)
 const recent=board?.events.filter(e=>board.results.some(r=>r.event_id===e.id&&r.team_id===team)).slice(0,3)??[]
 return <><TeamHome summary={summary} identity={identity}/>{section===''&&<><AwardSection compact/><h2>Recent team results</h2>{recent.length?recent.map(e=><p key={e.id}><Link href="/staff/results">{e.name}</Link> · {board?.results.filter(r=>r.event_id===e.id&&r.team_id===team).reduce((n,r)=>n+r.points,0)} pts</p>):<p>No published team results yet.</p>}<h2>Team fixtures</h2><MatchHighlight team={team}/></>}</>
 }
 if(section==='profile')return <><h2>Profile and settings</h2><p>Team Manager · Team assignment {team}</p><TeamEditor logout/></>
 if(section==='fixtures')return <FixtureBrowser selected={q.fixture} managerTeam={team}/>
 if(section==='results'||section==='leaderboard'){
 const board=await scoreboard()
 return <Results view={section==='results'?'results':'standings'} board={section==='leaderboard'?{...board,results:[]}:board} managerTeam={section==='results'?team:undefined}/>
 }
 const name=q.q?.trim().replace(/[%*_\\]/g,'').slice(0,80)??''
 if(section==='students'){
 const page=pageNumber(q.page)
 const students=await db<Student[]>('students?'+scope+'&order=name,id&offset='+((page-1)*20)+'&limit=21'+(name?'&name=ilike.'+encodeURIComponent('%'+name+'%'):''))
 const participation=await loadParticipation(db,students.map(s=>s.id))
 return <><h2>Students</h2><form className="admin-filters"><label>Search students<input type="search" name="q" defaultValue={q.q}/></label><button>Search</button></form>{students.slice(0,20).map(s=><div className="row" key={s.id}><strong><StudentPhoto student={s}/>{s.name}</strong>{participation&&<details><summary>Participation details</summary><ParticipationSummary id={s.id} data={participation} names/></details>}</div>)}{!students.length&&<p>No matching students.</p>}<div className="module-nav">{page>1&&<Link href={'?page='+(page-1)+'&q='+encodeURIComponent(name)}>Previous</Link>}{students.length>20&&<Link href={'?page='+(page+1)+'&q='+encodeURIComponent(name)}>Next</Link>}</div></>
 }
 const selected=uuid(q.event)?q.event:undefined
 const [events,entries,members,controls]=await Promise.all([
 db<SportEvent[]>('events?select=id,name,kind,category,registration_open,team_limit,group_size&order=name'+(selected?'&id=eq.'+selected:'')),
 paged<Entry>('entries?select=id,student_id,event_id,team_id,is_draft&'+scope+'&order=id'+(selected?'&event_id=eq.'+selected:'')),
 paged<Member>('entry_members?select=entry_id,student_id,event_id,team_id&'+scope+'&order=event_id,student_id'),
 db<RegistrationControl[]>('registration_controls?select=scope,target,registration_open,opens_at,closes_at')
 ])
 const d:Dashboard={staff,students:[],teams:[],events,entries,members,controls,rules:[],awards:[],drafts:[],studentLimit:null,registrationOpen:false}
 if(selected){
 const e=events.find(x=>x.id===selected);if(!e)notFound()
 const [students,settings]=await Promise.all([paged<Student>('students?'+scope+'&order=name,id'),db<{student_limit:number|null}[]>('meet_settings?select=student_limit')])
 // Send only the roster fields used by the participant picker.
 d.students=students.map(({id,name,team_id,photo_url,profile_photo_url,image_link})=>({id,name,team_id,photo_url:photo_url||profile_photo_url||image_link}))
 d.participation=await loadParticipation(db,students.map(s=>s.id))
 d.studentLimit=settings[0]?.student_limit??null
 return <><Link href={'/staff/'+section}>Back to events</Link><h2>{e.name}</h2><TeamEditor data={d} event={e} team={team}/></>
 }
 const category=['A','B','C'].includes(q.category??'')?q.category:''
 const visible=events.filter(e=>(!category||e.category===category)&&e.name.toLowerCase().includes(name.toLowerCase())&&(section!=='registrations'||entries.some(r=>r.event_id===e.id)))
 return <><h2>{section==='register'?'Event registration':'My registrations'}</h2><nav className="module-nav">{['','A','B','C'].map(c=><Link key={c} href={'?category='+c+'&q='+encodeURIComponent(name)} aria-current={c===category?'page':undefined}>{c?'Category '+c:'All events'}</Link>)}</nav><form className="admin-filters"><input type="hidden" name="category" value={category}/><label>Search events<input type="search" name="q" defaultValue={name}/></label><button>Filter</button></form>
 <div className="cards">{visible.map(e=>{
   const eff=getEffectiveRegistrationStatus(d,e);
   const state=teamState(d,e,team);
   return <article className="panel" key={e.id}>
     <h3>{e.name}</h3>
     <p className="lineup-status">{eff.isOpen?state.status:(eff.blockingReason==='individual'?'Registration Closed':'Registration Blocked')}</p>
     {!eff.isOpen&&<p style={{fontSize:'0.8rem',color:'#991b1b',margin:'2px 0 6px'}}>{eff.teamNotice||'Registration is closed for this event.'}</p>}
     <p>Category {e.category} · {e.kind==='team'?'Group':'Individual'}</p>
     <progress aria-label="Participant slots filled" max={state.capacity||1} value={state.members.length}/>
     <p>{state.members.length} of {state.capacity} slots filled</p>
     <Link prefetch={false} href={'/staff/'+section+'?event='+e.id}>{!eff.isOpen?'View participants':'Manage participants'}</Link>
   </article>
 })}</div>{!visible.length&&<p>No matching events.</p>}</>
 }
 let body
 try{body=await content()}catch(error){
 if(!missingSchema(error))throw error
 const [events,entries]=await Promise.all([db<Pick<SportEvent,'id'|'name'>[]>('events?select=id,name&order=name'),paged<Entry>('entries?'+scope+'&order=id')])
 body=<><h2>Events and registrations</h2><p>Advanced registration requires the sports database upgrade.</p>{events.map(e=><p key={e.id}>{e.name} · {entries.filter(r=>r.event_id===e.id).length} entries</p>)}</>
 }
 return <section className="manager-layout"><ManagerNav section={section} items={items}/><div className="manager-content">{body}</div></section>
}
