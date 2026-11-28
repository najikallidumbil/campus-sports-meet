import Link from 'next/link'
import {requireAdmin} from '@/lib/admin'
import {pageNumber,type Params} from '@/lib/admin-data'
import {missingSchema} from '@/lib/sports'
import Photo from '../photo'
import {moduleData} from '@/lib/admin-data'
import {Management} from './management'
interface Row {team:string;team_id:number;event:string;event_id:string;capacity:number;opened:boolean;submitted:boolean;used:number;people:{id:string;name:string;photo:string|null}[]}
export default async function RegistrationList({q}:{q:Params}){
 const {db}=await requireAdmin(),page=pageNumber(q.page)
 let data:{rows:Row[];teams:{id:number;name:string}[]}
 try{data=await db('rpc/admin_registration_page','POST',{view_name:q.view??'event',team_filter:/^[123]$/.test(q.team??'')?Number(q.team):null,category_filter:q.category||null,search_term:q.q?.slice(0,80)??'',page_number:page})}
 catch(error){if(!missingSchema(error))throw error;return <Management data={await moduleData('registrations',q)} section="registrations" q={q}/>}
 const url=(p:number)=>'?'+new URLSearchParams({view:q.view??'event',team:q.team??'',category:q.category??'',q:q.q??'',page:String(p)})
 return <><form className="admin-filters"><label>View<select name="view" defaultValue={q.view}>{['event','team','student'].map(v=><option key={v}>{v}</option>)}</select></label><label>Team<select name="team" defaultValue={q.team}><option value="">All teams</option>{data.teams.map(t=><option value={t.id} key={t.id}>{t.name}</option>)}</select></label><label>Category<select name="category" defaultValue={q.category}><option value="">All categories</option>{['A','B','C'].map(c=><option key={c}>{c}</option>)}</select></label><label>Search<input name="q" defaultValue={q.q}/></label><button>Filter</button></form>
 {data.rows.slice(0,12).map(r=><article className="roster-row" key={r.event_id+r.team_id+(r.people[0]?.id??'')}><strong><Link prefetch={false} href={'?event='+r.event_id+'&team='+r.team_id}>{r.event} · {r.team}</Link></strong><span>{!r.opened?'Registration Closed':r.used===r.capacity&&r.submitted?'Completed':r.used?'Partially Registered':'Not Registered'} · {Math.max(0,r.capacity-r.used)} slots available</span><div>{r.people.map(p=><span key={p.id}><Photo src={p.photo} name=""/>{p.name} </span>)}</div></article>)}
 {!data.rows.length&&<p>No matching registrations.</p>}<div className="module-nav">{page>1&&<Link prefetch={false} href={url(page-1)}>Previous</Link>}{data.rows.length>12&&<Link prefetch={false} href={url(page+1)}>Next</Link>}</div></>
}
