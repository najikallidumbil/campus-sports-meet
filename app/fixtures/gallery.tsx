'use client'
import {useEffect,useState} from 'react'
import {useRouter} from 'next/navigation'
import BracketSheet from './bracket'
import type {PublishedFixture} from '@/lib/fixtures'
export default function FixtureGallery({fixtures,managerTeam}:{fixtures:PublishedFixture[];managerTeam?:number}){
 const [id,select]=useState('')
 const router=useRouter()
 useEffect(()=>{const timer=setInterval(()=>{if(!document.hidden)router.refresh()},30000);return ()=>clearInterval(timer)},[router])
 return <section id="fixtures"><h2>Fixtures &amp; draws</h2>
 {fixtures.length?<><label>Event<select value={id} onChange={e=>select(e.target.value)}><option value="">All published fixtures</option>{fixtures.map(f=><option key={f.id} value={f.event_id}>{f.name}</option>)}</select></label>
 {fixtures.filter(f=>!id||id===f.event_id).map(f=><section key={f.id}>{f.outdated&&<p>Registration changed · fixtures under review</p>}<BracketSheet name={f.name} bracket={f} group={f.kind==='team'} managerTeam={managerTeam}/></section>)}</>:<p className="empty-state">Official fixtures will appear here once published.</p>}</section>
}
