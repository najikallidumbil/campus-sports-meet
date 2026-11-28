import type {NextRequest} from 'next/server'
import {revalidateTag} from 'next/cache'
import {input,respond} from '@/lib/api'
import {drawSession} from '@/lib/draw-server'
import {service,SportsError} from '@/lib/sports'
import {cookies} from 'next/headers'
export function POST(req:NextRequest){return respond(async()=>{
 const {role,token}=await drawSession()
 const {action,event_id,password,...payload}=await input(req)
 if(action==='rotate'){
   if(role!=='ROTATE')throw new SportsError(403,'Password change unavailable.')
   if(!password||password.length<12||password===process.env.DRAW_LOGIN_USERNAME)throw new SportsError(400,'Choose a new password of at least 12 characters.')
   await service('/auth/v1/user',token,'PUT',{password})
   const jar=await cookies();jar.delete('sports_session')
   return {}
 }
 if(role!=='admin'&&role!=='DRAW_ADMIN')throw new SportsError(403,'Change the initial password and sign in again.')
 if(['configure','advance','revision'].includes(action)&&role!=='admin')throw new SportsError(403,'Super Admin approval required.')
 const result=await service('/rest/v1/rpc/draw_command',token,'POST',{action,eid:event_id,payload})
 if(['publish','advance','configure'].includes(action))revalidateTag('published-fixtures',{expire:0})
 return result
})}
