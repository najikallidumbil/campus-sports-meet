import {scoreboard} from '@/lib/sports'
import {publicLinks} from '@/lib/public-links'
import Podium from './podium'
import ResultCard from './result-card'
import MeetHero from './meet-hero'
import PortalLinks from './portal-links'
import {PublishedRefresh} from './auto-refresh'
export const dynamic='force-dynamic'
export default async function Home(){
 try{
 const board=await scoreboard()
 return <><MeetHero/><div className="championship"><PortalLinks base="" items={publicLinks} active=""/><PublishedRefresh/><Podium board={board}/>
 <section><div className="section-title"><h2>Latest published results</h2></div>
 {board.events.slice(0,3).map(e=><ResultCard key={e.id} event={e} teams={board.teams} results={board.results.filter(r=>r.event_id===e.id)}/>)}
 {!board.events.length&&<p className="empty-state">Official results will appear here once published.</p>}</section></div></>
 }catch{return <p role="alert">Standings are temporarily unavailable.</p>}
}
