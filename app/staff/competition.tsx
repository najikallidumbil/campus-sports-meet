'use client'
import {useState, type FormEvent} from 'react'
import type {Category,Dashboard,SportEvent,Entry} from '@/lib/types'
import { Registration, teamRegistration } from './registration'
type Submit=(e:FormEvent<HTMLFormElement>,action:string)=>void
type Props={data:Dashboard;submit:Submit;busy:boolean}
const categories:Category[]=['A','B','C']
function Hidden({name,value}:{name:string;value:string|number}){return <input type="hidden" name={name} value={value}/>}
export function Limit({name,label,value}:{name:string;label:string;value?:number|null}){
 return <label>{label}<input type="number" min="1" step="1" name={name} defaultValue={value??''} placeholder="No limit"/></label>
}
export function EventForm({event,submit}:{event?:SportEvent;submit:Submit}){
 const [category,setCategory]=useState<Category>(event?.category??'A')
 return <form onSubmit={e=>submit(e,'event')}><h3>{event?'Edit event':'Add event'}</h3>
 {event&&<Hidden name="event_id" value={event.id}/>}
 <label>Name<input required name="name" maxLength={80} defaultValue={event?.name}/></label>
 <label>Category<select name="category" value={category} onChange={e=>setCategory(e.target.value as Category)}>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
 {category!=='C'&&<Limit key={category} name="team_limit" label="Participants per team" value={event?.category===category?event.team_limit:(category==='A'?2:3)}/>}
 {category==='C'&&<Limit name="group_size" label="Students per group" value={event?.group_size}/>}
 <button>Save event</button></form>
}
function entryLabel(r:Entry,data:Dashboard){
 const team=data.teams.find(t=>t.id===r.team_id)?.name
 const members=data.members.filter(m=>m.entry_id===r.id).map(m=>data.students.find(s=>s.id===m.student_id)?.name)
 return [team,...members].join(' · ')
}
export default function Competition({data,submit,busy}:Props){
 const [selected,setSelected]=useState(data.events[0]?.id)
 const [team,setTeam]=useState(data.staff.team_id??data.teams[0]?.id)
 const event=data.events.find(e=>e.id===selected)??data.events[0]
 const admin=data.staff.role==='admin'
 const entries=data.entries.filter(r=>r.event_id===event?.id)
 const current=event&&teamRegistration(data,event,team)
 return <fieldset className="competition" disabled={busy}><h2>{admin?'Event management':'Event registration'}</h2>
 {admin&&<details><summary>Event and scoring settings</summary><div className="forms"><EventForm submit={submit}/>
 <form onSubmit={e=>submit(e,'settings')}><h3>Participation limits</h3><Limit name="student_limit" label="Maximum events per student" value={data.studentLimit}/><button>Save limit</button></form>
 {data.rules.map(r=><form key={r.category} onSubmit={e=>submit(e,'rules')}><h3>Category {r.category} scoring</h3><Hidden name="category" value={r.category}/>
 {(['first_points','second_points','third_points'] as const).map((key,i)=><label key={key}>Place {i+1}<input required type="number" min="0" name={key} defaultValue={r[key]}/></label>)}<button>Save points</button></form>)}</div></details>}
 {admin&&<><h3>Team registration completion</h3>{data.teams.map(t=><p key={t.id}>{t.name} · {data.events.filter(e=>teamRegistration(data,e,t.id).completed).length}/{data.events.length} events filled</p>)}
 <label>Team to manage<select value={team} onChange={e=>setTeam(Number(e.target.value))}>{data.teams.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label></>}
 {categories.map(c=><details key={c} open><summary>Category {c}</summary><div className="cards">{data.events.filter(e=>e.category===c).map(e=>{
 const state=teamRegistration(data,e,team)
 return <article className="panel" key={e.id}><h3>{e.name}</h3><p>Category {c} · {e.kind==='team'?'Group':'Individual'}</p>
 <p>{state.members.length}/{state.capacity} participants · {Math.max(0,state.capacity-state.members.length)} slots available</p>
 <p>{state.status}</p><button type="button" onClick={()=>{setSelected(e.id);requestAnimationFrame(()=>document.getElementById('event-editor')?.scrollIntoView())}}>{state.status==='Registration Closed'?'View participants':state.entries.length?'Edit participants':'Add participants'}</button></article>
 })}</div></details>)}
 {event&&current&&<section key={event.id} id="event-editor"><h2>{event.name}</h2><p>Category {event.category} · {current.status}</p>
 {admin&&<details><summary>Edit or delete event</summary><EventForm event={event} submit={submit}/><form onSubmit={e=>{if(confirm('Delete this event? Registered events are protected.'))submit(e,'delete_event');else e.preventDefault()}}><Hidden name="event_id" value={event.id}/><button>Delete event</button></form></details>}
 <div className="forms"><Registration key={[team,current.status,...current.members.map(m=>m.student_id),current.entries[0]?.is_draft].join(':')} team={team} event={event} data={data} submit={submit}/>
 </div>
 <h3>Registered entries</h3>{(admin?data.teams:data.teams.filter(t=>t.id===data.staff.team_id)).map(t=><p key={t.id}>{t.name} · {entries.filter(r=>r.team_id===t.id).length} entries · {data.members.filter(m=>m.event_id===event.id&&m.team_id===t.id).length} participants</p>)}
 {entries.map(r=><div className="row" key={r.id}>{entryLabel(r,data)} {r.is_draft?'(Draft)':''}{(admin||current.status!=='Registration Closed')&&<form className="inline" onSubmit={e=>submit(e,'withdraw')}>{current.status==='Registration Closed'&&<Hidden name="override_confirmed" value="true"/>}<Hidden name="id" value={r.id}/><button>Withdraw</button></form>}</div>)}</section>}
 <details><summary>Student registrations</summary>{data.students.map(s=><p key={s.id}>{s.name} · {data.members.filter(m=>m.student_id===s.id).map(m=>data.events.find(e=>e.id===m.event_id)?.name).join(', ')||'No entries'}</p>)}</details>
 </fieldset>
}

