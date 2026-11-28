import Link from 'next/link'
import {Avatar} from './result-card'
import PortalLinks from './portal-links'
import {publicLinks} from '@/lib/public-links'
import Results from './results'
import {scoreboard} from '@/lib/sports'
export default async function Championship({view,team='',category=''}:{view:'results'|'teams'|'standings';category?:string;team?:string}){
 try{
 const board=await scoreboard()
 const events=view==='results'?board.events.filter(e=>!category||e.category===category):board.events
 const ids=new Set(events.map(e=>e.id))
 const results=view==='results'?board.results.filter(r=>ids.has(r.event_id)):[]
 if(view==='teams')return <section className="championship"><PortalLinks base="" items={publicLinks} active="teams"/><h1 className="page-title">Meet teams</h1><div className="cards">{board.teams.map(t=><article key={t.id} className="team-block" style={{borderTopColor:t.color}}><Avatar src={t.logo_url} name={t.name}/><h3>{t.name}</h3><p>{t.points} published points</p><Link href={'/results?team='+t.id}>View team results</Link></article>)}</div></section>
 return <Results key={view+category} view={view} initialTeam={team} initialCategory={category} publishedCount={board.events.length} board={{...board,events,results,students:view==='standings'?board.students:[]}}/>
 }catch{return <p role="alert">Standings are temporarily unavailable.</p>}
}

