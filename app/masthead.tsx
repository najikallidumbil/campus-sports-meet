'use client'
import { useState, useEffect, useRef } from 'react'
import { BrandMark } from './wafy-brand'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

const links = [
  { href: '/', title: 'Home' },
  { href: '/schedule', title: 'Schedule' },
  { href: '/leaderboard', title: 'Overall' },
  { href: '/results', title: 'Results' },
  { href: '/awards', title: 'Awards' },
  { href: '/fixtures', title: 'Fixtures' },
  { href: '/teams', title: 'Teams' },
  { href: '/staff', title: 'Staff Login', isAction: true }
]

export default function Masthead() {
  const pathname = usePathname()
  const [drawerOpen, setDrawerOpen] = useState(false)
  const drawerRef = useRef<HTMLDivElement>(null)
  const menuButtonRef = useRef<HTMLButtonElement>(null)

  // Close drawer upon route change
  useEffect(() => {
    setDrawerOpen(false)
  }, [pathname])

  // Prevent background scroll and handle Escape key when drawer is open
  useEffect(() => {
    if (!drawerOpen) return

    const originalOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setDrawerOpen(false)
        menuButtonRef.current?.focus()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.style.overflow = originalOverflow
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [drawerOpen])

  return (
    <>
      <header className="masthead app-header">
        <Link className="brand" href="/" aria-label="Wafy Sports Home">
          <BrandMark />
          <span>Wafy Sports</span>
        </Link>

        {/* Desktop inline nav */}
        <nav className="desktop-nav" aria-label="Main desktop navigation">
          {links.map(({ href, title, isAction }) => {
            const isActive = pathname === href || (href !== '/' && pathname.startsWith(href + '/'))
            return (
              <Link
                key={href}
                prefetch={false}
                href={href}
                aria-current={isActive ? 'page' : undefined}
                className={isAction ? 'nav-action-btn' : undefined}
              >
                {title}
              </Link>
            )
          })}
        </nav>

        {/* Mobile Hamburger Button */}
        <button
          ref={menuButtonRef}
          type="button"
          className="mobile-menu-btn"
          aria-label={drawerOpen ? 'Close menu' : 'Open navigation menu'}
          aria-expanded={drawerOpen}
          aria-controls="mobile-navigation-drawer"
          onClick={() => setDrawerOpen(!drawerOpen)}
        >
          <span className="hamburger-icon" aria-hidden="true">
            <span className={`bar ${drawerOpen ? 'open' : ''}`} />
            <span className={`bar ${drawerOpen ? 'open' : ''}`} />
            <span className={`bar ${drawerOpen ? 'open' : ''}`} />
          </span>
          <span className="menu-btn-text">{drawerOpen ? 'Close' : 'Menu'}</span>
        </button>
      </header>

      {/* Accessible Mobile Drawer Overlay — only rendered when drawerOpen is true */}
      {drawerOpen && (
        <>
          <div
            className="mobile-drawer-backdrop"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <div
            id="mobile-navigation-drawer"
            ref={drawerRef}
            className="mobile-drawer open"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile Navigation"
          >
            <div className="drawer-header">
              <Link className="drawer-brand" href="/" onClick={() => setDrawerOpen(false)}>
                <BrandMark />
                <span>Wafy Sports</span>
              </Link>
              <button
                type="button"
                className="drawer-close-btn"
                aria-label="Close navigation"
                onClick={() => {
                  setDrawerOpen(false)
                  menuButtonRef.current?.focus()
                }}
              >
                ✕
              </button>
            </div>

            <nav className="drawer-nav" aria-label="Mobile main menu">
              <small className="nav-group-title">Competition</small>
              {links
                .filter(l => !l.isAction)
                .map(({ href, title }) => {
                  const isActive = pathname === href || (href !== '/' && pathname.startsWith(href + '/'))
                  return (
                    <Link
                      key={href}
                      prefetch={false}
                      href={href}
                      aria-current={isActive ? 'page' : undefined}
                      onClick={() => setDrawerOpen(false)}
                      className="drawer-nav-item"
                    >
                      <span>{title}</span>
                      <span className="nav-arrow" aria-hidden="true">→</span>
                    </Link>
                  )
                })}

              <small className="nav-group-title" style={{ marginTop: 16 }}>Portals</small>
              <Link
                prefetch={false}
                href="/staff"
                onClick={() => setDrawerOpen(false)}
                className="drawer-nav-item staff-link"
              >
                <span>Staff &amp; Manager Portal</span>
                <span className="nav-arrow" aria-hidden="true">↗</span>
              </Link>
            </nav>
          </div>
        </>
      )}
    </>
  )
}
