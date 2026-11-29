'use client'
import { useState, useTransition, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import type { Dashboard, RegistrationControl, SportEvent } from '@/lib/types'
import {
  windowOpen,
  getEffectiveRegistrationStatus,
  type EffectiveRegistrationStatus
} from '@/lib/registration-policy'
import { teamRegistration } from './registration'

type Submit = (e: FormEvent<HTMLFormElement>, action: string) => void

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
  const [isPending, startTransition] = useTransition()
  const [activePendingTarget, setActivePendingTarget] = useState<string | null>(null)
  const [localMessage, setLocalMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null)

  // Filters & selection state for Level 3 (Event Controls)
  const [categoryFilter, setCategoryFilter] = useState<string>('')
  const [searchTerm, setSearchTerm] = useState<string>('')
  const [selectedEventIds, setSelectedEventIds] = useState<Set<string>>(new Set())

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
    customDates?: { opens_at?: string; closes_at?: string }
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

      flash(
        scope === 'global'
          ? `Global registration ${open ? 'opened' : 'closed'}.`
          : scope === 'category'
          ? `Category ${target} registration ${open ? 'opened' : 'closed'}.`
          : `Event registration ${open ? 'opened' : 'closed'}.`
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

  // Bulk event action
  async function executeBulkEventAction(
    mode: 'all' | 'category' | 'selected',
    open: boolean,
    options?: { category?: string; event_ids?: string[] }
  ) {
    const key = `bulk:${mode}`
    setActivePendingTarget(key)
    try {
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

      flash(
        mode === 'all'
          ? `All events registration set to ${open ? 'OPEN' : 'CLOSED'}.`
          : mode === 'category'
          ? `All Category ${options?.category} events set to ${open ? 'OPEN' : 'CLOSED'}.`
          : `${options?.event_ids?.length ?? 0} selected event(s) set to ${open ? 'OPEN' : 'CLOSED'}.`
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
  const globalControl = data.controls.find(c => c.scope === 'global') || {
    scope: 'global' as const,
    target: 'meet',
    registration_open: true,
    opens_at: null,
    closes_at: null
  }

  // Category controls lookup
  const categoryControls = (['A', 'B', 'C'] as const).map(cat => {
    return (
      data.controls.find(c => c.scope === 'category' && c.target === cat) || {
        scope: 'category' as const,
        target: cat,
        registration_open: true,
        opens_at: null,
        closes_at: null
      }
    )
  })

  // Filtered events
  const filteredEvents = data.events.filter(e => {
    const matchesCat = !categoryFilter || e.category === categoryFilter
    const matchesSearch = !searchTerm || e.name.toLowerCase().includes(searchTerm.toLowerCase())
    return matchesCat && matchesSearch
  })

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
    setSelectedEventIds(new Set(filteredEvents.map(e => e.id)))
  }

  function deselectAll() {
    setSelectedEventIds(new Set())
  }

  return (
    <fieldset
      disabled={parentBusy || isPending}
      className="competition"
      id="registration-control"
      style={{ border: 'none', padding: 0, margin: 0 }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
        <h2>Registration Control Management</h2>
        <span style={{ fontSize: '0.85rem', color: '#555' }}>Asia/Kolkata (IST)</span>
      </div>

      {localMessage && (
        <div
          role="status"
          style={{
            padding: '10px 16px',
            borderRadius: 6,
            margin: '12px 0',
            fontWeight: 600,
            background: localMessage.type === 'error' ? '#fde8e8' : '#e6f4ea',
            color: localMessage.type === 'error' ? '#9c1c1c' : '#137333',
            border: `1px solid ${localMessage.type === 'error' ? '#f8b4b4' : '#a8dab5'}`
          }}
        >
          {localMessage.text}
        </div>
      )}

      {/* =========================================================================
          LEVEL 1: GLOBAL REGISTRATION (MASTER SWITCH)
          ========================================================================= */}
      <section
        style={{
          background: '#f8faf9',
          border: '2px solid #163e34',
          borderRadius: 8,
          padding: '16px 20px',
          margin: '16px 0 24px'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <span style={{ textTransform: 'uppercase', fontSize: '0.75rem', fontWeight: 800, letterSpacing: '0.05em', color: '#163e34' }}>
              Level 1 · Master Switch
            </span>
            <h3 style={{ margin: '4px 0 8px', fontSize: '1.35rem' }}>Global Registration</h3>
            <p style={{ margin: '4px 0', fontSize: '0.95rem' }}>
              Master Status:{' '}
              <strong
                style={{
                  display: 'inline-block',
                  padding: '2px 8px',
                  borderRadius: 4,
                  background: globalControl.registration_open ? '#c6efdd' : '#fde8e8',
                  color: globalControl.registration_open ? '#135438' : '#9c1c1c'
                }}
              >
                {globalControl.registration_open ? 'OPEN (Switch ON)' : 'CLOSED (Switch OFF)'}
              </strong>{' '}
              · Effective Window: <strong>{windowOpen(globalControl) ? 'Active' : 'Closed / Expired'}</strong>
            </p>
            {globalControl.opens_at && (
              <p style={{ margin: '2px 0', fontSize: '0.85rem', color: '#555' }}>
                Opens: {ist.format(new Date(globalControl.opens_at))} IST
              </p>
            )}
            {globalControl.closes_at && (
              <p style={{ margin: '2px 0', fontSize: '0.85rem', color: '#555' }}>
                Closes: {ist.format(new Date(globalControl.closes_at))} IST
              </p>
            )}
            <p style={{ fontSize: '0.85rem', color: '#666', margin: '6px 0 0', maxWidth: 640 }}>
              <em>
                State Preservation Note: Closing Global Registration temporarily suspends registration for all events, but preserves each event&apos;s individually stored setting.
                Reopening restores access only to events that were individually open.
              </em>
            </p>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              style={{ background: '#163e34', color: '#fff', border: 'none', padding: '10px 16px', borderRadius: 6, fontWeight: 700, cursor: 'pointer' }}
              disabled={activePendingTarget === 'global:meet' || globalControl.registration_open}
              onClick={() => {
                if (confirm('Open All Registrations globally? Only events that are individually open will become active.')) {
                  updateSingleControl('global', 'meet', true)
                }
              }}
            >
              Open All Registrations
            </button>
            <button
              type="button"
              style={{ background: '#b91c1c', color: '#fff', border: 'none', padding: '10px 16px', borderRadius: 6, fontWeight: 700, cursor: 'pointer' }}
              disabled={activePendingTarget === 'global:meet' || !globalControl.registration_open}
              onClick={() => {
                if (confirm('Close All Registrations globally? Individual event and category settings will be retained.')) {
                  updateSingleControl('global', 'meet', false)
                }
              }}
            >
              {activePendingTarget === 'global:meet' ? 'Closing...' : 'Close All Registrations'}
            </button>
            <button
              type="button"
              style={{ background: '#1d5a44', color: '#fff', border: 'none', padding: '10px 16px', borderRadius: 6, fontWeight: 700, cursor: 'pointer' }}
              disabled={activePendingTarget === 'global:meet' || windowOpen(globalControl)}
              onClick={() => {
                if (confirm('Reopen All Registrations globally?')) {
                  updateSingleControl('global', 'meet', true)
                }
              }}
            >
              Reopen All Registrations
            </button>
          </div>
        </div>

        <details style={{ marginTop: 12 }}>
          <summary style={{ cursor: 'pointer', fontSize: '0.88rem', fontWeight: 600, color: '#163e34' }}>
            Schedule Global Window · Asia/Kolkata
          </summary>
          <form
            className="inline"
            style={{ marginTop: 8, gap: 12, alignItems: 'flex-end', flexWrap: 'wrap' }}
            onSubmit={e => {
              e.preventDefault()
              const fd = new FormData(e.currentTarget)
              updateSingleControl('global', 'meet', globalControl.registration_open, {
                opens_at: String(fd.get('opens_at') || ''),
                closes_at: String(fd.get('closes_at') || '')
              })
            }}
          >
            <label style={{ fontSize: '0.85rem' }}>
              Opens at
              <input type="datetime-local" name="opens_at" defaultValue={localTime(globalControl.opens_at)} />
            </label>
            <label style={{ fontSize: '0.85rem' }}>
              Closes at
              <input type="datetime-local" name="closes_at" defaultValue={localTime(globalControl.closes_at)} />
            </label>
            <button type="submit" disabled={activePendingTarget === 'global:meet'}>
              Save Schedule
            </button>
          </form>
        </details>
      </section>

      {/* =========================================================================
          LEVEL 2: CATEGORY REGISTRATION (CATEGORY SWITCHES)
          ========================================================================= */}
      <section style={{ margin: '20px 0 28px' }}>
        <div style={{ marginBottom: 10 }}>
          <span style={{ textTransform: 'uppercase', fontSize: '0.75rem', fontWeight: 800, letterSpacing: '0.05em', color: '#163e34' }}>
            Level 2 · Category Switches
          </span>
          <h3 style={{ margin: '4px 0', fontSize: '1.25rem' }}>Category Controls (A, B, C)</h3>
          <p style={{ margin: 0, fontSize: '0.85rem', color: '#555' }}>
            Closing a category temporarily blocks its events without altering each event&apos;s individually stored setting.
          </p>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 14 }}>
          {categoryControls.map(c => {
            const isCatPending = activePendingTarget === `category:${c.target}`
            return (
              <article
                key={`cat-${c.target}-${c.registration_open}`}
                className="panel"
                style={{
                  background: '#fff',
                  border: '1px solid #c9d4c4',
                  borderRadius: 8,
                  padding: 16
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <h4 style={{ margin: 0, fontSize: '1.15rem' }}>Category {c.target}</h4>
                  <span
                    style={{
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      padding: '2px 8px',
                      borderRadius: 4,
                      background: c.registration_open ? '#c6efdd' : '#fde8e8',
                      color: c.registration_open ? '#135438' : '#9c1c1c'
                    }}
                  >
                    {c.registration_open ? 'Switch ON' : 'Switch OFF'}
                  </span>
                </div>

                <p style={{ margin: '4px 0', fontSize: '0.88rem' }}>
                  Effective Window: <strong>{windowOpen(c) ? 'Open' : 'Closed / Window Inactive'}</strong>
                </p>
                {c.opens_at && <p style={{ margin: '2px 0', fontSize: '0.8rem', color: '#555' }}>Opens: {ist.format(new Date(c.opens_at))} IST</p>}
                {c.closes_at && <p style={{ margin: '2px 0', fontSize: '0.8rem', color: '#555' }}>Closes: {ist.format(new Date(c.closes_at))} IST</p>}

                <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                  {c.registration_open ? (
                    <button
                      type="button"
                      disabled={isCatPending}
                      style={{ background: '#b91c1c', color: '#fff', border: 'none', padding: '6px 12px', borderRadius: 4, fontSize: '0.85rem', fontWeight: 600, cursor: 'pointer' }}
                      onClick={() => {
                        if (confirm(`Close Category ${c.target} registration? Events in this category will be suspended, but their individual settings preserved.`)) {
                          updateSingleControl('category', c.target, false)
                        }
                      }}
                    >
                      {isCatPending ? 'Updating...' : `Close Category ${c.target}`}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isCatPending}
                      style={{ background: '#163e34', color: '#fff', border: 'none', padding: '6px 12px', borderRadius: 4, fontSize: '0.85rem', fontWeight: 600, cursor: 'pointer' }}
                      onClick={() => {
                        if (confirm(`Open Category ${c.target} registration? Only individually open events in Category ${c.target} will become active.`)) {
                          updateSingleControl('category', c.target, true)
                        }
                      }}
                    >
                      {isCatPending ? 'Updating...' : `Open Category ${c.target}`}
                    </button>
                  )}
                </div>

                <details style={{ marginTop: 10 }}>
                  <summary style={{ cursor: 'pointer', fontSize: '0.8rem', color: '#163e34' }}>Category Schedule</summary>
                  <form
                    className="inline"
                    style={{ marginTop: 6, gap: 8, flexWrap: 'wrap' }}
                    onSubmit={e => {
                      e.preventDefault()
                      const fd = new FormData(e.currentTarget)
                      updateSingleControl('category', c.target, c.registration_open, {
                        opens_at: String(fd.get('opens_at') || ''),
                        closes_at: String(fd.get('closes_at') || '')
                      })
                    }}
                  >
                    <label style={{ fontSize: '0.78rem' }}>
                      Opens at
                      <input type="datetime-local" name="opens_at" defaultValue={localTime(c.opens_at)} />
                    </label>
                    <label style={{ fontSize: '0.78rem' }}>
                      Closes at
                      <input type="datetime-local" name="closes_at" defaultValue={localTime(c.closes_at)} />
                    </label>
                    <button type="submit" disabled={isCatPending} style={{ fontSize: '0.8rem' }}>
                      Save
                    </button>
                  </form>
                </details>
              </article>
            )
          })}
        </div>
      </section>

      {/* =========================================================================
          LEVEL 3: INDIVIDUAL EVENT CONTROLS & BULK TOOLS
          ========================================================================= */}
      <section style={{ margin: '24px 0 32px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 8 }}>
          <div>
            <span style={{ textTransform: 'uppercase', fontSize: '0.75rem', fontWeight: 800, letterSpacing: '0.05em', color: '#163e34' }}>
              Level 3 · Individual Event Switches &amp; Bulk Tools
            </span>
            <h3 style={{ margin: '4px 0', fontSize: '1.35rem' }}>
              Event Registration Controls ({filteredEvents.length} of {data.events.length})
            </h3>
          </div>

          {/* Category filter tabs */}
          <div className="portal-tabs" style={{ margin: 0 }}>
            {['', 'A', 'B', 'C'].map(cat => (
              <button
                key={cat}
                type="button"
                aria-pressed={categoryFilter === cat}
                onClick={() => setCategoryFilter(cat)}
              >
                {cat ? `Category ${cat}` : 'All Categories'}
              </button>
            ))}
          </div>
        </div>

        {/* Filter and Search Bar */}
        <div
          style={{
            background: '#fff',
            border: '1px solid #d5dfcf',
            borderRadius: 8,
            padding: '12px 16px',
            margin: '12px 0 16px',
            display: 'flex',
            flexWrap: 'wrap',
            gap: 16,
            alignItems: 'center',
            justifyContent: 'space-between'
          }}
        >
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', flex: '1 1 260px' }}>
            <label style={{ margin: 0, width: '100%' }}>
              <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>Search Events: </span>
              <input
                type="search"
                placeholder="Search by event name..."
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                style={{ width: '100%', maxWidth: 320, marginLeft: 8 }}
              />
            </label>
          </div>

          {/* Bulk Selection Actions Toolbar */}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <button type="button" onClick={selectAllVisible} style={{ fontSize: '0.82rem', padding: '6px 10px' }}>
              Select All Shown
            </button>
            {selectedEventIds.size > 0 && (
              <>
                <button type="button" onClick={deselectAll} style={{ fontSize: '0.82rem', padding: '6px 10px' }}>
                  Deselect All
                </button>
                <span style={{ fontSize: '0.85rem', fontWeight: 700, color: '#163e34' }}>
                  {selectedEventIds.size} selected
                </span>
                <button
                  type="button"
                  style={{ background: '#163e34', color: '#fff', fontSize: '0.82rem', padding: '6px 12px', borderRadius: 4, fontWeight: 600 }}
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
                  style={{ background: '#b91c1c', color: '#fff', fontSize: '0.82rem', padding: '6px 12px', borderRadius: 4, fontWeight: 600 }}
                  onClick={() => {
                    if (confirm(`Close registration for ${selectedEventIds.size} selected event(s)?`)) {
                      executeBulkEventAction('selected', false, { event_ids: Array.from(selectedEventIds) })
                    }
                  }}
                >
                  Close Selected
                </button>
              </>
            )}
          </div>
        </div>

        {/* Global/Category Bulk Action Shortcuts */}
        <div
          style={{
            background: '#eef4f0',
            border: '1px dashed #b8cbb8',
            borderRadius: 6,
            padding: '10px 14px',
            margin: '0 0 16px',
            display: 'flex',
            flexWrap: 'wrap',
            gap: 12,
            alignItems: 'center',
            fontSize: '0.85rem'
          }}
        >
          <strong style={{ color: '#163e34' }}>Bulk Event Operations:</strong>
          {categoryFilter ? (
            <>
              <span>Category {categoryFilter} Events:</span>
              <button
                type="button"
                style={{ fontSize: '0.8rem', padding: '4px 8px' }}
                onClick={() => {
                  if (confirm(`Open ALL events in Category ${categoryFilter}?`)) {
                    executeBulkEventAction('category', true, { category: categoryFilter })
                  }
                }}
              >
                Open Category {categoryFilter} Events
              </button>
              <button
                type="button"
                style={{ fontSize: '0.8rem', padding: '4px 8px' }}
                onClick={() => {
                  if (confirm(`Close ALL events in Category ${categoryFilter}?`)) {
                    executeBulkEventAction('category', false, { category: categoryFilter })
                  }
                }}
              >
                Close Category {categoryFilter} Events
              </button>
            </>
          ) : (
            <>
              <span>All {data.events.length} Events:</span>
              <button
                type="button"
                style={{ fontSize: '0.8rem', padding: '4px 8px' }}
                onClick={() => {
                  if (confirm(`Open registration setting for ALL ${data.events.length} events?`)) {
                    executeBulkEventAction('all', true)
                  }
                }}
              >
                Open All Events
              </button>
              <button
                type="button"
                style={{ fontSize: '0.8rem', padding: '4px 8px' }}
                onClick={() => {
                  if (confirm(`Close registration setting for ALL ${data.events.length} events?`)) {
                    executeBulkEventAction('all', false)
                  }
                }}
              >
                Close All Events
              </button>
            </>
          )}
        </div>

        {/* Event Cards Grid */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 16 }}>
          {filteredEvents.map(event => {
            const c = data.controls.find(ctrl => ctrl.scope === 'event' && ctrl.target === event.id) || {
              scope: 'event' as const,
              target: event.id,
              registration_open: event.registration_open ?? false,
              opens_at: null,
              closes_at: null
            }

            const eff: EffectiveRegistrationStatus = getEffectiveRegistrationStatus(data, event)
            const isEventPending = activePendingTarget === `event:${event.id}`
            const isSelected = selectedEventIds.has(event.id)

            return (
              <article
                key={`${event.id}-${c.registration_open}-${c.opens_at ?? ''}-${c.closes_at ?? ''}`}
                className="panel"
                style={{
                  background: isSelected ? '#f5faf7' : '#fff',
                  border: isSelected ? '2px solid #163e34' : '1px solid #d5dfcf',
                  borderRadius: 8,
                  padding: 16,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.04)'
                }}
              >
                <div>
                  {/* Top row: Checkbox, Name, Category */}
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginBottom: 8 }}>
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelectEvent(event.id)}
                      style={{ marginTop: 4, cursor: 'pointer' }}
                      aria-label={`Select ${event.name}`}
                    />
                    <div style={{ flex: 1 }}>
                      <h4 style={{ margin: '0 0 4px', fontSize: '1.15rem' }}>{event.name}</h4>
                      <span style={{ fontSize: '0.82rem', color: '#555' }}>
                        Category {event.category} · {event.kind === 'team' ? `Group (${event.group_size} players)` : `Individual (up to ${event.team_limit}/team)`}
                      </span>
                    </div>
                  </div>

                  {/* Badges: Stored Status & Effective Status */}
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, margin: '8px 0 10px' }}>
                    {/* Stored switch setting */}
                    <span
                      style={{
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        padding: '3px 8px',
                        borderRadius: 4,
                        background: c.registration_open ? '#e8f5e9' : '#f5f5f5',
                        color: c.registration_open ? '#1b5e20' : '#616161',
                        border: `1px solid ${c.registration_open ? '#a5d6a7' : '#e0e0e0'}`
                      }}
                    >
                      Stored: {c.registration_open ? 'Open (Switch ON)' : 'Closed (Switch OFF)'}
                    </span>

                    {/* Effective Status */}
                    {eff.isOpen ? (
                      <span
                        style={{
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          padding: '3px 8px',
                          borderRadius: 4,
                          background: '#c6efdd',
                          color: '#135438',
                          border: '1px solid #84d6af'
                        }}
                      >
                        ✓ Accepting Entries
                      </span>
                    ) : eff.statusText === 'Blocked' ? (
                      <span
                        style={{
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          padding: '3px 8px',
                          borderRadius: 4,
                          background: '#fef3c7',
                          color: '#92400e',
                          border: '1px solid #fcd34d'
                        }}
                      >
                        ⚠ {eff.reasonMessage}
                      </span>
                    ) : (
                      <span
                        style={{
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          padding: '3px 8px',
                          borderRadius: 4,
                          background: '#fee2e2',
                          color: '#991b1b',
                          border: '1px solid #fca5a5'
                        }}
                      >
                        ✗ Registration Closed
                      </span>
                    )}
                  </div>

                  {/* Informative notice if blocked by higher level */}
                  {eff.adminNotice && (
                    <div
                      style={{
                        fontSize: '0.8rem',
                        padding: '6px 10px',
                        borderRadius: 4,
                        margin: '6px 0 10px',
                        background: '#fffbeb',
                        color: '#92400e',
                        border: '1px solid #fef3c7',
                        lineHeight: 1.35
                      }}
                    >
                      <strong>Note: </strong>
                      {eff.adminNotice}
                    </div>
                  )}

                  {/* Schedule dates if configured */}
                  {c.opens_at && (
                    <p style={{ margin: '2px 0', fontSize: '0.8rem', color: '#555' }}>
                      Opens: {ist.format(new Date(c.opens_at))} IST
                    </p>
                  )}
                  {c.closes_at && (
                    <p style={{ margin: '2px 0', fontSize: '0.8rem', color: '#555' }}>
                      Closes: {ist.format(new Date(c.closes_at))} IST
                    </p>
                  )}

                  {/* Registration counts & team breakdown */}
                  <div style={{ margin: '8px 0', fontSize: '0.82rem', color: '#444' }}>
                    <p style={{ margin: '2px 0', fontWeight: 600 }}>
                      Registered: {data.members.filter(m => m.event_id === event.id).length} athletes
                    </p>
                    <details style={{ marginTop: 4 }}>
                      <summary style={{ cursor: 'pointer', color: '#163e34', fontSize: '0.78rem' }}>
                        Team Lineup Status
                      </summary>
                      <div style={{ marginTop: 4, paddingLeft: 6 }}>
                        {data.teams.map(team => {
                          const state = teamRegistration(data, event, team.id)
                          return (
                            <div key={team.id} style={{ fontSize: '0.78rem', margin: '2px 0' }}>
                              <strong>{team.name}:</strong> {state.members.length}/{state.capacity} slots filled ·{' '}
                              <em>{state.completed ? 'Completed' : state.entries.length ? 'Partial' : 'Not registered'}</em>
                            </div>
                          )
                        })}
                      </div>
                    </details>
                  </div>
                </div>

                {/* Bottom row: Independent Action buttons and schedule config */}
                <div style={{ borderTop: '1px solid #f0f0f0', paddingTop: 10, marginTop: 8 }}>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    {c.registration_open ? (
                      <button
                        type="button"
                        disabled={isEventPending}
                        style={{
                          background: '#b91c1c',
                          color: '#fff',
                          border: 'none',
                          padding: '6px 12px',
                          borderRadius: 4,
                          fontSize: '0.85rem',
                          fontWeight: 600,
                          cursor: 'pointer'
                        }}
                        onClick={() => {
                          updateSingleControl('event', event.id, false)
                        }}
                      >
                        {isEventPending ? 'Closing...' : 'Close Registration'}
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={isEventPending}
                          style={{
                            background: '#163e34',
                            color: '#fff',
                            border: 'none',
                            padding: '6px 12px',
                            borderRadius: 4,
                            fontSize: '0.85rem',
                            fontWeight: 600,
                            cursor: 'pointer'
                          }}
                          onClick={() => {
                            updateSingleControl('event', event.id, true)
                          }}
                        >
                          {isEventPending ? 'Opening...' : 'Open Registration'}
                        </button>
                        <button
                          type="button"
                          disabled={isEventPending}
                          style={{
                            background: '#1d5a44',
                            color: '#fff',
                            border: 'none',
                            padding: '6px 12px',
                            borderRadius: 4,
                            fontSize: '0.85rem',
                            fontWeight: 600,
                            cursor: 'pointer'
                          }}
                          onClick={() => {
                            updateSingleControl('event', event.id, true)
                          }}
                        >
                          Reopen Registration
                        </button>
                      </>
                    )}
                  </div>

                  <details style={{ marginTop: 8 }}>
                    <summary style={{ cursor: 'pointer', fontSize: '0.78rem', color: '#163e34' }}>
                      Event Schedule Window
                    </summary>
                    <form
                      className="inline"
                      style={{ marginTop: 6, gap: 6, flexWrap: 'wrap' }}
                      onSubmit={e => {
                        e.preventDefault()
                        const fd = new FormData(e.currentTarget)
                        updateSingleControl('event', event.id, c.registration_open, {
                          opens_at: String(fd.get('opens_at') || ''),
                          closes_at: String(fd.get('closes_at') || '')
                        })
                      }}
                    >
                      <label style={{ fontSize: '0.75rem' }}>
                        Opens
                        <input type="datetime-local" name="opens_at" defaultValue={localTime(c.opens_at)} />
                      </label>
                      <label style={{ fontSize: '0.75rem' }}>
                        Closes
                        <input type="datetime-local" name="closes_at" defaultValue={localTime(c.closes_at)} />
                      </label>
                      <button type="submit" disabled={isEventPending} style={{ fontSize: '0.75rem', padding: '4px 8px' }}>
                        Save
                      </button>
                    </form>
                  </details>
                </div>
              </article>
            )
          })}
        </div>

        {filteredEvents.length === 0 && (
          <p style={{ textAlign: 'center', padding: '24px 0', color: '#666' }}>
            No sports events match the current filter.
          </p>
        )}
      </section>

      {/* =========================================================================
          REGISTRATION AUDIT HISTORY
          ========================================================================= */}
      <details style={{ marginTop: 24, padding: 14, background: '#fff', border: '1px solid #d5dfcf', borderRadius: 8 }}>
        <summary style={{ fontWeight: 700, cursor: 'pointer', fontSize: '1rem' }}>
          Registration Audit History ({data.registrationHistory?.length ?? 0} recent actions)
        </summary>
        <div style={{ marginTop: 12 }}>
          {data.registrationHistory?.map(h => (
            <p key={h.id} style={{ fontSize: '0.82rem', margin: '4px 0', borderBottom: '1px solid #f0f0f0', paddingBottom: 4 }}>
              <strong>{ist.format(new Date(h.recorded_at))} IST</strong> · <em>{h.action}</em> ({h.scope} /{' '}
              {data.events.find(e => e.id === h.target)?.name || h.target})
              {h.action === 'override'
                ? ` · ${h.details?.operation} · ${data.teams.find(t => t.id === h.details?.team_id)?.name ?? ''}`
                : ''}
              {h.details?.old_end !== h.details?.new_end
                ? ` · Closing time ${(localTime(h.details?.old_end ?? null) || 'unset')} → ${(localTime(h.details?.new_end ?? null) || 'unset')} IST`
                : ''}
              {h.details?.old_start !== h.details?.new_start
                ? ` · Opening time ${(localTime(h.details?.old_start ?? null) || 'unset')} → ${(localTime(h.details?.new_start ?? null) || 'unset')} IST`
                : ''}
            </p>
          ))}
          {!data.registrationHistory?.length && (
            <p style={{ fontSize: '0.85rem', color: '#666' }}>No registration changes logged yet.</p>
          )}
        </div>
      </details>
    </fieldset>
  )
}
