'use client'
import type {CSSProperties} from 'react'
import Photo from './photo'
import type {PublicEvent,PublicResult,Team} from '@/lib/types'

export function Avatar({name,src}:{name:string;src?:string|null}){
 const initials=name.trim().split(/\s+/).filter(Boolean).slice(0,2).map(s=>s[0]).join('').toUpperCase()
 return (
  <span className="athlete-avatar" aria-hidden="true">
   {initials ? <span>{initials}</span> : (
    <svg viewBox="0 0 24 24" width="60%" height="60%" fill="currentColor" aria-hidden="true">
     <path d="M12 12a4.5 4.5 0 1 0-4.5-4.5A4.5 4.5 0 0 0 12 12Zm0 2c-4.42 0-8 2.24-8 5v1h16v-1c0-2.76-3.58-5-8-5Z"/>
    </svg>
   )}
   <Photo src={src} name=""/>
  </span>
 )
}

const MEDAL_LABELS = ['Official Award', '1st · Gold', '2nd · Silver', '3rd · Bronze']

export default function ResultCard({event,results,teams}:{event:Pick<PublicEvent,'name'|'category'>;results:PublicResult[];teams:Team[]}){
 const group=event.category==='C'
 const sorted=[...results].sort((a,b)=>(a.place??99)-(b.place??99))
 return (
  <article className="race-card">
   <div className="race-heading">
    <div className="race-meta-badges">
     <span className="race-cat-pill">Category {event.category}</span>
     <span className="race-kind-pill">{group ? 'Group Event' : 'Individual Event'}</span>
    </div>
    <h3>{event.name}</h3>
   </div>
   <div className="finishers">
    {sorted.map(r=>{
     const team=teams.find(t=>t.id===r.team_id)
     const groupTeamName=team?.name ? (r.group_label ? `${team.name} — Group ${r.group_label}` : team.name) : undefined
     const primaryWinner=r.winners[0]
     const name=(group ? groupTeamName : primaryWinner?.name) || team?.name || 'Winner'
     const place=r.place??0
     const medalLabel=MEDAL_LABELS[place] ?? `Place ${place}`
     return (
      <section className={`finisher medal-${place}`} key={r.entry_id} style={{'--team-accent':team?.color??'var(--teal)'} as CSSProperties}>
       <div className="finisher-top">
        <b className="finish-number" aria-hidden="true">{place ? String(place).padStart(2,'0') : '—'}</b>
        <small className="medal-tag">{medalLabel}</small>
        <strong className="finisher-points">{r.points} <span>pts</span></strong>
       </div>
       <div className="finisher-identity">
        <Avatar name={name} src={group ? (primaryWinner?.photo || team?.logo_url) : primaryWinner?.photo}/>
        <div className="finisher-names">
         <h4>{name}</h4>
         {!group && team?.name && <p className="finisher-team">{team.name}</p>}
        </div>
       </div>
       {group && r.winners.length > 0 && (
        <div className="group-winners-list" aria-label="Winning participants">
         {r.winners.map((w,i)=>(
          <span className="group-member-chip" key={i}>
           <Avatar name={w.name} src={w.photo}/>
           <span>{w.name}</span>
          </span>
         ))}
        </div>
       )}
      </section>
     )
    })}
   </div>
  </article>
 )
}
