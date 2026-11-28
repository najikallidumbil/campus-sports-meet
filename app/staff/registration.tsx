'use client'
import { useState, type FormEvent } from 'react'
import type {Dashboard,SportEvent,Student} from '@/lib/types'
import {registrationOpen} from '@/lib/registration-policy'
import Photo from '../photo'

export function StudentPhoto({student}:{student:Student}) {
  return <Photo name="" src={student.photo_url || student.profile_photo_url || student.image_link}/>
}
export function teamRegistration(data:Dashboard,event:SportEvent,team:number) {
  const entries=data.entries.filter(r=>r.team_id===team && r.event_id===event.id)
  const members=data.members.filter(m=>m.team_id===team && m.event_id===event.id)
  const group=event.kind==='team'
  const capacity=(group?event.group_size:event.team_limit)??0
  const completed=capacity>0 && members.length===capacity && (!group || entries.some(r=>!r.is_draft))
  const status=!registrationOpen(data,event)?'Registration Closed'
    :completed?'Completed':entries.length?'Partially Registered':'Not Registered'
  return {entries,members,capacity,completed,status}
}
type Props={data:Dashboard;event:SportEvent;team:number;submit:(e:FormEvent<HTMLFormElement>,action:string)=>void}
export function Registration({data,event,team,submit}:Props){
  const {entries,members,capacity}=teamRegistration(data,event,team)
  const [query,setQuery]=useState('')
  const [ids,setIds]=useState(members.map(m=>m.student_id))
  const group=event.kind==='team'
  const roster=data.students.filter(s=>s.team_id===team)
  const visible=roster.filter(s=>s.name.toLowerCase().includes(query.trim().toLowerCase()))
  const closed=!registrationOpen(data,event)
  const locked=closed && data.staff.role!=='admin'
  function toggle(id:string) {
    setIds(current=>current.includes(id)?current.filter(v=>v!==id):current.length<capacity?[...current,id]:current)
  }
  return <form onSubmit={e=>{
    const button=(e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement|null
    submit(e,group?(button?.value==='group_draft'?'group_draft':'entry'):'lineup')
  }}>
    {closed&&<><p>Registration is currently closed by the Super Admin.</p>{!locked&&<input type="hidden" name="override_confirmed" value="true"/>}</>}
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
      const atStudentLimit=data.studentLimit!==null && data.members.filter(m=>m.student_id===s.id&&m.event_id!==event.id).length>=data.studentLimit
      return <label key={s.id} className="choice"><input type="checkbox" checked={checked} disabled={locked||(!checked&&(ids.length>=capacity||atStudentLimit))} onChange={()=>toggle(s.id)}/>
        <StudentPhoto student={s}/>{s.name}</label>
    })}</div>
    <div className="actions">{group&&<button value="group_draft" disabled={locked||!capacity||ids.length>capacity}>Save group draft</button>}
      <button disabled={locked||!capacity||ids.length>capacity||(group&&ids.length!==capacity)}>{group?'Submit group':'Save participants'}</button></div>
  </form>
}
