'use client'
import {useState, type FormEvent} from 'react'
import type {Category,SportEvent} from '@/lib/types'
type Submit=(e:FormEvent<HTMLFormElement>,action:string)=>void
const categories:Category[]=['A','B','C']
function Hidden({name,value}:{name:string;value:string|number}){return <input type="hidden" name={name} value={value}/>}
export function Limit({name,label,value}:{name:string;label:string;value?:number|null}){
 return <label>{label}<input type="number" min="1" step="1" name={name} defaultValue={value??''} placeholder="No limit"/></label>
}
export function EventForm({event,submit}:{event?:SportEvent;submit:Submit}){
 const [category,setCategory]=useState<Category>(event?.category??'A')
 return <form onSubmit={e=>submit(e,'event')}><h3>{event?'Edit event':'Add new event'}</h3>
 {event&&<Hidden name="event_id" value={event.id}/>}
 <label>Event name<input required name="name" maxLength={80} defaultValue={event?.name}/></label>
 <label>Category<select name="category" value={category} onChange={e=>setCategory(e.target.value as Category)}>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
 {category!=='C'&&<Limit key={category} name="team_limit" label="Participants per team" value={event?.category===category?event.team_limit:(category==='A'?2:3)}/>}
 {category==='C'&&<>
   <Limit name="group_size" label="Students per group" value={event?.group_size}/>
   <label>Maximum groups per team
     <select name="max_groups" defaultValue={event?.max_groups??1}>
       <option value="1">1 Group</option>
       <option value="2">2 Groups (Group A & Group B)</option>
     </select>
   </label>
 </>}
 <button>{event?'Save event':'Create event'}</button></form>
}
