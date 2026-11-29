import Link from 'next/link'
import {scoreboard, publicIndividualAwards} from '@/lib/sports'
import type {OfficialBoard} from '@/lib/types'
import {Clubs,meetCounts,MatchHighlight} from './championship-sections'
import Podium from './podium'
import PublicIndividualChampionship from './live-individual-championship'
import ResultCard from './result-card'
import AwardSection from './awards/section'
import MeetHero from './meet-hero'
import {PublishedRefresh} from './auto-refresh'
import {getSchedule} from '@/lib/schedule-server'
import HomepageSchedule from './homepage-schedule'

export const dynamic='force-dynamic'

export default async function Home(){
 const [board,counts,awards,scheduleData]=await Promise.all([
   scoreboard().catch(()=>null),meetCounts().catch(()=>null),publicIndividualAwards(false).catch(()=>null),
   getSchedule(false).catch(()=>null)
 ])
 return <div className="meet-home">
   <MeetHero/>
   <PublishedRefresh/>
   {board&&<div className="programme-facts">{[
     [board.teams.length,'Teams'],[counts?.students??'—','Registered students'],
     [board.totalEvents,'Events'],[board.events.length,'Published results']
   ].map(([value,label])=><div key={label}><strong>{value}</strong><span>{label}</span></div>)}</div>}
   {scheduleData?.visible && <HomepageSchedule initialData={scheduleData}/>}
   <div className="championship home-coverage">
     {board?<Podium board={board}/>:<p className="empty-state" role="alert">Standings are temporarily unavailable.</p>}
     {awards?.public_leaderboard && (
       <PublicIndividualChampionship
         visible={awards.public_leaderboard}
         topThree={awards.top_three ?? awards.rows}
         publishedCount={awards.published_contributing ?? 0}
         updatedAt={awards.leaderboard_updated_at}
         cutoffTied={awards.cutoff_tied}
       />
     )}
     <AwardSection compact/>
     <div className="programme-news">
       {board&&<LatestResults board={board}/>}
       <section className="match-centre">
         <div className="section-title"><h2>Match centre</h2></div>
         <MatchHighlight/>
         <Link href="/fixtures">View all fixtures ↗</Link>
       </section>
     </div>
     {board&&<section><h2>Meet the teams</h2><Clubs teams={board.teams}/></section>}
     <section><h2>Sports disciplines</h2><div className="category-links">
       {['A','B','C'].map(c=><Link key={c} href={'/results/'+c}><b className="discipline-letter" aria-hidden="true">{c}</b>Category {c}
         <span>{c==='C'?'Group':'Individual'}{counts?.categories?.[c]!=null?' · '+counts.categories[c]+' events':''}</span>
       </Link>)}
     </div></section>
   </div>
 </div>
}

function LatestResults({board}:{board:OfficialBoard}){
 return <section className="results-wire"><div className="section-title"><h2>Latest official results</h2><Link href="/results">All results ↗</Link></div>
   {board.events.slice(0,3).map(e=><ResultCard key={e.id} event={e} teams={board.teams} results={board.results.filter(r=>r.event_id===e.id)}/>)}
   {!board.events.length&&<div className="opening-story"><h3>The winning moments are ahead.</h3><p>Official results will appear here once published.</p></div>}
 </section>
}
