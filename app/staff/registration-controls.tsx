'use client'
import { useEffect, useState, useTransition, useMemo, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import type { Dashboard, RegistrationControl, RegistrationStatus, SportEvent } from '@/lib/types'
import {
  windowOpen,
  getEffectiveRegistrationStatus
} from '@/lib/registration-policy'
import { teamRegistration } from './registration'

type Submit = (e: FormEvent<HTMLFormElement>, action: string) => void

function nextClosedStatus(prev?: RegistrationStatus | null): RegistrationStatus {
  if (prev === 'event_completed') return 'event_completed'
  if (prev === 'coming_soon') return 'coming_soon'
  if (prev === 'replacement_open' || prev === 'replacement_closed') return 'replacement_closed'
  return 'registration_closed'
}

function nextBulkStatus(prev: RegistrationStatus | null | undefined, open: boolean): RegistrationStatus {
  if (open) return 'registration_open'
  return nextClosedStatus(prev)
}

const ist = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23'
})

function localTime(at: string | null) {
  return at ? ist.format(new Date(at)).replace(' ', 'T') : ''
}

export default function RegistrationControls({
  data,
  submit: parentSubmit,
  busy: parentBusy
}: {
  data: Dashboard
  submit: Submit
  busy: boolean
}) {
  const router = useRouter()
  const [, startTransition] = useTransition()
  const [activePendingTarget, setActivePendingTarget] = useState<string | null>(null)
  const [localMessage, setLocalMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null)
  const [localControls, setLocalControls] = useState<RegistrationControl[]>(data.controls)
  const [localEvents, setLocalEvents] = useState<SportEvent[]>(data.events)

  useEffect(() => {
    setLocalControls(data.controls)
  }, [data.controls])

  useEffect(() => {
    setLocalEvents(data.events)
  }, [data.events])

  const effectiveData = useMemo(
    () => ({ ...data, controls: localControls, events: localEvents }),
    [data, localControls, localEvents]
  )

  // Filters, view mode & selection state for Level 3 (Event Controls)
  const [categoryFilter, setCategoryFilter] = useState<string>('')
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [searchTerm, setSearchTerm] = useState<string>('')
  const [selectedEventIds, setSelectedEventIds] = useState<Set<string>>(new Set())
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards')
  const [showMasterSchedule, setShowMasterSchedule] = useState(false)

  // Quick notification helper
  function flash(text: string, type: 'success' | 'error' = 'success') {
    setLocalMessage({ text, type })
    setTimeout(() => {
      setLocalMessage(current => (current?.text === text ? null : current))
    }, 5000)
  }

  // Independent single-target action
  async function updateSingleControl(
    scope: 'global' | 'category' | 'event',
    target: string,
    open: boolean,
    customDates?: { opens_at?: string; closes_at?: string; registration_status?: RegistrationStatus }
  ) {
    const key = `${scope}:${target}`
    setActivePendingTarget(key)
    try {
      const payload: Record<string, any> = {
        action: 'registration_control',
        scope,
        target,
        registration_open: String(open)
      }
      if (customDates) {
        if (customDates.opens_at !== undefined) payload.opens_at = customDates.opens_at
        if (customDates.closes_at !== undefined) payload.closes_at = customDates.closes_at
        if (customDates.registration_status !== undefined) {
          payload.registration_status = customDates.registration_status
        }
      }

      const res = await fetch('/api/manage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      })

      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || 'Failed to update registration setting.')
      }

      // Immediately update local state for instant UI feedback
      if (scope === 'event') {
        const existingEvent = localEvents.find(e => e.id === target)
        const nextStatus: RegistrationStatus =
          customDates?.registration_status ??
          (open ? 'registration_open' : nextClosedStatus(existingEvent?.registration_status))
        const nextOpen = nextStatus === 'registration_open' || nextStatus === 'replacement_open'

        setLocalEvents(prev =>
          prev.map(ev =>
            ev.id === target
              ? { ...ev, registration_open: nextOpen, registration_status: nextStatus }
              : ev
          )
        )
        setLocalControls(prev => {
          const idx = prev.findIndex(c => c.scope === 'event' && c.target === target)
          const base = idx >= 0 ? prev[idx] : { scope: 'event' as const, target, registration_open: nextOpen, opens_at: null, closes_at: null }
          const updated: RegistrationControl = {
            ...base,
            registration_open: customDates?.opens_at !== undefined || customDates?.closes_at !== undefined ? open : nextOpen,
            registration_status: nextStatus,
            opens_at: customDates?.opens_at !== undefined ? (customDates.opens_at ? `${customDates.opens_at}:00+05:30` : null) : base.opens_at,
            closes_at: customDates?.closes_at !== undefined ? (customDates.closes_at ? `${customDates.closes_at}:00+05:30` : null) : base.closes_at
          }
          if (idx >= 0) return prev.map((c, i) => (i === idx ? updated : c))
          return [...prev, updated]
        })
      } else {
        setLocalControls(prev => {
          const idx = prev.findIndex(c => c.scope === scope && c.target === target)
          const base = idx >= 0 ? prev[idx] : { scope, target, registration_open: open, opens_at: null, closes_at: null }
          const updated: RegistrationControl = {
            ...base,
            registration_open: open,
            opens_at: customDates?.opens_at !== undefined ? (customDates.opens_at ? `${customDates.opens_at}:00+05:30` : null) : base.opens_at,
            closes_at: customDates?.closes_at !== undefined ? (customDates.closes_at ? `${customDates.closes_at}:00+05:30` : null) : base.closes_at
          }
          if (idx >= 0) return prev.map((c, i) => (i === idx ? updated : c))
          return [...prev, updated]
        })
      }

      const statusLabels: Record<RegistrationStatus, string> = {
        coming_soon: 'Coming Soon',
        registration_open: 'Registration Open',
        registration_closed: 'Registration Closed',
        replacement_open: 'Replacement Open',
        replacement_closed: 'Replacement Closed',
        event_completed: 'Event Completed'
      }

      flash(
        scope === 'global'
          ? `Global master switch ${open ? 'opened' : 'closed'}.`
          : scope === 'category'
          ? `Category ${target} switch ${open ? 'opened' : 'closed'}.`
          : customDates?.registration_status
          ? `Event status set to ${statusLabels[customDates.registration_status]}.`
          : `Event registration ${open ? 'unlocked' : 'locked'}.`
      )

      startTransition(() => {
        router.refresh()
      })
    } catch (err: any) {
      flash(err.message || 'Request failed.', 'error')
    } finally {
      setActivePendingTarget(null)
    }
  }

  async function ensureSwitchOpen(scope: 'global' | 'category', target: string) {
    const res = await fetch('/api/manage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'registration_control',
        scope,
        target,
        registration_open: 'true'
      })
    })
    if (!res.ok) {
      const err = await res.json().catch(() => ({}))
      throw new Error(err.error || `Failed to open ${scope} switch.`)
    }
    setLocalControls(prev =>
      prev.map(c => (c.scope === scope && c.target === target ? { ...c, registration_open: true } : c))
    )
  }

  // Bulk event action (Global Lock/Unlock, Category Lock/Unlock, Selected Lock/Unlock)
  async function executeBulkEventAction(
    mode: 'all' | 'category' | 'selected',
    open: boolean,
    options?: { category?: string; event_ids?: string[] }
  ) {
    const key = mode === 'category' ? `bulk:category:${options?.category}` : `bulk:${mode}`
    setActivePendingTarget(key)
    try {
      // If unlocking globally or by category, ensure higher-level master/category switches aren't blocking
      if (open) {
        if (!globalControl.registration_open) {
          await ensureSwitchOpen('global', 'meet')
        }
        if (mode === 'all') {
          for (const cat of categoryControls) {
            if (!cat.registration_open) await ensureSwitchOpen('category', cat.target)
          }
        } else if (mode === 'category' && options?.category) {
          const catCtrl = categoryControls.find(c => c.target === options.category)
          if (catCtrl && !catCtrl.registration_open) {
            await ensureSwitchOpen('category', options.category)
          }
        } else if (mode === 'selected' && options?.event_ids?.length) {
          const selectedCats = new Set(
            localEvents.filter(e => options.event_ids?.includes(e.id)).map(e => e.category)
          )
          for (const cat of selectedCats) {
            const catCtrl = categoryControls.find(c => c.target === cat)
            if (catCtrl && !catCtrl.registration_open) {
              await ensureSwitchOpen('category', cat)
            }
          }
        }
      }

      const res = await fetch('/api/manage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'bulk_event_registration',
          mode,
          registration_open: open,
          category: options?.category,
          event_ids: options?.event_ids
        })
      })

      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || 'Failed to execute bulk registration action.')
      }

      const matchesTarget = (ev: SportEvent) =>
        mode === 'all' ||
        (mode === 'category' && ev.category === options?.category) ||
        (mode === 'selected' && Boolean(options?.event_ids?.includes(ev.id)))

      const affectedIds = new Set(localEvents.filter(matchesTarget).map(e => e.id))

      setLocalEvents(prev =>
        prev.map(ev =>
          affectedIds.has(ev.id)
            ? {
                ...ev,
                registration_open: open,
                registration_status: nextBulkStatus(ev.registration_status, open)
              }
            : ev
        )
      )
      setLocalControls(prev => {
        const updatedIds = new Set<string>()
        const next = prev.map(c => {
          if (c.scope === 'event' && affectedIds.has(c.target)) {
            updatedIds.add(c.target)
            const nextStatus = nextBulkStatus(c.registration_status, open)
            return { ...c, registration_open: open, registration_status: nextStatus }
          }
          return c
        })
        for (const ev of localEvents) {
          if (affectedIds.has(ev.id) && !updatedIds.has(ev.id)) {
            next.push({
              scope: 'event',
              target: ev.id,
              registration_open: open,
              registration_status: nextBulkStatus(ev.registration_status, open),
              opens_at: null,
              closes_at: null
            })
          }
        }
        return next
      })

      flash(
        mode === 'all'
          ? `All events ${open ? 'unlocked' : 'locked'}.`
          : mode === 'category'
          ? `All Category ${options?.category} events ${open ? 'unlocked' : 'locked'}.`
          : `${options?.event_ids?.length ?? 0} selected event(s) ${open ? 'unlocked' : 'locked'}.`
      )

      if (mode === 'selected') {
        setSelectedEventIds(new Set())
      }

      startTransition(() => {
        router.refresh()
      })
    } catch (err: any) {
      flash(err.message || 'Bulk update failed.', 'error')
    } finally {
      setActivePendingTarget(null)
    }
  }

  // Global control lookup
  const globalControl = localControls.find(c => c.scope === 'global') || {
    scope: 'global' as const,
    target: 'meet',
    registration_open: true,
    opens_at: null,
    closes_at: null
  }

  // Category controls lookup
  const categoryControls = (['A', 'B', 'C'] as const).map(cat => {
    return (
      localControls.find(c => c.scope === 'category' && c.target === cat) || {
        scope: 'category' as const,
        target: cat,
        registration_open: true,
        opens_at: null,
        closes_at: null
      }
    )
  })

  // Precompute effective status for all events
  const eventStates = useMemo(() => {
    return localEvents.map(event => {
      const c = localControls.find(ctrl => ctrl.scope === 'event' && ctrl.target === event.id) || {
        scope: 'event' as const,
        target: event.id,
        registration_open: event.registration_open ?? false,
        opens_at: null,
        closes_at: null
      }
      const eff = getEffectiveRegistrationStatus(effectiveData, event)
      const registeredCount = effectiveData.members.filter(m => m.event_id === event.id).length
      return { event, control: c, eff, registeredCount }
    })
  }, [effectiveData, localControls, localEvents])

  // Filtered events
  const filteredEvents = useMemo(() => {
    const term = searchTerm.trim().toLowerCase()
    return eventStates.filter(({ event, control, eff }) => {
      if (categoryFilter && event.category !== categoryFilter) return false
      if (term && !event.name.toLowerCase().includes(term)) return false

      if (statusFilter === 'open' && !eff.isOpen) return false
      if (statusFilter === 'closed' && control.registration_open) return false
      if (statusFilter === 'blocked' && (eff.isOpen || eff.statusText !== 'Blocked')) return false
      if (
        ['coming_soon', 'registration_open', 'registration_closed', 'replacement_open', 'replacement_closed', 'event_completed'].includes(statusFilter) &&
        eff.lifecycleStatus !== statusFilter
      ) {
        return false
      }

      return true
    })
  }, [eventStates, categoryFilter, searchTerm, statusFilter])

  // Count breakdowns
  const totalOpenEvents = eventStates.filter(s => s.eff.isOpen).length
  const totalClosedStored = eventStates.filter(s => !s.control.registration_open).length
  const totalBlocked = eventStates.filter(s => !s.eff.isOpen && s.eff.statusText === 'Blocked').length

  // Toggle selection
  function toggleSelectEvent(id: string) {
    setSelectedEventIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function selectAllVisible() {
    setSelectedEventIds(new Set(filteredEvents.map(e => e.event.id)))
  }

  function deselectAll() {
    setSelectedEventIds(new Set())
  }

  const allVisibleSelected =
    filteredEvents.length > 0 && filteredEvents.every(e => selectedEventIds.has(e.event.id))

  const isBulkPending = Boolean(
    activePendingTarget &&
      (activePendingTarget.startsWith('bulk:') ||
        activePendingTarget.startsWith('global:') ||
        activePendingTarget.startsWith('category:'))
  )

  return (
    <fieldset
      disabled={parentBusy}
      className="competition reg-control-wrapper"
      id="registration-control"
      style={{ border: 'none', padding: 0, margin: 0 }}
    >
      {/* Toast Notification */}
      {localMessage && (
        <div
          role="status"
          className={`reg-toast-msg ${localMessage.type}`}
        >
          {localMessage.text}
        </div>
      )}

      {/* =========================================================================
          EXECUTIVE MASTER BAR: LEVEL 1 (GLOBAL) & LEVEL 2 (CATEGORIES)
          ========================================================================= */}
      <section className="reg-master-overview-bar">
        <div className="master-bar-main">
          {/* Global Lock / Unlock Tile */}
          <div className="master-tile global-tile">
            <div className="tile-header">
              <span className="tile-level-tag">Level 1 · Global Lock &amp; Unlock</span>
              <span className="timezone-tag">Asia/Kolkata (IST)</span>
            </div>
            <div className="tile-content">
              <div className="tile-title-row">
                <h3 className="tile-title">Global Registration</h3>
                <span className={`status-pill-badge ${globalControl.registration_open && totalOpenEvents > 0 ? 'open' : 'closed'}`}>
                  {!globalControl.registration_open
                    ? '○ Master LOCKED'
                    : totalOpenEvents === localEvents.length && localEvents.length > 0
                    ? `● All ${localEvents.length} Unlocked`
                    : totalOpenEvents === 0
                    ? '○ All Locked'
                    : `◐ ${totalOpenEvents} / ${localEvents.length} Unlocked`}
                </span>
              </div>
              <p className="tile-hint">
                Window: <strong>{windowOpen(globalControl) ? 'Active' : 'Closed / Inactive'}</strong>
                {globalControl.closes_at && (
                  <span> · Closes {ist.format(new Date(globalControl.closes_at))} IST</span>
                )}
              </p>
            </div>
            <div className="tile-actions" style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {!globalControl.registration_open && (
                <button
                  type="button"
                  className="btn-primary-sm"
                  disabled={activePendingTarget === 'global:meet'}
                  onClick={() => updateSingleControl('global', 'meet', true)}
                >
                  {activePendingTarget === 'global:meet' ? 'Unblocking...' : 'Unblock Master'}
                </button>
              )}
              <button
                type="button"
                className="btn-primary-sm"
                disabled={activePendingTarget === 'bulk:all'}
                onClick={() => {
                  if (confirm(`Unlock ALL ${localEvents.length} events? You can still lock individual events afterward.`)) {
                    executeBulkEventAction('all', true)
                  }
                }}
              >
                {activePendingTarget === 'bulk:all' ? 'Updating...' : 'Global Unlock'}
              </button>
              <button
                type="button"
                className="btn-danger-sm"
                disabled={activePendingTarget === 'bulk:all'}
                onClick={() => {
                  if (confirm(`Lock ALL ${localEvents.length} events? You can still unlock individual events afterward.`)) {
                    executeBulkEventAction('all', false)
                  }
                }}
              >
                {activePendingTarget === 'bulk:all' ? 'Updating...' : 'Global Lock'}
              </button>
            </div>
          </div>

          {/* Category Lock / Unlock Grid */}
          <div className="master-tile categories-tile">
            <div className="tile-header">
              <span className="tile-level-tag">Level 2 · Category Lock &amp; Unlock</span>
              <button
                type="button"
                className="toggle-schedule-btn"
                onClick={() => setShowMasterSchedule(!showMasterSchedule)}
              >
                {showMasterSchedule ? '▲ Hide Schedules' : '▼ Schedule Windows'}
              </button>
            </div>
            <div className="category-chips-row">
              {categoryControls.map(c => {
                const isCatPending =
                  activePendingTarget === `category:${c.target}` ||
                  activePendingTarget === `bulk:category:${c.target}`
                const catEvents = eventStates.filter(s => s.event.category === c.target)
                const catOpenCount = catEvents.filter(s => s.eff.isOpen).length
                const allCatOpen = catEvents.length > 0 && catOpenCount === catEvents.length
                return (
                  <div key={`cat-${c.target}`} className="cat-switch-chip">
                    <div className="cat-chip-info">
                      <strong className="cat-name">Category {c.target}</strong>
                      <span className={`cat-pill-status ${c.registration_open && catOpenCount > 0 ? 'on' : 'off'}`}>
                        {!c.registration_open ? 'BLOCKED' : `${catOpenCount}/${catEvents.length} OPEN`}
                      </span>
                    </div>
                    <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                      {!c.registration_open && (
                        <button
                          type="button"
                          disabled={isCatPending}
                          className="cat-action-btn btn-open-cat"
                          onClick={() => updateSingleControl('category', c.target, true)}
                        >
                          Unblock
                        </button>
                      )}
                      {!allCatOpen && (
                        <button
                          type="button"
                          disabled={isCatPending}
                          className="cat-action-btn btn-open-cat"
                          onClick={() => {
                            if (confirm(`Unlock all Category ${c.target} events?`)) {
                              executeBulkEventAction('category', true, { category: c.target })
                            }
                          }}
                        >
                          {isCatPending ? '...' : 'Unlock'}
                        </button>
                      )}
                      {catOpenCount > 0 && (
                        <button
                          type="button"
                          disabled={isCatPending}
                          className="cat-action-btn btn-close-cat"
                          onClick={() => {
                            if (confirm(`Lock all Category ${c.target} events? You can still unlock individual events.`)) {
                              executeBulkEventAction('category', false, { category: c.target })
                            }
                          }}
                        >
                          {isCatPending ? '...' : 'Lock'}
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>

        {/* Collapsible Master & Category Schedule Windows */}
        {showMasterSchedule && (
          <div className="master-schedule-drawer">
            <div className="schedule-drawer-inner">
              <div className="schedule-form-block">
                <strong>Global Schedule Window:</strong>
                <form
                  className="inline-date-form"
                  onSubmit={e => {
                    e.preventDefault()
                    const fd = new FormData(e.currentTarget)
                    updateSingleControl('global', 'meet', globalControl.registration_open, {
                      opens_at: String(fd.get('opens_at') || ''),
                      closes_at: String(fd.get('closes_at') || '')
                    })
                  }}
                >
                  <label>
                    <span>Opens</span>
                    <input type="datetime-local" name="opens_at" defaultValue={localTime(globalControl.opens_at)} />
                  </label>
                  <label>
                    <span>Closes</span>
                    <input type="datetime-local" name="closes_at" defaultValue={localTime(globalControl.closes_at)} />
                  </label>
                  <button type="submit" disabled={activePendingTarget === 'global:meet'}>Save Global</button>
                </form>
              </div>

              <div className="schedule-cats-grid">
                {categoryControls.map(c => (
                  <form
                    key={c.target}
                    className="inline-date-form cat-form"
                    onSubmit={e => {
                      e.preventDefault()
                      const fd = new FormData(e.currentTarget)
                      updateSingleControl('category', c.target, c.registration_open, {
                        opens_at: String(fd.get('opens_at') || ''),
                        closes_at: String(fd.get('closes_at') || '')
                      })
                    }}
                  >
                    <strong>Cat {c.target} Window:</strong>
                    <label>
                      <span>Opens</span>
                      <input type="datetime-local" name="opens_at" defaultValue={localTime(c.opens_at)} />
                    </label>
                    <label>
                      <span>Closes</span>
                      <input type="datetime-local" name="closes_at" defaultValue={localTime(c.closes_at)} />
                    </label>
                    <button type="submit" disabled={activePendingTarget === `category:${c.target}`}>Save</button>
                  </form>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* =========================================================================
          LEVEL 3: INDIVIDUAL EVENT CONTROLS & BULK MANAGEMENT
          ========================================================================= */}
      <section className="reg-events-section">
        {/* Level 3 Header & View Switcher */}
        <div className="reg-section-header">
          <div>
            <span className="level-subtitle">Level 3 · Individual Event Switches</span>
            <h3 className="section-heading">
              Event Registration Controls
              <span className="count-pill">{filteredEvents.length} of {localEvents.length}</span>
            </h3>
          </div>

          {/* Desktop/Tablet View Switcher */}
          <div className="view-mode-switch-group">
            <button
              type="button"
              className={`view-mode-btn ${viewMode === 'cards' ? 'active' : ''}`}
              onClick={() => setViewMode('cards')}
              aria-label="Cards view"
              title="Cards view"
            >
              ⊞ Cards
            </button>
            <button
              type="button"
              className={`view-mode-btn ${viewMode === 'table' ? 'active' : ''}`}
              onClick={() => setViewMode('table')}
              aria-label="Table view"
              title="Table view"
            >
              ☰ Table
            </button>
          </div>
        </div>

        {/* Category & Status Filter Tabs Bar */}
        <div className="reg-filter-toolbar">
          {/* Horizontal scrollable category pills */}
          <div className="filter-pills-row" role="tablist" aria-label="Category filter">
            {[
              { key: '', label: `All (${localEvents.length})` },
              { key: 'A', label: `Category A (${localEvents.filter(e => e.category === 'A').length})` },
              { key: 'B', label: `Category B (${localEvents.filter(e => e.category === 'B').length})` },
              { key: 'C', label: `Category C (${localEvents.filter(e => e.category === 'C').length})` }
            ].map(({ key, label }) => (
              <button
                key={key}
                type="button"
                className={`filter-pill ${categoryFilter === key ? 'active' : ''}`}
                onClick={() => setCategoryFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Status Filter Dropdown / Pills */}
          <div className="status-filter-row">
            <select
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value)}
              className="status-filter-select"
              aria-label="Filter events by status"
            >
              <option value="all">All Statuses ({localEvents.length})</option>
              <option value="coming_soon">Coming Soon</option>
              <option value="registration_open">Registration Open</option>
              <option value="registration_closed">Registration Closed</option>
              <option value="replacement_open">Replacement Open</option>
              <option value="replacement_closed">Replacement Closed</option>
              <option value="event_completed">Event Completed</option>
              <option value="open">All Open ({totalOpenEvents})</option>
              <option value="closed">All Closed ({totalClosedStored})</option>
              {totalBlocked > 0 && <option value="blocked">Blocked by Master/Category ({totalBlocked})</option>}
            </select>
          </div>
        </div>

        {/* Search & Bulk Operations Toolbar */}
        <div className="reg-bulk-toolbar">
          {/* Search box */}
          <div className="search-box-wrap">
            <input
              type="search"
              placeholder="Search by event name..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="event-search-input"
            />
            {searchTerm && (
              <button
                type="button"
                className="clear-btn"
                onClick={() => setSearchTerm('')}
                aria-label="Clear search"
              >
                ✕
              </button>
            )}
          </div>

          {/* Bulk Selection Actions */}
          <div className="bulk-selection-controls">
            <button
              type="button"
              className="btn-outline-sm"
              onClick={allVisibleSelected ? deselectAll : selectAllVisible}
            >
              {allVisibleSelected ? 'Deselect All' : 'Select All Shown'}
            </button>

            {selectedEventIds.size > 0 && (
              <div className="selected-actions-cluster">
                <span className="selected-badge">{selectedEventIds.size} selected</span>
                <button
                  type="button"
                  className="btn-bulk-open"
                  onClick={() => {
                    if (confirm(`Open registration for ${selectedEventIds.size} selected event(s)?`)) {
                      executeBulkEventAction('selected', true, { event_ids: Array.from(selectedEventIds) })
                    }
                  }}
                >
                  Open Selected
                </button>
                <button
                  type="button"
                  className="btn-bulk-close"
                  onClick={() => {
                    if (confirm(`Close registration for ${selectedEventIds.size} selected event(s)?`)) {
                      executeBulkEventAction('selected', false, { event_ids: Array.from(selectedEventIds) })
                    }
                  }}
                >
                  Close Selected
                </button>
              </div>
            )}
          </div>

          {/* Quick Category/All Bulk Buttons */}
          <div className="bulk-shortcuts-cluster">
            {categoryFilter ? (
              <div className="bulk-cat-buttons">
                <span className="cluster-label">Cat {categoryFilter}:</span>
                <button
                  type="button"
                  className="btn-shortcut"
                  onClick={() => {
                    if (confirm(`Open ALL events in Category ${categoryFilter}?`)) {
                      executeBulkEventAction('category', true, { category: categoryFilter })
                    }
                  }}
                >
                  Open Cat {categoryFilter}
                </button>
                <button
                  type="button"
                  className="btn-shortcut danger"
                  onClick={() => {
                    if (confirm(`Close ALL events in Category ${categoryFilter}?`)) {
                      executeBulkEventAction('category', false, { category: categoryFilter })
                    }
                  }}
                >
                  Close Cat {categoryFilter}
                </button>
              </div>
            ) : (
              <div className="bulk-cat-buttons">
                <span className="cluster-label">All {localEvents.length} Events:</span>
                <button
                  type="button"
                  className="btn-shortcut"
                  onClick={() => {
                    if (confirm(`Open registration setting for ALL ${localEvents.length} events?`)) {
                      executeBulkEventAction('all', true)
                    }
                  }}
                >
                  Open All
                </button>
                <button
                  type="button"
                  className="btn-shortcut danger"
                  onClick={() => {
                    if (confirm(`Close registration setting for ALL ${localEvents.length} events?`)) {
                      executeBulkEventAction('all', false)
                    }
                  }}
                >
                  Close All
                </button>
              </div>
            )}
          </div>
        </div>

        {/* =========================================================================
            VIEW 1: HIGH-DENSITY PROFESSIONAL TABLE VIEW (PC / LAPTOP FRIENDLY)
            ========================================================================= */}
        {viewMode === 'table' && (
          <div className="reg-table-container">
            <table className="reg-admin-table">
              <thead>
                <tr>
                  <th style={{ width: 40, textAlign: 'center' }}>
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={allVisibleSelected ? deselectAll : selectAllVisible}
                      aria-label="Select all events"
                    />
                  </th>
                  <th>Event Name &amp; Category</th>
                  <th>Athletes</th>
                  <th>Stored Setting</th>
                  <th>Effective Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredEvents.map(({ event, control: c, eff, registeredCount }) => {
                  const isEventPending = activePendingTarget === `event:${event.id}` || isBulkPending
                  const isSelected = selectedEventIds.has(event.id)

                  return (
                    <tr key={event.id} className={`${isSelected ? 'row-selected' : ''} ${!eff.isOpen ? 'row-closed' : ''}`}>
                      <td style={{ textAlign: 'center' }}>
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectEvent(event.id)}
                          aria-label={`Select ${event.name}`}
                        />
                      </td>
                      <td>
                        <div className="table-event-cell">
                          <strong className="cell-event-name">{event.name}</strong>
                          <span className="cell-cat-meta">
                            Category {event.category} · {event.kind === 'team' ? ((event.max_groups ?? 1) > 1 ? `Group (2×${event.group_size} players)` : `Group (${event.group_size} players)`) : `Individual (up to ${event.team_limit}/team)`}
                          </span>
                        </div>
                      </td>
                      <td>
                        <div className="table-count-cell">
                          <span className="count-number">{registeredCount} athletes</span>
                          <details className="inline-lineup-toggle">
                            <summary>Lineups</summary>
                            <div className="lineup-popover">
                              {effectiveData.teams.map(team => {
                                const state = teamRegistration(effectiveData, event, team.id)
                                return (
                                  <div key={team.id} className="lineup-team-item">
                                    <span>{team.name}:</span>
                                    <strong>{state.members.length}/{state.capacity}</strong>
                                    <em>{state.completed ? '✓ Full' : state.entries.length ? '◐ Partial' : '○ Empty'}</em>
                                  </div>
                                )
                              })}
                            </div>
                          </details>
                        </div>
                      </td>
                      <td>
                        {/* Stored lifecycle status badge */}
                        <span className={`switch-toggle-pill ${c.registration_open ? 'on' : 'off'}`}>
                          <span className="switch-dot" />
                          <span>{eff.lifecycleLabel}</span>
                        </span>
                      </td>
                      <td>
                        {/* Effective Status Badge */}
                        {eff.isOpen ? (
                          <span className={`badge-eff-open ${eff.isReplacementOnly ? 'is-replacement' : ''}`}>
                            {eff.isReplacementOnly ? '🔄 Replacement Open' : '✓ Registration Open'}
                          </span>
                        ) : eff.statusText === 'Blocked' ? (
                          <span className="badge-eff-blocked" title={eff.reasonMessage}>
                            ⚠ {eff.reasonMessage.replace('Blocked by ', '')}
                          </span>
                        ) : (
                          <span className="badge-eff-closed">
                            {eff.lifecycleStatus === 'event_completed'
                              ? '✓ Event Completed'
                              : eff.lifecycleStatus === 'coming_soon'
                              ? '◷ Coming Soon'
                              : eff.lifecycleStatus === 'replacement_closed'
                              ? '🔒 Replacement Closed'
                              : '✗ Registration Closed'}
                          </span>
                        )}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div className="table-action-cell">
                          {eff.lifecycleStatus === 'coming_soon' && (
                            <button
                              type="button"
                              disabled={isEventPending}
                              className="btn-table-open"
                              onClick={() => updateSingleControl('event', event.id, true, { registration_status: 'registration_open' })}
                            >
                              {isEventPending ? '...' : 'Open Registration'}
                            </button>
                          )}
                          {eff.lifecycleStatus === 'registration_open' && (
                            <button
                              type="button"
                              disabled={isEventPending}
                              className="btn-table-close"
                              onClick={() => updateSingleControl('event', event.id, false, { registration_status: 'registration_closed' })}
                            >
                              {isEventPending ? '...' : 'Close Registration'}
                            </button>
                          )}
                          {(eff.lifecycleStatus === 'registration_closed' || eff.lifecycleStatus === 'replacement_closed') && (
                            <>
                              <button
                                type="button"
                                disabled={isEventPending}
                                className="btn-table-open"
                                onClick={() => updateSingleControl('event', event.id, true, { registration_status: 'replacement_open' })}
                              >
                                {isEventPending ? '...' : eff.lifecycleStatus === 'replacement_closed' ? 'Reopen Replacement' : 'Open Replacement'}
                              </button>
                              <button
                                type="button"
                                disabled={isEventPending}
                                className="btn-outline-sm"
                                onClick={() => updateSingleControl('event', event.id, true, { registration_status: 'registration_open' })}
                              >
                                Reopen Reg
                              </button>
                            </>
                          )}
                          {eff.lifecycleStatus === 'replacement_open' && (
                            <button
                              type="button"
                              disabled={isEventPending}
                              className="btn-table-close"
                              onClick={() => updateSingleControl('event', event.id, false, { registration_status: 'replacement_closed' })}
                            >
                              {isEventPending ? '...' : 'Close Replacement'}
                            </button>
                          )}
                          {eff.lifecycleStatus === 'event_completed' ? (
                            <button
                              type="button"
                              disabled={isEventPending}
                              className="btn-outline-sm"
                              onClick={() => updateSingleControl('event', event.id, false, { registration_status: 'registration_closed' })}
                            >
                              {isEventPending ? '...' : 'Undo Completion'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={isEventPending}
                              className="btn-outline-sm"
                              onClick={() => {
                                if (confirm(`Mark "${event.name}" as completed? Registrations and replacements will be disabled.`)) {
                                  updateSingleControl('event', event.id, false, { registration_status: 'event_completed' })
                                }
                              }}
                            >
                              Mark Completed
                            </button>
                          )}

                          <details className="inline-schedule-toggle">
                            <summary title="Configure Schedule Window">📅</summary>
                            <form
                              className="table-schedule-form"
                              onSubmit={e => {
                                e.preventDefault()
                                const fd = new FormData(e.currentTarget)
                                updateSingleControl('event', event.id, c.registration_open, {
                                  opens_at: String(fd.get('opens_at') || ''),
                                  closes_at: String(fd.get('closes_at') || '')
                                })
                              }}
                            >
                              <label>
                                <span>Opens</span>
                                <input type="datetime-local" name="opens_at" defaultValue={localTime(c.opens_at)} />
                              </label>
                              <label>
                                <span>Closes</span>
                                <input type="datetime-local" name="closes_at" defaultValue={localTime(c.closes_at)} />
                              </label>
                              <button type="submit" disabled={isEventPending}>Save</button>
                            </form>
                          </details>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* =========================================================================
            VIEW 2: COMPACT RESPONSIVE CARD GRID (MOBILE & TOUCH FRIENDLY)
            ========================================================================= */}
        {viewMode === 'cards' && (
          <div className="reg-cards-grid">
            {filteredEvents.map(({ event, control: c, eff, registeredCount }) => {
              const isEventPending = activePendingTarget === `event:${event.id}` || isBulkPending
              const isSelected = selectedEventIds.has(event.id)

              return (
                <article
                  key={event.id}
                  className={`reg-card-item ${isSelected ? 'is-selected' : ''} ${!eff.isOpen ? 'is-closed' : ''}`}
                >
                  {/* Top Row: Checkbox, Title, Category Badge */}
                  <div className="card-header-row">
                    <label className="card-checkbox-label">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelectEvent(event.id)}
                        className="reg-event-checkbox"
                        aria-label={`Select ${event.name}`}
                      />
                      <div className="card-title-group">
                        <h4 className="card-event-name">{event.name}</h4>
                        <span className="card-cat-tag">
                          Category {event.category} · {event.kind === 'team' ? ((event.max_groups ?? 1) > 1 ? `Group (2×${event.group_size} players)` : `Group (${event.group_size} players)`) : `Individual (up to ${event.team_limit}/team)`}
                        </span>
                      </div>
                    </label>
                  </div>

                  {/* Badges Row */}
                  <div className="card-badges-row">
                    <span className={`badge-stored ${c.registration_open ? 'on' : 'off'}`}>
                      {eff.lifecycleLabel}
                    </span>

                    {eff.isOpen ? (
                      <span className="badge-eff-open">
                        {eff.isReplacementOnly ? '🔄 Replacement Open' : '✓ Registration Open'}
                      </span>
                    ) : eff.statusText === 'Blocked' ? (
                      <span className="badge-eff-blocked">⚠ {eff.reasonMessage.replace('Blocked by ', '')}</span>
                    ) : (
                      <span className="badge-eff-closed">
                        {eff.lifecycleStatus === 'event_completed'
                          ? '✓ Event Completed'
                          : eff.lifecycleStatus === 'coming_soon'
                          ? '◷ Coming Soon'
                          : eff.lifecycleStatus === 'replacement_closed'
                          ? '🔒 Replacement Closed'
                          : '✗ Registration Closed'}
                      </span>
                    )}
                  </div>

                  {/* Higher-Level Blocking Notice if applicable */}
                  {eff.adminNotice && (
                    <div className="card-notice-box">
                      <strong>Note: </strong>{eff.adminNotice}
                    </div>
                  )}

                  {/* Registered count and lineups */}
                  <div className="card-roster-row">
                    <span className="roster-count">
                      Registered: <strong>{registeredCount}</strong> athletes
                    </span>
                    <details className="card-lineup-details">
                      <summary>Team Lineups</summary>
                      <div className="lineup-dropdown">
                        {effectiveData.teams.map(team => {
                          const state = teamRegistration(effectiveData, event, team.id)
                          return (
                            <div key={team.id} className="lineup-row-item">
                              <span>{team.name}:</span>
                              <strong>{state.members.length}/{state.capacity} slots</strong>
                              <em>{state.completed ? 'Full' : state.entries.length ? 'Partial' : 'Empty'}</em>
                            </div>
                          )
                        })}
                      </div>
                    </details>
                  </div>

                  {/* Bottom Action Strip */}
                  <div className="card-bottom-actions">
                    <div className="card-buttons-group">
                      {eff.lifecycleStatus === 'coming_soon' && (
                        <button
                          type="button"
                          disabled={isEventPending}
                          className="btn-card-open"
                          onClick={() => updateSingleControl('event', event.id, true, { registration_status: 'registration_open' })}
                        >
                          {isEventPending ? 'Opening...' : 'Open Registration'}
                        </button>
                      )}
                      {eff.lifecycleStatus === 'registration_open' && (
                        <button
                          type="button"
                          disabled={isEventPending}
                          className="btn-card-close"
                          onClick={() => updateSingleControl('event', event.id, false, { registration_status: 'registration_closed' })}
                        >
                          {isEventPending ? 'Closing...' : 'Close Registration'}
                        </button>
                      )}
                      {(eff.lifecycleStatus === 'registration_closed' || eff.lifecycleStatus === 'replacement_closed') && (
                        <div className="button-pair">
                          <button
                            type="button"
                            disabled={isEventPending}
                            className="btn-card-open"
                            onClick={() => updateSingleControl('event', event.id, true, { registration_status: 'replacement_open' })}
                          >
                            {isEventPending ? 'Opening...' : eff.lifecycleStatus === 'replacement_closed' ? 'Reopen Replacement' : 'Open Replacement'}
                          </button>
                          <button
                            type="button"
                            disabled={isEventPending}
                            className="btn-card-reopen"
                            onClick={() => updateSingleControl('event', event.id, true, { registration_status: 'registration_open' })}
                          >
                            Reopen Reg
                          </button>
                        </div>
                      )}
                      {eff.lifecycleStatus === 'replacement_open' && (
                        <button
                          type="button"
                          disabled={isEventPending}
                          className="btn-card-close"
                          onClick={() => updateSingleControl('event', event.id, false, { registration_status: 'replacement_closed' })}
                        >
                          {isEventPending ? 'Closing...' : 'Close Replacement'}
                        </button>
                      )}
                      {eff.lifecycleStatus === 'event_completed' ? (
                        <button
                          type="button"
                          disabled={isEventPending}
                          className="btn-card-reopen"
                          onClick={() => updateSingleControl('event', event.id, false, { registration_status: 'registration_closed' })}
                        >
                          {isEventPending ? 'Restoring...' : 'Undo Completion'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isEventPending}
                          className="btn-outline-sm"
                          onClick={() => {
                            if (confirm(`Mark "${event.name}" as completed? Registrations and replacements will be disabled.`)) {
                              updateSingleControl('event', event.id, false, { registration_status: 'event_completed' })
                            }
                          }}
                        >
                          Mark Completed
                        </button>
                      )}
                    </div>

                    {/* Schedule Date Window */}
                    <details className="card-schedule-details">
                      <summary>Event Schedule Window</summary>
                      <form
                        className="card-schedule-form"
                        onSubmit={e => {
                          e.preventDefault()
                          const fd = new FormData(e.currentTarget)
                          updateSingleControl('event', event.id, c.registration_open, {
                            opens_at: String(fd.get('opens_at') || ''),
                            closes_at: String(fd.get('closes_at') || '')
                          })
                        }}
                      >
                        <div className="form-fields">
                          <label>
                            <span>Opens</span>
                            <input type="datetime-local" name="opens_at" defaultValue={localTime(c.opens_at)} />
                          </label>
                          <label>
                            <span>Closes</span>
                            <input type="datetime-local" name="closes_at" defaultValue={localTime(c.closes_at)} />
                          </label>
                        </div>
                        <button type="submit" disabled={isEventPending}>Save Schedule</button>
                      </form>
                    </details>
                  </div>
                </article>
              )
            })}
          </div>
        )}

        {filteredEvents.length === 0 && (
          <div className="empty-events-state">
            <p>No sports events match the current search or filter criteria.</p>
            <button
              type="button"
              className="btn-outline-sm"
              onClick={() => {
                setCategoryFilter('')
                setStatusFilter('all')
                setSearchTerm('')
              }}
            >
              Reset Filters
            </button>
          </div>
        )}
      </section>

      {/* =========================================================================
          REGISTRATION AUDIT HISTORY
          ========================================================================= */}
      <details className="reg-audit-history-box">
        <summary className="audit-summary-title">
          Registration Audit History ({data.registrationHistory?.length ?? 0} recent actions)
        </summary>
        <div className="audit-log-list">
          {data.registrationHistory?.map(h => (
            <div key={h.id} className="audit-log-item">
              <strong>{ist.format(new Date(h.recorded_at))} IST</strong> ·{' '}
              <span className="audit-action">{h.action}</span> ({h.scope} /{' '}
              {localEvents.find(e => e.id === h.target)?.name || h.target})
              {h.action === 'override'
                ? ` · ${h.details?.operation} · ${data.teams.find(t => t.id === h.details?.team_id)?.name ?? ''}`
                : ''}
              {h.details?.old_end !== h.details?.new_end
                ? ` · Closes ${(localTime(h.details?.old_end ?? null) || 'unset')} → ${(localTime(h.details?.new_end ?? null) || 'unset')} IST`
                : ''}
              {h.details?.old_start !== h.details?.new_start
                ? ` · Opens ${(localTime(h.details?.old_start ?? null) || 'unset')} → ${(localTime(h.details?.new_start ?? null) || 'unset')} IST`
                : ''}
            </div>
          ))}
          {!data.registrationHistory?.length && (
            <p className="no-history-text">No registration changes logged yet.</p>
          )}
        </div>
      </details>
    </fieldset>
  )
}
