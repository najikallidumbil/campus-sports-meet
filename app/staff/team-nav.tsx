'use client'
import { useState } from 'react'
import Link from 'next/link'

interface TeamNavProps {
  items: string[][]
  section: string
}

export default function TeamNav({ items, section }: TeamNavProps) {
  const [moreOpen, setMoreOpen] = useState(false)

  // Primary bottom navigation items
  const primaryBottom = [
    { slug: '', label: 'Dashboard', icon: '⊞' },
    { slug: 'register', label: 'Register', icon: '📝' },
    { slug: 'students', label: 'Students', icon: '👥' },
    { slug: 'schedule', label: 'Schedule', icon: '📅' }
  ]

  const isCurrentActive = (slug: string) => section === slug

  return (
    <>
      {/* Desktop Sticky Sidebar */}
      <aside className="manager-side desktop-only" aria-label="Team Manager Sidebar">
        <div className="desktop-menu">
          <strong className="sidebar-brand-title">Team Manager</strong>
          <nav aria-label="Desktop team navigation" className="sidebar-nav">
            {items.map(([path, title]) => (
              <Link
                key={path}
                prefetch={false}
                href={'/staff' + (path ? '/' + path : '')}
                aria-current={isCurrentActive(path) ? 'page' : undefined}
                className="sidebar-link"
              >
                {title}
              </Link>
            ))}
          </nav>
        </div>
      </aside>

      {/* Mobile Top Horizontal Scrollable Tab Bar (Replaces awkward disclosure triangle) */}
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
              {title}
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
        >
          <span className="bottom-nav-icon" aria-hidden="true">⋯</span>
          <span className="bottom-nav-label">More</span>
        </button>
      </nav>

      {/* More Menu Drawer */}
      {moreOpen && (
        <div className="more-drawer-backdrop" onClick={() => setMoreOpen(false)} aria-hidden="true" />
      )}
      <div
        id="manager-more-drawer"
        className={`more-drawer mobile-only ${moreOpen ? 'open' : ''}`}
        aria-hidden={!moreOpen}
        role="dialog"
        aria-modal="true"
        aria-label="More navigation options"
      >
        <div className="more-drawer-header">
          <strong>Team Navigation</strong>
          <button type="button" className="close-drawer-btn" onClick={() => setMoreOpen(false)}>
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
              className="drawer-link-item"
            >
              <span>{title}</span>
              <span className="arrow-icon">→</span>
            </Link>
          ))}
        </div>
      </div>
    </>
  )
}
