import Link from 'next/link'
import {unstable_cache} from 'next/cache'
import {service,optionalSchema} from '@/lib/sports'
import {fixturePage,publishedFixtures} from '@/lib/draw-server'
import {resolveSlot} from '@/lib/fixtures'
import {Avatar} from './result-card'
import type {Standing} from '@/lib/types'
export const meetCounts=unstable_cache(()=>optionalSchema(service<{students:number;categories:Record<string,number>}>('/rest/v1/rpc/meet_public_counts'),null),['meet-counts',process.env.SUPABASE_URL??'preview'],{tags:['meet-counts'],revalidate:60})
export function Clubs({teams}:{teams:Standing[]}){return <div className="club-grid">{teams.map(t=><Link key={t.id} href={'/results?team='+t.id} style={{borderColor:t.color??undefined}}><Avatar name={t.name} src={t.logo_url}/><h3>{t.name}</h3><span>{teams.some(t=>t.scored)?'Rank '+t.overall_rank:'Championship entry'} · {t.points} pts</span></Link>)}</div>}
export async function MatchHighlight({team}:{team?:number}){const data=team?await publishedFixtures().then(list=>({fixture:list.find(f=>f.roster.some(r=>r.team_id===team))})).catch(()=>null):await fixturePage(null).catch(()=>null),f=data?.fixture
 const matches=f?.matches.filter(m=>!team||[m.a,m.b].some(s=>f.roster.some(r=>r.id===resolveSlot(s,f.outcomes)&&r.team_id===team)))??[]
 const m=matches.find(m=>!f?.outcomes[m.n])??matches[0]
 if(!f||!m)return <div className="fixture-opening">{data&&<h3>The challenge awaits.</h3>}<p>{data?'Official fixtures will appear here once published.':'Fixtures are temporarily unavailable.'}</p></div>
 const side=(slot:string|null)=>{const t=f.roster.find(r=>r.id===resolveSlot(slot,f.outcomes));const name=t?(f.kind==='team'?t.team:t.members[0]?.name??t.team):slot?(slot.startsWith('L:')?'Loser':'Winner')+' of match '+slot.split(':')[1]:'Bye';return <strong><Avatar name={name} src={f.kind==='team'?t?.logo:t?.members[0]?.photo}/>{name}</strong>}
 return <article className="match-strip"><small>{m.round} / Match {m.n}</small><h3>{f.name}</h3><span>{f.outcomes[m.n]?'Completed':!m.a||!m.b?'Bye':'Fixture published'}</span><div>{side(m.a)}<i>VS</i>{side(m.b)}</div></article>}
