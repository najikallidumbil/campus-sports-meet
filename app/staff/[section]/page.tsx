import TeamPortal from '../team-portal'
import type {Params} from '@/lib/admin-data'
export default async function Page({params,searchParams}:{params:Promise<{section:string}>;searchParams:Promise<Params>}){
 return <TeamPortal section={(await params).section} q={await searchParams}/>
}
