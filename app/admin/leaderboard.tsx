import Link from 'next/link'
import {comparison,type PrivateBoard,type BoardMode} from '@/lib/admin'
import Photo from '../photo'
const headings={projected:'Internal Overall — Includes Unpublished Results',official:'Official Overall — Published Results Only',draft:'Draft Results — Private',comparison:'Championship comparison'}
export default function Leaderboard({board:b,mode}:{board:PrivateBoard;mode:BoardMode}){
 const link='/admin/leaderboard?mode='
 const teams=b[mode==='comparison'?'projected':mode]
 return <><nav className="portal-tabs">{(['projected','official','draft','comparison'] as const).map((m,i)=><Link prefetch={false} aria-current={mode===m?'page':undefined} href={link+m} key={m}>{['All Results','Published Only','Draft Only','Comparison'][i]}</Link>)}</nav>
 <div className="section-title"><h2>{headings[mode]}</h2><a href={'/api/admin/leaderboard?export=csv&mode='+mode}>Export CSV</a></div>
 <p>{b.published} published events · {b.pending} pending publication</p>
 {mode!=='comparison'&&<div className="admin-podium">{teams.map(t=><article key={t.id} className={'team-block medal-'+(t.scored||t.points?t.overall_rank:'neutral')} style={{borderTopColor:t.color||undefined}}>
 <small>Rank {t.overall_rank}</small><h3><Photo name="" src={t.logo_url}/>{t.name}</h3><strong className="champ-score">{t.points} <span>pts</span></strong>
 <p>Gold {t.firsts} · Silver {t.seconds} · Bronze {t.thirds}</p><div className="split-points">A {t.a_points}　 B {t.b_points}　 C {t.c_points}</div>
 {mode==='projected'&&<p>Published {b.official.find(r=>r.id===t.id)?.points} · Draft {b.draft.find(r=>r.id===t.id)?.points}</p>}</article>)}</div>}
 {mode==='comparison'&&<div className="scroll-table"><table><thead><tr>{['Team','Published','Draft','Correction Δ','Projected','Official rank','Projected rank','Rank change'].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>
 {comparison(b).map((r,i)=><tr key={r.team}><th><Photo src={teams[i].logo_url} name=""/>{r.team}</th>{Object.values(r).slice(1).map((v,j)=><td key={j}>{(j===2||j===6)&&Number(v)>0?'+':''}{v}</td>)}</tr>)}</tbody></table></div>}
 {mode==='draft'&&<section><h3>Pending event results</h3>{b.winners.length?b.winners.map(w=><div className="row" key={w.name+w.place}><strong>{w.name} · Place {w.place}</strong><span>{b.official.find(t=>t.id===w.team_id)?.name} · {(w.members??[]).join(', ')}</span><span>{w.points} pts {w.pending_edit?'· Correction':''}</span></div>):<p>No pending winners.</p>}</section>}
 {mode==='comparison'&&<section><h3>Published and projected points</h3>{comparison(b).map(r=><div className="point-bars" key={r.team}><strong>{r.team}</strong>{[r.official,r.projected].map((n,i)=><label key={i}>{i?'Projected':'Official'} · {n}<progress max={Math.max(1,...b.projected.map(t=>t.points),...b.official.map(t=>t.points))} value={n}/></label>)}</div>)}</section>}</>
}
