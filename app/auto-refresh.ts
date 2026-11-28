'use client'
import {useRouter} from 'next/navigation'
import {useEffect} from 'react'
export function useRefresh(interval:number){
 const router=useRouter()
 useEffect(()=>{
 let last=Date.now()
 const refresh=()=>{if(!document.hidden&&Date.now()-last>=interval){last=Date.now();router.refresh()}}
 const timer=setInterval(refresh,interval)
 document.addEventListener('visibilitychange',refresh)
 return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',refresh)}
 },[interval,router])
}

export function PublishedRefresh(){useRefresh(30000);return null}
