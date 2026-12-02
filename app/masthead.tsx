'use client'
import { useState, useEffect, useRef } from 'react'
import { FullLogo, IconLogo } from './wafy-brand'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

const competitionLinks = [
  { href: '/', title: 'Home', desktopTitle: 'Home', icon: '🏠', hint: 'Live programmes & overview' },
  { href: '/schedule', title: 'Official Schedule', desktopTitle: 'Schedule', icon: '📅', hint: 'Timetable & event timings' },
  { href: '/leaderboard', title: 'Overall Standings', desktopTitle: 'Overall', icon: '🏆', hint: 'Team championship points' },
  { href: '/results', title: 'Official Results', desktopTitle: 'Results', icon: '🏅', hint: 'Medalists & event podiums' },
  { href: '/awards', title: 'Individual Awards', desktopTitle: 'Awards', icon: '⭐', hint: 'Top individual athlete scores' },
  { href: '/fixtures', title: 'Draws & Fixtures', desktopTitle: 'Fixtures', icon: '🎯', hint: 'Brackets & match pairings' },
  { href: '/teams', title: 'Teams', desktopTitle: 'Teams', icon: '🛡️', hint: 'Participating houses & rosters' }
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
        <Link className="brand" href="/" aria-label="Campus Sports Meet Home">
          <FullLogo className="header-full-logo" priority />
        </Link>

        {/* Desktop inline nav */}
        <nav className="desktop-nav" aria-label="Main desktop navigation">
          {competitionLinks.map(({ href, desktopTitle }) => {
            const isActive = pathname === href || (href !== '/' && pathname.startsWith(href + '/'))
            return (
              <Link
                key={href}
                prefetch={false}
                href={href}
                aria-current={isActive ? 'page' : undefined}
                className={`desktop-nav-link ${isActive ? 'active' : ''}`}
              >
                {desktopTitle}
              </Link>
            )
          })}
          <Link
            prefetch={false}
            href="/staff"
            className="nav-action-btn"
          >
            Staff Portal ↗
          </Link>
        </nav>

        {/* Mobile Hamburger Button */}
        <button
          ref={menuButtonRef}
          type="button"
          className={`mobile-menu-btn ${drawerOpen ? 'open' : ''}`}
          aria-label={drawerOpen ? 'Close navigation menu' : 'Open navigation menu'}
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
            aria-label="Main navigation menu"
          >
            <div className="drawer-header">
              <Link className="drawer-brand" href="/" onClick={() => setDrawerOpen(false)}>
                <IconLogo className="drawer-icon-logo" alt="" />
                <div className="drawer-brand-text">
                  <span>Campus Sports Meet</span>
                  <small className="meet-year-tag">Official Portal 2026</small>
                </div>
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
              <div className="nav-group-header">
                <span className="nav-group-pill">Competition</span>
                <span className="nav-group-line" aria-hidden="true" />
              </div>

              <div className="drawer-links-group">
                {competitionLinks.map(({ href, title, icon, hint }) => {
                  const isActive = pathname === href || (href !== '/' && pathname.startsWith(href + '/'))
                  return (
                    <Link
                      key={href}
                      prefetch={false}
                      href={href}
                      aria-current={isActive ? 'page' : undefined}
                      onClick={() => setDrawerOpen(false)}
                      className={`drawer-nav-item ${isActive ? 'active' : ''}`}
                    >
                      <span className="drawer-item-icon-box" aria-hidden="true">
                        {icon}
                      </span>
                      <div className="drawer-item-meta">
                        <span className="drawer-item-title">{title}</span>
                        <span className="drawer-item-hint">{hint}</span>
                      </div>
                      <span className="nav-arrow" aria-hidden="true">→</span>
                    </Link>
                  )
                })}
              </div>

              <div className="nav-group-header" style={{ marginTop: 20 }}>
                <span className="nav-group-pill">Portals</span>
                <span className="nav-group-line" aria-hidden="true" />
              </div>

              <Link
                prefetch={false}
                href="/staff"
                onClick={() => setDrawerOpen(false)}
                className="drawer-portal-card"
              >
                <div className="portal-card-icon">⚡</div>
                <div className="portal-card-info">
                  <strong className="portal-card-title">Staff &amp; Manager Portal</strong>
                  <span className="portal-card-desc">Team rosters, participant registration &amp; official desk</span>
                </div>
                <span className="portal-card-arrow">↗</span>
              </Link>
            </nav>
          </div>
        </>
      )}
    </>
  )
}
