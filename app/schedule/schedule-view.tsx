'use client'

import {useState, useEffect, useMemo} from 'react'
import Link from 'next/link'
import type {ScheduleData, ScheduleEntry} from '@/lib/schedule-types'
import {
  calculateEntryStatus,
  formatTimeIST,
  formatDateIST,
  formatCountdown,
  parseISTDate,
  getISTDateString
} from '@/lib/schedule'

interface Props {
  initialData: ScheduleData
  teamScope?: number
}

type FilterTab =
  | 'all'
  | 'today'
  | 'live'
  | 'upcoming'
  | 'sports'
  | 'general'
  | 'deadlines'
  | 'completed'
  | 'my_team'

export default function ScheduleView({initialData, teamScope}: Props) {
  const [currentTab, setCurrentTab] = useState<FilterTab>('all')
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'A' | 'B' | 'C'>('all')
  const [search, setSearch] = useState('')
  const [now, setNow] = useState<Date>(() => new Date(initialData.server_time || Date.now()))

  // Single synchronized interval timer
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(new Date())
    }, 1000)

    function handleVisibility() {
      if (document.visibilityState === 'visible') {
        setNow(new Date())
      }
    }
    document.addEventListener('visibilitychange', handleVisibility)

    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [])

  const todayIST = useMemo(() => getISTDateString(now), [now])

  // Calculate live statuses
  const entriesWithStatus = useMemo(() => {
    return initialData.entries
      .filter(e => e.is_published)
      .map(entry => ({
        ...entry,
        computed_status: calculateEntryStatus(entry, now)
      }))
  }, [initialData.entries, now])

  // All distinct dates in the schedule for quick date navigation
  const distinctDates = useMemo(() => {
    const set = new Set<string>()
    entriesWithStatus.forEach(e => set.add(e.scheduled_date))
    return Array.from(set).sort()
  }, [entriesWithStatus])

  // Filtered entries
  const filteredEntries = useMemo(() => {
    let list = [...entriesWithStatus]

    // Category filter
    if (categoryFilter !== 'all') {
      list = list.filter(e => e.events?.some(ev => ev.category === categoryFilter))
    }

    // Search query
    if (search.trim()) {
      const q = search.toLowerCase()
      list = list.filter(
        e =>
          e.title.toLowerCase().includes(q) ||
          e.venue?.toLowerCase().includes(q) ||
          e.events?.some(ev => ev.name.toLowerCase().includes(q))
      )
    }

    // Tab filter
    switch (currentTab) {
      case 'today':
        return list.filter(e => e.scheduled_date === todayIST)
      case 'live':
        return list.filter(e => e.computed_status === 'live_now' && e.entry_type !== 'deadline')
      case 'upcoming':
        return list.filter(e => e.computed_status === 'upcoming' && e.entry_type !== 'deadline')
      case 'sports':
        return list.filter(e => e.entry_type === 'sports_competition')
      case 'general':
        return list.filter(e => e.entry_type === 'general_programme')
      case 'deadlines':
        return list.filter(e => e.entry_type === 'deadline')
      case 'completed':
        return list.filter(e =>
          ['completed', 'result_published', 'deadline_reached'].includes(e.computed_status as string)
        )
      case 'my_team':
        return list.filter(e => e.events?.some(ev => ev.my_team_registered))
      default:
        return list
    }
  }, [entriesWithStatus, currentTab, categoryFilter, search, todayIST])

  // Group filtered entries by date
  const groupedByDate = useMemo(() => {
    const groups: Record<string, ScheduleEntry[]> = {}
    filteredEntries.forEach(entry => {
      if (!groups[entry.scheduled_date]) {
        groups[entry.scheduled_date] = []
      }
      groups[entry.scheduled_date].push(entry)
    })
    return groups
  }, [filteredEntries])

  // Counts for tabs
  const tabCounts = useMemo(() => {
    return {
      all: entriesWithStatus.length,
      today: entriesWithStatus.filter(e => e.scheduled_date === todayIST).length,
      live: entriesWithStatus.filter(e => e.computed_status === 'live_now' && e.entry_type !== 'deadline').length,
      upcoming: entriesWithStatus.filter(e => e.computed_status === 'upcoming' && e.entry_type !== 'deadline').length,
      sports: entriesWithStatus.filter(e => e.entry_type === 'sports_competition').length,
      general: entriesWithStatus.filter(e => e.entry_type === 'general_programme').length,
      deadlines: entriesWithStatus.filter(e => e.entry_type === 'deadline').length,
      completed: entriesWithStatus.filter(e =>
        ['completed', 'result_published', 'deadline_reached'].includes(e.computed_status as string)
      ).length,
      my_team: teamScope
        ? entriesWithStatus.filter(e => e.events?.some(ev => ev.my_team_registered)).length
        : 0
    }
  }, [entriesWithStatus, todayIST, teamScope])

  return (
    <div className="public-schedule-page">
      {/* Editorial Header */}
      <header className="schedule-hero">
        <div className="schedule-hero-badge">OFFICIAL PROGRAMME</div>
        <h1 className="schedule-hero-title">WCSU CAMPUS SPORTS MEET 2026</h1>
        <p className="schedule-hero-sub">
          Official Schedule · 28 November to 13 December 2026 · Asia/Kolkata (IST)
        </p>
      </header>

      {/* Tabs & Filters Bar */}
      <div className="schedule-filter-bar">
        <div className="schedule-tabs-row" role="tablist">
          {([
            ['all', 'All', tabCounts.all],
            ['today', "Today's Schedule", tabCounts.today],
            ['live', 'Live Now', tabCounts.live],
            ['upcoming', 'Upcoming', tabCounts.upcoming],
            ['sports', 'Competitions', tabCounts.sports],
            ['general', 'Programmes', tabCounts.general],
            ['deadlines', 'Deadlines', tabCounts.deadlines],
            ['completed', 'Completed', tabCounts.completed],
            ...(teamScope ? [['my_team', 'My Team Events', tabCounts.my_team]] : [])
          ] as Array<[FilterTab, string, number]>).map(([tabId, label, count]) => (
            <button
              key={tabId}
              type="button"
              role="tab"
              aria-selected={currentTab === tabId}
              className={`schedule-tab ${currentTab === tabId ? 'active' : ''}`}
              onClick={() => setCurrentTab(tabId as FilterTab)}
            >
              <span>{label}</span>
              {count > 0 && <span className="pill">{count}</span>}
            </button>
          ))}
        </div>

        <div className="schedule-secondary-filters">
          <div className="search-box">
            <input
              type="search"
              placeholder="Search event, venue, session..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              aria-label="Search schedule"
            />
          </div>

          <div className="category-filter-pills" role="radiogroup" aria-label="Discipline Category">
            {(['all', 'A', 'B', 'C'] as const).map(cat => (
              <button
                key={cat}
                type="button"
                className={`category-pill-btn ${categoryFilter === cat ? 'active' : ''}`}
                onClick={() => setCategoryFilter(cat)}
              >
                {cat === 'all' ? 'All Categories' : `Category ${cat}`}
              </button>
            ))}
          </div>
        </div>

        {/* Date Jump Quick Bar */}
        <div className="date-jump-bar" aria-label="Jump to Date">
          <span className="jump-title">Dates:</span>
          {distinctDates.map(dStr => {
            const isToday = dStr === todayIST
            const count = entriesWithStatus.filter(e => e.scheduled_date === dStr).length
            return (
              <a
                key={dStr}
                href={`#date-${dStr}`}
                className={`date-jump-chip ${isToday ? 'is-today' : ''}`}
              >
                <span>{formatShortDate(dStr)}</span>
                {isToday && <b className="chip-badge">TODAY</b>}
                <span className="chip-count">{count}</span>
              </a>
            )
          })}
        </div>
      </div>

      {/* Grouped Chronological Schedule Content */}
      <main className="schedule-timeline-container">
        {Object.keys(groupedByDate).length > 0 ? (
          Object.keys(groupedByDate)
            .sort()
            .map(dateStr => {
              const dateEntries = groupedByDate[dateStr]
              const isToday = dateStr === todayIST
              return (
                <section
                  key={dateStr}
                  id={`date-${dateStr}`}
                  className={`schedule-date-group ${isToday ? 'group-today' : ''}`}
                >
                  <div className="date-group-header">
                    <div className="date-badge-box">
                      <span className="date-day-name">{getDayOfWeek(dateStr)}</span>
                      <h2 className="date-formatted">{formatDateIST(dateStr)}</h2>
                    </div>
                    {isToday && <span className="today-ribbon">TODAY</span>}
                  </div>

                  <div className="date-programmes-list">
                    {dateEntries.map(entry => (
                      <ScheduleRow key={entry.id} entry={entry} now={now} isToday={isToday} />
                    ))}
                  </div>
                </section>
              )
            })
        ) : (
          <div className="empty-schedule-state">
            <p>No programmes match your current filters.</p>
            <button
              type="button"
              className="wafy-btn wafy-btn-secondary"
              onClick={() => {
                setCurrentTab('all')
                setCategoryFilter('all')
                setSearch('')
              }}
            >
              Reset Filters
            </button>
          </div>
        )}
      </main>

      {/* Official Footer Instruction */}
      <footer className="schedule-official-footer">
        <div className="footer-brand-mark" aria-hidden="true">WCSU</div>
        <p className="footer-instruction">
          <strong>WCSU SPORTS COMMITTEE</strong> • All participants are requested to report on time.
        </p>
      </footer>
    </div>
  )
}

function ScheduleRow({
  entry,
  now,
  isToday
}: {
  entry: ScheduleEntry
  now: Date
  isToday: boolean
}) {
  const status = entry.computed_status
  const isLive = status === 'live_now'
  const isDeadline = entry.entry_type === 'deadline'
  const isCompetition = entry.entry_type === 'sports_competition'
  const startDate = parseISTDate(entry.start_at)
  const deadlineDate = parseISTDate(entry.deadline_at)

  // Has fixtures link
  const fixtureEvent = entry.events?.find(ev => ev.has_fixtures)
  // Has published result link
  const publishedEvent = entry.events?.find(ev => ev.result_published)

  return (
    <article
      className={`schedule-row ${isLive ? 'is-live-row' : ''} ${isDeadline ? 'is-deadline-row' : ''}`}
    >
      {/* Time Column */}
      <div className="schedule-time-col">
        {isDeadline ? (
          <div className="deadline-time-box">
            <span className="time-val tabular-nums">
              {formatTimeIST(entry.start_time, entry.deadline_at)}
            </span>
            <span className="cutoff-tag">DEADLINE</span>
          </div>
        ) : entry.start_time ? (
          <div className="standard-time-box">
            <span className="time-val tabular-nums">
              {formatTimeIST(entry.start_time, entry.start_at)}
            </span>
            {entry.end_time && (
              <span className="time-end tabular-nums">
                to {formatTimeIST(entry.end_time, entry.end_at)}
              </span>
            )}
            {entry.expected_duration_minutes && (
              <span className="duration-tag">{entry.expected_duration_minutes} min</span>
            )}
          </div>
        ) : (
          <div className="tba-time-box">
            <span className="tba-label">Time TBA</span>
          </div>
        )}
      </div>

      {/* Details Column */}
      <div className="schedule-details-col">
        <div className="programme-title-row">
          <h3 className="programme-name">{entry.title}</h3>

          <div className="status-indicators-group">
            {isLive && (
              <span className="live-status-pill">
                <span className="live-pulse" /> LIVE NOW
              </span>
            )}
            {status === 'scheduled_today_tba' && (
              <span className="status-pill status-today">TODAY · TIME TBA</span>
            )}
            {status === 'scheduled_ended' && (
              <span className="status-pill status-ended">SCHEDULED ENDED</span>
            )}
            {status === 'result_published' && (
              <span className="status-pill status-published">RESULT PUBLISHED</span>
            )}
            {status === 'completed' && (
              <span className="status-pill status-completed">COMPLETED</span>
            )}
            {status === 'delayed' && (
              <span className="status-pill status-delayed">DELAYED</span>
            )}
            {status === 'postponed' && (
              <span className="status-pill status-postponed">POSTPONED</span>
            )}
            {status === 'cancelled' && (
              <span className="status-pill status-cancelled">CANCELLED</span>
            )}
            {status === 'deadline_approaching' && (
              <span className="status-pill status-urgent">CLOSING SOON</span>
            )}
            {status === 'deadline_reached' && (
              <span className="status-pill status-closed">DEADLINE REACHED</span>
            )}
          </div>
        </div>

        <div className="programme-info-meta">
          {entry.venue && (
            <span className="info-item">
              <span className="info-icon" aria-hidden="true">📍</span>
              <span>{entry.venue}</span>
            </span>
          )}

          {entry.round_session && (
            <span className="info-item">
              <span className="info-session-badge">{entry.round_session}</span>
            </span>
          )}

          <span className="info-type">
            {isCompetition
              ? 'Sports Competition'
              : entry.entry_type === 'general_programme'
              ? 'General Programme'
              : 'Official Deadline'}
          </span>
        </div>

        {/* Linked events categories */}
        {entry.events && entry.events.length > 0 && (
          <div className="linked-disciplines-row">
            {entry.events.map(ev => (
              <span key={ev.id} className="discipline-tag">
                Category {ev.category} · {ev.name}
                {ev.my_team_registered && <b className="my-team-dot" title="My Team Registered"> ★ My Team</b>}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Action Column */}
      <div className="schedule-action-col">
        {publishedEvent && (
          <Link href="/results" className="action-btn action-results">
            View Result ↗
          </Link>
        )}

        {fixtureEvent && (
          <Link href={`/fixtures?fixture=${fixtureEvent.id}`} className="action-btn action-fixtures">
            View Fixtures ↗
          </Link>
        )}

        {status === 'upcoming' && startDate && (
          <div className="compact-countdown">
            <small>Starts in</small>
            <strong className="tabular-nums">{formatCountdown(startDate, now).text}</strong>
          </div>
        )}

        {isDeadline && status !== 'deadline_reached' && deadlineDate && (
          <div className="compact-countdown deadline-timer">
            <small>Closes in</small>
            <strong className="tabular-nums">{formatCountdown(deadlineDate, now).text}</strong>
          </div>
        )}
      </div>
    </article>
  )
}

function formatShortDate(dateStr: string): string {
  const parts = dateStr.split('-')
  if (parts.length === 3) {
    const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
    const m = months[parseInt(parts[1], 10) - 1]
    const d = parseInt(parts[2], 10)
    return `${d} ${m}`
  }
  return dateStr
}

function getDayOfWeek(dateStr: string): string {
  const parts = dateStr.split('-')
  if (parts.length === 3) {
    const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10))
    return new Intl.DateTimeFormat('en-US', {weekday: 'long'}).format(d)
  }
  return ''
}
