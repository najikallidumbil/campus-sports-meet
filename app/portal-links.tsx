import Link from 'next/link'
export default function PortalLinks({base,items,active}:{base:string;items:readonly (readonly string[])[];active:string}){
 return <nav className="module-nav" aria-label="Sections">{items.map(([slug,name])=><Link key={slug} prefetch={false} href={base+(slug?'/'+slug:'')||'/'} aria-current={slug===active?'page':undefined}>{name}</Link>)}</nav>
}
