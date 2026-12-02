import Link from 'next/link'
import {scoreboard, publicIndividualAwards} from '@/lib/sports'
import type {OfficialBoard} from '@/lib/types'
import {Clubs,meetCounts,MatchHighlight} from './championship-sections'
import Podium from './podium'
import PublicIndividualChampionship from './live-individual-championship'
import ResultCard from './result-card'
import AwardSection from './awards/section'
import CinematicTunnelHero, {type DisciplinePortal, type TunnelFact} from './cinematic-tunnel-hero'
import CinematicScoreboard from './cinematic-scoreboard'
import CinematicTrophyScene from './cinematic-trophy-scene'
import {PublishedRefresh} from './auto-refresh'
import {getSchedule} from '@/lib/schedule-server'
import HomepageSchedule from './homepage-schedule'

export const dynamic='force-dynamic'

export default async function Home(){
 const [board,counts,awards,scheduleData]=await Promise.all([
   scoreboard().catch(()=>null),meetCounts().catch(()=>null),publicIndividualAwards(false).catch(()=>null),
   getSchedule(false).catch(()=>null)
 ])
 const edition=[process.env.MEET_INSTITUTION,process.env.MEET_EDITION,process.env.MEET_YEAR].filter(Boolean).join(' · ')
 const facts:TunnelFact[]=board?[
   {value:board.teams.length,label:'Teams'},
   {value:counts?.students??'—',label:'Registered students'},
   {value:board.totalEvents,label:'Events'},
   {value:board.events.length,label:'Published results'}
 ]:[]
 const disciplines:DisciplinePortal[]=['A','B','C'].map(c=>({
   code:c,
   kind:c==='C'?'Group':'Individual',
   eventCount:counts?.categories?.[c]??null
 }))
 const teamsSnapshot=board?board.teams.map(t=>({id:t.id,points:t.points,rank:t.overall_rank})):[]
 const officialChampion=board&&board.totalEvents>0&&board.events.length>=board.totalEvents&&board.teams.length>0&&board.teams[0].overall_rank!==board.teams[1]?.overall_rank?board.teams[0].name:null
 return <div className="meet-home cinematic-home">
   <CinematicTunnelHero
     edition={edition}
     facts={facts}
     scheduleNode={scheduleData?.visible ? <HomepageSchedule initialData={scheduleData}/> : undefined}
     disciplines={disciplines}
     teamsNode={board ? <Clubs teams={board.teams}/> : undefined}
     matchNode={<MatchHighlight/>}
   />
   <PublishedRefresh/>
   <CinematicScoreboard
     teamsSnapshot={teamsSnapshot}
     podiumNode={board?<Podium board={board}/>:<p className="empty-state" role="alert">Standings are temporarily unavailable.</p>}
     individualNode={awards?.public_leaderboard ? (
       <PublicIndividualChampionship
         visible={awards.public_leaderboard}
         topThree={awards.top_three ?? awards.rows}
         publishedCount={awards.published_contributing ?? 0}
         updatedAt={awards.leaderboard_updated_at}
         cutoffTied={awards.cutoff_tied}
       />
     ) : undefined}
     awardsNode={<AwardSection compact/>}
     resultsNode={board ? <LatestResults board={board}/> : undefined}
   />
   <CinematicTrophyScene
     institution={process.env.MEET_INSTITUTION}
     year={process.env.MEET_YEAR}
     publishedEvents={board?.events.length??0}
     totalEvents={board?.totalEvents??0}
     officialChampion={officialChampion}
   />
 </div>
}

function LatestResults({board}:{board:OfficialBoard}){
 return <section className="results-wire"><div className="section-title"><h2>Latest official results</h2><Link href="/results">All results ↗</Link></div>
   {board.events.slice(0,3).map(e=><ResultCard key={e.id} event={e} teams={board.teams} results={board.results.filter(r=>r.event_id===e.id)}/>)}
   {!board.events.length&&<div className="opening-story"><h3>The winning moments are ahead.</h3><p>Official results will appear here once published.</p></div>}
 </section>
}
