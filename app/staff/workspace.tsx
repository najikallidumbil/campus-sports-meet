'use client'
import FixtureGallery from '../fixtures/gallery'
import Photo from '../photo'
import Results from '../results'
import Competition from './competition'
import {useStaffForm} from './use-staff-form'
import type { Dashboard } from '@/lib/types'

export default function StaffWorkspace({data}:{data:Dashboard|null}) {
  const {submit,notice,busy}=useStaffForm(data?.controls)
  const status=notice && <p id="notice" role="alert">{notice}</p>
  if(!data) return <><h2>Staff login</h2>{status}<form className="login" onSubmit={e=>submit(e,'login')}>
    <label>Email<input name="email" type="email" autoComplete="username" required/></label>
    <label>Password<input name="password" type="password" autoComplete="current-password" required/></label>
    <button disabled={busy}>Sign in</button></form></>
  const {staff,teams,students}=data
  if(staff.role!=='leader')return null
  const teamName=(id:number)=>teams.find(t=>t.id===id)?.name
  return <>{status}<div className="row"><h2>{teamName(staff.team_id)} dashboard</h2>
    <form className="inline" onSubmit={e=>submit(e,'logout')}><button disabled={busy}>Sign out</button></form></div>
    <nav className="meet-nav"><a href="#roster">Students</a><a href="#fixtures">Fixtures</a><a href="#competition">Registration</a><a href="#result-desk">Results</a></nav>

    <h2 id="roster">Students</h2><div className="panel">{students.length?students.map(s=><div key={s.id} className="row">
      <strong><Photo src={s.photo_url||s.profile_photo_url||s.image_link} name=""/>{s.name}</strong>{teamName(s.team_id)}

    </div>):'No students added yet.'}</div>
    
    {<FixtureGallery fixtures={data.fixtures??[]} managerTeam={staff.team_id??undefined}/>}
    {data.schemaPending?<section id="competition"><h2>Events and registrations</h2><p>Advanced registration and publishing tools require the sports database upgrade.</p>{data.events.map(e=><details key={e.id}><summary>{e.name} · {data.entries.filter(r=>r.event_id===e.id).length} entries</summary>{data.entries.filter(r=>r.event_id===e.id).map(r=><p key={r.id}>{students.find(s=>s.id===r.student_id)?.name} {teamName(r.team_id)}</p>)}</details>)}{!data.events.length&&<p>No events added yet.</p>}</section>:<>
    <section id="result-desk">{data.official&&<Results board={data.official} managerTeam={staff.team_id??undefined}/>}</section>

    <section id="competition"><Competition data={data} submit={submit} busy={busy}/></section></>}</>
}


