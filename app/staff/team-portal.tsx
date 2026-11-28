import Link from 'next/link'
import Photo from '../photo'
import {notFound,redirect} from 'next/navigation'
import {missingSchema,optionalSchema,scoreboard,session,SportsError} from '@/lib/sports'
import type {Dashboard,Student,Team,SportEvent,Entry,Member,RegistrationControl} from '@/lib/types'
import {StudentPhoto} from './registration'
import {teamState} from '@/lib/team-state'
import {pageNumber,uuid} from '@/lib/admin-data'
import PortalLinks from '../portal-links'
import Results from '../results'
import FixtureBrowser from '../fixtures/browser'
import TeamEditor from './team-editor'
import StaffLogin from './workspace'
import type {Params} from '@/lib/admin-data'
const items=[['','Dashboard'],['team','My Team'],['students','Students'],['register','Event Registration'],['registrations','My Registrations'],['fixtures','Draws & Fixtures'],['results','Published Results'],['leaderboard','Overall Leaderboard'],['profile','Profile and Settings']]
interface Summary{name:string;students:number;registrations:number;events:number;points:number;registration_open:boolean}
export default async function TeamPortal({section='',q={}}:{section?:string;q?:Params}){
 if(!items.some(([slug])=>slug===section))notFound()
 const ctx=await session().catch(e=>{if(e instanceof SportsError&&[401,403].includes(e.status))return null;throw e})
 if(!ctx)return <StaffLogin/>
 if(ctx.staff.role==='admin')redirect('/admin')
 const team=ctx.staff.team_id,{db}=ctx
 const scope='team_id=eq.'+team
 async function paged<T>(query:string){
 const list:T[]=[];for(;;){const p=await db<T[]>(query+'&limit=250&offset='+list.length);list.push(...p);if(p.length<250)return list}
 }
 async function content(){
 if(section===''||section==='team'){
 const summary=await optionalSchema(db<Summary|null>('rpc/team_overview','POST',{}),null)
 const [identity]=section==='team'?await db<Team[]>('teams?id=eq.'+team):[]
 return <><h1 className="page-title">{identity?.name??summary?.name??'Team dashboard'}</h1>{identity?.logo_url&&<Photo src={identity.logo_url} name={identity.name}/>}<div className="metric-grid">{(summary?[
 ['Students',summary.students,'students'],['My registrations',summary.registrations,'registrations'],['Events',summary.events,'register'],['Published points',summary.points,'leaderboard'],['Registration',summary.registration_open?'Open':'Closed','register']
 ]:[['Students','View roster','students'],['Events and registrations','View entries','registrations']]).map(([name,value,href])=><Link prefetch={false} href={'/staff/'+href} key={name}><span>{name}</span><strong>{value}</strong></Link>)}</div><p><Link href="/staff/register">Select participants</Link> · <Link href="/staff/results">View published results</Link></p></>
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
 return <><h2>Students</h2><form className="admin-filters"><label>Search students<input type="search" name="q" defaultValue={q.q}/></label><button>Search</button></form>{students.slice(0,20).map(s=><div className="row" key={s.id}><strong><StudentPhoto student={s}/>{s.name}</strong></div>)}{!students.length&&<p>No matching students.</p>}<div className="module-nav">{page>1&&<Link href={'?page='+(page-1)+'&q='+encodeURIComponent(name)}>Previous</Link>}{students.length>20&&<Link href={'?page='+(page+1)+'&q='+encodeURIComponent(name)}>Next</Link>}</div></>
 }
 const selected=uuid(q.event)?q.event:undefined
 const [events,entries,members,controls]=await Promise.all([
 db<SportEvent[]>('events?select=id,name,kind,category,registration_open,team_limit,group_size&order=name'+(selected?'&id=eq.'+selected:'')),
 paged<Entry>('entries?select=id,student_id,event_id,team_id,is_draft&'+scope+'&order=id'+(selected?'&event_id=eq.'+selected:'')),
 paged<Member>('entry_members?select=entry_id,student_id,event_id,team_id&'+scope+'&order=event_id,student_id'),
 db<RegistrationControl[]>('registration_controls?select=scope,target,registration_open,opens_at,closes_at')
 ])
 const d:Dashboard={staff:ctx!.staff,students:[],teams:[],events,entries,members,controls,rules:[],awards:[],drafts:[],studentLimit:null,registrationOpen:false}
 if(selected){
 const e=events.find(x=>x.id===selected);if(!e)notFound()
 const [students,settings]=await Promise.all([paged<Student>('students?'+scope+'&order=name,id'),db<{student_limit:number|null}[]>('meet_settings?select=student_limit')])
 // Send only the roster fields used by the participant picker.
 d.students=students.map(({id,name,team_id,photo_url,profile_photo_url,image_link})=>({id,name,team_id,photo_url:photo_url||profile_photo_url||image_link}))
 d.studentLimit=settings[0]?.student_limit??null
 return <><Link href={'/staff/'+section}>Back to events</Link><h2>{e.name}</h2><TeamEditor data={d} event={e} team={team}/></>
 }
 const category=['A','B','C'].includes(q.category??'')?q.category:'A'
 const visible=events.filter(e=>e.category===category&&e.name.toLowerCase().includes(name.toLowerCase())&&(section!=='registrations'||entries.some(r=>r.event_id===e.id)))
 return <><h2>{section==='register'?'Event registration':'My registrations'}</h2><nav className="module-nav">{['A','B','C'].map(c=><Link key={c} href={'?category='+c+'&q='+encodeURIComponent(name)} aria-current={c===category?'page':undefined}>Category {c}</Link>)}</nav><form className="admin-filters"><input type="hidden" name="category" value={category}/><label>Search events<input type="search" name="q" defaultValue={name}/></label><button>Filter</button></form>
 <div className="cards">{visible.map(e=>{const state=teamState(d,e,team);return <article className="panel" key={e.id}><h3>{e.name}</h3><p>{state.status}</p><p>{state.members.length}/{state.capacity} participants</p><Link prefetch={false} href={'/staff/'+section+'?event='+e.id}>{state.status==='Registration Closed'?'View participants':'Manage participants'}</Link></article>})}</div>{!visible.length&&<p>No matching events.</p>}</>
 }
 let body
 try{body=await content()}catch(error){
 if(!missingSchema(error))throw error
 const [events,entries]=await Promise.all([db<Pick<SportEvent,'id'|'name'>[]>('events?select=id,name&order=name'),paged<Entry>('entries?'+scope+'&order=id')])
 body=<><h2>Events and registrations</h2><p>Advanced registration requires the sports database upgrade.</p>{events.map(e=><p key={e.id}>{e.name} · {entries.filter(r=>r.event_id===e.id).length} entries</p>)}</>
 }
 return <section className="role-page"><PortalLinks base="/staff" items={items} active={section}/>{body}</section>
}
