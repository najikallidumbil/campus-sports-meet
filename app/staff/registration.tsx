'use client'
import { useDeferredValue, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import type { Dashboard, SportEvent, Student, Entry, Member } from '@/lib/types'
import { getEffectiveRegistrationStatus } from '@/lib/registration-policy'
import { participation } from '@/lib/participation'
import { ParticipationSummary } from './participation-summary'
import { Avatar } from '../result-card'
import { useRefresh } from '../auto-refresh'

export function StudentPhoto({ student }: { student: Student }) {
  return <Avatar name={student.name} src={student.photo_url || student.profile_photo_url || student.image_link} />
}
import { teamState as teamRegistration } from '@/lib/team-state'
export { teamRegistration }

type Props = {
  data: Dashboard
  event: SportEvent
  team: number
  submit: (e: FormEvent<HTMLFormElement>, action: string) => void
  notice?: string
  activeGroup?: 'A' | 'B'
  onGroupChange?: (group: 'A' | 'B') => void
}

export function Registration({ data, event, team, submit, notice, activeGroup: controlledGroup, onGroupChange }: Props) {
  const isMultiGroup = event.kind === 'team' && (event.max_groups ?? 1) > 1
  const [internalGroup, setInternalGroup] = useState<'A' | 'B'>('A')
  const activeGroup = controlledGroup ?? internalGroup
  const setActiveGroup = (g: 'A' | 'B') => {
    setInternalGroup(g)
    onGroupChange?.(g)
  }

  // Multi-group specific entries and memberships
  const entryA = useMemo(
    () => data.entries.find(r => r.team_id === team && r.event_id === event.id && (r.group_label ?? 'A') === 'A'),
    [data.entries, team, event.id]
  )
  const entryB = useMemo(
    () => data.entries.find(r => r.team_id === team && r.event_id === event.id && r.group_label === 'B'),
    [data.entries, team, event.id]
  )

  const initialMembersA = useMemo(
    () => (entryA ? data.members.filter(m => m.entry_id === entryA.id).map(m => m.student_id) : []),
    [entryA, data.members]
  )
  const initialMembersB = useMemo(
    () => (entryB ? data.members.filter(m => m.entry_id === entryB.id).map(m => m.student_id) : []),
    [entryB, data.members]
  )

  // Standard non-multi-group state fallback
  const { entries: stdEntries, members: stdMembers, capacity: stdCapacity } = useMemo(
    () => teamRegistration(data, event, team),
    [data, event, team]
  )

  const [idsA, setIdsA] = useState<string[]>(initialMembersA)
  const [idsB, setIdsB] = useState<string[]>(initialMembersB)
  const [stdIds, setStdIds] = useState<string[]>(stdMembers.map(m => m.student_id))

  const prevServerA = useRef(initialMembersA.join(','))
  const prevServerB = useRef(initialMembersB.join(','))
  const prevServerStd = useRef(stdMembers.map(m => m.student_id).join(','))

  useEffect(() => {
    const key = initialMembersA.join(',')
    if (key !== prevServerA.current) {
      prevServerA.current = key
      setIdsA(initialMembersA)
    }
  }, [initialMembersA])

  useEffect(() => {
    const key = initialMembersB.join(',')
    if (key !== prevServerB.current) {
      prevServerB.current = key
      setIdsB(initialMembersB)
    }
  }, [initialMembersB])

  useEffect(() => {
    const next = stdMembers.map(m => m.student_id)
    const key = next.join(',')
    if (key !== prevServerStd.current) {
      prevServerStd.current = key
      setStdIds(next)
    }
  }, [stdMembers])

  const [query, setQuery] = useState('')
  const roster = data.students.filter(s => s.team_id === team)
  const search = useDeferredValue(query.trim().toLowerCase())
  const [limit, setLimit] = useState(24)
  const matches = roster.filter(s => s.name.toLowerCase().includes(search) || (s.chest_number && s.chest_number.toLowerCase().includes(search)))
  const visible = matches.slice(0, limit)

  const capacity = isMultiGroup ? (event.group_size ?? 0) : stdCapacity
  const currentIds = isMultiGroup ? (activeGroup === 'A' ? idsA : idsB) : stdIds
  const setCurrentIds = isMultiGroup ? (activeGroup === 'A' ? setIdsA : setIdsB) : setStdIds
  const currentEntry = isMultiGroup ? (activeGroup === 'A' ? entryA : entryB) : stdEntries[0]
  const currentPrevious = isMultiGroup ? (activeGroup === 'A' ? initialMembersA : initialMembersB) : stdMembers.map(m => m.student_id)

  const otherIds = isMultiGroup ? (activeGroup === 'A' ? idsB : idsA) : []
  const otherGroupLabel = activeGroup === 'A' ? 'B' : 'A'

  const group = event.kind === 'team'

  const usage = useMemo(() => {
    const counts = new Map<string, number>()
    for (const m of data.members) {
      if (m.event_id !== event.id) counts.set(m.student_id, (counts.get(m.student_id) ?? 0) + 1)
    }
    return counts
  }, [event.id, data.members])

  useRefresh(5000)
  const eff = getEffectiveRegistrationStatus(data, event)
  const closed = !eff.isOpen
  const replacementBlocked = eff.isReplacementOnly && currentPrevious.length === 0 && data.staff.role !== 'admin'
  const locked = (closed && data.staff.role !== 'admin') || replacementBlocked

  function toggle(id: string) {
    if (isMultiGroup && otherIds.includes(id)) {
      return // Disallow duplicate participation across groups of the same event
    }
    setCurrentIds(current =>
      current.includes(id)
        ? current.filter(v => v !== id)
        : current.length < capacity
        ? [...current, id]
        : current
    )
  }

  const overLimit = capacity > 0 && currentIds.length > capacity
  const isFull = capacity > 0 && currentIds.length === capacity
  const isCompleteForSubmit = group ? currentIds.length === capacity : currentIds.length > 0 && currentIds.length <= capacity
  const progressPercent = capacity > 0 ? Math.min(100, Math.round((currentIds.length / capacity) * 100)) : 0

  return (
    <form
      className="registration-form with-sticky-bar"
      onSubmit={e => {
        const button = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null
        submit(e, group ? (button?.value === 'group_draft' ? 'group_draft' : 'entry') : 'lineup')
      }}
    >
      {closed && (
        <div
          role="alert"
          className="registration-alert-box"
          style={{
            background: '#fef2f2',
            border: '1px solid #fecaca',
            color: '#991b1b',
            padding: '12px 16px',
            borderRadius: 8,
            margin: '8px 0 16px'
          }}
        >
          <strong style={{ display: 'block', marginBottom: 2 }}>{eff.lifecycleLabel}</strong>
          <p style={{ margin: 0, fontSize: '0.9rem' }}>
            {eff.teamNotice ||
              (eff.blockingReason === 'individual'
                ? 'Registration is closed for this event.'
                : 'Registration is currently blocked by the Super Admin.')}
          </p>
          {!locked && <input type="hidden" name="override_confirmed" value="true" />}
        </div>
      )}

      {!closed && eff.isReplacementOnly && (
        <div
          role="status"
          className="registration-alert-box"
          style={{
            background: '#fffbeb',
            border: '1px solid #fde68a',
            color: '#92400e',
            padding: '12px 16px',
            borderRadius: 8,
            margin: '8px 0 16px'
          }}
        >
          <strong style={{ display: 'block', marginBottom: 2 }}>Replacement Open</strong>
          <p style={{ margin: 0, fontSize: '0.9rem' }}>
            {replacementBlocked
              ? 'Only teams with existing registered participants can make replacements during this window.'
              : 'You may replace existing registered participants without exceeding the permitted participant limit.'}
          </p>
        </div>
      )}

      {/* Hidden Fields for Backend */}
      <input type="hidden" name="team_id" value={team} />
      <input type="hidden" name="event_id" value={event.id} />
      {isMultiGroup && <input type="hidden" name="group_label" value={activeGroup} />}
      {group && currentEntry && <input type="hidden" name="id" value={currentEntry.id} />}
      <input type="hidden" name="previous" value={currentPrevious.join(',')} />
      {currentIds.map(id => (
        <input key={id} type="hidden" name="member" value={id} />
      ))}

      {/* Multi-Group Tabs Selector */}
      {isMultiGroup && (
        <div className="multi-group-selector-card">
          <div className="multi-group-header">
            <span className="multi-group-title">
              Multi-Group Squad Selection (Max 2 Groups · {capacity * 2} Players Total)
            </span>
            <span className="multi-group-total-badge">
              Combined: {idsA.length + idsB.length}/{capacity * 2}
            </span>
          </div>

          <div
            className="multi-group-tabs-row"
            role="tablist"
            aria-label="Select competing group"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeGroup === 'A'}
              onClick={() => setActiveGroup('A')}
              className={`group-tab-btn ${activeGroup === 'A' ? 'active' : ''}`}
            >
              <div className="group-tab-label-wrap">
                <span className="group-letter-badge">A</span>
                <span className="group-tab-name">Group A Squad</span>
              </div>
              <span
                className={`group-tab-count-pill ${
                  idsA.length === capacity && !entryA?.is_draft ? 'count-full' : ''
                }`}
              >
                {idsA.length}/{capacity} {idsA.length === capacity && !entryA?.is_draft ? '✓' : ''}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeGroup === 'B'}
              onClick={() => setActiveGroup('B')}
              className={`group-tab-btn ${activeGroup === 'B' ? 'active' : ''}`}
            >
              <div className="group-tab-label-wrap">
                <span className="group-letter-badge">B</span>
                <span className="group-tab-name">Group B Squad</span>
              </div>
              <span
                className={`group-tab-count-pill ${
                  idsB.length === capacity && !entryB?.is_draft ? 'count-full' : ''
                }`}
              >
                {idsB.length}/{capacity} {idsB.length === capacity && !entryB?.is_draft ? '✓' : ''}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Current Selection Summary Card */}
      <div className="selection-summary-card">
        <div className="selection-header">
          <div className="selection-title-group">
            <h3 className="selection-heading">
              {isMultiGroup ? `Group ${activeGroup} Lineup` : group ? 'Group Lineup' : 'Individual Lineup'}
            </h3>
            <span className="selection-subtext">
              {group ? `Requires exactly ${capacity} players` : `Allows up to ${capacity} participants`}
            </span>
          </div>
          <div className="selection-badge">
            <span className={`slot-count ${isFull ? 'full' : ''}`}>
              {currentIds.length} / {capacity} slots
            </span>
          </div>
        </div>

        {/* Over-Limit Warning (e.g. existing group exceeds updated limit) */}
        {overLimit && (
          <div
            role="alert"
            style={{
              background: '#fef2f2',
              border: '1px solid #fecaca',
              color: '#991b1b',
              padding: '10px 14px',
              borderRadius: 8,
              marginBottom: 12,
              fontSize: '0.88rem'
            }}
          >
            <strong>Participant limit exceeded:</strong>{' '}
            {isMultiGroup ? `Group ${activeGroup}` : 'This lineup'} currently has {currentIds.length} participants, which exceeds the limit of {capacity}. Please remove {currentIds.length - capacity} participant(s) and save.
          </div>
        )}

        {/* Progress Bar */}
        <div className="selection-progress-bar" aria-hidden="true">
          <div
            className={`selection-progress-fill ${isFull ? 'full' : ''}`}
            style={{ width: `${progressPercent}%` }}
          />
        </div>

        {/* Selected Participants Chips & Slots */}
        {currentIds.length === 0 ? (
          <div className="empty-roster-prompt">
            <p className="empty-prompt-title">No participants added yet</p>
            <p className="empty-prompt-hint">Tap any eligible student from the roster below to fill slots.</p>
          </div>
        ) : (
          <div className="selected-roster-grid">
            {currentIds.map((id, index) => {
              const student = roster.find(s => s.id === id)
              if (!student) return null
              return (
                <div key={student.id} className="selected-athlete-chip">
                  <div className="athlete-chip-left">
                    <span className="slot-number-tag">#{index + 1}</span>
                    <StudentPhoto student={student} />
                    <div className="athlete-chip-meta">
                      <span className="athlete-chip-name">{student.name}</span>
                      {student.chest_number && (
                        <span className="athlete-chest-tag">Chest: {student.chest_number}</span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="chip-remove-btn"
                    disabled={locked}
                    onClick={() => toggle(student.id)}
                    aria-label={`Remove ${student.name}`}
                  >
                    ✕
                  </button>
                </div>
              )
            })}
            {/* Show remaining vacant slots as compact indicators */}
            {group && currentIds.length < capacity && (
              Array.from({ length: capacity - currentIds.length }, (_, i) => (
                <div key={`vacant-${i}`} className="vacant-slot-chip" aria-hidden="true">
                  <span className="vacant-slot-icon">+</span>
                  <span className="vacant-slot-label">Slot {currentIds.length + i + 1} Open</span>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Student Roster Search & Picker */}
      <div className="roster-picker-section">
        <div className="picker-search-bar">
          <div className="search-header-row">
            <label htmlFor="student-search-input" className="search-label">
              Team Student Roster ({matches.length} eligible)
            </label>
            <span className="search-hint">Tap student to select/deselect</span>
          </div>
          <div className="search-input-wrap">
            <span className="search-icon" aria-hidden="true">🔍</span>
            <input
              id="student-search-input"
              type="search"
              placeholder="Filter students by name or chest number..."
              value={query}
              onChange={e => setQuery(e.target.value)}
              className="student-search-input"
              aria-label="Filter student roster"
            />
            {query && (
              <button
                type="button"
                className="clear-search-btn"
                onClick={() => setQuery('')}
                aria-label="Clear student search"
              >
                ✕
              </button>
            )}
          </div>
        </div>

        {/* Roster List */}
        <div className="picker-list-container" role="list" aria-label="Student roster options">
          {visible.map(s => {
            const checked = currentIds.includes(s.id)
            const inOtherGroup = isMultiGroup && otherIds.includes(s.id)
            const atStudentLimit =
              data.studentLimit !== null && (usage.get(s.id) ?? 0) >= data.studentLimit
            const p = data.participation
            const cap = p?.limits[event.category]
            const blocked =
              p &&
              cap != null &&
              !p.events.find(e => e.id === event.id)?.exempt &&
              !p.members[s.id]?.includes(event.id) &&
              participation(p, s.id).count(event.category) >= cap

            const isDisabled = locked || inOtherGroup || (!checked && (currentIds.length >= capacity || atStudentLimit || blocked))

            return (
              <div
                key={s.id}
                role="listitem"
                className={`student-roster-row ${checked ? 'selected' : ''} ${isDisabled ? 'disabled' : ''}`}
                onClick={e => {
                  if (!isDisabled && (e.target as HTMLElement).tagName !== 'INPUT' && (e.target as HTMLElement).tagName !== 'A') {
                    toggle(s.id)
                  }
                }}
              >
                <div className="student-main-info">
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={isDisabled}
                    onChange={() => toggle(s.id)}
                    aria-label={`Select ${s.name}`}
                    className="student-checkbox"
                  />
                  <div className="student-photo-wrapper">
                    <StudentPhoto student={s} />
                    {checked && <span className="photo-check-badge" aria-hidden="true">✓</span>}
                  </div>
                  <div className="student-details">
                    <span className="student-name">{s.name}</span>
                    {s.chest_number && (
                      <span className="student-chest-badge">#{s.chest_number}</span>
                    )}
                  </div>
                </div>

                <div className="student-badges-col">
                  {inOtherGroup && (
                    <span className="limit-warning group-duplicate-badge">
                      ⚠️ In Group {otherGroupLabel}
                    </span>
                  )}
                  {p && !inOtherGroup && <ParticipationSummary data={p} id={s.id} />}
                  {blocked && !inOtherGroup && (
                    <span className="limit-warning">
                      Max {cap} Cat {event.category} events reached
                    </span>
                  )}
                  {atStudentLimit && !blocked && !inOtherGroup && (
                    <span className="limit-warning">Student event limit reached</span>
                  )}
                </div>
              </div>
            )
          })}

          {matches.length === 0 && (
            <div className="no-matches-box">
              <p className="no-matches-text">No students found matching &quot;{query}&quot;.</p>
              <button
                type="button"
                className="reset-search-btn"
                onClick={() => setQuery('')}
              >
                Clear search filter
              </button>
            </div>
          )}

          {matches.length > limit && (
            <button
              type="button"
              className="show-more-btn"
              onClick={() => setLimit(limit + 24)}
            >
              Show more students ({matches.length - limit} remaining)
            </button>
          )}
        </div>
      </div>

      {/* Floating / Sticky Mobile Action Bar */}
      <div className="registration-sticky-bar" role="region" aria-label="Registration actions">
        {notice && (
          <p
            role="status"
            style={{
              margin: '0 0 8px',
              padding: '8px 12px',
              borderRadius: 6,
              fontSize: '0.86rem',
              fontWeight: 600,
              background: notice === 'Changes saved.' ? '#ecfdf5' : '#fef2f2',
              color: notice === 'Changes saved.' ? '#065f46' : '#991b1b',
              border: `1px solid ${notice === 'Changes saved.' ? '#a7f3d0' : '#fecaca'}`
            }}
          >
            {notice}
          </p>
        )}
        <div className="sticky-bar-content">
          <div className="sticky-status-summary">
            <span className="sticky-count">
              <strong>{currentIds.length}</strong> / {capacity} slots {isMultiGroup ? `(Group ${activeGroup})` : ''}
            </span>
            <span className="sticky-state-label">
              {overLimit ? `Remove ${currentIds.length - capacity} to save` : isFull ? '✓ Complete' : `${capacity - currentIds.length} needed`}
            </span>
          </div>

          <div className="sticky-actions-group">
            {group && (
              <button
                type="submit"
                value="group_draft"
                disabled={locked || !capacity || currentIds.length > capacity}
                className="btn-draft-save"
              >
                Save draft
              </button>
            )}
            <button
              type="submit"
              disabled={
                locked ||
                !capacity ||
                currentIds.length > capacity ||
                (group && currentIds.length !== capacity)
              }
              className="btn-primary-save"
            >
              {group ? (isMultiGroup ? `Submit Group ${activeGroup}` : 'Submit group') : 'Save participants'}
            </button>
          </div>
        </div>
      </div>
    </form>
  )
}
