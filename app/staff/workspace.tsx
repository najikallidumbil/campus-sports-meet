'use client'
import {useStaffForm} from './use-staff-form'
export default function StaffLogin() {
  const {submit,notice,busy}=useStaffForm()
  const status=notice && <p id="notice" role="alert">{notice}</p>
  return <><h2>Staff login</h2>{status}<form className="login" onSubmit={e=>submit(e,'login')}>
    <label>Email<input name="email" type="email" autoComplete="username" required/></label>
    <label>Password<input name="password" type="password" autoComplete="current-password" required/></label>
    <button disabled={busy}>Sign in</button></form></>
}
