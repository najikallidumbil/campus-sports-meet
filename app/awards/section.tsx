import Link from 'next/link'
import {unstable_cache} from 'next/cache'
import {service,missingSchema} from '@/lib/sports'
import {requireAdmin} from '@/lib/admin'
import Photo from '../photo'
import {PublishedRefresh} from '../auto-refresh'
import AwardActions from './controls'

type Line={event:string;category:string;place:number;points:number}
type Athlete={student_id:string;team_id:number;rank:number;name:string;team:string;logo:string|null;color:string|null;photo:string|null;a:number;b:number;c:number;details?:Line[]}
type Source={id:string;name:string;status:string|null;pending_edit:boolean;winner:Athlete|null}
type Data={champion:Athlete|null;sprinter:Athlete|null;stamina:Athlete|null;rows:Athlete[];candidate?:Athlete|null;tied?:boolean;unfinished?:number;corrections?:number;review?:boolean;published?:boolean;draft?:Athlete|null;sources?:Record<string,Source>}
type Query=Record<string,string|undefined>
const published=unstable_cache((compact:boolean)=>service<Data>('/rest/v1/rpc/individual_awards',undefined,'POST',{compact}),['published-individual-awards',process.env.SUPABASE_URL??'preview'],{tags:['official-board','individual-awards'],revalidate:30})
function Emblem({title}:{title:string}){if(title!=='Individual Champion')return <svg viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.5">{title==='Sprinter Award'?<path d="M3 14h18m-16 8h12m-9 8h8m2 4 14-24h9L27 34z"/>:<path d="m3 36 13-23 6 10 7-14 16 27H3zm17-3 9-16 9 16"/>}</svg>;return <svg viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4"><path d="M14 7h20v10c0 8-4 13-10 13s-10-5-10-13zM14 11H7c0 8 3 12 9 13m18-13h7c0 8-3 12-9 13M24 30v8m-9 3h18m-14-3h10"/></svg>}
function Award({title,person,caption}:{title:string;person?:Athlete|null;caption:string}){
 return <article className="award-banner" style={{borderBottomColor:person?.color??undefined}}><Emblem title={title}/><small>{caption}</small><h3>{title}</h3>{person?<><Photo src={person.photo} name=""/><strong>{person.name}</strong><span><Photo src={person.logo} name=""/>{person.team}</span>{person.details&&<p>{person.a} Category A pts · {([1,2,3]).map(place=>person.details!.filter(d=>d.place===place).length).join(' / ')} gold / silver / bronze</p>}</>:<p>Announcement pending</p>}</article>
}
export default async function AwardSection({compact=false,admin=false,q={},team}:{compact?:boolean;admin?:boolean;q?:Query;team?:number}){
 const internal=admin&&q.mode==='internal'
 let data:Data
 try{data=admin?await (await requireAdmin()).db<Data>('rpc/individual_awards','POST',{internal,management:true}):await published(compact)}
 catch(e){if(admin&&!missingSchema(e))throw e;return <section><h2>Individual awards</h2><p>Awards are temporarily unavailable.</p></section>}
 if(!data||!Array.isArray(data.rows))return <section><h2>Individual awards</h2><p>Awards are temporarily unavailable.</p></section>
 const teamFilter=q.team??(team?String(team):'')
 const filtered=data.rows.filter(r=>(!teamFilter||String(r.team_id)===teamFilter)&&r.name.toLowerCase().includes((q.q??'').toLowerCase())&&(q.rank!=='first'||r.rank===1))
 return <section className="individual-awards">{!compact&&<PublishedRefresh/>}<div className="section-title"><h2>Individual awards</h2>{compact&&<Link href="/awards">Award standings ↗</Link>}</div>
 {admin&&<><nav className="portal-tabs"><Link href="?mode=official">Published only</Link><Link href="?mode=internal">All results</Link></nav><h3>{internal?'Internal Standings — Includes Draft Results':'Official Standings — Published Results Only'}</h3></>}
 <div className="award-stage"><Award title="Individual Champion" person={admin?data.candidate:data.champion} caption={admin?'Candidate preview':'Championship announcement'}/><Award title="Sprinter Award" person={data.sprinter} caption="100m champion"/><Award title="Stamina Award" person={data.stamina} caption="Marathon champion"/></div>
 {admin&&<section><h3>Championship announcement</h3><p>{data.review?'Review required':data.published?'Published':'Unpublished'} · {data.unfinished} required results outstanding · {data.corrections} pending corrections</p>{data.tied&&<p role="alert">Unresolved tie for first place.</p>}{data.draft&&<p>Saved draft · {data.draft.name}</p>}<AwardActions internal={internal} candidate={data.candidate?.student_id} ready={!data.unfinished&&!data.corrections} published={!!data.published}/>
 {Object.entries(data.sources??{}).map(([key,s])=><p key={key}><Link href={'/admin/results?event='+s.id}>{s.name} · View source result</Link> · {s.status??'Not entered'}{s.pending_edit?' · Pending correction':''} · Automatic award{s.status&&s.status!=='NOT_ENTERED'&&!s.winner?' · Review first place':''}</p>)}</section>}
 {!compact&&<><h3>Individual leaderboard</h3><p>Category A points decide rank. Marathon is excluded. For equal A points, Category B and C podiums contribute 3, 2 or 1 tie-breaking points per student. Equal scores share a rank.</p>
 <form className="admin-filters">{internal&&<input type="hidden" name="mode" value="internal"/>}<label>Student search<input name="q" defaultValue={q.q}/></label><label>Team<select name="team" defaultValue={teamFilter}><option value="">All teams</option>{[...new Map(data.rows.map(r=>[r.team_id,r.team]))].map(([id,n])=><option key={id} value={id}>{n}</option>)}</select></label><label>Rank<select name="rank" defaultValue={q.rank}><option value="">All ranks</option><option value="first">First place</option></select></label><button>Filter</button></form>
 {filtered.map(r=><details key={r.student_id} className="award-row"><summary><Photo src={r.photo} name=""/> #{r.rank} · {r.name} · {r.team}　 <b>{r.a} A pts</b> · {r.b+r.c} tie-break</summary><p>Category B · {r.b}　Category C · {r.c}</p>{r.details?.map(d=><p key={d.event+d.category}>{d.event} · Place {d.place} · {d.points} {d.category==='A'?'championship':'tie-break'} pts</p>)}</details>)}{!filtered.length&&<p>No matching achievements.</p>}</>}</section>
}
