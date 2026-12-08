'use client'
import { useMemo, useState } from 'react'
import Link from 'next/link'
import Photo from '../photo'
import type { SportEvent, Team, Entry, Member, RegistrationControl, Student } from '@/lib/types'
import { getEffectiveRegistrationStatus } from '@/lib/registration-policy'

interface RegistrationCheckerProps {
  events: SportEvent[]
  teams: Team[]
  entries: Entry[]
  members: Member[]
  students: Student[]
  controls: RegistrationControl[]
  initialTeam?: string
  initialCategory?: string
  initialQuery?: string
}

type UnitStatus = 'completed' | 'partial' | 'empty'

interface TeamUnit {
  key: string
  team: Team
  groupLabel: 'A' | 'B' | null
  label: string
  capacity: number
  used: number
  submitted: boolean
  status: UnitStatus
  people: Student[]
  hasEntries: boolean
  lastUpdated: string | null
}

const istFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  dateStyle: 'medium',
  timeStyle: 'short'
})

function formatLastUpdated(ts: string | null): string {
  if (!ts) return 'Not Available'
  const d = new Date(ts)
  return Number.isNaN(d.getTime()) ? 'Not Available' : `${istFormatter.format(d)} IST`
}

export default function RegistrationChecker({
  events,
  teams,
  entries,
  members,
  students,
  controls,
  initialTeam = '',
  initialCategory = '',
  initialQuery = ''
}: RegistrationCheckerProps) {
  const [categoryFilter, setCategoryFilter] = useState<string>(initialCategory)
  const [teamFilter, setTeamFilter] = useState<string>(initialTeam)
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [searchTerm, setSearchTerm] = useState<string>(initialQuery)
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set())

  const studentMap = useMemo(() => {
    const map = new Map<string, Student>()
    for (const s of students) map.set(s.id, s)
    return map
  }, [students])

  const eventCards = useMemo(() => {
    return events.map(ev => {
      const eff = getEffectiveRegistrationStatus({ controls }, ev)
      const isTeamEvent = ev.kind === 'team'
      const maxGroups = isTeamEvent ? (ev.max_groups ?? 1) : 1
      const capacity = isTeamEvent ? (ev.group_size ?? 0) : (ev.team_limit ?? 0)

      const units: TeamUnit[] = []
      for (const team of teams) {
        const labels: ('A' | 'B' | null)[] = isTeamEvent && maxGroups > 1 ? ['A', 'B'] : [null]
        for (const gLabel of labels) {
          const matchingEntries = entries.filter(
            r =>
              r.event_id === ev.id &&
              r.team_id === team.id &&
              (!isTeamEvent || !gLabel || (r.group_label ?? 'A') === gLabel)
          )
          const entryIds = new Set(matchingEntries.map(r => r.id))
          const unitMembers = members.filter(m =>
            isTeamEvent && gLabel
              ? entryIds.has(m.entry_id)
              : m.event_id === ev.id && m.team_id === team.id
          )

          const people: Student[] = []
          const seen = new Set<string>()
          for (const m of unitMembers) {
            if (seen.has(m.student_id)) continue
            seen.add(m.student_id)
            const stu = studentMap.get(m.student_id)
            if (stu) people.push(stu)
          }
          people.sort((a, b) => a.name.localeCompare(b.name))

          const used = people.length
          const submitted = matchingEntries.some(r => !r.is_draft)
          const isComplete = capacity > 0 && used === capacity && (!isTeamEvent || submitted)
          const status: UnitStatus = isComplete ? 'completed' : used > 0 ? 'partial' : 'empty'
          const timestamps = matchingEntries
            .map(r => r.updated_at ?? r.created_at)
            .filter((v): v is string => Boolean(v))
            .sort()
          const lastUpdated = timestamps.length ? timestamps[timestamps.length - 1] : null

          units.push({
            key: `${ev.id}-${team.id}-${gLabel ?? 'single'}`,
            team,
            groupLabel: gLabel,
            label: gLabel ? `${team.name} — Group ${gLabel}` : team.name,
            capacity,
            used,
            submitted,
            status,
            people,
            hasEntries: matchingEntries.length > 0,
            lastUpdated
          })
        }
      }

      const completedUnits = units.filter(u => u.status === 'completed').length
      const totalPeople = units.reduce((sum, u) => sum + u.used, 0)
      const totalCapacity = units.reduce((sum, u) => sum + u.capacity, 0)

      return {
        event: ev,
        eff,
        isTeamEvent,
        maxGroups,
        capacity,
        units,
        completedUnits,
        totalPeople,
        totalCapacity
      }
    })
  }, [events, teams, entries, members, controls, studentMap])

  const filteredEventCards = useMemo(() => {
    const term = searchTerm.trim().toLowerCase()
    const selectedTeamId = teamFilter ? Number(teamFilter) : null

    return eventCards
      .map(card => {
        if (categoryFilter && card.event.category !== categoryFilter) return null
        if (statusFilter === 'open' && !card.eff.isOpen) return null
        if (statusFilter === 'closed' && card.eff.isOpen) return null

        const visibleUnits = card.units.filter(u => {
          if (selectedTeamId && u.team.id !== selectedTeamId) return false
          if (statusFilter === 'completed' && u.status !== 'completed') return false
          if (statusFilter === 'needs_attention' && u.status === 'completed') return false
          return true
        })

        if (visibleUnits.length === 0) return null

        let studentMatched = false
        if (term) {
          const eventMatch = card.event.name.toLowerCase().includes(term)
          const unitMatch = visibleUnits.some(u => {
            if (u.label.toLowerCase().includes(term)) return true
            const hit = u.people.some(
              p =>
                p.name.toLowerCase().includes(term) ||
                (p.chest_number && p.chest_number.toLowerCase().includes(term))
            )
            if (hit) studentMatched = true
            return hit
          })
          if (!eventMatch && !unitMatch) return null
        }

        return { ...card, visibleUnits, studentMatched }
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
  }, [eventCards, categoryFilter, teamFilter, statusFilter, searchTerm])

  function toggleEvent(id: string) {
    setExpandedIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const hasFilters = Boolean(categoryFilter || teamFilter || statusFilter !== 'all' || searchTerm)

  return (
    <div className="reg-checker-container">
      {/* Simple Filter Bar */}
      <div className="reg-controls-panel panel">
        <div className="reg-top-row">
          <div className="reg-cat-pills" role="tablist" aria-label="Filter by category">
            {[
              { id: '', label: `All (${events.length})` },
              { id: 'A', label: 'Category A' },
              { id: 'B', label: 'Category B' },
              { id: 'C', label: 'Category C' }
            ].map(cat => (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={categoryFilter === cat.id}
                className={`reg-cat-pill ${categoryFilter === cat.id ? 'active' : ''}`}
                onClick={() => setCategoryFilter(cat.id)}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <span className="reg-hint-text">Click any event to view its 3 teams &amp; members</span>
        </div>

        <div className="reg-filter-row">
          <div className="reg-search-wrap">
            <input
              type="search"
              placeholder="Search event or student name / chest #..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="reg-search-input"
              aria-label="Search events or students"
            />
            {searchTerm && (
              <button
                type="button"
                className="reg-clear-btn"
                onClick={() => setSearchTerm('')}
                aria-label="Clear search"
              >
                ✕
              </button>
            )}
          </div>

          <select
            value={teamFilter}
            onChange={e => setTeamFilter(e.target.value)}
            className="reg-select"
            aria-label="Filter by team"
          >
            <option value="">All 3 Teams</option>
            {teams.map(t => (
              <option key={t.id} value={String(t.id)}>
                {t.name}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
            className="reg-select"
            aria-label="Filter by status"
          >
            <option value="all">All Statuses</option>
            <option value="needs_attention">Incomplete / Missing Teams</option>
            <option value="completed">Completed Teams Only</option>
            <option value="open">Open Events</option>
            <option value="closed">Closed Events</option>
          </select>

          {hasFilters && (
            <button
              type="button"
              className="reg-reset-btn"
              onClick={() => {
                setCategoryFilter('')
                setTeamFilter('')
                setStatusFilter('all')
                setSearchTerm('')
              }}
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Simple Click-to-Expand Event List */}
      <div className="reg-simple-list">
        {filteredEventCards.map(card => {
          const ev = card.event
          const isOpen = expandedIds.has(ev.id) || card.studentMatched
          const allComplete = card.completedUnits === card.units.length

          return (
            <article key={ev.id} className={`reg-simple-card ${isOpen ? 'is-expanded' : ''}`}>
              <button
                type="button"
                className="reg-simple-row-btn"
                aria-expanded={isOpen}
                onClick={() => toggleEvent(ev.id)}
              >
                <div className="reg-simple-left">
                  <span className={`reg-cat-badge cat-${ev.category.toLowerCase()}`}>
                    Cat {ev.category}
                  </span>
                  <strong className="reg-simple-title">{ev.name}</strong>
                  <span className="reg-format-tag">
                    {card.isTeamEvent
                      ? card.maxGroups > 1
                        ? `2×${card.capacity} players`
                        : `${card.capacity} players`
                      : `Up to ${card.capacity}/team`}
                  </span>
                </div>

                <div className="reg-simple-right">
                  <span className={`reg-open-pill ${card.eff.isOpen ? 'is-open' : 'is-closed'}`}>
                    {card.eff.isOpen ? 'Open' : 'Closed'}
                  </span>
                  <span
                    className={`reg-slot-badge ${
                      allComplete
                        ? 'badge-completed'
                        : card.totalPeople > 0
                        ? 'badge-partial'
                        : 'badge-empty'
                    }`}
                  >
                    {card.totalPeople}/{card.totalCapacity} registered · {card.completedUnits}/
                    {card.units.length} {card.maxGroups > 1 ? 'groups' : 'teams'}
                  </span>
                  <span className="reg-chevron" aria-hidden="true">
                    {isOpen ? '▾' : '▸'}
                  </span>
                </div>
              </button>

              {isOpen && (
                <div className="reg-simple-body">
                  <div className="reg-teams-grid">
                    {card.visibleUnits.map(u => (
                      <div key={u.key} className={`reg-team-slot-box status-${u.status}`}>
                        <div className="reg-slot-head">
                          <strong className="reg-slot-team-name">{u.label}</strong>
                          <span className={`reg-slot-badge badge-${u.status}`}>
                            {u.status === 'completed'
                              ? `✓ ${u.used}/${u.capacity}`
                              : u.status === 'partial'
                              ? `⏳ ${u.used}/${u.capacity}${u.submitted ? '' : ' Draft'}`
                              : `○ 0/${u.capacity}`}
                          </span>
                        </div>

                        {u.people.length > 0 ? (
                          <div className="reg-people-chips">
                            {u.people.map(p => (
                              <span key={p.id} className="reg-person-chip">
                                <Photo
                                  src={p.photo_url || p.profile_photo_url || p.image_link}
                                  name=""
                                />
                                <span className="reg-person-name">{p.name}</span>
                                {p.chest_number && (
                                  <span className="reg-person-chest">#{p.chest_number}</span>
                                )}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <p className="reg-no-entries-hint">No participants registered yet.</p>
                        )}

                        <div
                          className="reg-slot-footer"
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 8,
                            flexWrap: 'wrap'
                          }}
                        >
                          <span style={{ fontSize: '0.76rem', color: '#514a70' }}>
                            {u.hasEntries ? `Updated: ${formatLastUpdated(u.lastUpdated)}` : ''}
                          </span>
                          <Link
                            prefetch={false}
                            href={`?event=${ev.id}&team=${u.team.id}`}
                            className="reg-manage-link"
                          >
                            Edit / Manage →
                          </Link>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </article>
          )
        })}

        {filteredEventCards.length === 0 && (
          <div className="panel empty-reg-box">
            <p>No events match your current filters.</p>
          </div>
        )}
      </div>
    </div>
  )
}
