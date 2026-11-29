import Link from 'next/link'
import {notFound,redirect} from 'next/navigation'
import {drawSession,drawDesk} from '@/lib/draw-server'
import {service,missingSchema,SportsError} from '@/lib/sports'
import type {DrawEvent} from '@/lib/fixtures'
import DrawWorkspace from './workspace'
import FixtureBrowser from '../fixtures/browser'
import PortalLinks from '../portal-links'
import TeamEditor from '../staff/team-editor'
import {getSchedule} from '@/lib/schedule-server'
import ScheduleView from '../schedule/schedule-view'
const items=[['','Dashboard'],['events','Draw-enabled events'],['generate','Generate draw'],['drafts','Draft draws'],['published','Published draws'],['fixtures','Fixtures'],['brackets','Tournament brackets'],['schedule','Published Schedule'],['export','Print and export'],['awards','Individual Awards'],['logout','Logout']]
interface Directory {id:string;name:string;format:string;category:string;enabled:boolean;closed:boolean;working:boolean;official:boolean;count:number;matches:number}
export default async function DrawPortal({section='',id,fixture}:{section?:string;id?:string;fixture?:string}){
 if(!items.some(([slug])=>slug===section))notFound()
 try{
 const {role,token}=await drawSession()
 if(role!=='admin'&&role!=='DRAW_ADMIN')return <DrawWorkspace role={role} events={[]}/>
 let body
 if(section==='awards'){body=<Link href='/awards'>View official individual awards and standings</Link>}
 else if(section==='logout'){body=<TeamEditor logout/>}
 else if(section==='schedule'){
   const data=await getSchedule(false)
   body=<ScheduleView initialData={data}/>
 }
 else if(id){
 if(!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id))notFound()
 let event:DrawEvent|null|undefined
 try{event=await service<DrawEvent|null>('/rest/v1/rpc/draw_event_detail',token,'POST',{eid:id})}
 catch(e){if(!missingSchema(e))throw e;event=(await drawDesk(token)).find(e=>e.id===id)}
 if(!event)notFound()
 body=<DrawWorkspace role={role} events={[event]}/>
 }else if(['brackets','fixtures','export'].includes(section)){
 body=<FixtureBrowser selected={fixture}/>
 }else{
 let rows:Directory[]
 try{rows=await service<Directory[]>('/rest/v1/rpc/draw_directory',token,'POST',{})}
 catch(e){if(!missingSchema(e))throw e;rows=(await drawDesk(token)).map(e=>({...e,working:!!e.working,official:!!e.official,count:e.entries.length,matches:(e.working??e.official)?.matches.filter(m=>m.b).length??0}))}
 const enabled=rows.filter(e=>e.enabled)
 body=section===''?<><div className="metric-grid">{[['events','Draw-enabled',enabled.length],['generate','Pending',enabled.filter(e=>!e.working&&!e.official).length],['drafts','Drafts',rows.filter(e=>e.working).length],['published','Published',rows.filter(e=>e.official).length],['brackets','Generated matches',rows.reduce((n,e)=>n+e.matches,0)]].map(([slug,label,value])=><Link key={slug} prefetch={false} href={'/draw/'+slug}><span>{label}</span><strong>{value}</strong></Link>)}</div><section className="draw-actions"><h3>Draw operations</h3><Link href="/draw/generate">Generate a draw ↗</Link><Link href="/draw/drafts">Review draft fixtures ↗</Link><Link href="/draw/export">Print fixture sheets ↗</Link></section><TeamEditor logout/></>:
 <div className="cards">{rows.filter(e=>section==='published'?e.official:section==='drafts'?e.working:section==='generate'?e.enabled:e.enabled||role==='admin').map(e=><article key={e.id} className="panel"><small>Category {e.category} · {e.format}</small><h3>{e.name}</h3><p>{e.count} entries · Registration {e.closed?'closed':'open'}</p><p>{e.official?'Published':e.working?'Draft':'Pending'}</p><Link prefetch={false} href={section==='published'?'/draw/fixtures?fixture='+e.id:'/draw/generate?event='+e.id}>{section==='published'?'View fixtures':e.enabled?'Manage fixture':'Configure draw'}</Link></article>)}{!rows.some(e=>section==='published'?e.official:section==='drafts'?e.working:e.enabled||role==='admin')&&<p>No draws in this section.</p>}</div>
 }
 return <section className="role-page draw-portal draw-layout"><aside><strong>Draw administration</strong><PortalLinks base="/draw" items={items} active={section}/></aside><div className="draw-main"><h2>{section?items.find(i=>i[0]===section)?.[1]:'Draw & Fixture Management'}</h2>{body}</div></section>
 }catch(e){if(e instanceof SportsError&&e.status===401)redirect('/staff');if(e instanceof SportsError&&e.status===403)return <p>Draw administration access is required.</p>;if(missingSchema(e))return <p>Draw management requires the sports fixture migration.</p>;throw e}
}
