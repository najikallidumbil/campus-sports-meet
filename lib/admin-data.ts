import {requireAdmin} from './admin'
import {missingSchema} from './sports'
import type {Dashboard,Team,Student} from './types'
export type Params=Record<string,string|undefined>
export const uuid=(s?:string)=>!!s&&/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(s)
export function pageNumber(s?:string){return Math.min(100000,Math.max(1,Math.floor(Number(s)||1)))}
export async function rosterPage(q:Params){
 const {db}=await requireAdmin(),page=pageNumber(q.page)
 const name=q.q?.trim().replace(/[%*_\\]/g,'').slice(0,80)
 const team=/^[123]$/.test(q.team??'')?'&team_id=eq.'+q.team:''
 const [teams,students]=await Promise.all([db<Team[]>('teams?order=id'),db<Student[]>('students?order=name,id&limit=21&offset='+((page-1)*20)+team+(name?'&name=ilike.'+encodeURIComponent('%'+name+'%'):''))])
 return {teams,students:students.slice(0,20),next:students.length>20,page}
}
export async function moduleData(section:string,q:Params){
 const {staff,db}=await requireAdmin()
 const d:Dashboard={staff,teams:[],students:[],events:[],entries:[],members:[],rules:[],controls:[],drafts:[],awards:[],studentLimit:null,registrationOpen:false}
 async function all<T>(path:string){const rows:T[]=[];for(;;){const part=await db<T[]>(path+'&order=id&limit=250&offset='+rows.length);rows.push(...part);if(!part.length)break}return rows}
 const needs=(...pages:string[])=>pages.includes(section)
 const jobs:Promise<void>[]=[]
 const fetchList=<K extends keyof Dashboard>(k:K,path:string)=>jobs.push(db<Dashboard[K]>(path).then(v=>{d[k]=v}))
 if(needs('results','registrations','registration-control'))fetchList('teams','teams?order=id')
 if(needs('results','events','registrations','registration-control'))fetchList('events','admin_result_events?order=name')
 if(needs('events','registrations','registration-control'))fetchList('controls','registration_controls?order=scope,target')
 if(needs('results','settings'))fetchList('rules','scoring_rules?order=category')
 if(section==='settings')jobs.push(db<{student_limit:number|null}[]>('meet_settings?select=student_limit').then(v=>{d.studentLimit=v[0]?.student_limit??null}))
 if(needs('results','registrations','registration-control')){
 const eventFilter=section==='registrations'&&uuid(q.event)?'&event_id=eq.'+q.event:''
 jobs.push(all<Dashboard['entries'][number]>('entries?select=*'+eventFilter).then(v=>{d.entries=v}))
 jobs.push((async()=>{for(;;){const p=await db<Dashboard['members']>('entry_members?order=event_id,student_id&limit=250&offset='+d.members.length+eventFilter);d.members.push(...p);if(!p.length)break}})())
 }
 if(needs('results','registrations')){
 const teamFilter=section==='registrations'&&/^[123]$/.test(q.team??'')?'&team_id=eq.'+q.team:''
 jobs.push(all<Student>('students?select=*'+teamFilter).then(v=>{d.students=v}))
 }
 if(section==='results'){
 fetchList('drafts','draft_places?select=*');fetchList('awards','awards?select=*')
 fetchList('history','result_history?select=event_id,action,recorded_at&order=id.desc&limit=15')
 jobs.push(db<{student_id:string}[]>('public_photo_permissions?select=student_id').then(v=>{d.permissions=v.map(p=>p.student_id)}))
 }
 if(section==='registration-control')fetchList('registrationHistory','registration_audit?order=id.desc&limit=30')
 const completed=await Promise.allSettled(jobs)
 for(const result of completed){
   if(result.status==='rejected'){
     if(!missingSchema(result.reason))throw result.reason
     d.schemaPending=true
   }
 }
 if(d.schemaPending&&needs('events','registrations')){
   d.events=await db<Dashboard['events']>('events?order=name')
 }
 return d
}
