'use client'
import Link from 'next/link'
import {useState} from 'react'
import type {Dashboard,Team,Student} from '@/lib/types'
import {registrationOpen} from '@/lib/registration-policy'
import {useStaffForm} from '../staff/use-staff-form'
import {Registration,StudentPhoto,teamRegistration} from '../staff/registration'
import {EventForm,Limit} from '../staff/competition'
import dynamic from 'next/dynamic'
const RegistrationControls=dynamic(()=>import('../staff/registration-controls'))
const ResultDesk=dynamic(()=>import('../staff/result-desk'))
import type {Params} from '@/lib/admin-data'
export function StudentActions({teams,student}:{teams:Team[];student?:Student}){
 const {submit,notice,busy}=useStaffForm()
 return <>{notice&&<p role="status">{notice}</p>}{student?<form className="inline" data-student-name={student.name} onSubmit={e=>submit(e,'delete_student')}><input type="hidden" name="student_id" value={student.id}/><button disabled={busy}>Remove student</button></form>:
 <details><summary>Add student</summary><form onSubmit={e=>submit(e,'student')}><label>Team<select name="team_id">{teams.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label><label>Name<input name="name" required maxLength={80}/></label><button disabled={busy}>Add student</button></form></details>}</>
}
export function Rename({team}:{team:Team}){const {submit,busy,notice}=useStaffForm();return <details><summary>Rename team</summary><form onSubmit={e=>submit(e,'rename')}><input type="hidden" name="team_id" value={team.id}/><label>Team name<input required maxLength={80} defaultValue={team.name} name="name"/></label><button disabled={busy}>Save name</button>{notice&&<p role="status">{notice}</p>}</form></details>}
export function Logout(){const {submit,busy,notice}=useStaffForm();return <form onSubmit={e=>submit(e,'logout')}><p>Sign out of the Super Admin account?</p><button disabled={busy}>Sign out</button> <Link prefetch={false} href="/admin">Cancel</Link>{notice&&<p role="alert">{notice}</p>}</form>}
export function NewEvent(){
 const {submit,busy,notice}=useStaffForm()
 return <section className="new-event-panel">
 <Link href="/admin/events">← Event list</Link>
 <fieldset disabled={busy} className="competition"><EventForm submit={submit}/></fieldset>
 {notice&&<p role="status">{notice}</p>}
 </section>
}
const istDateTime=new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'})
function formatIST(ts?:string|null){
 if(!ts)return 'Not Available'
 const d=new Date(ts)
 return Number.isNaN(d.getTime())?'Not Available':`${istDateTime.format(d)} IST`
}
function EventRegistrationTimestamps({event,teams,entries}:{event:Dashboard['events'][number];teams:Team[];entries:Dashboard['entries']}){
 const isMulti=event.kind==='team'&&(event.max_groups??1)>1
 return <details style={{margin:'10px 0'}}><summary>Team registration timestamps</summary><div style={{display:'grid',gap:8,marginTop:8}}>{teams.map(t=>{
  const teamEntries=entries.filter(r=>r.event_id===event.id&&r.team_id===t.id)
  if(isMulti){
   return <div key={t.id} style={{padding:'8px 10px',border:'1px solid var(--line, #d4cde6)',borderRadius:8}}>
    <strong>{t.name}</strong>
    {(['A','B'] as const).map(label=>{
     const g=teamEntries.find(r=>(r.group_label??'A')===label)
     return <div key={label} style={{fontSize:'0.85rem',marginTop:4}}>
      <strong>Group {label}:</strong> {g?<>Registered {formatIST(g.created_at)} · Last updated {formatIST(g.updated_at??g.created_at)}</>:'Not registered'}
     </div>
    })}
   </div>
  }
  const createdList=teamEntries.map(r=>r.created_at).filter(Boolean) as string[]
  const updatedList=teamEntries.map(r=>r.updated_at??r.created_at).filter(Boolean) as string[]
  const firstCreated=createdList.length?createdList.sort()[0]:null
  const lastUpdated=updatedList.length?updatedList.sort().at(-1)??null:null
  return <div key={t.id} style={{padding:'8px 10px',border:'1px solid var(--line, #d4cde6)',borderRadius:8,fontSize:'0.85rem'}}>
   <strong>{t.name}:</strong> {teamEntries.length?<>Registered {formatIST(firstCreated)} · Last updated {formatIST(lastUpdated)}</>:'Not registered'}
  </div>
 })}</div></details>
}
export function Management({data:d,section,q}:{data:Dashboard;section:string;q:Params}){
 const {submit,busy,notice}=useStaffForm(d.controls)
 const [category,cat]=useState(q.category??''),[query,search]=useState(q.q??'')
 const filtered=d.events.filter(e=>(!category||category===e.category)&&e.name.toLowerCase().includes(query.toLowerCase()))
 return <>{notice&&<p role="status" className="panel">{notice}</p>}
 {section==='registration-control'&&<RegistrationControls data={d} submit={submit} busy={busy}/>}
 {section==='results'&&<ResultDesk data={d} submit={submit} busy={busy} initialStatus={q.status} selected={q.event}/>}
 {section==='settings'&&d.participation&&<section><h2>Participation Rules</h2><div className="forms">{(['A','B','C'] as const).map(c=><form key={c} onSubmit={e=>submit(e,'participation_rules')}><h3>Category {c}</h3><input type="hidden" name="category" value={c}/><Limit name="limit" label="Individual event limit (blank for unlimited)" value={d.participation!.limits[c]}/><details><summary>Exempt events · {d.participation!.events.filter(e=>e.category===c&&e.exempt).map(e=>e.name).join(', ')||'None'}</summary>{d.participation!.events.filter(e=>e.category===c).map(e=><label className="choice" key={e.id}><input name="exempt" type="checkbox" value={e.id} defaultChecked={e.exempt}/>{e.name}</label>)}</details><button disabled={busy}>Update rules</button></form>)}</div></section>}
 {section==='settings'&&<fieldset disabled={busy} className="competition forms"><form onSubmit={e=>submit(e,'settings')}><h3>Participation limits</h3><Limit name="student_limit" label="Maximum events per student" value={d.studentLimit}/><button>Save limit</button></form>{d.rules.map(r=><form key={r.category} onSubmit={e=>submit(e,'rules')}><h3>Category {r.category} scoring</h3><input type="hidden" name="category" value={r.category}/>{(['first_points','second_points','third_points'] as const).map((k,i)=><label key={k}>Place {i+1}<input type="number" name={k} required min="0" defaultValue={r[k]}/></label>)}<button>Save points</button></form>)}</fieldset>}
 {section==='events'&&<fieldset className="competition" disabled={busy}><Link className="create-event-action" href="/admin/events/new">Add new event <span aria-hidden="true">＋</span></Link><div className="portal-tabs">{['','A','B','C'].map(c=><button key={c} onClick={()=>cat(c)} aria-pressed={category===c}>{c?'Category '+c:'All Events'}</button>)}</div><label>Search events<input type="search" value={query} onChange={e=>search(e.target.value)}/></label>
 {filtered.map(e=><details key={e.id} className="panel"><summary>{e.name} · Category {e.category}</summary><p>{e.kind==='team'?(e.max_groups===2?'Two groups of '+e.group_size:'One group of '+e.group_size):'Up to '+e.team_limit+' per team'} · {registrationOpen(d,e)?'Open':'Closed'} · {e.status}</p><EventRegistrationTimestamps event={e} teams={d.teams} entries={d.entries}/><EventForm event={e} submit={submit}/><form className="inline" onSubmit={x=>{if(confirm('Delete '+e.name+'?'))submit(x,'delete_event');else x.preventDefault()}}><input type="hidden" name="event_id" value={e.id}/><button>Delete event</button></form></details>)}{!filtered.length&&<p>No matching events.</p>}</fieldset>}
 {section==='registrations'&&<Registrations data={d} q={q} submit={submit} busy={busy}/>}</>
}
function Registrations({data:d,q,submit,busy}:{data:Dashboard;q:Params;submit:ReturnType<typeof useStaffForm>['submit'];busy:boolean}){
 const event=d.events.find(e=>e.id===q.event),team=Number(q.team)||d.teams[0]?.id
 const view=q.view??'event',term=q.q?.toLowerCase()??''
 const events=d.events.filter(e=>!q.category||e.category===q.category)
 const students=new Map(d.students.map(s=>[s.id,s]))
 const page=Math.max(1,Number(q.page)||1),rows=events.flatMap(e=>d.teams.filter(t=>!q.team||String(t.id)===q.team).flatMap(t=>{
 const state=teamRegistration(d,e,t.id),members=state.members.flatMap(m=>students.get(m.student_id)??[])
 const base={event:e,team:t,state}
 return view==='student'?members.map(s=>({...base,label:s.name,people:[s]})):[{...base,label:view==='team'?t.name:e.name,people:members}]
 })).filter(r=>[r.event.name,r.team.name,...r.people.map(s=>s.name)].join(' ').toLowerCase().includes(term)).sort((a,b)=>a.label.localeCompare(b.label))
 const url=(change:Record<string,string>)=>{const p=new URLSearchParams();Object.entries({...q,...change}).forEach(([k,v])=>{if(v)p.set(k,v)});return '/admin/registrations?'+p}
 if(event){const state=teamRegistration(d,event,team);return <fieldset className="competition" disabled={busy}><Link prefetch={false} href={url({event:''})}>Back to registrations</Link><h2>{event.name} · {d.teams.find(t=>t.id===team)?.name}</h2><p>{state.status} · {Math.max(0,state.capacity-state.members.length)} slots available</p><Registration key={`${event.id}:${team}`} event={event} team={team} data={d} submit={submit}/>
 {state.entries.map(e=><form className="inline" key={e.id} onSubmit={x=>submit(x,'withdraw')}><input type="hidden" name="id" value={e.id}/>{!registrationOpen(d,event)&&<input type="hidden" name="override_confirmed" value="true"/>}<button>Withdraw {students.get(e.student_id??'')?.name??((event.max_groups ?? 1) > 1 && e.group_label ? `Group ${e.group_label}` : 'group')}</button></form>)}</fieldset>}
 return <><form className="admin-filters"><label>View<select name="view" defaultValue={view}>{['event','team','student'].map(v=><option key={v}>{v}</option>)}</select></label><label>Team<select name="team" defaultValue={q.team}><option value="">All teams</option>{d.teams.map(t=><option value={t.id} key={t.id}>{t.name}</option>)}</select></label><label>Category<select name="category" defaultValue={q.category}><option value="">All categories</option>{['A','B','C'].map(c=><option key={c}>{c}</option>)}</select></label><label>Search<input name="q" defaultValue={q.q}/></label><button>Filter</button></form>
 {rows.slice((page-1)*12,page*12).map((r,i)=><article className="roster-row" key={i}><strong><Link prefetch={false} href={url({event:r.event.id,team:String(r.team.id)})}>{r.event.name} · {r.team.name}</Link></strong><span>{r.state.status} · {r.state.capacity-r.state.members.length} slots available</span><div>{r.people.map(s=><span key={s.id}><StudentPhoto student={s}/>{s.name} </span>)}</div></article>)}
 {!rows.length&&<p>No matching registrations.</p>}<div className="portal-tabs">{page>1&&<Link prefetch={false} href={url({page:String(page-1)})}>Previous</Link>}{rows.length>page*12&&<Link prefetch={false} href={url({page:String(page+1)})}>Next</Link>}</div></>
}
