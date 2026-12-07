import 'server-only'
import {cache} from 'react'
import {unstable_cache} from 'next/cache'
import { cookies } from 'next/headers'
import type { RegistrationControl, RegistrationActivity, OfficialBoard, ResultAction, Dashboard, Entry, Rating, PublicEvent, PublicResult, Rule, Member, Award, Place, SportEvent, Staff, Standing, Student, Team, IndividualAwardsData } from './types'

const url = process.env.SUPABASE_URL?.replace(/\/$/, '')
const key = process.env.SUPABASE_PUBLISHABLE_KEY
export class SportsError extends Error {
  constructor(readonly status: number, message: string, readonly code?:string) { super(message) }
}
export function missingSchema(error:unknown){
  return error instanceof SportsError && ['PGRST202','PGRST204','PGRST205','42703','42P01','42883'].includes(error.code??'')
}
export async function optionalSchema<T>(read:Promise<T>,fallback:T):Promise<T>{
  try{return await read}catch(error){if(missingSchema(error))return fallback;throw error}
}
export async function service<T>(path: string, token?: string, method = 'GET', body?: object): Promise<T> {
  if (!url || !key) throw new SportsError(503, 'Connect the sports Supabase project to enable staff access.')
  const headers: Record<string,string> = { apikey: key, 'Content-Type': 'application/json' }
  if (token) headers.Authorization = 'Bearer ' + token
  if (method !== 'GET') headers.Prefer = 'return=representation'
  const response = await fetch(url + path, {
    method, headers, body: JSON.stringify(body), cache: 'no-store', signal: AbortSignal.timeout(10000)
  })
  if (!response.ok) {
    const messages: Record<number,string> = {401:'Sign in again.',403:'Access denied.',409:'Check for a duplicate or a dependent registration.'}
    const detail = await response.json().catch(()=>null)
    console.error(`[SPORTS SERVICE ERROR] ${method} ${path} (${response.status}):`, detail)
    if (detail?.code === 'P0001') throw new SportsError(400, detail.message, detail.code)
    const errMessage = detail?.message || detail?.details || detail?.hint || messages[response.status] || 'The sports service could not accept this request.'
    throw new SportsError(response.status, errMessage, detail?.code)
  }
  return response.json()
}
export const session=cache(async function session() {
  const token = (await cookies()).get('sports_session')?.value
  if (!token) throw new SportsError(401,'Sign in first.')
  const db = <T>(query: string, method = 'GET', body?: object) => service<T>('/rest/v1/'+query,token,method,body)
  const [user,assignments]=await Promise.all([service<{id:string}>('/auth/v1/user',token),db<(Staff&{id:string})[]>('staff?select=id,role,team_id')])
  const staff=assignments.find(s=>s.id===user.id)
  if (!staff || !['admin','leader'].includes(staff.role)) throw new SportsError(403,'No staff assignment.')
  return {staff,db}
})
async function readBoard():Promise<OfficialBoard & {preview?:boolean}> {
  if (!url && !key) return {teams:[1,2,3].map(id=>({id,name:'Team '+id,points:0,scored:0,a_points:0,b_points:0,c_points:0,firsts:0,seconds:0,thirds:0,overall_rank:1,logo_url:undefined})),students:[] as Rating[],events:[] as PublicEvent[],results:[] as PublicResult[],totalEvents:0,preview:true}
  try {return await service<OfficialBoard>('/rest/v1/rpc/official_board')}
  catch(error){if(!missingSchema(error))throw error}
  const [standings,students,events,results]=await Promise.all([
    service<Standing[]>('/rest/v1/team_standings?order=points.desc,id.asc'),
    service<Rating[]>('/rest/v1/student_ratings?order=points.desc,name.asc'),
    optionalSchema(service<PublicEvent[]>('/rest/v1/meet_catalog?order=name'),[]),
    optionalSchema(service<PublicResult[]>('/rest/v1/meet_results?order=place'),[])
  ])
  const teams=standings.map(t=>({...t,overall_rank:t.overall_rank??1+standings.filter(o=>Number(o.points)>Number(t.points)).length}))
  return {teams,students,events:events.filter(e=>e.completed),results,totalEvents:events.length,legacy:!teams.some(t=>t.a_points!=null)}

}
export const scoreboard=unstable_cache(readBoard,['official-board',url??'preview'],{tags:['official-board'],revalidate:30})
export const publicIndividualAwards=unstable_cache((compact=false)=>service<IndividualAwardsData>('/rest/v1/rpc/individual_awards',undefined,'POST',{compact}),['published-individual-awards',url??'preview'],{tags:['official-board','individual-awards'],revalidate:30})
export async function dashboard(context?:Awaited<ReturnType<typeof session>>): Promise<Dashboard> {
  const {staff,db} = context??await session()
  const filter = staff.role==='leader' ? '&team_id=eq.'+staff.team_id : ''
  // PostgREST caps each response. Page the roster and lineups in stable ID order.
  async function all<T>(query:string) {
    const result:T[]=[]
    for (;;) {
      const page=await db<T[]>(query+'&limit=250&offset='+result.length)
      result.push(...page)
      if (page.length<250) return result
    }
  }
  try {
  const [teams,students,events,entries,members,rules,settings,drafts,awards,controls] = await Promise.all([
    db<Team[]>('teams?order=id'),all<Student>('students?order=name,id'+filter),
    db<SportEvent[]>(staff.role==='admin'?'admin_result_events?order=name':'events?select=id,name,category,kind,team_limit,group_size,max_groups,registration_open&order=name'),all<Entry>('entries?order=id'+filter),
    all<Member>('entry_members?order=event_id,student_id'+filter),db<Rule[]>('scoring_rules?order=category'),
    db<{student_limit:number|null;registration_open:boolean}[]>('meet_settings?select=student_limit,registration_open'),
    staff.role==='admin'?db<Place[]>('draft_places?select=*'):[],
    staff.role==='admin'?db<Award[]>('awards?select=*'):[], db<RegistrationControl[]>('registration_controls?order=scope,target')
  ])
  const extra=staff.role==='admin'?await Promise.all([
    db<ResultAction[]>('result_history?select=event_id,action,recorded_at&order=id.desc&limit=15'),
    db<{student_id:string}[]>('public_photo_permissions?select=student_id'),
    db<RegistrationActivity[]>('registration_audit?select=id,actor,scope,target,action,details,recorded_at&order=id.desc&limit=30')
  ]):undefined
  const audience=extra?{registrationHistory:extra[2],history:extra[0],permissions:extra[1].map(p=>p.student_id)}:{official:await scoreboard(),fixtures:await optionalSchema(service<import('./fixtures').PublishedFixture[]>('/rest/v1/rpc/published_fixtures'),[])}
  return {...audience,controls,staff,teams,students,events,entries,members,rules,drafts,awards,registrationOpen:settings[0]?.registration_open===true,studentLimit:settings[0]?.student_limit??null}
  }catch(error){
    if(!missingSchema(error))throw error
    const [teams,students,events,entries]=await Promise.all([
      db<Team[]>('teams?order=id'),all<Student>('students?order=name,id'+filter),
      db<SportEvent[]>('events?select=id,name,kind,category,team_limit,group_size,registration_open&order=name'),all<Entry>('entries?order=id'+filter)
    ])
    return {staff,teams,students,events,entries,schemaPending:true,controls:[],members:[],rules:[],drafts:[],awards:[],registrationOpen:false,studentLimit:null}
  }
}


