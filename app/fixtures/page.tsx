import FixtureBrowser from './browser'
export const dynamic='force-dynamic'
export default async function Page({searchParams}:{searchParams:Promise<{fixture?:string}>}){return <FixtureBrowser selected={(await searchParams).fixture}/>}
