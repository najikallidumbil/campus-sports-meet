import ManualDownload from './manual-download'
import type { Metadata } from 'next'
import localFont from 'next/font/local'
import Link from 'next/link'
import './globals.css'
import './championship.css'
import './wafy.css'
import './awwwards-3d.css'
import {FullLogo} from './wafy-brand'
import Masthead from './masthead'

const baseballClub = localFont({
  src: '../public/Baseball Club Solid.otf',
  variable: '--font-baseball',
  display: 'swap'
})

export const metadata: Metadata = {
  title: 'Campus Sports Meet',
  description: 'Official sports meet management, live programmes, results, fixtures, and championship leaderboard.',
  openGraph: {
    title: 'Campus Sports Meet',
    description: 'Official sports meet management, live programmes, results, fixtures, and championship leaderboard.',
    type: 'website'
  },
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/favicon-16x16.png', sizes: '16x16', type: 'image/png' },
      { url: '/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
      { url: '/favicon-48x48.png', sizes: '48x48', type: 'image/png' }
    ],
    apple: [
      { url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }
    ],
    other: [
      { rel: 'icon', url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { rel: 'icon', url: '/icon-512.png', sizes: '512x512', type: 'image/png' }
    ]
  }
}
export default function Layout({children}: Readonly<{children:React.ReactNode}>) {
  return <html lang="en" className={baseballClub.variable}><body>
<Masthead/><main>{children}</main><footer className="meet-footer"><Link href="/" className="footer-logo-badge" aria-label="Campus Sports Meet Home"><FullLogo className="footer-full-logo"/></Link><span>Official Sports Portal{process.env.MEET_INSTITUTION && <small>{process.env.MEET_INSTITUTION}</small>}</span><Link href="/leaderboard">Standings</Link><Link href="/results">Official results</Link><Link href="/fixtures">Fixtures</Link><ManualDownload/></footer>
  </body></html>
}
