import 'server-only'
import {unstable_cache} from 'next/cache'
import {cookies} from 'next/headers'
import {service,SportsError,optionalSchema,missingSchema} from './sports'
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
export const publishedFixtures=unstable_cache(async function(){
 if(!process.env.SUPABASE_URL&&!process.env.SUPABASE_PUBLISHABLE_KEY)return []
 return optionalSchema(service<PublishedFixture[]>('/rest/v1/rpc/published_fixtures'),[])
},['published-fixtures',process.env.SUPABASE_URL??'preview'],{tags:['published-fixtures'],revalidate:30})

type FixturePage={events:{id:string;name:string}[];fixture:PublishedFixture|null}
export const fixturePage=unstable_cache(async(selected:string|null):Promise<FixturePage>=>{
 if(!process.env.SUPABASE_URL&&!process.env.SUPABASE_PUBLISHABLE_KEY)return {events:[],fixture:null}
 try{return await service<FixturePage>('/rest/v1/rpc/fixture_page',undefined,'POST',{selected_event:selected})}
 catch(e){if(!missingSchema(e))throw e;const list=await publishedFixtures()
 return {events:list.map(f=>({id:f.event_id,name:f.name})),fixture:list.find(f=>f.event_id===selected)??list[0]??null}}
},['official-fixture-page',process.env.SUPABASE_URL??'preview'],{tags:['published-fixtures'],revalidate:30})
