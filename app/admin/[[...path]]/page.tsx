import {loadParticipation} from '@/lib/participation-server'
import {participation} from '@/lib/participation'
import {ParticipationSummary} from '../../staff/participation-summary'
import AwardSection from '../../awards/section'
import RegistrationList from '../registration-list'
import Link from 'next/link'
import {notFound} from 'next/navigation'
import {privateBoard,requireAdmin,selectedMode,summary} from '@/lib/admin'
import {moduleData,pageNumber,rosterPage,uuid,type Params} from '@/lib/admin-data'
import {missingSchema,optionalSchema} from '@/lib/sports'
import type {Team,Student} from '@/lib/types'
import {groups} from '../navigation'
import Overview,{Upgrade} from '../overview'
import Leaderboard from '../leaderboard'
import IndividualLeaderboard from '../individual-leaderboard'
import ScheduleAdmin from '../schedule-admin'
import {getSchedule} from '@/lib/schedule-server'
import {individualBoard} from '@/lib/admin'
import {Management,NewEvent,Logout,Rename,StudentActions} from '../management'
import DrawPage from '../../draw/page'
import Photo from '../../photo'
import {StudentPhoto} from '../../staff/registration'
export const dynamic='force-dynamic'
export default async function Page({params,searchParams}:{params:Promise<{path?:string[]}>;searchParams:Promise<Record<string,string|string[]|undefined>>}){
 const {db}=await requireAdmin()
 const path=(await params).path??[],[section='',id]=path
 const q:Params=Object.fromEntries(Object.entries(await searchParams).map(([k,v])=>[k,Array.isArray(v)?v[0]:v]))
 if(section==='events'&&id==='new'&&path.length===2)return <NewEvent/>
 if(!groups.some(g=>g.links.some(l=>l[0]===section))||path.length>2||(id&&!['students','teams','individual-awards'].includes(section)))notFound()
 try{
 if(!section)return <Overview/>
 if(section==='individual-leaderboard'||(section==='individual-awards'&&id==='leaderboard')){
   const isInternal=q.mode==='internal'
   return <IndividualLeaderboard data={await individualBoard(isInternal)} mode={isInternal?'internal':'official'} q={q}/>
 }
 if(section==='individual-awards')return <AwardSection admin q={q}/>
 if(section==='draws')return <DrawPage/>
 if(section==='schedule'){
   const [scheduleData, allEvents] = await Promise.all([
     getSchedule(true),
     db<Array<{id: string; name: string; category: string; kind: string}>>('events?select=id,name,category,kind&order=category,name')
   ])
   return <ScheduleAdmin data={scheduleData} events={allEvents} />
 }
 if(section==='logout')return <Logout/>
 if(section==='leaderboard'){const mode=selectedMode(q.mode);return <Leaderboard board={await privateBoard(mode==='draft')} mode={mode}/>}
 if(section==='reports'&&q.view==='participation'){
 const p=await loadParticipation(db);if(!p)return <Upgrade/>
 const ids=Object.keys(p.members).filter(id=>participation(p,id).issues.length)
 const page=pageNumber(q.page),slice=ids.slice((page-1)*20,page*20)
 const students=slice.length?await db<Student[]>('students?id=in.('+slice.join(',')+')&order=name'):[]
 const teams=await db<Team[]>('teams?select=id,name')
 return <section><h2>Participation Violations</h2><p>{ids.length} students flagged</p>{students.map(s=><article className="panel" key={s.id}><StudentPhoto student={s}/><Link href={'/admin/students/'+s.id}>{s.name}</Link>{s.chest_number&&<> · <strong>#{s.chest_number}</strong></>} · {teams.find(t=>t.id===s.team_id)?.name}<p>{participation(p,s.id).issues.join(', ')}</p><ParticipationSummary data={p} id={s.id} names/></article>)}{page>1&&<Link href={'?view=participation&page='+(page-1)}>Previous</Link>} {ids.length>page*20&&<Link href={'?view=participation&page='+(page+1)}>Next</Link>}</section>
 }
 if(section==='reports')return <div className="metric-grid"><Link href="?view=participation">Participation Violations</Link>{[['official','Official standings'],['projected','Projected standings'],['draft','Draft results'],['comparison','Leaderboard comparison']].map(([mode,name])=><article className="panel" key={mode}><h2>{name}</h2>{mode!=='official'&&<p>PRIVATE — UNPUBLISHED RESULTS</p>}<a href={'/api/admin/leaderboard?export=csv&mode='+mode}>Download CSV</a></article>)}</div>
 if(section==='users'){
 const [users,teams]=await Promise.all([db<{account:string;role:string;team_id:number|null}[]>('rpc/admin_assignments','POST',{}),db<Team[]>('teams?order=id')])
 return <section className="panel">{users.map(u=><div key={u.account+u.role} className="row"><strong>{u.account}</strong>{u.role==='admin'?'Super Admin':u.role==='leader'?'Team Manager':'Draw Admin'}　{teams.find(t=>t.id===u.team_id)?.name}</div>)}</section>
 }
 if(section==='teams'){
 const [teams,s,b]=await Promise.all([db<Team[]>('teams?order=id'),optionalSchema(summary(),null),optionalSchema(privateBoard(),null)])
 const list=teams.filter(t=>!id||String(t.id)===id)
 if(id&&!list.length)notFound()
 return <div className="forms">{list.map(t=>{const stats=s?.teams.find(r=>r.id===t.id);return <article key={t.id} className="panel"><h2><Photo src={t.logo_url} name=""/><Link prefetch={false} href={'/admin/teams/'+t.id}>{t.name}</Link></h2>{stats&&<><p>Manager · {stats.manager??'Unassigned'}</p><p><Link prefetch={false} href={'/admin/students?team='+t.id}>{stats.students} students</Link> · <Link prefetch={false} href={'/admin/registrations?team='+t.id}>{stats.registrations} registrations</Link></p></>}
 {b&&<p>Published {b.official.find(r=>r.id===t.id)?.points} pts · Internal {b.projected.find(r=>r.id===t.id)?.points} pts</p>}{id&&<Rename team={t}/>}</article>})}</div>
 }
 if(section==='students'){
 if(id){if(!uuid(id))notFound();const [s]=await db<Student[]>('students?id=eq.'+id);if(!s)notFound()
 const [[team],members,individual]=await Promise.all([db<Team[]>('teams?id=eq.'+s.team_id),optionalSchema(db<{entries:{events:{name:string}};event_id:string}[]>('entry_members?select=event_id,entries(events(name))&student_id=eq.'+id),[]),db<{events:{name:string};event_id:string}[]>('entries?select=event_id,events(name)&student_id=eq.'+id)])
 const usage=await loadParticipation(db,[id])
 const history=new Map(individual.map(m=>[m.event_id,m.events.name]))
 for(const m of members)history.set(m.event_id,m.entries.events.name)
 return <section className="panel"><StudentPhoto student={s}/><h2>{s.name}</h2><p>{team?.name}{s.chest_number&&<> · Chest <strong>#{s.chest_number}</strong></>}</p>{usage&&<ParticipationSummary data={usage} id={id} names/>}<h3>Event participation</h3>{history.size?Array.from(history,([key,name])=><p key={key}><Link prefetch={false} href={'/admin/registrations?event='+key+'&team='+s.team_id}>{name}</Link></p>):<p>No registered events.</p>}<StudentActions teams={[]} student={s}/></section>}
 const {teams,students,page,next}=await rosterPage(q)
 const pageUrl=(n:number)=>'?'+new URLSearchParams({q:q.q??'',team:q.team??'',page:String(n)})
 return <><StudentActions teams={teams}/><form className="admin-filters"><label>Search students<input type="search" name="q" placeholder="Name or chest #" defaultValue={q.q}/></label><label>Team<select name="team" defaultValue={q.team}><option value="">All teams</option>{teams.map(t=><option value={t.id} key={t.id}>{t.name}</option>)}</select></label><button>Search</button></form>
 {students.map(s=><div className="row" key={s.id}><Link prefetch={false} href={'/admin/students/'+s.id}><StudentPhoto student={s}/>{s.name}{s.chest_number&&<small style={{marginLeft:8}}>#{s.chest_number}</small>}</Link><span>{teams.find(t=>t.id===s.team_id)?.name}</span></div>)}{!students.length&&<p>No matching students.</p>}<div className="portal-tabs">{page>1&&<Link prefetch={false} href={pageUrl(page-1)}>Previous</Link>}<span>Page {pageNumber(q.page)}</span>{next&&<Link prefetch={false} href={pageUrl(page+1)}>Next</Link>}</div></>
 }
 if(section==='registrations'&&!q.event)return <RegistrationList q={q}/>
 const data=await moduleData(section,q)
 if(data.schemaPending)return <><Upgrade/>{['events','registrations'].includes(section)&&data.events.map(e=><details key={e.id} className="panel"><summary>{e.name}</summary><p>{e.kind==='team'?'Group':'Individual'} event</p>{section==='registrations'&&data.entries.filter(r=>r.event_id===e.id).map(r=><p key={r.id}>{data.teams.find(t=>t.id===r.team_id)?.name} · {data.students.find(s=>s.id===r.student_id)?.name??'Team entry'}</p>)}</details>)}</>
 return <Management section={section} q={q} data={data}/>
 }catch(e){if(missingSchema(e))return <Upgrade/>;throw e}
}

