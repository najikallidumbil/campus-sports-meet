import 'server-only'
import {cookies} from 'next/headers'
import {service,SportsError,optionalSchema} from './sports'
import type {DrawRole,DrawEvent,PublishedFixture} from './fixtures'
export async function drawSession(){
 const token=(await cookies()).get('sports_session')?.value
 if(!token)throw new SportsError(401,'Sign in first.')
 // PostgREST verifies the signed Auth token, and the RPC checks its active assignment.
 const role=await service<DrawRole|null>('/rest/v1/rpc/draw_identity',token,'POST',{})
 if(!role)throw new SportsError(403,'Draw access denied.')
 return {role,token}
}
export async function drawDesk(token:string){return service<DrawEvent[]>('/rest/v1/rpc/draw_workspace',token,'POST',{})}
export async function publishedFixtures(){
 if(!process.env.SUPABASE_URL&&!process.env.SUPABASE_PUBLISHABLE_KEY)return []
 return optionalSchema(service<PublishedFixture[]>('/rest/v1/rpc/published_fixtures'),[])
}
