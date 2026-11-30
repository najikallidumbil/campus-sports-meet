import Link from 'next/link'
import type { Standing } from '@/lib/types'
import Photo from '../photo'
import TeamNav from './team-nav'

export interface Summary {
  entered_events?: number
  name: string
  students: number
  registrations: number
  events: number
  points: number
  registration_open: boolean
}

export function TeamHome({ summary, identity }: { summary: Summary | null; identity?: Standing }) {
  const closed = summary?.registration_open === false
  const entered = summary?.entered_events ?? 0
  const totalEvents = summary?.events ?? 29
  const progressPercent = totalEvents > 0 ? Math.min(100, Math.round((entered / totalEvents) * 100)) : 0

  return (
    <div className="team-home-container">
      {/* Compact Team Identity Banner */}
      <section
        className="team-banner compact"
        style={{ borderLeft: identity?.color ? `5px solid ${identity.color}` : undefined }}
      >
        <div className="banner-top-row">
          <div className="banner-identity">
            <span className="banner-badge">Team Manager</span>
            <h1 className="banner-team-name">
              {identity?.logo_url && <Photo name="" src={identity.logo_url} />}
              {identity?.name ?? summary?.name ?? 'Team Dashboard'}
            </h1>
          </div>
          <div className="banner-status-pill">
            <span className={`status-indicator-dot ${closed ? 'closed' : 'open'}`} />
            <span className="status-label">{closed ? 'Registration closed' : 'Registration open'}</span>
          </div>
        </div>

        <div className="banner-stats-row">
          <div className="entered-progress-box">
            <div className="progress-info">
              <span>{entered} of {totalEvents} events entered</span>
              {identity && identity.scored > 0 && (
                <span className="rank-tag">Rank #{identity.overall_rank}</span>
              )}
            </div>
            <div className="progress-bar-track" aria-hidden="true">
              <div className="progress-bar-fill" style={{ width: `${progressPercent}%` }} />
            </div>
          </div>

          <Link
            className="team-action-btn"
            href={closed ? '/staff/registrations' : '/staff/register'}
          >
            {closed ? 'Review registrations' : 'Register participants'} <b aria-hidden="true">→</b>
          </Link>
        </div>
      </section>

      {/* 4-Stat Metric Strip */}
      {summary && (
        <div className="team-metrics-grid" role="region" aria-label="Team summary statistics">
          {[
            { label: 'Students', value: summary.students, path: 'students', icon: '👥' },
            { label: 'Registered entries', value: summary.registrations, path: 'registrations', icon: '📝' },
            { label: 'Meet events', value: summary.events, path: 'register', icon: '🏃' },
            { label: 'Official points', value: summary.points, path: 'leaderboard', icon: '🏆' }
          ].map(({ label, value, path, icon }) => (
            <Link key={label} prefetch={false} href={`/staff/${path}`} className="metric-card">
              <div className="metric-header">
                <span className="metric-icon" aria-hidden="true">{icon}</span>
                <strong className="metric-number">{value}</strong>
              </div>
              <span className="metric-label">{label}</span>
            </Link>
          ))}
        </div>
      )}

      {/* Quick Team Activities */}
      <div className="team-activities-section">
        <h2 className="section-title">Team activities</h2>
        <div className="team-tasks-grid">
          {[
            {
              path: 'registrations',
              title: 'Events & registrations',
              hint: 'Review your saved entries, group drafts, and rosters.',
              icon: '📋'
            },
            {
              path: 'students',
              title: 'Team roster',
              hint: 'Find students, check photo status, and eligibility.',
              icon: '👥'
            },
            {
              path: 'schedule',
              title: 'Meet schedule',
              hint: 'View day-by-day timetable and competition timings.',
              icon: '📅'
            },
            {
              path: 'fixtures',
              title: 'Fixtures & draws',
              hint: 'Check tournament brackets, opponents, and byes.',
              icon: '🎯'
            },
            {
              path: 'results',
              title: 'Published results',
              hint: 'See medal winners, points scored, and standings.',
              icon: '🏅'
            },
            {
              path: 'awards',
              title: 'Individual awards',
              hint: 'Track individual championship and special awards.',
              icon: '⭐'
            }
          ].map(({ path, title, hint, icon }) => (
            <Link prefetch={false} key={path} href={`/staff/${path}`} className="task-tile">
              <div className="task-tile-content">
                <span className="task-icon" aria-hidden="true">{icon}</span>
                <div>
                  <strong className="task-title">{title}</strong>
                  <span className="task-hint">{hint}</span>
                </div>
              </div>
              <span className="task-arrow" aria-hidden="true">↗</span>
            </Link>
          ))}
        </div>
      </div>
    </div>
  )
}

export function ManagerNav({ items, section }: { items: string[][]; section: string }) {
  return <TeamNav items={items} section={section} />
}
