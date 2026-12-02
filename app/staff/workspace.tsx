'use client'
import {useState} from 'react'
import {FullLogo} from '../wafy-brand'
import TrackArt from '../track-art'
import {useStaffForm} from './use-staff-form'
export default function StaffLogin() {
  const {submit,notice,busy}=useStaffForm()
  const [show,setShow]=useState(false)
  const status=notice && <p id="notice" role="alert">{notice}</p>
  return <section className="staff-entry"><div className="login-brand"><TrackArt/><div className="login-logo-card"><FullLogo className="login-full-logo" priority/></div><h1>Campus <br/>Sports Meet</h1></div><div><h2>Staff login</h2>{status}<form className="login" onSubmit={e=>submit(e,'login')}>
    <label>Username or email<input name="email" type="text" autoCapitalize="none" spellCheck={false} autoComplete="username" required/></label>
    <label>Password<input name="password" type={show?"text":"password"} autoComplete="current-password" required/></label>
    <button className="password-toggle" type="button" aria-pressed={show} onClick={()=>setShow(!show)}>{show?"Hide password":"Show password"}</button>
    <button disabled={busy}>Sign in</button></form></div></section>
}
