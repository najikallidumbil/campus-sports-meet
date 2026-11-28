import type { NextRequest } from 'next/server'
import defaults from '../../../scripts/draw-identity.json'
import { cookies } from 'next/headers'
import { input, respond } from '@/lib/api'
import { service, SportsError, optionalSchema } from '@/lib/sports'

export function POST(req: NextRequest) {
  return respond(async()=>{
    const {email,password} = await input(req)
    if (!email || !password) throw new SportsError(400,'Enter your email and password.')
    const username=email.trim().toLowerCase()
    const alias=(process.env.DRAW_LOGIN_USERNAME||defaults.username).toLowerCase()
    const identity=username===alias?(process.env.DRAW_AUTH_EMAIL||defaults.email):username
    const auth=await service<{access_token:string;expires_in:number;user:{id:string}}>('/auth/v1/token?grant_type=password',undefined,'POST',{email:identity,password})
    const staff=await service<{id:string;role:string}[]>('/rest/v1/staff?select=id,role&id=eq.'+encodeURIComponent(auth.user.id),auth.access_token)
    const drawRole=staff.length?null:await optionalSchema(service<string|null>('/rest/v1/rpc/draw_identity',auth.access_token,'POST',{}),null)
    if (username===alias&&!['DRAW_ADMIN','ROTATE','RELOGIN'].includes(drawRole??'')) throw new SportsError(403,'This account has no Draw Admin assignment.')
    if (!staff.length&&!drawRole) throw new SportsError(403,'No staff assignment.')
    ;(await cookies()).set('sports_session',auth.access_token,{httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'strict',path:'/',maxAge:auth.expires_in})
    return {destination:drawRole?'/draw':staff[0]?.role==='admin'?'/admin':'/staff'}
  })
}
