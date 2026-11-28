import {registrationOpen} from './registration-policy'
import type {Dashboard,SportEvent} from './types'
export function teamState(data:Dashboard,event:SportEvent,team:number) {
  const entries=data.entries.filter(r=>r.team_id===team && r.event_id===event.id)
  const members=data.members.filter(m=>m.team_id===team && m.event_id===event.id)
  const group=event.kind==='team'
  const capacity=(group?event.group_size:event.team_limit)??0
  const completed=capacity>0 && members.length===capacity && (!group || entries.some(r=>!r.is_draft))
  const status=!registrationOpen(data,event)?'Registration Closed'
    :completed?'Completed':entries.length?'Partially Registered':'Not Registered'
  return {entries,members,capacity,completed,status}
}
