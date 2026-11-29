import AwardSection from './section'
export const dynamic='force-dynamic'
export default async function Awards({searchParams}:{searchParams:Promise<Record<string,string|undefined>>}){return <AwardSection q={await searchParams}/>}
