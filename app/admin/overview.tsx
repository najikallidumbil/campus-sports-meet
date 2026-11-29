import Link from 'next/link'
import {privateBoard,summary} from '@/lib/admin'
import {missingSchema} from '@/lib/sports'
import {getSchedule} from '@/lib/schedule-server'
import {getISTDateString} from '@/lib/schedule'

export function Upgrade(){return <p role="status">This section requires the sports database migrations. Teams and students are available from the sidebar.</p>}

export default async function Overview(){
 try{
 const [s,b,sch]=await Promise.all([summary(),privateBoard(),getSchedule(true).catch(()=>null)])
 const todayIST = getISTDateString()
 const schEntries = sch?.entries ?? []
 const todayCount = schEntries.filter(e=>e.scheduled_date===todayIST).length
 const liveCount = schEntries.filter(e=>e.computed_status==='live_now'&&e.entry_type!=='deadline').length
 const upcomingCount = schEntries.filter(e=>e.computed_status==='upcoming'&&e.entry_type!=='deadline').length
 const deadlineCount = schEntries.filter(e=>e.entry_type==='deadline'&&e.computed_status!=='deadline_reached').length
 const completedCount = schEntries.filter(e=>['completed','result_published'].includes(e.computed_status as string)).length
 const missingTimingCount = schEntries.filter(e=>!e.start_time&&e.entry_type!=='deadline').length

 const metrics=[
   ['Teams',s.teams.length,'teams'],
   ['Students',s.teams.reduce((n,t)=>n+t.students,0),'students'],
   ['Events',s.events,'events'],
   ['Registrations',s.teams.reduce((n,t)=>n+t.registrations,0),'registrations'],
   ['Registration',s.registrationOpen?'Open':'Closed','registration-control'],
   ['Not entered',s.notEntered,'results?status=NOT_ENTERED'],
   ['Draft results',s.drafts,'results?status=DRAFT'],
   ['Published results',b.published,'results?status=PUBLISHED'],
   ['Pending draws',s.pendingDraws,'draws'],
   ['Published draws',s.publishedDraws,'draws']
 ]

 return <>
 <div className="metric-grid">{metrics.map(([label,value,href])=><Link prefetch={false} key={label} href={'/admin/'+href}><span>{label}</span><strong>{value}</strong></Link>)}</div>

 <h2>Schedule Overview</h2>
 <div className="metric-grid schedule-overview-grid">
   <Link prefetch={false} href="/admin/schedule">
     <span>Today's programmes</span>
     <strong>{todayCount}</strong>
   </Link>
   <Link prefetch={false} href="/admin/schedule">
     <span className="live-metric-title">Live programmes</span>
     <strong className="live-metric-num">{liveCount}</strong>
   </Link>
   <Link prefetch={false} href="/admin/schedule">
     <span>Upcoming</span>
     <strong>{upcomingCount}</strong>
   </Link>
   <Link prefetch={false} href="/admin/schedule">
     <span>Pending deadlines</span>
     <strong>{deadlineCount}</strong>
   </Link>
   <Link prefetch={false} href="/admin/schedule">
     <span>Completed</span>
     <strong>{completedCount}</strong>
   </Link>
   <Link prefetch={false} href="/admin/schedule">
     <span>Timing TBA</span>
     <strong>{missingTimingCount}</strong>
   </Link>
 </div>
 <div className="portal-tabs">
   <Link prefetch={false} href="/admin/schedule">Manage Schedule</Link>
   <Link prefetch={false} href="/admin/schedule">+ Add Programme</Link>
   <Link prefetch={false} href="/schedule" target="_blank">View Public Schedule ↗</Link>
 </div>

 <h2>Quick actions</h2>
 <div className="portal-tabs">{[
   ['Enter result','results'],
   ['Publish results','results?status=DRAFT'],
   ['Overall standings','leaderboard'],
   ['Open or close registration','registration-control'],
   ['View registrations','registrations'],
   ['Add new event','events/new'],
   ['Manage events','events'],
   ['Schedule Management','schedule']
 ].map(([label,url])=><Link prefetch={false} key={label} href={'/admin/'+url}>{label}</Link>)}</div>

 <div className="forms">{(['official','projected'] as const).map(m=><section className="panel" key={m}><h3><Link prefetch={false} href={'/admin/leaderboard?mode='+m}>{m==='official'?'Official standings':'Internal overall · Private'}</Link></h3>{b[m].map(t=><div className="row" key={t.id}><span>{t.overall_rank}　{t.name}</span><b>{t.points} pts</b></div>)}</section>)}</div>

 <h2>Recent activity</h2>
 {s.activity.length?s.activity.map((a,i)=><div className="row" key={i}>{a.action.replaceAll('_',' ')} · {a.name}<time>{new Date(a.at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} IST</time></div>):<p>No recorded activity.</p>}
 </>
 }catch(e){if(missingSchema(e))return <Upgrade/>;throw e}
}
