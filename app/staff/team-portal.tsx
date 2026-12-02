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
import EventRegistry from './event-registry'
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
 const name=q.q?.trim().replace(/[%*_\\,()]/g,'').slice(0,80)??''
 if(section==='students'){
 const page=pageNumber(q.page)
 const filter=name?`&or=(name.ilike.${encodeURIComponent('%'+name+'%')},chest_number.ilike.${encodeURIComponent('%'+name+'%')})`:''
 const students=await db<Student[]>('students?'+scope+'&order=name,id&offset='+((page-1)*20)+'&limit=21'+filter)
 const participation=await loadParticipation(db,students.map(s=>s.id))
 return <><h2>Students</h2><form className="admin-filters"><label>Search students<input type="search" name="q" placeholder="Name or chest #" defaultValue={q.q}/></label><button>Search</button></form>{students.slice(0,20).map(s=><div className="row" key={s.id}><strong><StudentPhoto student={s}/>{s.name}{s.chest_number&&<small style={{marginLeft:8}}>#{s.chest_number}</small>}</strong>{participation&&<details><summary>Participation details</summary><ParticipationSummary id={s.id} data={participation} names/></details>}</div>)}{!students.length&&<p>No matching students.</p>}<div className="module-nav">{page>1&&<Link href={'?page='+(page-1)+'&q='+encodeURIComponent(name)}>Previous</Link>}{students.length>20&&<Link href={'?page='+(page+1)+'&q='+encodeURIComponent(name)}>Next</Link>}</div></>
 }
 const selected=uuid(q.event)?q.event:undefined
 const [events,entries,members,controls]=await Promise.all([
 db<SportEvent[]>('events?select=id,name,kind,category,registration_open,registration_status,team_limit,group_size,max_groups&order=name'+(selected?'&id=eq.'+selected:'')),
 paged<Entry>('entries?select=id,student_id,event_id,team_id,is_draft,group_label&'+scope+'&order=id'+(selected?'&event_id=eq.'+selected:'')),
 paged<Member>('entry_members?select=entry_id,student_id,event_id,team_id&'+scope+'&order=event_id,student_id'),
 db<RegistrationControl[]>('registration_controls?select=scope,target,registration_open,opens_at,closes_at,registration_status')
 ])
 const d:Dashboard={staff,students:[],teams:[],events,entries,members,controls,rules:[],awards:[],drafts:[],studentLimit:null,registrationOpen:false}
 if(selected){
  const e=events.find(x=>x.id===selected);if(!e)notFound()
  const [students,settings]=await Promise.all([paged<Student>('students?'+scope+'&order=name,id'),db<{student_limit:number|null}[]>('meet_settings?select=student_limit')])
  // Send only the roster fields used by the participant picker.
  d.students=students.map(({id,name,team_id,chest_number,photo_url,profile_photo_url,image_link})=>({id,name,team_id,chest_number,photo_url:photo_url||profile_photo_url||image_link}))
  d.participation=await loadParticipation(db,students.map(s=>s.id))
  d.studentLimit=settings[0]?.student_limit??null
  const isMulti = e.kind==='team' && (e.max_groups ?? 1) > 1
  return (
    <div className="picker-detail-view">
      <div className="detail-top-nav">
        <Link href={'/staff/'+section} className="back-nav-pill">
          <span className="arrow" aria-hidden="true">←</span> Back to {section==='register'?'Event Registration':'My Registrations'}
        </Link>
      </div>
      <div className="picker-header-card">
        <div className="header-meta-top">
          <span className={`cat-pill-badge cat-${e.category.toLowerCase()}`}>
            Category {e.category}
          </span>
          <span className="header-format-pill">
            {e.kind==='team'?(isMulti ? `Multi-Group (2×${e.group_size} players)` : `Group (${e.group_size} players)`):`Individual (max ${e.team_limit ?? 2} athletes)`}
          </span>
        </div>
        <h1 className="picker-event-title">{e.name}</h1>
        <p className="picker-event-desc">
          {isMulti
            ? `Two distinct squads (Group A and Group B) of ${e.group_size} players each. Select students below for each group. Duplicate participation across groups is strictly prevented.`
            : e.kind==='team'
            ? `Team group entry requiring exactly ${e.group_size} players. Drafts can be saved before final submission.`
            : `Individual competition allowing up to ${e.team_limit ?? 2} athletes from your team.`}
        </p>
      </div>
      <TeamEditor data={d} event={e} team={team}/>
    </div>
  )
 }
 return (
  <div className="team-event-registry-view">
    <div className="section-head-compact">
      <h2>{section==='register'?'Event Registration':'My Registrations'}</h2>
    </div>
    <EventRegistry
      events={events}
      entries={entries}
      members={members}
      controls={controls}
      teamId={team}
      section={section}
    />
  </div>
 )
 }
 let body
 try{body=await content()}catch(error){
 if(!missingSchema(error))throw error
 const [events,entries]=await Promise.all([db<Pick<SportEvent,'id'|'name'>[]>('events?select=id,name&order=name'),paged<Entry>('entries?'+scope+'&order=id')])
 body=<><h2>Events and registrations</h2><p>Advanced registration requires the sports database upgrade.</p>{events.map(e=><p key={e.id}>{e.name} · {entries.filter(r=>r.event_id===e.id).length} entries</p>)}</>
 }
 return <section className="manager-layout"><ManagerNav section={section} items={items}/><div className="manager-content">{body}</div></section>
}
