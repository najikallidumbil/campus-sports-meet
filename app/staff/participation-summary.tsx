import {categories,participation,type Participation} from '@/lib/participation'
export function ParticipationSummary({data,id,names=false}:{data:Participation;id:string;names?:boolean}){
 const s=participation(data,id)
 return <div className="participation-summary">{categories.map(c=>{
 const n=s.count(c),cap=data.limits[c]
 return <div key={c}><b>Category {c}</b> {cap==null?n+' · Unlimited':n+'/'+cap+' · '+Math.max(0,cap-n)+' left'} {cap!=null&&<progress value={Math.min(n,cap)} max={cap} aria-label={'Category '+c+' usage'}/>}
 {names&&<div>{s.events.filter(e=>e.category===c).map(e=>e.name+(e.exempt?' (exempt)':'')).join(', ')||'No events'}</div>}</div>
 })}<span>Marathon · {s.marathon?'Registered':'Not registered'}</span>{names&&<b>Total events · {s.events.length}</b>}</div>
}
