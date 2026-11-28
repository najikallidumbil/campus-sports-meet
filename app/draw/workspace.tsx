'use client'
import {useState,type FormEvent} from 'react'
import {useRouter} from 'next/navigation'
import type {DrawEvent,DrawRole} from '@/lib/fixtures'
import BracketSheet from '../fixtures/bracket'
import {Avatar} from '../result-card'

export default function DrawWorkspace({role,events}:{role:DrawRole;events:DrawEvent[]}){
 const router=useRouter()
 const [notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[selected,select]=useState(''),[filter,setFilter]=useState('all')
 const admin=role==='admin'
 const enabled=events.filter(e=>e.enabled)
 const list=events.filter(e=>filter==='draft'?e.working:filter==='published'?e.official:filter==='enabled'?e.enabled:true)
 const event=list.find(e=>e.id===selected)??list[0]
 async function run(action:string,fields:Record<string,string>={}){
   if(busy)return
   setBusy(true);setNotice('')
   try{
     const r=await fetch(action==='logout'?'/api/logout':'/api/draw',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({event_id:event?.id,...fields,action})})
     if(!r.ok)throw Error((await r.json()).error)
     if(action==='rotate'||action==='logout'){router.replace('/staff');router.refresh();return}
     setNotice('Changes saved.');router.refresh()
   }catch(err){setNotice(err instanceof Error?err.message:'Draw service unavailable.')}finally{setBusy(false)}
 }
 function form(e:FormEvent<HTMLFormElement>,action:string){e.preventDefault();void run(action,Object.fromEntries(new FormData(e.currentTarget)) as Record<string,string>)}
 const signout=<button onClick={()=>run('logout')}>Sign out</button>
 if(role==='ROTATE'||role==='RELOGIN')return <section><h2>Draw account activation</h2>{role==='ROTATE'?<form onSubmit={e=>form(e,'rotate')}><label>Choose a new password<input name="password" type="password" autoComplete="new-password" minLength={12} required/></label><button disabled={busy}>Change password and sign in again</button></form>:<p>Sign out and sign in with your new password.</p>}{signout}<p role="status">{notice}</p></section>
 return <fieldset disabled={busy} className="competition draw-workspace"><div className="section-title"><h2>Draw &amp; Fixture Management</h2>{signout}</div>
 <div className="draw-summary">{[['Draw-enabled',enabled.length],['Pending',enabled.filter(e=>!e.official&&!e.working).length],['Draft draws',events.filter(e=>e.working).length],['Published',events.filter(e=>e.official).length],['Generated matches',events.reduce((n,e)=>n+((e.working??e.official)?.matches.filter(m=>m.b).length??0),0)]].map(([title,count])=><div className="category-split" key={title}><small>{title}</small><h3>{Number(count)||0}</h3></div>)}</div>
 <p role="status">{notice}</p><label>Show events<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All available events</option><option value="enabled">Draw-enabled events</option><option value="draft">Draft draws</option><option value="published">Published fixtures</option></select></label>
 <div className="forms">{list.map(e=><article className="panel" key={e.id}><small>Category {e.category} · {e.format==='league'?'League':'Knockout'}</small><h3>{e.name}</h3><p>{e.entries.length} entries · Registration {e.closed?'closed':'open'}</p>
 <p>{e.official?'PUBLISHED':e.working?'DRAFT':'NOT_GENERATED'}{!e.enabled?' · Disabled':''}</p><button onClick={()=>{select(e.id);requestAnimationFrame(()=>document.getElementById('fixture-editor')?.scrollIntoView())}}>{e.official?'View fixtures':e.working?'Preview fixtures':e.enabled?'Generate draw':'Configure'}</button></article>)}</div>
 {event&&<section id="fixture-editor" key={event.id}><h2>{event.name}</h2>
 {admin&&<form key={event.id+event.format+event.enabled+event.third_place} onSubmit={e=>form(e,'configure')}><h3>Draw settings</h3><label>Opponent draw<select name="enabled" defaultValue={String(event.enabled)}><option value="true">Enabled</option><option value="false">Disabled</option></select></label>
 <label>Format<select name="format" defaultValue={event.format}><option value="knockout">Single elimination</option><option value="league">Round robin</option></select></label><label>Third-place match in knockout<select name="third_place" defaultValue={String(event.third_place)}><option value="false">Off</option><option value="true">On</option></select></label><button>Save settings</button></form>}
 {event.enabled&&<details open><summary>Registered entries ({event.entries.length})</summary>{event.entries.map(r=><div className="row" key={r.id}><strong>{r.team}</strong><div>{r.members.map((s,i)=><span className="group-member" key={i}><Avatar name={s.name} src={s.photo}/>{s.name}</span>)}</div></div>)}</details>}
 {((event.working&&event.working.generation!==event.generation)||(event.official&&event.official.generation!==event.generation))&&<p role="alert">This draw is outdated. Review the current entries and generate a revision.</p>}
 <div className="actions">{admin&&event.official&&!event.revision_open&&<button onClick={()=>{if(confirm('Authorize a revision? Current fixtures stay published.'))run('revision',{version:event.official!.id})}}>Authorize revision</button>}
 <button disabled={!event.closed||!event.enabled||event.entries.length<2||Boolean(event.official&&!event.revision_open)} onClick={()=>run('generate',{version:event.working?.id??''})}>{event.working?'Regenerate preview':'Generate random draw'}</button></div>
 {event.working&&<><BracketSheet bracket={event.working} group={event.kind==='team'} name={event.name}/><div className="actions"><button disabled={event.working.state==='draft'||event.generation!==event.working.generation} onClick={()=>run('save',{version:event.working!.id})}>Save draft</button>
 <button disabled={!event.closed||event.generation!==event.working.generation||Boolean(event.official&&!admin)} onClick={()=>{if(confirm('Publish these fixtures for all teams and visitors?'))run('publish',{version:event.working!.id})}}>{event.official?'Approve and publish revision':'Publish fixtures'}</button></div></>}
 {event.official&&<BracketSheet bracket={event.official} name={event.name} group={event.kind==='team'} advance={admin?(match,winner)=>run('advance',{version:event.official!.id,match:String(match.n),winner}):undefined}/>}</section>}
 </fieldset>
}
