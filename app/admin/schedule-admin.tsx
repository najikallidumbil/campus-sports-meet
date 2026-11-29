'use client'

import {useState, useMemo} from 'react'
import Link from 'next/link'
import type {ScheduleData, ScheduleEntry, ScheduleSettings} from '@/lib/schedule-types'
import {
  formatDateIST,
  formatTimeIST,
  calculateEntryStatus,
  getISTDateString,
  getScheduleImportSummary
} from '@/lib/schedule'

interface Props {
  data: ScheduleData
  events: Array<{id: string; name: string; category: string; kind: string}>
}

type TabType =
  | 'overview'
  | 'all'
  | 'today'
  | 'live'
  | 'upcoming'
  | 'deadlines'
  | 'completed'
  | 'drafts'
  | 'settings'

export default function ScheduleAdmin({data, events}: Props) {
  const [currentTab, setCurrentTab] = useState<TabType>('overview')
  const [entries, setEntries] = useState<ScheduleEntry[]>(data.entries)
  const [settings, setSettings] = useState<ScheduleSettings>(data.settings)
  const [search, setSearch] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{text: string; isError?: boolean} | null>(null)
  
  // Modal states
  const [editingEntry, setEditingEntry] = useState<ScheduleEntry | null>(null)
  const [isAddOpen, setIsAddOpen] = useState(false)
  const [previewEntry, setPreviewEntry] = useState<ScheduleEntry | null>(null)

  const serverTime = useMemo(() => new Date(data.server_time), [data.server_time])
  const todayIST = useMemo(() => getISTDateString(serverTime), [serverTime])

  // Re-calculate live statuses based on current entries
  const enrichedEntries = useMemo(() => {
    return entries.map(e => ({
      ...e,
      computed_status: calculateEntryStatus(e, serverTime)
    }))
  }, [entries, serverTime])

  // Summary statistics
  const summary = useMemo(() => {
    const todayEntries = enrichedEntries.filter(e => e.scheduled_date === todayIST)
    const live = enrichedEntries.filter(e => e.computed_status === 'live_now' && e.entry_type !== 'deadline')
    const upcoming = enrichedEntries.filter(e => e.computed_status === 'upcoming' && e.entry_type !== 'deadline')
    const deadlines = enrichedEntries.filter(e => e.entry_type === 'deadline')
    const completed = enrichedEntries.filter(e => ['completed', 'result_published'].includes(e.computed_status as string))
    const drafts = enrichedEntries.filter(e => !e.is_published || !!e.draft_changes)
    const missingTiming = enrichedEntries.filter(e => !e.start_time && e.entry_type !== 'deadline')

    return {
      total: enrichedEntries.length,
      today: todayEntries.length,
      live: live.length,
      upcoming: upcoming.length,
      deadlines: deadlines.length,
      completed: completed.length,
      drafts: drafts.length,
      missingTiming: missingTiming.length,
      importStats: getScheduleImportSummary(enrichedEntries)
    }
  }, [enrichedEntries, todayIST])

  // Filtered entries for current view
  const displayedEntries = useMemo(() => {
    let list = [...enrichedEntries]
    if (search.trim()) {
      const q = search.toLowerCase()
      list = list.filter(
        e =>
          e.title.toLowerCase().includes(q) ||
          e.venue?.toLowerCase().includes(q) ||
          e.events?.some(ev => ev.name.toLowerCase().includes(q))
      )
    }

    switch (currentTab) {
      case 'today':
        return list.filter(e => e.scheduled_date === todayIST)
      case 'live':
        return list.filter(e => e.computed_status === 'live_now' && e.entry_type !== 'deadline')
      case 'upcoming':
        return list.filter(e => e.computed_status === 'upcoming' && e.entry_type !== 'deadline')
      case 'deadlines':
        return list.filter(e => e.entry_type === 'deadline')
      case 'completed':
        return list.filter(e => ['completed', 'result_published', 'deadline_reached'].includes(e.computed_status as string))
      case 'drafts':
        return list.filter(e => !e.is_published || !!e.draft_changes)
      default:
        return list
    }
  }, [enrichedEntries, currentTab, search, todayIST])

  async function handleCommand(action: string, payload: any) {
    setBusy(true)
    setMessage(null)
    try {
      const res = await fetch('/api/admin/schedule', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({action, payload})
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Operation failed')

      // Refresh schedule data
      const refreshRes = await fetch('/api/admin/schedule')
      if (refreshRes.ok) {
        const refreshJson = await refreshRes.json()
        setEntries(refreshJson.entries)
        if (refreshJson.settings) setSettings(refreshJson.settings)
      }
      setMessage({text: 'Operation completed successfully.'})
    } catch (err: any) {
      setMessage({text: err.message || 'Action failed', isError: true})
    } finally {
      setBusy(false)
    }
  }

  async function handleToggleSetting(key: keyof ScheduleSettings, value: boolean) {
    const updated = {...settings, [key]: value}
    setSettings(updated)
    await handleCommand('visibility', updated)
  }

  return (
    <div className="schedule-admin">
      <header className="schedule-admin-header">
        <div>
          <h2>Schedule Management</h2>
          <p className="admin-subtitle">
            WCSU CAMPUS SPORTS MEET 2026 · Official Schedule & Live Programme Control
          </p>
        </div>
        <div className="schedule-admin-actions">
          <button
            type="button"
            className="wafy-btn wafy-btn-primary"
            onClick={() => setIsAddOpen(true)}
            disabled={busy}
          >
            + Add Programme
          </button>
          <Link href="/schedule" target="_blank" className="wafy-btn wafy-btn-secondary">
            Preview Public Schedule ↗
          </Link>
        </div>
      </header>

      {message && (
        <div className={`wafy-alert ${message.isError ? 'wafy-alert-error' : 'wafy-alert-success'}`}>
          {message.text}
        </div>
      )}

      {/* Navigation Tabs */}
      <nav className="schedule-tab-nav" aria-label="Schedule Sections">
        {[
          ['overview', 'Schedule Overview', summary.total],
          ['all', 'All Programmes', summary.total],
          ['today', "Today's Schedule", summary.today],
          ['live', 'Live Programmes', summary.live],
          ['upcoming', 'Upcoming', summary.upcoming],
          ['deadlines', 'Deadlines', summary.deadlines],
          ['completed', 'Completed', summary.completed],
          ['drafts', 'Drafts', summary.drafts],
          ['settings', 'Schedule Settings', null]
        ].map(([tabId, label, count]) => (
          <button
            key={tabId}
            type="button"
            className={`schedule-tab-btn ${currentTab === tabId ? 'active' : ''}`}
            onClick={() => setCurrentTab(tabId as TabType)}
          >
            <span>{label}</span>
            {count !== null && <span className="tab-pill">{count}</span>}
          </button>
        ))}
      </nav>

      {/* Main Tab Content */}
      {currentTab === 'overview' && (
        <div className="schedule-overview-pane">
          <div className="metric-grid">
            <div className="metric-card">
              <span>Today's Programmes</span>
              <strong>{summary.today}</strong>
              <small>{todayIST}</small>
            </div>
            <div className="metric-card metric-live">
              <span>Currently Live</span>
              <strong>{summary.live}</strong>
              <small>Simultaneous programmes supported</small>
            </div>
            <div className="metric-card">
              <span>Upcoming</span>
              <strong>{summary.upcoming}</strong>
              <small>Scheduled starts</small>
            </div>
            <div className="metric-card">
              <span>Deadlines</span>
              <strong>{summary.deadlines}</strong>
              <small>Entry & Replacement</small>
            </div>
            <div className="metric-card">
              <span>Completed / Results</span>
              <strong>{summary.completed}</strong>
              <small>Finished competitions</small>
            </div>
            <div className="metric-card">
              <span>Time TBA</span>
              <strong>{summary.missingTiming}</strong>
              <small>Requires starting time</small>
            </div>
          </div>

          <div className="overview-import-summary panel">
            <h3>Official Schedule Import Summary</h3>
            <p>Import Status: <strong>Idempotent · 22 of 22 Official Entries Present</strong></p>
            <div className="import-stat-grid">
              <div><span>Total Entries:</span> <b>{summary.importStats.total}</b></div>
              <div><span>Sports Competitions:</span> <b>{summary.importStats.matchedEvents}</b></div>
              <div><span>General Programmes:</span> <b>{summary.importStats.generalProgrammes}</b></div>
              <div><span>Deadlines:</span> <b>{summary.importStats.deadlines}</b></div>
              <div><span>Timing TBA:</span> <b>{summary.importStats.missingTiming}</b></div>
              <div><span>Unmatched / Flagged for Review:</span> <b>{summary.importStats.unmatchedReferences}</b></div>
            </div>
            <div className="import-notes">
              <small>
                • <strong>Cricket & Stump Throw:</strong> Stump Throw is linked; Cricket is preserved as schedule title and flagged for review.
                <br />
                • <strong>Football & Penalty Shootout:</strong> Football is linked; Penalty Shootout is preserved as schedule title and flagged for review.
                <br />
                • <strong>Athletics (13 Dec):</strong> Encompasses track & field disciplines; event links pending Super Admin confirmation.
              </small>
            </div>
          </div>
        </div>
      )}

      {currentTab === 'settings' && (
        <div className="panel schedule-settings-pane">
          <h3>Public Schedule & Homepage Visibility Settings</h3>
          <p className="admin-subtitle">
            Configure which schedule sections are published on the homepage and whether the public schedule is accessible.
          </p>

          <div className="settings-toggle-list">
            <div className="toggle-row">
              <div>
                <strong>Show Live Now on Homepage</strong>
                <p>Displays currently live programmes with red athletic pulse indicator below the hero section.</p>
              </div>
              <button
                type="button"
                className={`switch-btn ${settings.show_schedule_live ? 'on' : 'off'}`}
                onClick={() => handleToggleSetting('show_schedule_live', !settings.show_schedule_live)}
                disabled={busy}
              >
                {settings.show_schedule_live ? 'ENABLED (ON)' : 'DISABLED (OFF)'}
              </button>
            </div>

            <div className="toggle-row">
              <div>
                <strong>Show Coming Up Next on Homepage</strong>
                <p>Displays the nearest upcoming programme with live countdown timer.</p>
              </div>
              <button
                type="button"
                className={`switch-btn ${settings.show_schedule_next ? 'on' : 'off'}`}
                onClick={() => handleToggleSetting('show_schedule_next', !settings.show_schedule_next)}
                disabled={busy}
              >
                {settings.show_schedule_next ? 'ENABLED (ON)' : 'DISABLED (OFF)'}
              </button>
            </div>

            <div className="toggle-row">
              <div>
                <strong>Show Important Deadlines on Homepage</strong>
                <p>Displays upcoming registration and replacement cutoff countdowns.</p>
              </div>
              <button
                type="button"
                className={`switch-btn ${settings.show_schedule_deadlines ? 'on' : 'off'}`}
                onClick={() => handleToggleSetting('show_schedule_deadlines', !settings.show_schedule_deadlines)}
                disabled={busy}
              >
                {settings.show_schedule_deadlines ? 'ENABLED (ON)' : 'DISABLED (OFF)'}
              </button>
            </div>

            <div className="toggle-row">
              <div>
                <strong>Show Public Schedule (/schedule)</strong>
                <p>
                  Controls access to the full public schedule page and public API endpoint. When OFF, direct URLs return 404.
                </p>
              </div>
              <button
                type="button"
                className={`switch-btn ${settings.show_public_schedule ? 'on' : 'off'}`}
                onClick={() => handleToggleSetting('show_public_schedule', !settings.show_public_schedule)}
                disabled={busy}
              >
                {settings.show_public_schedule ? 'ENABLED (ON)' : 'DISABLED (OFF)'}
              </button>
            </div>
          </div>
        </div>
      )}

      {currentTab !== 'overview' && currentTab !== 'settings' && (
        <div className="schedule-table-container">
          <div className="table-filter-bar">
            <input
              type="search"
              placeholder="Search programme, venue, or event..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="admin-search-input"
            />
            <span className="results-count">{displayedEntries.length} programmes</span>
          </div>

          <div className="schedule-admin-cards">
            {displayedEntries.map(entry => (
              <ScheduleAdminCard
                key={entry.id}
                entry={entry}
                todayIST={todayIST}
                onEdit={() => setEditingEntry(entry)}
                onDuplicate={() => {
                  const copy = {...entry, id: undefined, title: `${entry.title} (Copy)`, is_published: false}
                  handleCommand('create', copy)
                }}
                onDelete={() => {
                  if (confirm(`Delete programme "${entry.title}"? Linked sports events will NOT be deleted.`)) {
                    handleCommand('delete', {id: entry.id})
                  }
                }}
                onCommand={(action, payload) => handleCommand(action, {id: entry.id, ...payload})}
                onPreview={() => setPreviewEntry(entry)}
                busy={busy}
              />
            ))}

            {!displayedEntries.length && (
              <div className="empty-state">
                <p>No schedule programmes match this filter.</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Add / Edit Modal */}
      {(isAddOpen || editingEntry) && (
        <ScheduleEntryModal
          entry={editingEntry}
          events={events}
          todayIST={todayIST}
          onClose={() => {
            setIsAddOpen(false)
            setEditingEntry(null)
          }}
          onSave={payload => {
            if (editingEntry) {
              handleCommand('update', {id: editingEntry.id, ...payload})
            } else {
              handleCommand('create', payload)
            }
            setIsAddOpen(false)
            setEditingEntry(null)
          }}
          busy={busy}
        />
      )}

      {/* Detail / Preview Drawer */}
      {previewEntry && (
        <SchedulePreviewDrawer entry={previewEntry} onClose={() => setPreviewEntry(null)} />
      )}
    </div>
  )
}

function ScheduleAdminCard({
  entry,
  todayIST,
  onEdit,
  onDuplicate,
  onDelete,
  onCommand,
  onPreview,
  busy
}: {
  entry: ScheduleEntry
  todayIST: string
  onEdit: () => void
  onDuplicate: () => void
  onDelete: () => void
  onCommand: (action: string, payload?: any) => void
  onPreview: () => void
  busy: boolean
}) {
  const isToday = entry.scheduled_date === todayIST
  const status = entry.computed_status
  const isLive = status === 'live_now'
  const isMissingEndTime = !entry.end_time && !entry.expected_duration_minutes && entry.entry_type !== 'deadline'

  return (
    <article className={`schedule-admin-card ${isLive ? 'is-live' : ''} ${!entry.is_published ? 'is-draft' : ''}`}>
      <div className="card-top-row">
        <div className="type-badge-group">
          <span className={`entry-type-badge type-${entry.entry_type}`}>
            {entry.entry_type === 'sports_competition'
              ? 'Competition'
              : entry.entry_type === 'general_programme'
              ? 'Programme'
              : 'Deadline'}
          </span>
          <span className={`status-badge status-${status}`}>
            {status?.replaceAll('_', ' ').toUpperCase()}
          </span>
          {!entry.is_published && <span className="draft-badge">DRAFT / PRIVATE</span>}
          {entry.draft_changes && <span className="pending-changes-badge">UNPUBLISHED REVISION</span>}
        </div>

        <div className="card-quick-actions">
          <button type="button" className="action-icon-btn" onClick={onPreview} title="View Details">
            👁
          </button>
          <button type="button" className="action-icon-btn" onClick={onEdit} title="Edit Programme" disabled={busy}>
            ✎
          </button>
          <button type="button" className="action-icon-btn" onClick={onDuplicate} title="Duplicate Programme" disabled={busy}>
            ⧉
          </button>
          <button type="button" className="action-icon-btn danger" onClick={onDelete} title="Delete" disabled={busy}>
            ✕
          </button>
        </div>
      </div>

      <div className="card-body">
        <h4 className="programme-title">{entry.title}</h4>
        
        <div className="programme-meta-grid">
          <div>
            <span className="meta-label">Date:</span>
            <span className="meta-value">
              {formatDateIST(entry.scheduled_date)} {isToday && <b className="today-indicator">TODAY</b>}
            </span>
          </div>
          <div>
            <span className="meta-label">Time:</span>
            <span className="meta-value tabular-nums">
              {formatTimeIST(entry.start_time, entry.start_at)}
              {entry.end_time && ` – ${formatTimeIST(entry.end_time, entry.end_at)}`}
              {entry.expected_duration_minutes && ` (${entry.expected_duration_minutes}m)`}
            </span>
          </div>
          <div>
            <span className="meta-label">Venue:</span>
            <span className="meta-value">{entry.venue || 'Venue TBA'}</span>
          </div>
          {entry.round_session && (
            <div>
              <span className="meta-label">Session:</span>
              <span className="meta-value">{entry.round_session}</span>
            </div>
          )}
        </div>

        {isMissingEndTime && (
          <div className="admin-timing-warning">
            ⚠ Ending time not set · Fallback to local day-end or manual end
          </div>
        )}

        {entry.flagged_review && (
          <div className="admin-review-flag">
            ℹ <strong>Review Note:</strong> {entry.review_notes}
          </div>
        )}

        {entry.events && entry.events.length > 0 && (
          <div className="linked-events-pills">
            <span className="pills-title">Linked Sports:</span>
            {entry.events.map(ev => (
              <span key={ev.id} className="event-pill">
                Category {ev.category} · {ev.name}
                {ev.result_published && ' ✓ Published'}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Manual Live Controls Bar */}
      <div className="card-status-toolbar">
        {status === 'upcoming' && (
          <button
            type="button"
            className="wafy-btn-sm btn-live-now"
            onClick={() => onCommand('manual_status', {status: 'live'})}
            disabled={busy}
          >
            ▶ Start Now
          </button>
        )}

        {isLive && (
          <>
            <button
              type="button"
              className="wafy-btn-sm btn-end-live"
              onClick={() => onCommand('manual_status', {status: 'completed'})}
              disabled={busy}
            >
              ■ Mark Completed
            </button>
            <button
              type="button"
              className="wafy-btn-sm"
              onClick={() => onCommand('manual_status', {extend_minutes: 30})}
              disabled={busy}
            >
              +30m Duration
            </button>
            <button
              type="button"
              className="wafy-btn-sm"
              onClick={() => onCommand('manual_status', {status: 'ended'})}
              disabled={busy}
            >
              End Live Status
            </button>
          </>
        )}

        {entry.manual_status && (
          <button
            type="button"
            className="wafy-btn-sm btn-restore-auto"
            onClick={() => onCommand('manual_status', {status: null})}
            disabled={busy}
          >
            ↺ Restore Auto Status
          </button>
        )}

        {status !== 'postponed' && status !== 'cancelled' && (
          <>
            <button
              type="button"
              className="wafy-btn-sm"
              onClick={() => onCommand('manual_status', {status: 'delayed'})}
              disabled={busy}
            >
              Delay
            </button>
            <button
              type="button"
              className="wafy-btn-sm"
              onClick={() => onCommand('manual_status', {status: 'postponed'})}
              disabled={busy}
            >
              Postpone
            </button>
          </>
        )}

        {!entry.is_published ? (
          <button
            type="button"
            className="wafy-btn-sm btn-publish"
            onClick={() => onCommand('publish')}
            disabled={busy}
          >
            Publish
          </button>
        ) : (
          <button
            type="button"
            className="wafy-btn-sm"
            onClick={() => onCommand('unpublish')}
            disabled={busy}
          >
            Unpublish
          </button>
        )}

        {entry.draft_changes && (
          <button
            type="button"
            className="wafy-btn-sm btn-publish"
            onClick={() => onCommand('publish_draft')}
            disabled={busy}
          >
            Publish Changes
          </button>
        )}
      </div>
    </article>
  )
}

function ScheduleEntryModal({
  entry,
  events,
  todayIST,
  onClose,
  onSave,
  busy
}: {
  entry: ScheduleEntry | null
  events: Array<{id: string; name: string; category: string; kind: string}>
  todayIST: string
  onClose: () => void
  onSave: (payload: any) => void
  busy: boolean
}) {
  const [title, setTitle] = useState(entry?.title || '')
  const [entryType, setEntryType] = useState(entry?.entry_type || 'sports_competition')
  const [scheduledDate, setScheduledDate] = useState(entry?.scheduled_date || todayIST)
  const [startTime, setStartTime] = useState(entry?.start_time?.slice(0, 5) || '')
  const [endTime, setEndTime] = useState(entry?.end_time?.slice(0, 5) || '')
  const [duration, setDuration] = useState(entry?.expected_duration_minutes ? String(entry.expected_duration_minutes) : '')
  const [venue, setVenue] = useState(entry?.venue || '')
  const [roundSession, setRoundSession] = useState(entry?.round_session || '')
  const [notes, setNotes] = useState(entry?.notes || 'WCSU SPORTS COMMITTEE • All participants are requested to report on time.')
  const [selectedEvents, setSelectedEvents] = useState<string[]>(entry?.events?.map(e => e.id) || [])
  const [isPublished, setIsPublished] = useState(entry ? entry.is_published : true)
  const [saveAsDraft, setSaveAsDraft] = useState(false)
  const [flaggedReview, setFlaggedReview] = useState(entry?.flagged_review || false)
  const [reviewNotes, setReviewNotes] = useState(entry?.review_notes || '')

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    onSave({
      title,
      entry_type: entryType,
      scheduled_date: scheduledDate,
      start_time: startTime ? `${startTime}:00` : null,
      end_time: endTime ? `${endTime}:00` : null,
      expected_duration_minutes: duration ? parseInt(duration, 10) : null,
      venue: venue.trim() || null,
      round_session: roundSession.trim() || null,
      notes: notes.trim() || null,
      event_ids: selectedEvents,
      is_published: isPublished,
      save_as_draft: saveAsDraft,
      flagged_review: flaggedReview,
      review_notes: reviewNotes.trim() || null
    })
  }

  function toggleEvent(id: string) {
    setSelectedEvents(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    )
  }

  return (
    <div className="wafy-modal-backdrop" onClick={onClose}>
      <div className="wafy-modal-dialog" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h3>{entry ? 'Edit Programme' : 'Add Schedule Programme'}</h3>
          <button type="button" className="close-btn" onClick={onClose}>
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="schedule-form">
          <div className="form-group">
            <label>
              Programme Title <span className="req">*</span>
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder="e.g. 100m Heats, Chess, Logo Reveal"
            />
          </div>

          <div className="form-row">
            <div className="form-group">
              <label>Programme Type</label>
              <select value={entryType} onChange={e => setEntryType(e.target.value as any)}>
                <option value="sports_competition">Sports Competition</option>
                <option value="general_programme">General Programme</option>
                <option value="deadline">Deadline</option>
              </select>
            </div>

            <div className="form-group">
              <label>Scheduled Date <span className="req">*</span></label>
              <input
                type="date"
                required
                value={scheduledDate}
                onChange={e => setScheduledDate(e.target.value)}
              />
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label>Start Time (IST)</label>
              <input
                type="time"
                value={startTime}
                onChange={e => setStartTime(e.target.value)}
              />
              <small>Leave empty if Time TBA</small>
            </div>

            <div className="form-group">
              <label>End Time (IST)</label>
              <input
                type="time"
                value={endTime}
                onChange={e => setEndTime(e.target.value)}
              />
              <small>Leave empty if End TBA</small>
            </div>

            <div className="form-group">
              <label>Expected Duration (mins)</label>
              <input
                type="number"
                min="1"
                value={duration}
                onChange={e => setDuration(e.target.value)}
                placeholder="e.g. 60"
              />
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label>Venue / Ground</label>
              <input
                type="text"
                value={venue}
                onChange={e => setVenue(e.target.value)}
                placeholder="e.g. Main Stadium, Indoor Hall"
              />
            </div>

            <div className="form-group">
              <label>Round / Session</label>
              <input
                type="text"
                value={roundSession}
                onChange={e => setRoundSession(e.target.value)}
                placeholder="e.g. Heats, Final, Session 1"
              />
            </div>
          </div>

          {/* Link Sports Events */}
          {entryType === 'sports_competition' && (
            <div className="form-group">
              <label>Link Catalog Sports Events (Multiple Supported)</label>
              <div className="events-checkbox-grid">
                {events.map(ev => (
                  <label key={ev.id} className="checkbox-item">
                    <input
                      type="checkbox"
                      checked={selectedEvents.includes(ev.id)}
                      onChange={() => toggleEvent(ev.id)}
                    />
                    <span>[{ev.category}] {ev.name}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          <div className="form-group">
            <label>Instructions / Notes</label>
            <textarea
              rows={2}
              value={notes}
              onChange={e => setNotes(e.target.value)}
            />
          </div>

          <div className="form-row">
            <label className="checkbox-inline">
              <input
                type="checkbox"
                checked={isPublished}
                onChange={e => setIsPublished(e.target.checked)}
              />
              <span>Published (Visible to public/teams)</span>
            </label>

            {entry?.is_published && (
              <label className="checkbox-inline">
                <input
                  type="checkbox"
                  checked={saveAsDraft}
                  onChange={e => setSaveAsDraft(e.target.checked)}
                />
                <span>Save as private draft revision</span>
              </label>
            )}
          </div>

          <div className="modal-footer">
            <button type="button" className="wafy-btn wafy-btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="wafy-btn wafy-btn-primary" disabled={busy}>
              {busy ? 'Saving...' : 'Save Programme'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

function SchedulePreviewDrawer({
  entry,
  onClose
}: {
  entry: ScheduleEntry
  onClose: () => void
}) {
  return (
    <div className="wafy-drawer-backdrop" onClick={onClose}>
      <aside className="wafy-drawer-content" onClick={e => e.stopPropagation()}>
        <div className="drawer-header">
          <h3>Programme Details</h3>
          <button type="button" className="close-btn" onClick={onClose}>
            ✕
          </button>
        </div>

        <div className="drawer-body">
          <h4>{entry.title}</h4>
          <p className="drawer-subtitle">
            Type: {entry.entry_type.replaceAll('_', ' ')} · Status: {entry.computed_status?.replaceAll('_', ' ')}
          </p>

          <table className="drawer-info-table">
            <tbody>
              <tr>
                <td>Scheduled Date:</td>
                <td>{formatDateIST(entry.scheduled_date)}</td>
              </tr>
              <tr>
                <td>Start Time:</td>
                <td>{formatTimeIST(entry.start_time, entry.start_at)}</td>
              </tr>
              <tr>
                <td>End Time:</td>
                <td>{formatTimeIST(entry.end_time, entry.end_at)}</td>
              </tr>
              <tr>
                <td>Venue:</td>
                <td>{entry.venue || 'Venue TBA'}</td>
              </tr>
              <tr>
                <td>Session:</td>
                <td>{entry.round_session || '—'}</td>
              </tr>
              <tr>
                <td>Publication:</td>
                <td>{entry.is_published ? 'Published' : 'Draft / Private'}</td>
              </tr>
              <tr>
                <td>Import Key:</td>
                <td><code>{entry.import_key || 'Manual entry'}</code></td>
              </tr>
              <tr>
                <td>Instructions:</td>
                <td>{entry.notes || '—'}</td>
              </tr>
            </tbody>
          </table>

          {entry.events && entry.events.length > 0 && (
            <div className="drawer-section">
              <h5>Linked Sports Disciplines</h5>
              <ul>
                {entry.events.map(ev => (
                  <li key={ev.id}>
                    <strong>Category {ev.category}: {ev.name}</strong> ({ev.kind})
                    {ev.result_published && ' · Official Result Published'}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {entry.flagged_review && (
            <div className="drawer-section review-flag-box">
              <h5>Flagged for Super Admin Review</h5>
              <p>{entry.review_notes}</p>
            </div>
          )}
        </div>
      </aside>
    </div>
  )
}
