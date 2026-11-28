import Link from 'next/link'
import {privateBoard,summary} from '@/lib/admin'
import {missingSchema} from '@/lib/sports'
export function Upgrade(){return <p role="status">This section requires the sports database migrations. Teams and students are available from the sidebar.</p>}
export default async function Overview(){
 try{
 const [s,b]=await Promise.all([summary(),privateBoard()])
 const metrics=[['Teams',s.teams.length,'teams'],['Students',s.teams.reduce((n,t)=>n+t.students,0),'students'],['Events',s.events,'events'],['Registrations',s.teams.reduce((n,t)=>n+t.registrations,0),'registrations'],['Registration',s.registrationOpen?'Open':'Closed','registration-control'],['Not entered',s.notEntered,'results?status=NOT_ENTERED'],['Draft results',s.drafts,'results?status=DRAFT'],['Published results',b.published,'results?status=PUBLISHED'],['Pending draws',s.pendingDraws,'draws'],['Published draws',s.publishedDraws,'draws']]
 return <><div className="metric-grid">{metrics.map(([label,value,href])=><Link prefetch={false} key={label} href={'/admin/'+href}><span>{label}</span><strong>{value}</strong></Link>)}</div>
 <h2>Quick actions</h2><div className="portal-tabs">{[['Enter result','results'],['Publish results','results?status=DRAFT'],['Overall standings','leaderboard'],['Open or close registration','registration-control'],['View registrations','registrations'],['Add new event','events/new'],['Manage events','events']].map(([label,url])=><Link prefetch={false} key={label} href={'/admin/'+url}>{label}</Link>)}</div>
 <div className="forms">{(['official','projected'] as const).map(m=><section className="panel" key={m}><h3><Link prefetch={false} href={'/admin/leaderboard?mode='+m}>{m==='official'?'Official standings':'Internal overall · Private'}</Link></h3>{b[m].map(t=><div className="row" key={t.id}><span>{t.overall_rank}　{t.name}</span><b>{t.points} pts</b></div>)}</section>)}</div>
 <h2>Recent activity</h2>{s.activity.length?s.activity.map((a,i)=><div className="row" key={i}>{a.action.replaceAll('_',' ')} · {a.name}<time>{new Date(a.at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} IST</time></div>):<p>No recorded activity.</p>}</>
 }catch(e){if(missingSchema(e))return <Upgrade/>;throw e}
}
