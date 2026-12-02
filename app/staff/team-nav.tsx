'use client'
import { useState, useEffect } from 'react'
import { IconLogo } from '../wafy-brand'
import Link from 'next/link'

interface TeamNavProps {
  items: string[][]
  section: string
}

const itemIcons: Record<string, string> = {
  '': '⊞',
  'team': '🛡️',
  'students': '👥',
  'register': '📝',
  'registrations': '📋',
  'schedule': '📅',
  'fixtures': '🎯',
  'results': '🏅',
  'leaderboard': '🏆',
  'awards': '⭐',
  'profile': '⚙️'
}

export default function TeamNav({ items, section }: TeamNavProps) {
  const [moreOpen, setMoreOpen] = useState(false)

  // Primary bottom navigation items for mobile
  const primaryBottom = [
    { slug: '', label: 'Dashboard', icon: '⊞' },
    { slug: 'register', label: 'Register', icon: '📝' },
    { slug: 'students', label: 'Students', icon: '👥' },
    { slug: 'schedule', label: 'Schedule', icon: '📅' }
  ]

  const isCurrentActive = (slug: string) => section === slug

  // Close drawer on route change
  useEffect(() => {
    setMoreOpen(false)
  }, [section])

  // Handle Escape key and body scroll lock when drawer is open
  useEffect(() => {
    if (!moreOpen) return

    const origOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setMoreOpen(false)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.style.overflow = origOverflow
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [moreOpen])

  return (
    <>
      {/* Desktop Sticky Sidebar */}
      <aside className="manager-side desktop-only" aria-label="Team Manager Sidebar">
        <div className="desktop-menu">
          <div className="sidebar-brand-strip">
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
              <IconLogo className="sidebar-icon-logo" alt="" />
              <span className="sidebar-role-badge">Team Manager</span>
            </div>
            <strong className="sidebar-brand-title">Management</strong>
          </div>
          <nav aria-label="Desktop team navigation" className="sidebar-nav">
            {items.map(([path, title]) => (
              <Link
                key={path}
                prefetch={false}
                href={'/staff' + (path ? '/' + path : '')}
                aria-current={isCurrentActive(path) ? 'page' : undefined}
                className={`sidebar-link ${isCurrentActive(path) ? 'active' : ''}`}
              >
                <span className="sidebar-link-icon" aria-hidden="true">{itemIcons[path] || '•'}</span>
                <span className="sidebar-link-label">{title}</span>
                {path === 'register' && <span className="sidebar-pill-badge">Live</span>}
              </Link>
            ))}
          </nav>
        </div>
      </aside>

      {/* Mobile Top Horizontal Scrollable Tab Bar */}
      <div className="manager-mobile-top-bar mobile-only" aria-label="Team section tabs">
        <div className="top-pills-scroll">
          {items.map(([path, title]) => (
            <Link
              key={path}
              prefetch={false}
              href={'/staff' + (path ? '/' + path : '')}
              aria-current={isCurrentActive(path) ? 'page' : undefined}
              className={`top-pill ${isCurrentActive(path) ? 'active' : ''}`}
            >
              <span className="pill-icon" aria-hidden="true">{itemIcons[path] || '•'}</span>
              <span>{title}</span>
            </Link>
          ))}
        </div>
      </div>

      {/* Mobile Bottom Navigation Bar (Thumb-friendly fast switching) */}
      <nav className="mobile-bottom-nav mobile-only" aria-label="Quick mobile navigation">
        {primaryBottom.map(({ slug, label, icon }) => {
          const active = isCurrentActive(slug)
          return (
            <Link
              key={slug}
              prefetch={false}
              href={'/staff' + (slug ? '/' + slug : '')}
              className={`bottom-nav-item ${active ? 'active' : ''}`}
              aria-current={active ? 'page' : undefined}
            >
              <span className="bottom-nav-icon" aria-hidden="true">{icon}</span>
              <span className="bottom-nav-label">{label}</span>
            </Link>
          )
        })}

        {/* More Button */}
        <button
          type="button"
          className={`bottom-nav-item ${moreOpen ? 'active' : ''}`}
          onClick={() => setMoreOpen(!moreOpen)}
          aria-expanded={moreOpen}
          aria-controls="manager-more-drawer"
          aria-label={moreOpen ? 'Close menu' : 'More navigation options'}
        >
          <span className="bottom-nav-icon" aria-hidden="true">☰</span>
          <span className="bottom-nav-label">More</span>
        </button>
      </nav>

      {/* More Menu Drawer — ONLY rendered when moreOpen is true */}
      {moreOpen && (
        <>
          <div
            className="more-drawer-backdrop"
            onClick={() => setMoreOpen(false)}
            aria-hidden="true"
          />
          <div
            id="manager-more-drawer"
            className="more-drawer mobile-only open"
            role="dialog"
            aria-modal="true"
            aria-label="All team navigation options"
          >
            <div className="more-drawer-header">
              <div className="drawer-title-wrap">
                <span className="drawer-badge">Team Manager</span>
                <strong className="more-drawer-title">Navigation Menu</strong>
              </div>
              <button
                type="button"
                className="close-drawer-btn"
                aria-label="Close navigation menu"
                onClick={() => setMoreOpen(false)}
              >
                ✕
              </button>
            </div>
            <div className="more-drawer-links">
              {items.map(([path, title]) => (
                <Link
                  key={path}
                  prefetch={false}
                  href={'/staff' + (path ? '/' + path : '')}
                  aria-current={isCurrentActive(path) ? 'page' : undefined}
                  onClick={() => setMoreOpen(false)}
                  className={`drawer-link-item ${isCurrentActive(path) ? 'active' : ''}`}
                >
                  <span className="drawer-item-icon" aria-hidden="true">{itemIcons[path] || '•'}</span>
                  <span className="drawer-item-title">{title}</span>
                  <span className="arrow-icon" aria-hidden="true">→</span>
                </Link>
              ))}
            </div>
          </div>
        </>
      )}
    </>
  )
}
