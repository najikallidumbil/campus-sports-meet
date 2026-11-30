'use client'
import {useRef,useState} from 'react'
import {resolveSlot,type Bracket,type Match,type Opponent} from '@/lib/fixtures'
import {Avatar} from '../result-card'
export function entryName(entry:Opponent,group:boolean){
 if(group){
   return entry.group_label && !entry.team.includes('Group')
     ? `${entry.team} — Group ${entry.group_label}`
     : entry.team
 }
 return entry.members[0]?.name ?? entry.team
}
export function slotText(slot:string|null,bracket:Bracket,group:boolean){
 if(!slot)return 'Bye'
 const id=resolveSlot(slot,bracket.outcomes)
 const entry=bracket.roster.find(r=>r.id===id)
 if(entry)return entryName(entry,group)+(group?'':' · '+entry.team)
 return (slot.startsWith('L:')?'Loser':'Winner')+' of match '+slot.split(':')[1]
}
export default function BracketSheet({bracket,name,group,managerTeam,advance}:{bracket:Bracket;name:string;group:boolean;managerTeam?:number;advance?:(match:Match,winner:string)=>void}){
 const ref=useRef<HTMLElement>(null)
 const [exportError,setExportError]=useState('')
 const [filter,setFilter]=useState("")
 const rounds=new Map<string,Match[]>()
 for(const match of bracket.matches){const round=rounds.get(match.round);if(round)round.push(match);else rounds.set(match.round,[match])}
 const entries=new Map(bracket.roster.map(e=>[e.id,e]))
 async function pdf(){
   try{setExportError('');const {exportSheet}=await import('./pdf');await exportSheet(name,bracket,group)}
   catch{setExportError('PDF export failed. The print sheet is also available.')}
 }
 function print(){
   const target=ref.current
   if(!target)return
   target.classList.add('print-target')
   window.addEventListener('afterprint',()=>target.classList.remove('print-target'),{once:true})
   window.print()
 }
 function opponent(slot:string|null){
   const id=resolveSlot(slot,bracket.outcomes)
   const e=id?entries.get(id):undefined
   if(!e)return <span className="pending-slot">{slotText(slot,bracket,group)}</span>
   return <div className={'opponent'+(managerTeam===e.team_id?' own-team':'')} style={{borderColor:/^#[\da-f]{6}$/i.test(e.color??'')?e.color!:undefined}}>
    <Avatar name={entryName(e,group)} src={group?e.logo:e.members[0]?.photo}/>
    <div><strong>{entryName(e,group)}</strong>{!group&&<small>{e.team}</small>}{managerTeam===e.team_id&&<small>Your team</small>}</div></div>
 }
 return <article ref={ref} className="fixture-sheet"><div className="section-title"><div><h3>{name}</h3><p>{bracket.format==='league'?'Round robin':'Knockout'} · {bracket.published_at?'Published '+new Date(bracket.published_at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+' IST':'Private draw preview'}</p></div>
 {bracket.published_at&&<div className="actions no-print"><button onClick={print}>Print bracket</button><button onClick={pdf}>Export PDF</button></div>}</div>
 {exportError&&<p role="alert">{exportError}</p>}
 <label className="no-print">Round<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="">All rounds</option>{Array.from(rounds.keys(),r=><option key={r}>{r}</option>)}</select></label>
 <div className={'bracket-grid '+bracket.format}>{Array.from(rounds,([round,matches])=><section className="bracket-round" key={round} data-filtered={!!filter&&round!==filter}><h4>{round}</h4><div>{matches.map(m=>{
 const winner=bracket.outcomes[m.n]?.winner
 const players=[resolveSlot(m.a,bracket.outcomes),resolveSlot(m.b,bracket.outcomes)]
 return <article className="match-card" key={m.n}><small>Match {m.n} · {winner?'Completed':!m.b?'Bye':players.every(Boolean)?'Ready':'Awaiting opponents'}</small>
 {opponent(m.a)}<span className="versus">{m.b?'VS':'BYE'}</span>{m.b?opponent(m.b):<span>{bracket.format==='league'?'Rest round':'Advances automatically'}</span>}
 {winner&&<p>Winner · {slotText(winner,bracket,group)}</p>}
 {advance&&!winner&&players.every(Boolean)&&<div className="no-print"><p>Publish match winner</p>{players.map(id=><button key={id} onClick={()=>{if(confirm('Publish this match winner and advance the bracket?'))advance(m,id!)}}>{slotText(id,bracket,group)}</button>)}</div>}
 </article>})}</div></section>)}</div></article>
}
