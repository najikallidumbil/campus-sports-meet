import 'server-only'
import {cache} from 'react'
import {session,SportsError} from './sports'
import type {Standing,Category,IndividualAwardsData} from './types'
export const requireAdmin=cache(async()=>{
 const context=await session()
 if(context.staff.role!=='admin')throw new SportsError(403,'Super Admin access required.')
 return context
})
export type BoardMode='projected'|'official'|'draft'|'comparison'
export const modes:BoardMode[]=['projected','official','draft','comparison']
export interface PrivateBoard{
 official:Standing[]
 draft:(Standing&{correction_delta:number})[]
 projected:(Standing&{correction_delta:number})[]
 published:number;pending:number
 winners:{name:string;category:Category;place:number;points:number;team_id:number;members:string[]|null;pending_edit:boolean}[]
}
export interface Summary{
 teams:{id:number;manager:string|null;students:number;registrations:number}[]
 events:number;notEntered:number;drafts:number;registrationOpen:boolean;pendingDraws:number;publishedDraws:number
 activity:{at:string;action:string;name:string|null}[]
}
export async function privateBoard(winners=false){
 const {db}=await requireAdmin()
 return db<PrivateBoard>('rpc/admin_standings','POST',{include_winners:winners})
}
export async function summary(){
 const {db}=await requireAdmin()
 return db<Summary>('rpc/admin_portal_summary','POST',{})
}
export function selectedMode(value?:string|null):BoardMode{return modes.find(m=>m===value)??'projected'}
export function comparison(b:PrivateBoard){return b.projected.map(p=>{
 const official=b.official.find(t=>t.id===p.id)!,draft=b.draft.find(t=>t.id===p.id)!
 return {team:p.name,official:official.points,draft:draft.points,correction:p.correction_delta,projected:p.points,official_rank:official.overall_rank,projected_rank:p.overall_rank,rank_change:official.overall_rank-p.overall_rank}
})}
export async function individualBoard(internal = false){
 const {db}=await requireAdmin()
 return db<IndividualAwardsData>('rpc/individual_awards','POST',{internal,management:true})
}
