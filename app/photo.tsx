'use client'
export default function Photo({src,name}:{src?:string|null;name:string}) {
  if(!src) return null
  let url:URL
  try {url=new URL(src)} catch {return null}
  if(url.protocol!=='https:') return null
  if(url.hostname==='drive.google.com'){
    const id=url.searchParams.get('id')||url.pathname.match(/\/d\/([^/]+)/)?.[1]
    if(id) url=new URL('https://drive.google.com/thumbnail?id='+encodeURIComponent(id)+'&sz=w120')
  }
  return <img className="portrait" src={url.href} alt={name} width={48} height={48} decoding="async" loading="lazy" onError={e=>{e.currentTarget.style.visibility='hidden'}} referrerPolicy="no-referrer"/>
}
