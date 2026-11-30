import {registrationOpen} from './registration-policy'
import type {Dashboard,SportEvent,Entry,Member} from './types'

export function teamState(data:Dashboard,event:SportEvent,team:number,groupLabel?:'A'|'B') {
  const allEntries=data.entries.filter(r=>r.team_id===team && r.event_id===event.id)
  const isMultiGroup=event.kind==='team' && (event.max_groups ?? 1) > 1

  if (groupLabel && isMultiGroup) {
    const entry=allEntries.find(r=>(r.group_label ?? 'A')===groupLabel)
    const entries:Entry[]=entry ? [entry] : []
    const members:Member[]=entry ? data.members.filter(m=>m.entry_id===entry.id) : []
    const capacity=event.group_size ?? 0
    const completed=capacity>0 && members.length===capacity && !entry?.is_draft
    const status=!registrationOpen(data,event)?'Registration Closed'
      :completed?'Completed':members.length?'Partially Registered':'Not Registered'
    return {entries,members,capacity,completed,status}
  }

  const entries=allEntries
  const members=data.members.filter(m=>m.team_id===team && m.event_id===event.id)
  const group=event.kind==='team'
  const maxGroups=(isMultiGroup ? event.max_groups : 1) ?? 1
  const baseCapacity=(group?event.group_size:event.team_limit)??0
  const capacity=baseCapacity * maxGroups

  let completed=false
  if (isMultiGroup) {
    const entryA=allEntries.find(r=>(r.group_label ?? 'A')==='A')
    const entryB=allEntries.find(r=>r.group_label==='B')
    const membersA=entryA ? data.members.filter(m=>m.entry_id===entryA.id).length : 0
    const membersB=entryB ? data.members.filter(m=>m.entry_id===entryB.id).length : 0
    const bothComplete=(membersA === baseCapacity && !entryA?.is_draft) && (membersB === baseCapacity && !entryB?.is_draft)
    completed=bothComplete
  } else {
    completed=capacity>0 && members.length===capacity && (!group || entries.some(r=>!r.is_draft))
  }

  const status=!registrationOpen(data,event)?'Registration Closed'
    :completed?'Completed':entries.length?'Partially Registered':'Not Registered'
  return {entries,members,capacity,completed,status}
}
