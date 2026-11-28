import {Avatar} from './result-card'
import type {CSSProperties} from 'react'
import type {OfficialBoard} from '@/lib/types'
export default function Podium({board,publishedCount}:{board:Pick<OfficialBoard,'events'|'teams'|'totalEvents'|'legacy'>;publishedCount?:number}){
 const {teams,events}=board
 const published=events.length>0||teams.some(t=>Number(t.scored)>0)
 const podium=[...teams]
 if(published&&teams.length===3&&teams[0].overall_rank!==teams[1].overall_rank) [podium[0],podium[1]]=[podium[1],podium[0]]
 return <section id="standings"><div className="section-title"><h2>Overall championship</h2>{!board.legacy&&<span>{publishedCount??events.length} / {board.totalEvents} events published</span>}</div>
 <div className="champ-podium">{podium.map(t=><article key={t.id} className={'team-block '+(published?'medal-'+t.overall_rank:'neutral')} style={{'--team-accent':/^#[\da-f]{6}$/i.test(t.color||'')?t.color:undefined} as CSSProperties}>
 <small>{published?'Rank '+t.overall_rank:'Awaiting results'}</small><Avatar name={t.name} src={t.logo_url}/><h3>{t.name}</h3>
 <strong className="champ-score">{t.points}<span> pts</span></strong>{!board.legacy&&<div className="medals"><span>Gold <b>{t.firsts}</b></span><span>Silver <b>{t.seconds}</b></span><span>Bronze <b>{t.thirds}</b></span></div>}
 {!board.legacy&&<div className="split-points">A · {t.a_points}　 B · {t.b_points}　 C · {t.c_points}</div>}</article>)}</div></section>
}
