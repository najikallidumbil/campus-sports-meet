import Link from 'next/link'
import type {Standing} from '@/lib/types'
import Photo from '../photo'

export interface Summary {entered_events?:number;name:string;students:number;registrations:number;events:number;points:number;registration_open:boolean}
export function TeamHome({summary,identity}:{summary:Summary|null;identity?:Standing}){
 const closed=summary?.registration_open===false
 return <><section className="team-banner" style={{borderLeft:identity?.color?"6px solid "+identity.color:undefined}}>
 <span>Team Manager</span><h1>{identity?.logo_url&&<Photo name="" src={identity.logo_url}/>} {identity?.name??summary?.name??'Team dashboard'}</h1>
 {summary&&<p><i className={closed?'closed':''}/>Global registration {closed?'closed':'open'}</p>}
 {identity&&identity.scored>0&&<p>Official rank {identity.overall_rank}</p>}{summary?.entered_events!=null&&<p>{summary.entered_events} of {summary.events} events entered</p>}
 <Link className="team-action" href={closed?'/staff/registrations':'/staff/register'}>{closed?'Review registrations':'Register participants'} <b aria-hidden="true">→</b></Link>
 </section>
 {summary&&<div className="team-metrics">{[
 ['Students',summary.students,'students'],['Registered entries',summary.registrations,'registrations'],['Meet events',summary.events,'register'],['Official points',summary.points,'leaderboard']
 ].map(([label,value,path])=><Link key={label} prefetch={false} href={'/staff/'+path}><strong>{value}</strong><span>{label}</span></Link>)}</div>}
 <h2>Team activities</h2><div className="team-tasks">{[
 ['registrations','Events and registrations','Review your saved entries and lineups.'],['students','Team roster','Find students and view their profile photos.'],['fixtures','Fixtures & draws','Check opponents, rounds and byes.'],['results','Published results','See your team’s winners and points.']
 ].map(([path,title,hint])=><Link prefetch={false} key={path} href={'/staff/'+path}><strong>{title}</strong><span>{hint}</span><b aria-hidden="true">↗</b></Link>)}</div></>
}
export function ManagerNav({items,section}:{items:string[][];section:string}){
 const links=<nav aria-label="Team Manager navigation">{items.map(([path,title])=><Link key={path} prefetch={false} href={'/staff'+(path?'/'+path:'')} aria-current={section===path?'page':undefined}>{title}</Link>)}</nav>
 return <aside className="manager-side"><div className="desktop-menu"><strong>Team Manager</strong>{links}</div><details className="mobile-menu" key={section}><summary>Team menu · {items.find(([path])=>path===section)?.[1]}</summary>{links}</details></aside>
}
