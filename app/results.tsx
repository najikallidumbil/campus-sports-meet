'use client'
import {useEffect,useState,type CSSProperties} from 'react'
import {useRouter} from 'next/navigation'
import ResultCard,{Avatar} from './result-card'
import type {OfficialBoard} from '@/lib/types'

export default function Results({board,managerTeam}:{board:OfficialBoard;managerTeam?:number}){
 const {events,results,teams,students}=board
 const [query,search]=useState('')
 const [category,setCategory]=useState('')
 const [team,setTeam]=useState('')
 const router=useRouter()
 useEffect(()=>{
   const refresh=()=>{if(!document.hidden)router.refresh()}
   const timer=setInterval(refresh,30000)
   document.addEventListener('visibilitychange',refresh)
   return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',refresh)}
 },[router])
 const published=events.length>0||teams.some(t=>Number(t.scored)>0)
 const podium=[...teams]
 if(published&&teams.length===3&&teams[0].overall_rank!==teams[1].overall_rank) [podium[0],podium[1]]=[podium[1],podium[0]]
 const filtered=events.filter(e=>(!category||category===e.category)&&e.name.toLowerCase().includes(query.trim().toLowerCase())&&(!team||results.some(r=>r.event_id===e.id&&r.team_id===Number(team))))
 const own=teams.find(t=>t.id===managerTeam)
 function browse(c:string){setCategory(c);search('');setTeam('')}
 return <div className="championship" id="overview"><nav className="meet-nav" aria-label="Championship results">
 <a href="#overview">Overview</a><a href="#standings">Overall leaderboard</a>{['A','B','C'].map(c=><a key={c} href="#official-results" onClick={()=>browse(c)}>Category {c}</a>)}<a href="#official-results" onClick={()=>browse('')}>All results</a></nav>
 <section id="standings"><div className="section-title"><h2>Overall championship</h2>{!board.legacy&&<span>{events.length} / {board.totalEvents} events published</span>}</div>
 <div className="champ-podium">{podium.map(t=><article key={t.id} className={'team-block '+(published?'medal-'+t.overall_rank:'neutral')} style={{'--team-accent':/^#[\da-f]{6}$/i.test(t.color||'')?t.color:undefined} as CSSProperties}>
 <small>{published?'Rank '+t.overall_rank:'Awaiting results'}</small><Avatar name={t.name} src={t.logo_url}/><h3>{t.name}</h3>
 <strong className="champ-score">{t.points}<span> pts</span></strong>{!board.legacy&&<div className="medals"><span>Gold <b>{t.firsts}</b></span><span>Silver <b>{t.seconds}</b></span><span>Bronze <b>{t.thirds}</b></span></div>}
 {!board.legacy&&<div className="split-points">A · {t.a_points}　 B · {t.b_points}　 C · {t.c_points}</div>}</article>)}</div></section>
 {own&&<section><h2>{own.name} results</h2><p>{own.points} official points · Gold {own.firsts} · Silver {own.seconds} · Bronze {own.thirds}</p>{results.filter(r=>r.team_id===own.id).map(r=><div className="row" key={r.entry_id}><span>{events.find(e=>e.id===r.event_id)?.name} · {r.winners.map(w=>w.name).join(', ')}</span><b>{r.points} pts</b></div>)}</section>}
 {!board.legacy&&<section><h2>Category standings</h2><div className="category-grid">{(['A','B','C'] as const).map(c=>{
 const key=({A:'a_points',B:'b_points',C:'c_points'} as const)[c]
 const ranked=events.some(e=>e.category===c)
 return <div className="category-split" key={c}><small>Category {c}</small>{[...teams].sort((a,b)=>b[key]-a[key]).map(t=><div className="row" key={t.id}><span>{ranked?(1+teams.filter(o=>o[key]>t[key]).length)+'. ':''}{t.name}</span><b>{t[key]} pts</b></div>)}</div>})}</div></section>}
 <section id="official-results"><div className="section-title"><h2>Official results</h2><span>Latest publications first</span></div>
 <div className="result-filters"><label>Find an event<input type="search" placeholder="Search events" value={query} onChange={e=>search(e.target.value)}/></label><label>Category<select value={category} onChange={e=>setCategory(e.target.value)}><option value="">All categories</option>{['A','B','C'].map(c=><option key={c}>{c}</option>)}</select></label>
 <label>Team<select value={team} onChange={e=>setTeam(e.target.value)}><option value="">All teams</option>{teams.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label></div>
 {filtered.map(e=><ResultCard key={e.id} event={e} results={results.filter(r=>r.event_id===e.id)} teams={teams}/>)}
 {!filtered.length&&<p className="empty-state">{published?'No published results match these filters.':'Official results will appear here once published.'}</p>}</section>
 {students.length>0&&<details className="category-split"><summary>Top scorers</summary>{students.map(s=><div className="row" key={s.id}><strong>{s.name}</strong>{s.team} · {s.points} pts</div>)}</details>}
 </div>
}
