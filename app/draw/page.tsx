import {redirect} from 'next/navigation'
import {drawSession,drawDesk} from '@/lib/draw-server'
import {missingSchema,SportsError} from '@/lib/sports'
import DrawWorkspace from './workspace'
export const dynamic='force-dynamic'
export default async function DrawPage(){
 try{
   const {role,token}=await drawSession()
   return <DrawWorkspace role={role} events={role==='admin'||role==='DRAW_ADMIN'?await drawDesk(token):[]}/>
 }catch(error){
   if(error instanceof SportsError&&error.status===401)redirect('/staff')
   if(error instanceof SportsError&&error.status===403)return <p>Draw administration access is required.</p>
   if(missingSchema(error))return <section><h2>Draw management</h2><p>The sports database needs the fixture migration before draws can be generated.</p></section>
   throw error
 }
}
