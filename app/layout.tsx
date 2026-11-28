import ManualDownload from './manual-download'
import type { Metadata } from 'next'
import Link from 'next/link'
import './globals.css'
import './championship.css'
import './wafy.css'
import {BrandMark} from './wafy-brand'
import Masthead from './masthead'

export const metadata: Metadata = {title:'Campus Sports Meet'}
export default function Layout({children}: Readonly<{children:React.ReactNode}>) {
  return <html lang="en"><body>
<Masthead/><main>{children}</main><footer className="meet-footer"><strong><BrandMark/> Wafy Sports</strong><span>Campus Sports Meet{process.env.MEET_INSTITUTION && <small>{process.env.MEET_INSTITUTION}</small>}</span><Link href="/leaderboard">Standings</Link><Link href="/results">Official results</Link><Link href="/fixtures">Fixtures</Link><ManualDownload/></footer>
  </body></html>
}
