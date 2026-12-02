'use client'
import { useState, useMemo } from 'react'
import Link from 'next/link'
import type { SportEvent, Entry, Member, RegistrationControl } from '@/lib/types'
import { getEffectiveRegistrationStatus } from '@/lib/registration-policy'
import { useRefresh } from '../auto-refresh'

interface EventRegistryProps {
  events: SportEvent[]
  entries: Entry[]
  members: Member[]
  controls: RegistrationControl[]
  teamId: number
  section: string // 'register' or 'registrations'
}

export default function EventRegistry({
  events,
  entries,
  members,
  controls,
  teamId,
  section
}: EventRegistryProps) {
  useRefresh(5000)
  const [categoryFilter, setCategoryFilter] = useState<string>('')
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [searchTerm, setSearchTerm] = useState<string>('')

  // Compute status for all events once
  const eventStates = useMemo(() => {
    return events.map(e => {
      const eEntries = entries.filter(r => r.team_id === teamId && r.event_id === e.id)
      const eMembers = members.filter(m => m.team_id === teamId && m.event_id === e.id)
      const isGroup = e.kind === 'team'
      const isMultiGroup = isGroup && (e.max_groups ?? 1) > 1
      const baseCap = (isGroup ? e.group_size : e.team_limit) ?? 0
      const capacity = isMultiGroup ? baseCap * (e.max_groups ?? 2) : baseCap
      let isCompleted = false
      if (isMultiGroup) {
        const entryA = eEntries.find(r => (r.group_label ?? 'A') === 'A')
        const entryB = eEntries.find(r => r.group_label === 'B')
        const countA = entryA ? members.filter(m => m.entry_id === entryA.id).length : 0
        const countB = entryB ? members.filter(m => m.entry_id === entryB.id).length : 0
        isCompleted = (countA === baseCap && !entryA?.is_draft) && (countB === baseCap && !entryB?.is_draft)
      } else {
        isCompleted = capacity > 0 && eMembers.length === capacity && (!isGroup || eEntries.some(r => !r.is_draft))
      }
      const isPartial = eMembers.length > 0 && !isCompleted
      const eff = getEffectiveRegistrationStatus({ controls }, e)

      const completionState = isCompleted
        ? 'fully_registered'
        : isPartial
        ? 'partially_registered'
        : 'not_registered'

      return {
        event: e,
        eff,
        capacity,
        registeredCount: eMembers.length,
        completionState,
        isCompleted,
        isPartial,
        isGroup,
        hasEntries: eEntries.length > 0
      }
    })
  }, [events, entries, members, controls, teamId])

  // Filter and sort events: open/available events first, closed events underneath
  const filteredEvents = useMemo(() => {
    const term = searchTerm.trim().toLowerCase()
    return eventStates
      .filter(({ event, eff, completionState, hasEntries }) => {
        // In 'registrations' tab, only show events with existing entries
        if (section === 'registrations' && !hasEntries) return false

        // Category filter
        if (categoryFilter && event.category !== categoryFilter) return false

        // Search term
        if (term && !event.name.toLowerCase().includes(term)) return false

        // Status filter
        if (statusFilter === 'open' && !eff.isOpen) return false
        if (statusFilter === 'closed' && eff.isOpen) return false
        if (statusFilter === 'not_registered' && completionState !== 'not_registered') return false
        if (statusFilter === 'partially_registered' && completionState !== 'partially_registered') return false
        if (statusFilter === 'fully_registered' && completionState !== 'fully_registered') return false

        return true
      })
      .sort((a, b) => {
        if (a.eff.isOpen !== b.eff.isOpen) {
          return a.eff.isOpen ? -1 : 1
        }
        return a.event.name.localeCompare(b.event.name)
      })
  }, [eventStates, section, categoryFilter, searchTerm, statusFilter])

  const totalRegisteredEvents = eventStates.filter(s => s.hasEntries).length
  const totalOpenEvents = eventStates.filter(s => s.eff.isOpen).length

  return (
    <div className="event-registry-container">
      {/* Category Pills (Horizontal Scroll on Mobile) */}
      <div className="category-scroll-strip" role="tablist" aria-label="Filter events by category">
        {[
          { key: '', label: `All (${events.length})` },
          { key: 'A', label: 'Category A' },
          { key: 'B', label: 'Category B' },
          { key: 'C', label: 'Category C' }
        ].map(({ key, label }) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={categoryFilter === key}
            className={`cat-pill ${categoryFilter === key ? 'active' : ''}`}
            onClick={() => setCategoryFilter(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Search and Secondary Filter Toolbar */}
      <div className="registry-toolbar">
        <div className="search-box">
          <input
            type="search"
            placeholder="Search events by name..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="registry-search-input"
            aria-label="Search events"
          />
          {searchTerm && (
            <button
              type="button"
              className="clear-search-btn"
              onClick={() => setSearchTerm('')}
              aria-label="Clear search"
            >
              ✕
            </button>
          )}
        </div>

        <div className="filter-dropdown-wrap">
          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
            className="registry-filter-select"
            aria-label="Filter by registration or completion status"
          >
            <option value="all">All Statuses ({eventStates.length})</option>
            <option value="open">Open for Registration ({totalOpenEvents})</option>
            <option value="closed">Closed / Blocked</option>
            <option value="not_registered">Not Registered</option>
            <option value="partially_registered">Partially Registered</option>
            <option value="fully_registered">Fully Registered</option>
          </select>
        </div>

        {(categoryFilter || searchTerm || statusFilter !== 'all') && (
          <button
            type="button"
            className="reset-filters-btn"
            onClick={() => {
              setCategoryFilter('')
              setSearchTerm('')
              setStatusFilter('all')
            }}
          >
            Reset
          </button>
        )}
      </div>

      {/* Summary Stats Strip */}
      <div className="registry-summary-bar">
        <span>
          Showing <strong>{filteredEvents.length}</strong> of {events.length} events
        </span>
        <span className="summary-split">
          <strong>{totalRegisteredEvents}</strong> entered · <strong>{totalOpenEvents}</strong> open
        </span>
      </div>

      {/* Compact Event Rows List */}
      <div className="event-compact-list" role="list">
        {filteredEvents.map(({ event, eff, capacity, registeredCount, completionState, isCompleted, isPartial, isGroup }) => {
          const ratioPercent = capacity > 0 ? Math.min(100, Math.round((registeredCount / capacity) * 100)) : 0

          return (
            <article
              key={event.id}
              className={`event-compact-row ${!eff.isOpen ? 'is-closed' : ''} ${isCompleted ? 'is-completed' : ''}`}
              role="listitem"
            >
              <div className="event-info-col">
                <div className="event-title-row">
                  <div className="event-name-wrap">
                    <span className={`cat-pill-badge cat-${event.category.toLowerCase()}`}>
                      Cat {event.category}
                    </span>
                    <h4 className="event-name">{event.name}</h4>
                  </div>
                  <span className="event-format-badge">
                    {isGroup
                      ? (event.max_groups ?? 1) > 1
                        ? `Multi-Group (2×${event.group_size} players)`
                        : `Group (${event.group_size} players)`
                      : `Individual (up to ${event.team_limit ?? 2})`}
                  </span>
                </div>

                <div className="event-meta-row">
                  <div className="badges-group">
                    {/* Availability */}
                    {eff.isOpen ? (
                      <span className="badge-avail-open">
                        <span className="pulse-dot" aria-hidden="true" />
                        {eff.isReplacementOnly ? 'Replacement Open' : 'Registration Open'}
                      </span>
                    ) : eff.statusText === 'Blocked' ? (
                      <span className="badge-avail-blocked">
                        ⚠ {eff.reasonMessage.replace('Blocked by ', '')}
                      </span>
                    ) : eff.lifecycleStatus === 'event_completed' ? (
                      <span className="badge-avail-closed">✓ Event Completed</span>
                    ) : eff.lifecycleStatus === 'coming_soon' ? (
                      <span className="badge-avail-blocked">◷ Coming Soon</span>
                    ) : eff.lifecycleStatus === 'replacement_closed' ? (
                      <span className="badge-avail-closed">🔒 Replacement Closed</span>
                    ) : (
                      <span className="badge-avail-closed">🔒 Registration Closed</span>
                    )}

                    {/* Completion State */}
                    {isCompleted ? (
                      <span className="badge-comp-full">✓ Fully Entered ({registeredCount}/{capacity})</span>
                    ) : isPartial ? (
                      <span className="badge-comp-partial">⏳ In Progress ({registeredCount}/{capacity})</span>
                    ) : (
                      <span className="badge-comp-empty">○ Not Entered (0/{capacity})</span>
                    )}
                  </div>

                  {/* Compact Progress Bar */}
                  <div className="event-mini-progress-wrap" aria-hidden="true">
                    <div className="event-mini-progress-track">
                      <div
                        className={`event-mini-progress-fill ${isCompleted ? 'fill-full' : isPartial ? 'fill-partial' : ''}`}
                        style={{ width: `${ratioPercent}%` }}
                      />
                    </div>
                    <span className="progress-percent-text">{ratioPercent}%</span>
                  </div>
                </div>
              </div>

              {/* Action Column */}
              <div className="event-action-col">
                <Link
                  prefetch={false}
                  href={`/staff/${section}?event=${event.id}`}
                  className={`event-action-btn ${
                    !eff.isOpen
                      ? 'btn-view'
                      : eff.isReplacementOnly && registeredCount === 0
                      ? 'btn-view'
                      : isCompleted
                      ? 'btn-manage-full'
                      : registeredCount > 0
                      ? 'btn-manage'
                      : 'btn-register'
                  }`}
                  aria-label={`${!eff.isOpen ? 'View entries for' : registeredCount > 0 ? 'Manage entries for' : 'Register entries for'} ${event.name}`}
                >
                  {!eff.isOpen ? (
                    <>{eff.lifecycleStatus === 'event_completed' ? 'Event Completed' : eff.lifecycleStatus === 'coming_soon' ? 'Coming Soon' : 'View Lineup'} <span className="btn-arrow" aria-hidden="true">↗</span></>
                  ) : eff.isReplacementOnly ? (
                    registeredCount > 0 ? (
                      <>Replace <span className="btn-arrow" aria-hidden="true">✎</span></>
                    ) : (
                      <>View Only <span className="btn-arrow" aria-hidden="true">↗</span></>
                    )
                  ) : isCompleted ? (
                    <>Manage <span className="btn-arrow" aria-hidden="true">✎</span></>
                  ) : registeredCount > 0 ? (
                    <>Continue <span className="btn-arrow" aria-hidden="true">→</span></>
                  ) : (
                    <>Register <span className="btn-arrow" aria-hidden="true">→</span></>
                  )}
                </Link>
              </div>
            </article>
          )
        })}

        {filteredEvents.length === 0 && (
          <div className="empty-registry-state">
            <p>No sports events match your filter criteria.</p>
            <button
              type="button"
              className="reset-filters-btn"
              onClick={() => {
                setCategoryFilter('')
                setSearchTerm('')
                setStatusFilter('all')
              }}
            >
              Reset all filters
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
