'use client'
import {useState,type FormEvent} from 'react'
import type {Dashboard,RegistrationControl} from '@/lib/types'
import {windowOpen,registrationOpen} from '@/lib/registration-policy'
import {teamRegistration} from './registration'

type Submit=(e:FormEvent<HTMLFormElement>,action:string)=>void
const ist=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
function localTime(at:string|null){return at?ist.format(new Date(at)).replace(' ','T'):''}
function ScopeControl({control,title,submit,children}:{control:RegistrationControl;title:string;submit:Submit;children?:React.ReactNode}){
 const global=control.scope==='global'
 const fields=<><input type="hidden" name="scope" value={control.scope}/><input type="hidden" name="target" value={control.target}/></>
 function toggle(e:FormEvent<HTMLFormElement>){
   const button=(e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement
   if(global&&!confirm(button.textContent+'? Category and event settings will be retained.')){e.preventDefault();return}
   const field=e.currentTarget.elements.namedItem('registration_open') as HTMLInputElement
   field.value=button.value
   submit(e,'registration_control')
 }
 return <article className="panel"><h3>{title}</h3>
 <p><strong>{windowOpen(control)?'Open':'Closed'}</strong> · {control.registration_open?'Switch on':'Switch off'}</p>{children}
 {control.opens_at&&<p>Opens {ist.format(new Date(control.opens_at))} IST</p>}
 {control.closes_at&&<p>Closes {ist.format(new Date(control.closes_at))} IST</p>}
 <form className="inline actions" onSubmit={toggle}>{fields}<input type="hidden" name="registration_open"/>
 {global?<><button value="true" disabled={control.registration_open}>Open All Registrations</button><button value="false" disabled={!control.registration_open}>Close All Registrations</button><button value="true" disabled={windowOpen(control)}>Reopen All Registrations</button></>:
 <><button value="false" disabled={!control.registration_open}>Close registration</button><button value="true" disabled={windowOpen(control)}>Reopen registration</button></>}</form>
 <details><summary>Schedule · Asia/Kolkata</summary><form className="inline" onSubmit={e=>submit(e,'registration_control')}>{fields}
 <label>Opens at<input type="datetime-local" name="opens_at" defaultValue={localTime(control.opens_at)}/></label>
 <label>Closes at<input type="datetime-local" name="closes_at" defaultValue={localTime(control.closes_at)}/></label>
 <p>Clear a date to remove that restriction.</p><button>Save schedule</button></form></details></article>
}
export default function RegistrationControls({data,submit,busy}:{data:Dashboard;submit:Submit;busy:boolean}){
 const [category,setCategory]=useState('')
 return <fieldset disabled={busy} className="competition" id="registration-control"><h2>Registration control</h2>
 <div className="forms">{data.controls.filter(c=>c.scope!=='event').map(c=><ScopeControl key={[c.scope,c.target,c.opens_at,c.closes_at].join(':')} control={c} title={c.scope==='global'?'Global registration':'Category '+c.target} submit={submit}/>)}</div>
 <details><summary>Event controls ({data.events.length})</summary><label>Category<select value={category} onChange={e=>setCategory(e.target.value)}><option value="">All categories</option>{['A','B','C'].map(c=><option key={c}>{c}</option>)}</select></label>
 <div className="forms">{data.events.filter(e=>!category||e.category===category).map(event=>{
 const c=data.controls.find(c=>c.scope==='event'&&c.target===event.id)
 if(!c)return null
 return <ScopeControl key={[event.id,c.opens_at,c.closes_at].join(':')} control={c} title={event.name} submit={submit}>
 <p>Category {event.category} · {registrationOpen(data,event)?'Accepting entries':'Registration Closed'} · {data.members.filter(m=>m.event_id===event.id).length} registered</p>
 {data.teams.map(team=>{const state=teamRegistration(data,event,team.id);return <p key={team.id}>{team.name} · {state.members.length}/{state.capacity} · {state.completed?'Completed':state.entries.length?'Partial':'Not registered'}</p>})}</ScopeControl>
 })}</div></details>
 <details><summary>Registration history</summary>{data.registrationHistory?.map(h=><p key={h.id}>{ist.format(new Date(h.recorded_at))} IST · {h.action} · {data.events.find(e=>e.id===h.target)?.name||h.target}
 {h.action==='override'?' · '+h.details.operation+' · '+(data.teams.find(t=>t.id===h.details.team_id)?.name??''):''}
 {h.details.old_end!==h.details.new_end?' · Closing time '+(localTime(h.details.old_end??null)||'unset')+' → '+(localTime(h.details.new_end??null)||'unset')+' IST':''}
 {h.details.old_start!==h.details.new_start?' · Opening time '+(localTime(h.details.old_start??null)||'unset')+' → '+(localTime(h.details.new_start??null)||'unset')+' IST':''}
 </p>)}</details></fieldset>
}
