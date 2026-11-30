'use client'
import { useDeferredValue, useMemo, useState, type FormEvent } from 'react'
import type { Dashboard, SportEvent, Student, Entry, Member } from '@/lib/types'
import { getEffectiveRegistrationStatus } from '@/lib/registration-policy'
import { participation } from '@/lib/participation'
import { ParticipationSummary } from './participation-summary'
import Photo from '../photo'

export function StudentPhoto({ student }: { student: Student }) {
  return <Photo name="" src={student.photo_url || student.profile_photo_url || student.image_link} />
}
import { teamState as teamRegistration } from '@/lib/team-state'
export { teamRegistration }

type Props = {
  data: Dashboard
  event: SportEvent
  team: number
  submit: (e: FormEvent<HTMLFormElement>, action: string) => void
}

export function Registration({ data, event, team, submit }: Props) {
  const isMultiGroup = event.kind === 'team' && (event.max_groups ?? 1) > 1
  const [activeGroup, setActiveGroup] = useState<'A' | 'B'>('A')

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

  const [query, setQuery] = useState('')
  const roster = data.students.filter(s => s.team_id === team)
  const search = useDeferredValue(query.trim().toLowerCase())
  const [limit, setLimit] = useState(24)
  const matches = roster.filter(s => s.name.toLowerCase().includes(search))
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

  const eff = getEffectiveRegistrationStatus(data, event)
  const closed = !eff.isOpen
  const locked = closed && data.staff.role !== 'admin'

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

  const isFull = capacity > 0 && currentIds.length >= capacity
  const isCompleteForSubmit = group ? currentIds.length === capacity : currentIds.length > 0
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
          <strong style={{ display: 'block', marginBottom: 2 }}>Registration unavailable</strong>
          <p style={{ margin: 0, fontSize: '0.9rem' }}>
            {eff.teamNotice ||
              (eff.blockingReason === 'individual'
                ? 'Registration is closed for this event.'
                : 'Registration is currently blocked by the Super Admin.')}
          </p>
          {!locked && <input type="hidden" name="override_confirmed" value="true" />}
        </div>
      )}

      {/* Hidden Fields for Backend */}
      <input type="hidden" name="team_id" value={team} />
      <input type="hidden" name="event_id" value={event.id} />
      {isMultiGroup && <input type="hidden" name="group_label" value={activeGroup} />}
      {currentEntry && <input type="hidden" name="id" value={currentEntry.id} />}
      <input type="hidden" name="previous" value={currentPrevious.join(',')} />
      {currentIds.map(id => (
        <input key={id} type="hidden" name="member" value={id} />
      ))}

      {/* Multi-Group Tabs Selector */}
      {isMultiGroup && (
        <div className="multi-group-selector-card" style={{ marginBottom: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span style={{ fontSize: '0.85rem', fontWeight: 600, color: '#334155' }}>
              Multi-Group Competition (Max 2 Groups · Max {capacity * 2} Students)
            </span>
            <span style={{ fontSize: '0.8rem', color: '#64748b' }}>
              Total: {idsA.length + idsB.length}/{capacity * 2}
            </span>
          </div>

          <div
            className="multi-group-tabs-row"
            role="tablist"
            aria-label="Select competing group"
            style={{ display: 'flex', gap: 8 }}
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeGroup === 'A'}
              onClick={() => setActiveGroup('A')}
              className={`group-tab-button ${activeGroup === 'A' ? 'active' : ''}`}
              style={{
                flex: 1,
                padding: '10px 14px',
                borderRadius: 8,
                border: activeGroup === 'A' ? '2px solid #005A36' : '1px solid #cbd5e1',
                background: activeGroup === 'A' ? '#e6f4ea' : '#f8fafc',
                color: activeGroup === 'A' ? '#005A36' : '#475569',
                fontWeight: activeGroup === 'A' ? 700 : 500,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                cursor: 'pointer'
              }}
            >
              <span>Group A</span>
              <span
                style={{
                  fontSize: '0.82rem',
                  padding: '2px 8px',
                  borderRadius: 12,
                  background: idsA.length === capacity && !entryA?.is_draft ? '#dcfce7' : '#e2e8f0',
                  color: idsA.length === capacity && !entryA?.is_draft ? '#166534' : '#475569',
                  fontWeight: 700
                }}
              >
                {idsA.length}/{capacity} {idsA.length === capacity && !entryA?.is_draft ? '✓' : ''}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeGroup === 'B'}
              onClick={() => setActiveGroup('B')}
              className={`group-tab-button ${activeGroup === 'B' ? 'active' : ''}`}
              style={{
                flex: 1,
                padding: '10px 14px',
                borderRadius: 8,
                border: activeGroup === 'B' ? '2px solid #005A36' : '1px solid #cbd5e1',
                background: activeGroup === 'B' ? '#e6f4ea' : '#f8fafc',
                color: activeGroup === 'B' ? '#005A36' : '#475569',
                fontWeight: activeGroup === 'B' ? 700 : 500,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                cursor: 'pointer'
              }}
            >
              <span>Group B</span>
              <span
                style={{
                  fontSize: '0.82rem',
                  padding: '2px 8px',
                  borderRadius: 12,
                  background: idsB.length === capacity && !entryB?.is_draft ? '#dcfce7' : '#e2e8f0',
                  color: idsB.length === capacity && !entryB?.is_draft ? '#166534' : '#475569',
                  fontWeight: 700
                }}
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
          <div>
            <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700 }}>
              {isMultiGroup ? `Group ${activeGroup} Lineup` : group ? 'Group lineup' : 'Individual participants'}
            </h3>
            <span style={{ fontSize: '0.82rem', color: '#64748b' }}>
              Required {capacity} {group ? 'group members' : 'participants'}
            </span>
          </div>
          <div className="selection-badge">
            <span className={`slot-count ${isFull ? 'full' : ''}`}>
              {currentIds.length} / {capacity}
            </span>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="selection-progress-bar" aria-hidden="true">
          <div
            className={`selection-progress-fill ${isFull ? 'full' : ''}`}
            style={{ width: `${progressPercent}%` }}
          />
        </div>

        {/* Selected Participants List */}
        <ol className="selected-roster-list">
          {Array.from({ length: group ? Math.max(capacity, currentIds.length) : currentIds.length }, (_, i) => {
            const student = roster.find(s => s.id === currentIds[i])
            return (
              <li key={i} className={`selected-slot-item ${student ? 'filled' : 'vacant'}`}>
                {student ? (
                  <div className="slot-filled-content">
                    <div className="slot-student-info">
                      <StudentPhoto student={student} />
                      <span className="slot-student-name">{student.name}</span>
                    </div>
                    <button
                      type="button"
                      className="slot-remove-btn"
                      disabled={locked}
                      onClick={() => toggle(student.id)}
                      aria-label={`Remove ${student.name}`}
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <span className="slot-vacant-text">
                    Slot {i + 1} · Available
                  </span>
                )}
              </li>
            )
          })}
        </ol>
      </div>

      {/* Student Roster Search & Picker */}
      <div className="roster-picker-section">
        <div className="picker-search-bar">
          <label htmlFor="student-search-input" className="search-label">
            Search team roster
          </label>
          <div className="search-input-wrap">
            <input
              id="student-search-input"
              type="search"
              placeholder="Filter students by name..."
              value={query}
              onChange={e => setQuery(e.target.value)}
              className="student-search-input"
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
        <div className="picker" role="list" aria-label="Student roster options">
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
                <label className="choice">
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={isDisabled}
                    onChange={() => toggle(s.id)}
                  />
                  <StudentPhoto student={s} />
                  <span className="student-name">{s.name}</span>
                </label>
                {inOtherGroup && (
                  <span
                    className="limit-warning group-duplicate-badge"
                    style={{
                      background: '#fef3c7',
                      color: '#92400e',
                      border: '1px solid #fde68a',
                      borderRadius: 4,
                      padding: '2px 8px',
                      fontSize: '0.78rem',
                      fontWeight: 600
                    }}
                  >
                    Already registered in Group {otherGroupLabel}.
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
            )
          })}

          {matches.length === 0 && (
            <p className="no-matches-text">No students found matching &quot;{query}&quot;.</p>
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
        <div className="sticky-bar-content">
          <div className="sticky-status-summary">
            <span className="sticky-count">
              <strong>{currentIds.length}</strong> / {capacity} slots {isMultiGroup ? `(Group ${activeGroup})` : ''}
            </span>
            <span className="sticky-state-label">
              {isFull ? '✓ Complete' : `${capacity - currentIds.length} needed`}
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
