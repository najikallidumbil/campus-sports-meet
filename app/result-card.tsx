'use client'
import Photo from './photo'
import type {PublicEvent,PublicResult,Team} from '@/lib/types'
export function Avatar({name,src}:{name:string;src?:string|null}){
 const initials=name.trim().split(/\s+/).slice(0,2).map(s=>s[0]).join('')
 return <span className="athlete-avatar" aria-hidden="true"><span>{initials}</span><Photo src={src} name=""/></span>
}
export default function ResultCard({event,results,teams}:{event:Pick<PublicEvent,'name'|'category'>;results:PublicResult[];teams:Team[]}){
 const group=event.category==='C'
 return <article className="race-card"><div className="race-heading"><small>Category {event.category} / {group?'Group':'Individual'}</small><h3>{event.name}</h3></div>
 <div className="finishers">{results.map(r=>{
 const team=teams.find(t=>t.id===r.team_id)
 const name=(group?team?.name:r.winners[0]?.name)||team?.name||'Winner'
 return <section className={'finisher medal-'+r.place} key={r.entry_id}>
 <small>{['Official award','Gold · 1st','Silver · 2nd','Bronze · 3rd'][r.place??0]}</small>
 <Avatar name={name} src={group?team?.logo_url:r.winners[0]?.photo}/>
 <h4>{name}</h4>{!group&&<p>{team?.name}</p>}<strong>{r.points} pts</strong>
 {group&&<details><summary>{r.winners.length} group members</summary>{r.winners.map((w,i)=><div className="group-member" key={i}><Avatar name={w.name} src={w.photo}/>{w.name}</div>)}</details>}
 </section>})}</div></article>
}
