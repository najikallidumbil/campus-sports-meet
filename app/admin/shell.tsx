'use client'
import {useEffect,useRef,useState} from 'react'
import Link from 'next/link'
import {usePathname} from 'next/navigation'
import {groups} from './navigation'
export default function Shell({children}:{children:React.ReactNode}){
 const path=usePathname(),section=path.split('/')[2]??'',title=groups.flatMap(g=>g.links).find(x=>x[0]===section)?.[1]??'Dashboard'
 const [collapsed,toggle]=useState(false),[open,drawer]=useState(false)
 const trigger=useRef<HTMLButtonElement>(null),side=useRef<HTMLElement>(null)
 useEffect(()=>{
   const restored=(event:PageTransitionEvent)=>{if(event.persisted)window.location.reload()}
   window.addEventListener('pageshow',restored)
   return ()=>window.removeEventListener('pageshow',restored)
 },[])
 useEffect(()=>{if(!open)return; const first=side.current?.querySelector('button');first?.focus()
 const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){drawer(false);trigger.current?.focus()}if(e.key==='Tab'){
 const items=side.current?.querySelectorAll<HTMLElement>('button,a');if(!items?.length)return
 if(e.shiftKey&&document.activeElement===items[0]){e.preventDefault();items[items.length-1].focus()}
 if(!e.shiftKey&&document.activeElement===items[items.length-1]){e.preventDefault();items[0].focus()}
 }};document.addEventListener('keydown',key);return()=>document.removeEventListener('keydown',key)},[open])
 return <div className={'portal '+(collapsed?'compact ':'')+(open?'drawer-open':'')}>
 {open&&<button className="shade" aria-label="Close navigation" onClick={()=>drawer(false)}/>}
 <aside ref={side} id="admin-navigation"><button className="drawer-close" onClick={()=>drawer(false)}>Close navigation</button>
 {groups.map(g=><nav key={g.label} aria-label={g.label}><small>{g.label}</small>{g.links.map(([slug,name])=><Link prefetch={false} onClick={()=>drawer(false)} key={slug} href={'/admin'+(slug?'/'+slug:'')} aria-current={section===slug?'page':undefined}>{name}</Link>)}</nav>)}</aside>
 <div className="portal-main"><div className="portal-top"><button ref={trigger} className="portal-nav-toggle" aria-label="Toggle navigation" aria-controls="admin-navigation" onClick={()=>matchMedia('(max-width: 800px)').matches?drawer(!open):toggle(!collapsed)}>☰</button>
 <span><Link prefetch={false} href="/admin">Super Admin</Link> / {title}</span><details><summary>Account</summary><Link prefetch={false} href="/admin/users">Staff accounts</Link><Link prefetch={false} href="/admin/logout">Sign out</Link></details></div>
 <h1>{title}</h1>{children}</div></div>
}
