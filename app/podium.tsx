import {Avatar} from './result-card'
import type {CSSProperties} from 'react'
import type {OfficialBoard} from '@/lib/types'

export default function Podium({board,publishedCount}:{board:Pick<OfficialBoard,'events'|'teams'|'totalEvents'|'legacy'>;publishedCount?:number}){
 const count=publishedCount??board.events.length
 const live=count>0||board.teams.some(t=>t.scored>0)
 const teams=[...board.teams]
 if(live&&teams.length===3&&teams[0].overall_rank!==teams[1].overall_rank) [teams[0],teams[1]]=[teams[1],teams[0]]
 return <section id="standings" className="broadcast">
   <div className="broadcast-heading"><div><small>Official standings</small><h2>Overall championship</h2></div>
   {!board.legacy&&<div className="progress-box"><span>{count} / {board.totalEvents} events published</span>
   <progress value={count} max={Math.max(board.totalEvents,1)} aria-label="Competition progress"/></div>}</div>
   {!live&&<p className="opening-note">The championship opens level. Positions follow the first official result.</p>}
   <div className="score-lineup">{teams.map(t=><article key={t.id} className={'score-lane team-block '+(live?'medal-'+t.overall_rank:'neutral')} style={{'--team-accent':t.color??'var(--teal)','--mobile-rank':live?t.overall_rank:0} as CSSProperties}>
    <div className="lane-identity"><Avatar name={t.name} src={t.logo_url}/><h3>{t.name}</h3>{live&&<b className="position">Rank {t.overall_rank}</b>}</div>
    <div className="lane-points">{t.points}<span>PTS</span></div>
    {!board.legacy&&<div className="lane-detail"><div className="medal-strip">{[t.firsts,t.seconds,t.thirds].map((value,i)=>{
      const label=['Gold','Silver','Bronze'][i];return <span key={label} title={label} aria-label={label+' medals: '+value}><i aria-hidden="true" className={'disc disc-'+i}/>{value}</span>
    })}</div><div className="lane-categories">{[t.a_points,t.b_points,t.c_points].map((v,i)=><span key={i} title={'Category '+'ABC'[i]+' points'}>{'ABC'[i]} <b>{v}</b></span>)}</div></div>}
   </article>)}</div>
 </section>
}
