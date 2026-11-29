'use client'
import {useState,useRef,useEffect,type FormEvent} from 'react'
import {useRouter} from 'next/navigation'
import type {RegistrationControl} from '@/lib/types'
export function useStaffForm(controls?:RegistrationControl[]) {
  const router=useRouter()
  const [notice,setNotice]=useState('')
  const [busy,setBusy]=useState(false)
  const pending=useRef(false)
  const [clockRevision,tick]=useState(0)
  useEffect(()=>{
    if(!controls?.length)return
    const now=Date.now()
    const boundaries=controls.flatMap(c=>[c.opens_at,c.closes_at]).map(v=>v?Date.parse(v):0).filter(t=>t>now)
    const timer=setTimeout(()=>{tick(v=>v+1);if(!document.hidden)router.refresh()},Math.min(15000,...boundaries.map(t=>t-now+10)))
    return ()=>clearTimeout(timer)
  },[controls,clockRevision,router])
  async function submit(e:FormEvent<HTMLFormElement>,action:string) {
    e.preventDefault()
    if(pending.current) return
    if(action==='withdraw' && !window.confirm('Withdraw this registration?')) return
    const form=e.currentTarget
    const fields=new FormData(form)
    if(action==='delete_student' && !window.confirm('Remove '+form.dataset.studentName+' from the team roster?')) return
    if(fields.get('override_confirmed')==='true'&&!confirm('Override closed registration and record this change in registration history?')) return
    if(action==="participation_rules"&&!confirm("Apply these official participation rules to future registrations?"))return
    const body={...Object.fromEntries(fields),exempt:fields.getAll("exempt").join(","),members:fields.getAll('member').join(','),action}
    const path=['login','logout'].includes(action)?action:'manage'
    pending.current=true
    setBusy(true)
    setNotice('')
    try {
      const r=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
      if(!r.ok) {
        if(r.status===401) router.refresh()
        throw new Error((await r.json()).error)
      }
      if(action==='event'&&!fields.has('event_id')){
        setNotice('Event created.')
        router.replace('/admin/events')
        router.refresh()
        return
      }
      if(action==='student'||action==='rename') form.reset()
      if(!['login','logout'].includes(action)) setNotice('Changes saved.')
      if(action==='login'){const {destination}=await r.json();if(destination!=='/staff'){router.replace(destination);return}}
      if(action==='logout'){window.location.replace('/');return}
      if(action==='delete_student'){window.location.replace('/admin/students');return}
      router.refresh()
    } catch(error) { setNotice(error instanceof Error?error.message:'Request failed.') }
    finally { pending.current=false;setBusy(false) }
  }

  return {submit,notice,busy}
}

