import type {session} from './sports'
import {optionalSchema} from './sports'
import type {Participation} from './participation'
export async function loadParticipation(db:Awaited<ReturnType<typeof session>>['db'],ids?:string[]){
 const result=await optionalSchema(db<Participation>('rpc/participation_snapshot','POST',{ids:ids??null}),null)
 return result?.limits&&Array.isArray(result.events)?result:undefined
}
