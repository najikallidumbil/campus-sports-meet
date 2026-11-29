'use client'
import { useDeferredValue,useMemo,useState, type FormEvent } from 'react'
import type {Dashboard,SportEvent,Student} from '@/lib/types'
import {registrationOpen,getEffectiveRegistrationStatus} from '@/lib/registration-policy'
import {participation} from '@/lib/participation'
import {ParticipationSummary} from './participation-summary'
import Photo from '../photo'

export function StudentPhoto({student}:{student:Student}) {
  return <Photo name="" src={student.photo_url || student.profile_photo_url || student.image_link}/>
}
import {teamState as teamRegistration} from '@/lib/team-state'
export {teamRegistration}
type Props={data:Dashboard;event:SportEvent;team:number;submit:(e:FormEvent<HTMLFormElement>,action:string)=>void}
export function Registration({data,event,team,submit}:Props){
  const {entries,members,capacity}=teamRegistration(data,event,team)
  const [query,setQuery]=useState('')
  const [ids,setIds]=useState(members.map(m=>m.student_id))
  const group=event.kind==='team'
  const roster=data.students.filter(s=>s.team_id===team)
  const search=useDeferredValue(query.trim().toLowerCase())
  const [limit,setLimit]=useState(24)
  const matches=roster.filter(s=>s.name.toLowerCase().includes(search))
  const visible=matches.slice(0,limit)
  const usage=useMemo(()=>{
    const counts=new Map<string,number>()
    for(const m of data.members)if(m.event_id!==event.id)counts.set(m.student_id,(counts.get(m.student_id)??0)+1)
    return counts
  },[event.id,data.members])
  const eff=getEffectiveRegistrationStatus(data,event)
  const closed=!eff.isOpen
  const locked=closed && data.staff.role!=='admin'
  function toggle(id:string) {
    setIds(current=>current.includes(id)?current.filter(v=>v!==id):current.length<capacity?[...current,id]:current)
  }
  return <form onSubmit={e=>{
    const button=(e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement|null
    submit(e,group?(button?.value==='group_draft'?'group_draft':'entry'):'lineup')
  }}>
    {closed&&<div role="alert" className="panel" style={{background:'#fef2f2',border:'1px solid #fecaca',color:'#991b1b',padding:'10px 14px',borderRadius:6,margin:'8px 0 14px'}}>
      <p style={{margin:0,fontWeight:600}}>{eff.teamNotice||(eff.blockingReason==='individual'?'Registration is closed for this event.':'Registration is currently blocked by the Super Admin.')}</p>
      {!locked&&<input type="hidden" name="override_confirmed" value="true"/>}
    </div>}
    <h3>{group?'Group lineup':'Individual participants'}</h3>
    <input type="hidden" name="team_id" value={team}/>
    <input type="hidden" name="event_id" value={event.id}/>
    {group&&entries[0]&&<input type="hidden" name="id" value={entries[0].id}/>}
    <input type="hidden" name="previous" value={members.map(m=>m.student_id).join(',')}/>
    {ids.map(id=><input key={id} type="hidden" name="member" value={id}/>)}
    <p aria-live="polite">{ids.length}/{capacity} selected</p>
    <ol>{Array.from({length:group?Math.max(capacity,ids.length):ids.length},(_,i)=>{
      const student=roster.find(s=>s.id===ids[i])
      return <li key={i}>{student?<><StudentPhoto student={student}/> {student.name} <button type="button" disabled={locked} onClick={()=>toggle(student.id)}>Remove</button></>:'Player '+(i+1)+' · Available'}</li>
    })}</ol>
    <label>Find student<input type="search" value={query} onChange={e=>setQuery(e.target.value)}/></label>
    <div className="picker">{visible.map(s=>{
      const checked=ids.includes(s.id)
      const atStudentLimit=data.studentLimit!==null && (usage.get(s.id)??0)>=data.studentLimit
      const p=data.participation, cap=p?.limits[event.category]
      const blocked=p&&cap!=null&&!p.events.find(e=>e.id===event.id)?.exempt&&!p.members[s.id]?.includes(event.id)&&participation(p,s.id).count(event.category)>=cap
      return <div key={s.id}><label className="choice"><input type="checkbox" checked={checked} disabled={locked||(!checked&&(ids.length>=capacity||atStudentLimit||blocked))} onChange={()=>toggle(s.id)}/>
        <StudentPhoto student={s}/>{s.name}</label>{p&&<ParticipationSummary data={p} id={s.id}/>} {blocked&&<small>Maximum of {cap} Category {event.category} events reached.</small>}</div>
    })}{matches.length>limit&&<button type="button" onClick={()=>setLimit(limit+24)}>Show more students</button>}</div>
    <div className="actions">{group&&<button value="group_draft" disabled={locked||!capacity||ids.length>capacity}>Save group draft</button>}
      <button disabled={locked||!capacity||ids.length>capacity||(group&&ids.length!==capacity)}>{group?'Submit group':'Save participants'}</button></div>
  </form>
}
