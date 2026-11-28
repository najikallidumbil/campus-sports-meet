'use client'
import {useRouter} from 'next/navigation'
import {useRefresh} from '../auto-refresh'
import BracketSheet from './bracket'
import type {PublishedFixture} from '@/lib/fixtures'
export default function Gallery({events,fixture,managerTeam}:{events:{id:string;name:string}[];fixture:PublishedFixture|null;managerTeam?:number}){
 const router=useRouter()
 useRefresh(30000)
 return <section id="fixtures"><h2>Fixtures &amp; draws</h2>
 {fixture?<><label>Event<select value={fixture.event_id} onChange={e=>router.push('?fixture='+e.target.value)}>{events.map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</select></label>
 {fixture.outdated&&<p>Registration changed · fixtures under review</p>}<BracketSheet name={fixture.name} bracket={fixture} group={fixture.kind==='team'} managerTeam={managerTeam}/></>:<p className="empty-state">Official fixtures will appear here once published.</p>}</section>
}
