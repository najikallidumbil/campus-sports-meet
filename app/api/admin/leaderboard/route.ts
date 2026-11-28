import {NextRequest} from 'next/server'
import {respond} from '@/lib/api'
import {comparison,privateBoard,selectedMode} from '@/lib/admin'
import {SportsError} from '@/lib/sports'
export const dynamic='force-dynamic'
export async function GET(req:NextRequest){
 const mode=selectedMode(req.nextUrl.searchParams.get('mode'))
 if(!req.nextUrl.searchParams.has('export'))return respond(()=>privateBoard(mode==='draft'))
 try{
 const b=await privateBoard(mode==='draft')
 const rows:(string|number)[][]=mode==='comparison'?
 [['Team','Official points','Draft points','Correction delta','Projected points','Official rank','Projected rank','Rank change'],...comparison(b).map(r=>Object.values(r))]:
 [['Team','Rank','Points','Category A','Category B','Category C','Gold','Silver','Bronze'],...b[mode].map(r=>[r.name,r.overall_rank,r.points,r.a_points,r.b_points,r.c_points,r.firsts,r.seconds,r.thirds])]
 if(mode==='projected'){
 rows[0].push('Published points','Pending draft points','Net correction')
 b.projected.forEach((r,i)=>rows[i+1].push(b.official.find(t=>t.id===r.id)!.points,b.draft.find(t=>t.id===r.id)!.points,r.correction_delta))
 }
 if(mode==='draft')rows.push([],['Event','Team','Position','Points','Winners'],...b.winners.map(w=>[w.name,b.official.find(t=>t.id===w.team_id)!.name,w.place,w.points,(w.members??[]).join(', ')]))
 const cell=(v:string|number)=>'"'+String(typeof v==='string'&&/^[\s]*[=+@-]/.test(v)?"'"+v:v).replaceAll('"','""')+'"'
 const content=[[mode==='official'?'Official published standings':'PRIVATE — UNPUBLISHED RESULTS'],...rows].map(r=>r.map(cell).join(',')).join('\r\n')
 return new Response('\uFEFF'+content,{headers:{'Content-Type':'text/csv; charset=utf-8','Cache-Control':'private, no-store','Content-Disposition':'attachment; filename="'+mode+'-standings.csv"'}})
 }catch(e){return new Response(e instanceof SportsError?e.message:'Standings unavailable.',{status:e instanceof SportsError?e.status:500,headers:{'Cache-Control':'private, no-store'}})}
}
