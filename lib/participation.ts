import type {Category} from './types'
export const categories:Category[]=['A','B','C']
export interface Participation {
 issues?:Record<string,string[]>|null
 limits:Record<Category,number|null>
 events:{id:string;name:string;category:Category;exempt:boolean;marathon:boolean}[]
 members:Record<string,string[]>
}
export function participation(p:Participation,id:string){
 const raw=p.members[id]??[],ids=new Set(raw),events=p.events.filter(e=>ids.has(e.id))
 const count=(c:Category)=>events.filter(e=>e.category===c&&!e.exempt).length
 const issues=categories.flatMap(c=>p.limits[c]!=null&&count(c)>p.limits[c]!?['Category '+c+' exceeds '+p.limits[c]+' events']:[])
 issues.push(...(p.issues?.[id]??[]))
 if(raw.length!==ids.size)issues.push('Duplicate event registration')
 return {events,count,issues,marathon:events.some(e=>e.marathon)}
}
