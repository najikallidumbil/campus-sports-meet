'use client'
import {BrandMark} from './wafy-brand'
import Link from 'next/link'
import {usePathname} from 'next/navigation'
const links=[['/','Home'],['/schedule','Schedule'],['/leaderboard','Overall'],['/results','Results'],['/awards','Awards'],['/fixtures','Fixtures'],['/teams','Teams'],['/staff','Login']]
export default function Masthead(){const path=usePathname()
 const nav=<nav aria-label="Main navigation">{links.map(([href,title])=><Link key={href} prefetch={false} href={href} aria-current={(path===href||href!=='/'&&path.startsWith(href+'/'))?'page':undefined}>{title}</Link>)}</nav>
 return <header className="masthead"><Link className="brand" href="/"><BrandMark/> Wafy Sports</Link><div className="wide-nav">{nav}</div><details key={path} className="small-nav"><summary>Menu ☰</summary>{nav}</details></header>}
