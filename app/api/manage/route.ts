import type { NextRequest } from 'next/server'
import {revalidateTag} from 'next/cache'
import { input, respond } from '@/lib/api'
import { session, SportsError } from '@/lib/sports'


export function POST(req: NextRequest) {
  return respond(async()=>{
    const {staff,db} = await session()
    const b = await input(req)
    const admin = staff.role==='admin'
    const team_id = admin ? Number(b.team_id) : staff.team_id
    const name = b.name?.trim()
    if (['participation_rules','rename','student','delete_student','event','delete_event','global_registration','registration_control','bulk_event_registration','settings','rules','draft','publish','unpublish','publish_batch','delete_result'].includes(b.action) && !admin)
      throw new SportsError(403,'Admin access required.')
    if (['rename','student','event'].includes(b.action) && (!name || name.length>80))
      throw new SportsError(400,'Enter a name of 1–80 characters.')
    if (b.action.startsWith('champion_')){
      if(!admin)throw new SportsError(403,'Super Admin required.')
      const sub = b.action.slice(9)
      const expected = b.expected ?? (b.visible != null ? (b.visible ? 'true' : 'false') : '')
      await db('rpc/champion_command','POST',{action:sub,expected})
      revalidateTag('official-board',{expire:0})
      revalidateTag('individual-awards',{expire:0})
      return {}
    }
    if (b.action.startsWith('schedule_')){
      if(!admin)throw new SportsError(403,'Super Admin required.')
      const sub = b.action.slice(9)
      let payload: Record<string, any> = {}
      if (b.payload) {
        try { payload = JSON.parse(b.payload) } catch { payload = {} }
      }
      if (sub === 'visibility') {
        payload = {
          show_schedule_live: b.show_schedule_live === 'true' || b.show_schedule_live === '1',
          show_schedule_next: b.show_schedule_next === 'true' || b.show_schedule_next === '1',
          show_schedule_deadlines: b.show_schedule_deadlines === 'true' || b.show_schedule_deadlines === '1',
          show_public_schedule: b.show_public_schedule === 'true' || b.show_public_schedule === '1'
        }
      }
      await db('rpc/schedule_command','POST',{action:sub,payload})
      revalidateTag('schedule',{expire:0})
      revalidateTag('public-schedule',{expire:0})
      revalidateTag('official-board',{expire:0})
      return {}
    }
    if (b.action==='rename') await db('teams?id=eq.'+Number(b.team_id),'PATCH',{name})
    else if (b.action==='student') await db('students','POST',{team_id,name})
    else if (b.action==='delete_student') {
      if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(b.student_id ?? ''))
        throw new SportsError(400,'Select a student to remove.')
      const removed = await db<{id:string}[]>('students?id=eq.'+b.student_id+'&select=id','DELETE')
      if (!removed.length) throw new SportsError(404,'Student no longer on the roster.')
    }
    else {
      const members = (b.members || b.student_id || '').split(',').filter(Boolean)
      const winners = [b.first || '',b.second || '',b.third || '']
      const placements = ['first', 'second', 'third'].flatMap((k, idx) =>
        (b[k] || '').split(',').filter(Boolean).map(entry_id => ({ place: idx + 1, entry_id }))
      )
      let items:unknown
      if(b.action==='publish_batch'){
        try {items=JSON.parse(b.items)} catch {throw new SportsError(400,'Invalid event selection.')}
      }
      let event_ids: unknown
      if(b.action==='bulk_event_registration' && b.event_ids){
        try {event_ids=typeof b.event_ids==='string'?JSON.parse(b.event_ids):b.event_ids}
        catch {event_ids=(b.event_ids as string).split(',').filter(Boolean)}
      }
      let registration_open: boolean | undefined = undefined
      if (b.registration_open !== undefined && b.registration_open !== '') {
        registration_open = b.registration_open === 'true' || b.registration_open === '1' || (b.registration_open as unknown) === true
      }
      const safePayload = {
        ...b,
        registration_open: registration_open !== undefined ? registration_open : b.registration_open,
        team_id: Number.isFinite(team_id) ? team_id : null,
        items,
        event_ids,
        members,
        winners,
        placements: ['draft', 'publish'].includes(b.action) ? placements : undefined,
        previous: (b.previous||'').split(',').filter(Boolean)
      }
      await db('rpc/meet_command','POST',{command:b.action,payload:safePayload})
    }
    if(['entry','withdraw','group_draft','lineup','publish','publish_batch','unpublish','delete_result','draft','student','delete_student'].includes(b.action)) revalidateTag('individual-awards',{expire:0})
    if(['student','delete_student','event','delete_event'].includes(b.action)) revalidateTag('meet-counts',{expire:0})
    if(['rename','event','delete_event','publish','publish_batch','unpublish','delete_result','delete_student'].includes(b.action))
      revalidateTag('official-board',{expire:0})
    if(['publish','publish_batch','unpublish','delete_result','event','delete_event','registration_control','global_registration','bulk_event_registration'].includes(b.action)){
      revalidateTag('schedule',{expire:0})
      revalidateTag('public-schedule',{expire:0})
    }
    if(['rename','event','delete_event','entry','lineup','group_draft','withdraw','delete_student'].includes(b.action))
      revalidateTag('published-fixtures',{expire:0})
    if(['registration_control','global_registration','bulk_event_registration','event','delete_event'].includes(b.action))
      revalidateTag('registration-controls',{expire:0})
    return {}
  })
}
