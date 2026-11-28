import DrawPortal from '../portal'
export default async function Page({params,searchParams}:{params:Promise<{section:string}>;searchParams:Promise<{event?:string;fixture?:string}>}){
 return <DrawPortal section={(await params).section} id={(await searchParams).event} fixture={(await searchParams).fixture}/>
}
