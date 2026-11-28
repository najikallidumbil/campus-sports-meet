import {notFound} from 'next/navigation'
import Championship from '../../public-championship'
export const dynamic='force-dynamic'
export default async function Page({params,searchParams}:{searchParams:Promise<{team?:string}>;params:Promise<{section:string;filter?:string[]}>}){
 const {section,filter=[]}=await params
 if(!['leaderboard','results','teams'].includes(section)||filter.length&&(section!=='results'||filter.length!==1||!['A','B','C'].includes(filter[0])))notFound()
 return <Championship view={section==='leaderboard'?'standings':section==='teams'?'teams':'results'} category={filter[0]} team={(await searchParams).team}/>
}
