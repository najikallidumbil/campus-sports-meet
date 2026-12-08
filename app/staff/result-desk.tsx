'use client'
import Link from 'next/link'
import {useState,type FormEvent} from 'react'
import ResultCard from '../result-card'
import {StudentPhoto} from './registration'
import type {Dashboard,SportEvent,PublicResult,Entry,ResultStatus} from '@/lib/types'

type Submit=(e:FormEvent<HTMLFormElement>,action:string)=>void
const statuses:ResultStatus[]=['NOT_ENTERED','DRAFT','PUBLISHED']
function label(status:string){return status.replaceAll('_',' ').toLowerCase()}
function Editor({event,data,submit}:{event:SportEvent;data:Dashboard;submit:Submit}){
 const eligible=data.entries.filter(r=>r.event_id===event.id&&!r.is_draft&&(event.kind==='individual'||data.members.filter(m=>m.entry_id===r.id).length===event.group_size))
 const draft=data.drafts.filter(d=>d.event_id===event.id)
 const [picks,setPicks]=useState<string[][]>(()=>[1,2,3].map(i=>
   draft.length
     ? draft.filter(d=>d.place===i).map(d=>d.entry_id)
     : data.awards.filter(a=>a.place===i&&eligible.some(r=>r.id===a.entry_id)).map(a=>a.entry_id)
 ))
 const [preview,showPreview]=useState(false)
 const [editing,edit]=useState(event.status==='NOT_ENTERED')
 const teamName=(r:Entry)=>{
   const base=data.teams.find(t=>t.id===r.team_id)?.name
   return (event.kind==='team' && (event.max_groups ?? 1) > 1 && r.group_label)
     ? `${base} — Group ${r.group_label}`
     : base
 }
 const roster=(r:Entry)=>data.members.filter(m=>m.entry_id===r.id).flatMap(m=>data.students.filter(s=>s.id===m.student_id))
 const rule=data.rules.find(r=>r.category===event.category)!
 const points=[rule.first_points,rule.second_points,rule.third_points]
 const lines:PublicResult[]=picks.flatMap((ids,i)=>ids.flatMap(id=>{
   const r=eligible.find(x=>x.id===id)
   return r?[{entry_id:id,event_id:event.id,team_id:r.team_id,group_label:r.group_label,place:i+1,points:points[i],winners:roster(r).map(s=>({name:s.name,photo:s.photo_url||s.profile_photo_url||s.image_link||null}))}]:[]
 }))
 const allAssigned=new Set(picks.flat())
 function addPick(placeIdx:number,entryId:string){
   if(!entryId||allAssigned.has(entryId))return
   setPicks(prev=>prev.map((list,j)=>j===placeIdx?[...list,entryId]:list))
 }
 function removePick(placeIdx:number,entryId:string){
   setPicks(prev=>prev.map((list,j)=>j===placeIdx?list.filter(id=>id!==entryId):list))
 }
 return <form className="result-editor" onSubmit={e=>{
   const action=((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement|null)?.value||'draft'
   const prompt:Record<string,string>={publish:'Publish this podium and update official points?',unpublish:'Unpublish this event and remove its official points?',delete_result:'Delete draft and published results for this event?'}
   if(prompt[action]&&!confirm(prompt[action])){e.preventDefault();return}
   submit(e,action)
 }}>
 <h3>{event.name}</h3><small>Category {event.category} / {event.kind==='team'?'Group':'Individual'}</small>
 <p className="status-chip">{event.status}{event.pending_edit?' · Draft correction':''}</p>
 {event.published_at&&<p>Published {new Date(event.published_at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} IST</p>}
 {event.updated_at&&<p>Last updated {new Date(event.updated_at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} IST</p>}
 <details><summary>Registered participants ({eligible.length})</summary>{eligible.map(r=><div key={r.id}><strong>{teamName(r)}</strong>{roster(r).map(s=><span className="group-member" key={s.id}><StudentPhoto student={s}/>{s.name}{s.chest_number?` (#${s.chest_number})`:''}</span>)}</div>)}</details>
 <input type="hidden" name="event_id" value={event.id}/><input type="hidden" name="version" value={event.result_version}/>
 {['first','second','third'].map((key,i)=>(
   <div key={key} style={{marginBottom:12}}>
     <label>
       Place {i+1} · {points[i]} pts {picks[i].length>1?`(${picks[i].length} tied)`:''}
       <input type="hidden" name={key} value={picks[i].join(',')}/>
       <select disabled={!editing} value="" onChange={e=>addPick(i,e.target.value)}>
         <option value="">{picks[i].length?'+ Add another participant/team for Place '+(i+1):'Select participant/team'}</option>
         {eligible.map(r=>(
           <option key={r.id} value={r.id} disabled={allAssigned.has(r.id)}>
             {teamName(r)} · {roster(r).map(s=>s.name).join(', ')}
           </option>
         ))}
       </select>
     </label>
     {picks[i].length>0&&(
       <div style={{display:'flex',flexWrap:'wrap',gap:6,marginTop:6}}>
         {picks[i].map(id=>{
           const r=eligible.find(x=>x.id===id)
           if(!r)return null
           return (
             <span key={id} style={{display:'inline-flex',alignItems:'center',gap:6,padding:'4px 10px',borderRadius:999,background:'#efe9fa',fontSize:'0.84rem',fontWeight:600}}>
               {teamName(r)} · {roster(r).map(s=>s.name).join(', ')}
               {editing&&<button type="button" onClick={()=>removePick(i,id)} aria-label="Remove winner" style={{padding:'0 4px',minWidth:0,background:'transparent',color:'#150b3b',border:'none',cursor:'pointer'}}>✕</button>}
             </span>
           )
         })}
       </div>
     )}
   </div>
 ))}
 <div className="actions">{!editing&&<button type="button" onClick={()=>edit(true)}>Edit Result</button>}<button type="button" onClick={()=>showPreview(!preview)}>Preview Result</button>
 <button value="draft" disabled={!editing||!lines.length}>Save as Draft</button><button value="publish" disabled={!picks[0].length}>Publish Result</button>
 {event.status==='PUBLISHED'&&<button value="unpublish">Unpublish Result</button>}{event.status!=='NOT_ENTERED'&&<button value="delete_result">Delete result</button>}</div>
 {preview&&<section><h4>Private preview</h4><ResultCard event={event} results={lines} teams={data.teams}/></section>}</form>
}
export default function ResultDesk({data,submit,busy,initialStatus,selected}:{data:Dashboard;submit:Submit;busy:boolean;initialStatus?:string;selected?:string}){
 const [filter,setFilter]=useState(initialStatus??''),[category,setCategory]=useState(''),[query,search]=useState('')
 const [batch,setBatch]=useState<Record<string,number>>({})
 const visible=data.events.filter(e=>(!filter||e.status===filter||(filter==='DRAFT'&&e.pending_edit))&&(!category||e.category===category)&&e.name.toLowerCase().includes(query.trim().toLowerCase()))
 const event=visible.find(e=>e.id===selected)
 const ready=data.events.filter(e=>(e.status==='DRAFT'||e.pending_edit)&&new Set(data.drafts.filter(d=>d.event_id===e.id).map(d=>d.place)).size===3)
 const chosen=ready.filter(e=>batch[e.id]===e.result_version)
 return <fieldset className="competition result-desk" disabled={busy}><h2>Result management</h2>
 <p>{data.events.length} events · {statuses.map(s=>data.events.filter(e=>e.status===s).length+' '+label(s)).join(' · ')}</p>
 <p>{['A','B','C'].map(c=>{const list=data.events.filter(e=>e.category===c);return 'Category '+c+' · '+list.filter(e=>e.status==='PUBLISHED').length+'/'+list.length+' published'}).join('　')}</p>
 <div className="portal-tabs">{["",...statuses].map(s=><button key={s} type="button" aria-pressed={filter===s} onClick={()=>setFilter(s)}>{s?label(s):"All Events"}</button>)}</div><div className="result-filters"><label>Search events<input type="search" value={query} onChange={e=>search(e.target.value)}/></label><label>Status<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="">All events</option>{statuses.map(s=><option key={s} value={s}>{label(s)}</option>)}</select></label>
 <label>Category<select value={category} onChange={e=>setCategory(e.target.value)}><option value="">All categories</option>{['A','B','C'].map(c=><option key={c}>{c}</option>)}</select></label></div>
 <div className="desk-layout"><div className="event-list">{['A','B','C'].map(c=><div key={c}>{visible.some(e=>e.category===c)&&<h3>Category {c}</h3>}{visible.filter(e=>e.category===c).map(e=><Link key={e.id} prefetch={false} aria-current={selected===e.id?"page":undefined} href={"/admin/results?event="+e.id+(filter?"&status="+filter:"")}>{e.name}<small>{label(e.status||'NOT_ENTERED')}</small></Link>)}</div>)}</div>
 {event&&<Editor key={event.id+':'+event.result_version} event={event} data={data} submit={submit}/>}</div>
 <details><summary>Batch publication ({ready.length} ready)</summary><form onSubmit={e=>{if(confirm('Publish all '+chosen.length+' selected results together?'))submit(e,'publish_batch');else e.preventDefault()}}>
 <input type="hidden" name="items" value={JSON.stringify(chosen.map(e=>({event_id:e.id,version:e.result_version})))}/>
 {ready.map(e=><label className="choice" key={e.id}><input type="checkbox" checked={batch[e.id]===e.result_version} onChange={x=>setBatch({...batch,[e.id]:x.target.checked?e.result_version:-1})}/>{e.name}</label>)}
 <button disabled={!chosen.length}>Publish selected results</button></form></details>
 <details><summary>Recent result activity</summary>{data.history?.map((h,i)=><p key={i}>{data.events.find(e=>e.id===h.event_id)?.name||'Removed event'} · {label(h.action)} · {new Date(h.recorded_at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} IST</p>)}</details>
 </fieldset>
}
