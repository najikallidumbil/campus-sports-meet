'use client'
import {useDeferredValue,useState,} from 'react'
import {useRouter} from 'next/navigation'
import {useRefresh} from './auto-refresh'
import PortalLinks from './portal-links'
import ResultCard, {Avatar} from './result-card'
import type {OfficialBoard} from '@/lib/types'

import {publicLinks} from '@/lib/public-links'
import Podium from './podium'
export default function Results({board,managerTeam,view="results",initialCategory="",initialTeam="",publishedCount}:{board:OfficialBoard;managerTeam?:number;view?:"home"|"standings"|"results"|"teams";initialCategory?:string;initialTeam?:string;publishedCount?:number}){
 const {events,results,teams,students}=board
 const [query,search]=useState('')
 const [category,setCategory]=useState(initialCategory)
 const [team,setTeam]=useState(initialTeam)
 const router=useRouter()
 useRefresh(30000)
 const filterText=useDeferredValue(query.trim().toLowerCase())
 const published=events.length>0||teams.some(t=>Number(t.scored)>0)
 const filtered=events.filter(e=>(!category||category===e.category)&&e.name.toLowerCase().includes(filterText)&&(!team||results.some(r=>r.event_id===e.id&&r.team_id===Number(team))))
 const own=teams.find(t=>t.id===managerTeam)
 return <div className="championship" id="overview"><PortalLinks base="" active={view==='home'?'':view==='standings'?'leaderboard':initialCategory?'results/'+initialCategory:view} items={publicLinks}/>
 {view!=="results"&&<Podium board={board} publishedCount={publishedCount}/>}
 {own&&<section><h2>{own.name} results</h2><p>{own.points} official points · Gold {own.firsts} · Silver {own.seconds} · Bronze {own.thirds}</p>{results.filter(r=>r.team_id===own.id).map(r=><div className="row" key={r.entry_id}><span style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}}>{events.find(e=>e.id===r.event_id)?.name} · {r.winners.map((w,i)=><span key={i} className="group-member"><Avatar name={w.name} src={w.photo}/>{w.name}</span>)}</span><b>{r.points} pts</b></div>)}</section>}
 {view==="standings"&&!board.legacy&&<section><h2>Category standings</h2><div className="category-grid">{(['A','B','C'] as const).map(c=>{
 const key=({A:'a_points',B:'b_points',C:'c_points'} as const)[c]
 const ranked=events.some(e=>e.category===c)
 return <div className="category-split" key={c}><small>Category {c}</small>{[...teams].sort((a,b)=>b[key]-a[key]).map(t=><div className="row" key={t.id}><span>{ranked?(1+teams.filter(o=>o[key]>t[key]).length)+'. ':''}{t.name}</span><b>{t[key]} pts</b><progress aria-label={t.name+" category points"} max={Math.max(1,...teams.map(t=>t[key]))} value={t[key]}/></div>)}</div>})}</div></section>}
 {(view==="results"||view==="home")&&<section id="official-results" className={view==="results"?"public-results-section":undefined}>
  <div className="section-title">
   <div>
    <h2>{view==='home'?'Latest published results':'Official results'}</h2>
    {view==='results'&&<p className="results-subtitle">{filtered.length} published {filtered.length===1?'event':'events'} · Verified podium standings</p>}
   </div>
   <span>Latest publications first</span>
  </div>
  {view==="results"&&<>
   <div className="results-cat-tabs" role="tablist" aria-label="Filter by category">
    {[
     {key:'',label:`All Categories (${events.length})`},
     {key:'A',label:`Category A (${events.filter(e=>e.category==='A').length})`},
     {key:'B',label:`Category B (${events.filter(e=>e.category==='B').length})`},
     {key:'C',label:`Category C (${events.filter(e=>e.category==='C').length})`}
    ].map(tab=>(
     <button
      key={tab.key}
      type="button"
      role="tab"
      aria-selected={category===tab.key}
      className={`results-cat-pill${category===tab.key?' is-active':''}`}
      onClick={()=>initialCategory?router.push("/results"+(tab.key?"/"+tab.key:"")):setCategory(tab.key)}
     >
      {tab.label}
     </button>
    ))}
   </div>
   <div className="result-filters">
    <label>Find an event<input type="search" placeholder="Search events" value={query} onChange={e=>search(e.target.value)}/></label>
    <label>Team<select value={team} onChange={e=>setTeam(e.target.value)}><option value="">All teams</option>{teams.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
   </div>
  </>}
  <div className={view==="results"?"public-results-grid":undefined}>
   {filtered.map(e=><ResultCard key={e.id} event={e} results={results.filter(r=>r.event_id===e.id)} teams={teams}/>)}
  </div>
  {!filtered.length&&<p className="empty-state">{published?'No published results match these filters.':'Official results will appear here once published.'}</p>}</section>}
 {students.length>0&&<details className="category-split"><summary>Top scorers</summary>{students.map(s=><div className="row" key={s.id}><strong>{s.name}</strong>{s.team} · {s.points} pts</div>)}</details>}
 </div>
}
