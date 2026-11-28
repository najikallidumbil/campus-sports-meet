import type { Metadata } from 'next'
import Link from 'next/link'
import './globals.css'

export const metadata: Metadata = {title:'Campus Sports Meet'}
export default function Layout({children}: Readonly<{children:React.ReactNode}>) {
  return <html lang="en"><body>
    <header><Link className="brand" href="/"><i aria-hidden="true">≋</i> Campus Athletics</Link>
      <nav><Link href="/">Scoreboard</Link><Link href="/fixtures">Fixtures</Link><Link prefetch={false} href="/staff">Staff dashboard ↗</Link></nav>
    </header>
    <main>{children}</main>
  </body></html>
}

