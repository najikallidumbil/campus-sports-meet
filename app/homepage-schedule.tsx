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
}

export default function HomepageSchedule({initialData}: Props) {
  const [now, setNow] = useState<Date>(() => new Date(initialData.server_time || Date.now()))
  const settings = initialData.settings

  // Single synchronized interval timer for countdowns and status transitions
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

  const entriesWithStatus = useMemo(() => {
    return initialData.entries
      .filter(e => e.is_published)
      .map(entry => ({
        ...entry,
        computed_status: calculateEntryStatus(entry, now)
      }))
  }, [initialData.entries, now])

  // 1. Live Now programmes (sports & general, not deadlines)
  const liveProgrammes = useMemo(() => {
    return entriesWithStatus.filter(
      e => e.computed_status === 'live_now' && e.entry_type !== 'deadline'
    )
  }, [entriesWithStatus])

  // 2. Coming Up Next programmes
  const upcomingProgrammes = useMemo(() => {
    return entriesWithStatus
      .filter(e => e.computed_status === 'upcoming' && e.entry_type !== 'deadline')
      .sort((a, b) => {
        const timeA = a.start_at ? new Date(a.start_at).getTime() : Infinity
        const timeB = b.start_at ? new Date(b.start_at).getTime() : Infinity
        return timeA - timeB
      })
      .slice(0, 3)
  }, [entriesWithStatus])

  // 3. Important upcoming deadlines
  const upcomingDeadlines = useMemo(() => {
    return entriesWithStatus
      .filter(
        e =>
          e.entry_type === 'deadline' &&
          ['upcoming_deadline', 'deadline_approaching'].includes(e.computed_status as string)
      )
      .sort((a, b) => {
        const timeA = a.deadline_at ? new Date(a.deadline_at).getTime() : Infinity
        const timeB = b.deadline_at ? new Date(b.deadline_at).getTime() : Infinity
        return timeA - timeB
      })
      .slice(0, 2)
  }, [entriesWithStatus])

  const showLiveSection = settings.show_schedule_live && liveProgrammes.length > 0
  const showNextSection = settings.show_schedule_next && upcomingProgrammes.length > 0
  const showDeadlinesSection = settings.show_schedule_deadlines && upcomingDeadlines.length > 0

  if (!showLiveSection && !showNextSection && !showDeadlinesSection) {
    return null
  }

  return (
    <section className="homepage-schedule-container" aria-label="Live Event Tracking">
      {/* 1. LIVE NOW SECTION */}
      {showLiveSection && (
        <div className="live-now-section">
          <div className="live-now-header">
            <div className="live-badge-wrapper">
              <span className="live-pulse-dot" aria-hidden="true" />
              <span className="live-badge-text">LIVE NOW</span>
            </div>
            <h3 className="live-section-title">
              {liveProgrammes.length > 1
                ? `${liveProgrammes.length} Programmes Currently in Progress`
                : 'Programme in Progress'}
            </h3>
            <Link href="/schedule" className="live-view-all-link">
              Full Schedule ↗
            </Link>
          </div>

          <div className="live-cards-grid">
            {liveProgrammes.map(prog => (
              <LiveProgrammeCard key={prog.id} entry={prog} now={now} />
            ))}
          </div>
        </div>
      )}

      {/* 2. COMING UP NEXT & IMPORTANT DEADLINES ROW */}
      {(showNextSection || showDeadlinesSection) && (
        <div className="schedule-upcoming-row">
          {/* COMING UP NEXT */}
          {showNextSection && (
            <div className={`upcoming-programmes-pane ${!showDeadlinesSection ? 'full-width' : ''}`}>
              <div className="pane-header">
                <span className="pane-tag">COMING UP NEXT</span>
                <h4>Next Events</h4>
              </div>

              <div className="upcoming-cards-list">
                {upcomingProgrammes.map((prog, idx) => (
                  <UpcomingProgrammeCard key={prog.id} entry={prog} now={now} isNext={idx === 0} />
                ))}
              </div>
            </div>
          )}

          {/* IMPORTANT DEADLINES */}
          {showDeadlinesSection && (
            <div className={`deadlines-pane ${!showNextSection ? 'full-width' : ''}`}>
              <div className="pane-header">
                <span className="pane-tag deadline-tag">OFFICIAL DEADLINES</span>
                <h4>Important Cutoffs</h4>
              </div>

              <div className="deadlines-list">
                {upcomingDeadlines.map(deadline => (
                  <DeadlineCard key={deadline.id} entry={deadline} now={now} />
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  )
}

function LiveProgrammeCard({entry, now}: {entry: ScheduleEntry; now: Date}) {
  const isCompetition = entry.entry_type === 'sports_competition'
  const isManuallyLive = entry.manual_status === 'live'

  return (
    <article className="live-programme-card">
      <div className="live-card-top">
        <div className="live-indicator">
          <span className="live-dot" />
          <span>IN PROGRESS</span>
          {isManuallyLive && <span className="manual-flag">OFFICIAL START</span>}
        </div>
        <span className="live-type-label">
          {isCompetition ? 'SPORTS COMPETITION' : 'GENERAL PROGRAMME'}
        </span>
      </div>

      <div className="live-card-content">
        <h4 className="live-card-title">{entry.title}</h4>

        <div className="live-card-meta">
          <span className="meta-item">
            <span className="meta-icon" aria-hidden="true">⏱</span>
            <span>Started {formatTimeIST(entry.start_time, entry.start_at)}</span>
          </span>

          {entry.venue && (
            <span className="meta-item">
              <span className="meta-icon" aria-hidden="true">📍</span>
              <span>{entry.venue}</span>
            </span>
          )}

          {entry.round_session && (
            <span className="meta-item">
              <span className="meta-badge">{entry.round_session}</span>
            </span>
          )}
        </div>

        {entry.events && entry.events.length > 0 && (
          <div className="live-event-categories">
            {entry.events.map(ev => (
              <span key={ev.id} className="category-pill">
                Cat {ev.category} · {ev.name}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="live-card-footer">
        <Link href="/schedule" className="live-action-link">
          View Details & Schedule ↗
        </Link>
      </div>
    </article>
  )
}

function UpcomingProgrammeCard({
  entry,
  now,
  isNext
}: {
  entry: ScheduleEntry
  now: Date
  isNext: boolean
}) {
  const startDate = parseISTDate(entry.start_at)
  const countdown = startDate ? formatCountdown(startDate, now) : null

  return (
    <article className={`upcoming-card ${isNext ? 'is-nearest' : ''}`}>
      <div className="upcoming-left">
        <span className="upcoming-date">{formatDateIST(entry.scheduled_date)}</span>
        <h5 className="upcoming-title">{entry.title}</h5>
        <div className="upcoming-sub">
          <span>{formatTimeIST(entry.start_time, entry.start_at)}</span>
          {entry.venue && <span> · {entry.venue}</span>}
        </div>
      </div>

      <div className="upcoming-right">
        {countdown && !countdown.isExpired ? (
          <div className="countdown-box">
            <span className="countdown-label">STARTS IN</span>
            <span className="countdown-text tabular-nums">{countdown.text}</span>
          </div>
        ) : (
          <span className="tba-badge">TIME TBA</span>
        )}
      </div>
    </article>
  )
}

function DeadlineCard({entry, now}: {entry: ScheduleEntry; now: Date}) {
  const deadlineDate = parseISTDate(entry.deadline_at)
  const countdown = deadlineDate ? formatCountdown(deadlineDate, now) : null
  const isApproaching = entry.computed_status === 'deadline_approaching'

  return (
    <article className={`deadline-card ${isApproaching ? 'is-urgent' : ''}`}>
      <div className="deadline-details">
        <div className="deadline-status-pill">
          {isApproaching ? '⚠ CUTOFF APPROACHING' : 'UPCOMING CUTOFF'}
        </div>
        <h5 className="deadline-title">{entry.title}</h5>
        <span className="deadline-date-time">
          {formatDateIST(entry.scheduled_date)} at {formatTimeIST(entry.start_time, entry.deadline_at)}
        </span>
      </div>

      <div className="deadline-timer">
        {countdown && !countdown.isExpired ? (
          <div className="countdown-box deadline-countdown">
            <span className="countdown-label">CLOSES IN</span>
            <span className="countdown-text tabular-nums">{countdown.text}</span>
          </div>
        ) : (
          <span className="closed-badge">DEADLINE REACHED</span>
        )}
      </div>
    </article>
  )
}
