import Link from 'next/link'
import Photo from '../photo'
import {Avatar} from '../result-card'
import type {IndividualAwardsData, IndividualAthlete} from '@/lib/types'

interface Props {
  data: IndividualAwardsData
  mode: 'internal' | 'official'
  q: {
    q?: string
    team?: string
    page?: string
  }
}

const PAGE_SIZE = 25

export default function IndividualLeaderboard({data, mode, q}: Props) {
  const isInternal = mode === 'internal'
  const allRows = data.rows ?? []

  // Filtering
  const searchQuery = (q.q ?? '').trim().toLowerCase()
  const teamFilter = (q.team ?? '').trim()

  const filtered = allRows.filter(student => {
    if (teamFilter && String(student.team_id) !== teamFilter) return false
    if (!searchQuery) return true
    const nameMatch = student.name.toLowerCase().includes(searchQuery)
    const chestMatch = (student.chest_number ?? '').toLowerCase().includes(searchQuery)
    return nameMatch || chestMatch
  })

  // Pagination
  const page = Math.max(1, parseInt(q.page ?? '1', 10) || 1)
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const currentPage = Math.min(page, totalPages)
  const startIndex = (currentPage - 1) * PAGE_SIZE
  const pagedRows = filtered.slice(startIndex, startIndex + PAGE_SIZE)

  // Teams list for filter
  const teamsMap = new Map<number, string>()
  allRows.forEach(r => {
    if (r.team_id && r.team) teamsMap.set(r.team_id, r.team)
  })

  // Top 3 leaders
  const topThree = (data.top_three && data.top_three.length > 0)
    ? data.top_three
    : allRows.filter(r => r.rank <= 3 && r.a > 0)

  const buildUrl = (newParams: Record<string, string>) => {
    const params = new URLSearchParams()
    if (isInternal) params.set('mode', 'internal')
    if (q.q) params.set('q', q.q)
    if (q.team) params.set('team', q.team)
    if (q.page) params.set('page', q.page)

    Object.entries(newParams).forEach(([k, v]) => {
      if (v) params.set(k, v)
      else params.delete(k)
    })
    const str = params.toString()
    return str ? `?${str}` : '?'
  }

  return (
    <div className="individual-leaderboard-page">
      {/* Navigation & Mode Selector */}
      <div className="section-title ind-lb-header">
        <div>
          <nav className="breadcrumbs" style={{marginBottom: 8, fontSize: 14}}>
            <Link href="/admin/individual-awards" style={{color: 'var(--teal)', fontWeight: 600}}>
              ← Individual Awards
            </Link>{' '}
            / Individual Championship Leaderboard
          </nav>
          <h1>Individual Championship Leaderboard</h1>
        </div>
        <div className="ind-lb-header-actions">
          <a
            href={`/api/admin/leaderboard/individual?export=csv&mode=${mode}`}
            className="export-btn"
            style={{
              padding: '8px 14px',
              background: '#150B3B',
              color: '#fff',
              borderRadius: 6,
              textDecoration: 'none',
              fontWeight: 600,
              fontSize: 13,
              display: 'inline-block'
            }}
          >
            Export Leaderboard CSV
          </a>
        </div>
      </div>

      {/* Mode Switch Tabs */}
      <nav className="portal-tabs" aria-label="Leaderboard calculation mode">
        <Link
          href="?mode=internal"
          aria-current={isInternal ? 'page' : undefined}
          style={isInternal ? {background: '#150B3B', color: '#fff', fontWeight: 700} : {}}
        >
          All Results — Internal Mode (Includes Drafts)
        </Link>
        <Link
          href="?mode=official"
          aria-current={!isInternal ? 'page' : undefined}
          style={!isInternal ? {background: '#150B3B', color: '#fff', fontWeight: 700} : {}}
        >
          Published Results Only — Official Mode
        </Link>
      </nav>

      {/* Mode Status Banner */}
      <div
        className="mode-indicator-banner"
        style={{
          padding: '12px 18px',
          borderRadius: 8,
          marginBottom: 20,
          background: isInternal ? '#FFF6E8' : '#EFE9FA',
          borderLeft: `5px solid ${isInternal ? '#FF7A00' : '#5D1DF2'}`,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 10
        }}
      >
        <div>
          <strong style={{color: isInternal ? '#975a16' : '#5D1DF2', fontSize: 15, display: 'block'}}>
            {isInternal
              ? '⚡ Internal Leaderboard Mode — Projected Standings'
              : '✓ Official Leaderboard Mode — Published Results Only'}
          </strong>
          <span style={{fontSize: 13, color: '#444'}}>
            {isInternal
              ? 'Includes unpublished draft scores and pending corrections. Super Admin eyes only.'
              : 'Strictly calculated from officially published event results. Exactly matches public calculations.'}
          </span>
        </div>
        <div style={{display: 'flex', gap: 12, alignItems: 'center', fontSize: 13}}>
          <span>
            Contributing Events: <b>{data.published_contributing ?? 0}</b>
          </span>
          <span
            style={{
              padding: '4px 10px',
              borderRadius: 12,
              background: data.public_leaderboard ? '#d4edda' : '#f8d7da',
              color: data.public_leaderboard ? '#155724' : '#721c24',
              fontWeight: 600
            }}
          >
            Public Visibility: {data.public_leaderboard ? 'ON' : 'OFF'}
          </span>
          <Link
            href="/admin/individual-awards#visibility"
            style={{color: '#150B3B', textDecoration: 'underline', fontWeight: 600}}
          >
            Manage Visibility
          </Link>
        </div>
      </div>

      {/* Alerts for Unresolved Ties */}
      {data.tied && (
        <div
          role="alert"
          style={{
            padding: '12px 18px',
            borderRadius: 8,
            marginBottom: 20,
            background: '#fff3cd',
            border: '1px solid #ffeeba',
            color: '#856404',
            display: 'flex',
            alignItems: 'center',
            gap: 10
          }}
        >
          <span style={{fontSize: 20}}>⚠️</span>
          <div>
            <strong>Unresolved Tie for First Place!</strong>
            <p style={{margin: 0, fontSize: 13}}>
              Two or more students share identical Category A points and combined Category B/C tie-breaking points.
              Equal ranks are assigned according to official rules. Resolve outstanding event results before confirmation.
            </p>
          </div>
        </div>
      )}

      {data.cutoff_tied && (
        <div
          role="alert"
          style={{
            padding: '12px 18px',
            borderRadius: 8,
            marginBottom: 20,
            background: '#EEF8FF',
            border: '1px solid #99DCFF',
            color: '#005A8D',
            display: 'flex',
            alignItems: 'center',
            gap: 10
          }}
        >
          <span style={{fontSize: 20}}>ℹ️</span>
          <div>
            <strong>Tie Affecting Top-Three Podium!</strong>
            <p style={{margin: 0, fontSize: 13}}>
              Multiple students are tied at position 3 with identical Category A and tie-breaking scores. Equal ranking
              is preserved on public displays without arbitrary tie-breaking.
            </p>
          </div>
        </div>
      )}

      {/* Top 3 Podium Highlights */}
      {topThree.length > 0 && (
        <section style={{marginBottom: 28}}>
          <h3 style={{fontSize: 18, marginBottom: 14, color: '#150B3B'}}>Current Podium Leaders</h3>
          <div
            className="podium-highlight-grid"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(260px, 100%), 1fr))',
              gap: 14
            }}
          >
            {topThree.map(athlete => {
              const medalColor = athlete.rank === 1 ? '#D4AF37' : athlete.rank === 2 ? '#C0C0C0' : '#CD7F32'
              const medalBg = athlete.rank === 1 ? '#FFFDF0' : athlete.rank === 2 ? '#F8F9FA' : '#F7F6FB'
              const medalLabel = athlete.rank === 1 ? 'Gold · 1st' : athlete.rank === 2 ? 'Silver · 2nd' : 'Bronze · 3rd'

              return (
                <div
                  key={athlete.student_id}
                  style={{
                    border: `2px solid ${medalColor}`,
                    background: medalBg,
                    borderRadius: 12,
                    padding: 16,
                    position: 'relative',
                    boxShadow: '0 4px 12px rgba(0,0,0,0.05)'
                  }}
                >
                  <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12}}>
                    <span
                      style={{
                        padding: '4px 10px',
                        background: medalColor,
                        color: athlete.rank === 1 ? '#000' : '#fff',
                        borderRadius: 20,
                        fontWeight: 800,
                        fontSize: 13,
                        letterSpacing: 0.5
                      }}
                    >
                      {medalLabel}
                    </span>
                    <span style={{fontWeight: 800, fontSize: 18, color: '#150B3B'}}>
                      #{athlete.rank}
                    </span>
                  </div>

                  <div style={{display: 'flex', gap: 14, alignItems: 'center', marginBottom: 12}}>
                    <Avatar name={athlete.name} src={athlete.photo} />
                    <div>
                      <strong style={{fontSize: 16, display: 'block', color: '#111'}}>{athlete.name}</strong>
                      <span style={{fontSize: 13, color: '#555'}}>
                        {athlete.team} {athlete.chest_number ? `· #${athlete.chest_number}` : ''}
                      </span>
                    </div>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      background: 'rgba(255,255,255,0.7)',
                      padding: '10px 14px',
                      borderRadius: 8,
                      border: '1px solid rgba(0,0,0,0.06)'
                    }}
                  >
                    <div>
                      <small style={{fontSize: 11, textTransform: 'uppercase', color: '#666', display: 'block'}}>
                        Category A Points
                      </small>
                      <strong style={{fontSize: 20, color: '#150B3B'}}>{athlete.a}</strong>
                      <span style={{fontSize: 12, color: '#666', marginLeft: 4}}>pts</span>
                    </div>
                    <div style={{textAlign: 'right'}}>
                      <small style={{fontSize: 11, textTransform: 'uppercase', color: '#666', display: 'block'}}>
                        Tie-Break (B+C)
                      </small>
                      <strong style={{fontSize: 20, color: '#5D1DF2'}}>{athlete.tie_break}</strong>
                      <span style={{fontSize: 12, color: '#666', marginLeft: 4}}>pts</span>
                    </div>
                  </div>

                  <div style={{marginTop: 10, fontSize: 12, color: '#666', display: 'flex', justifyContent: 'space-between'}}>
                    <span>Medals: {athlete.firsts}🥇 {athlete.seconds}🥈 {athlete.thirds}🥉</span>
                    <span>B: {athlete.b} · C: {athlete.c}</span>
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      )}

      {/* Filter and Search Form */}
      <form method="GET" className="admin-filters" style={{marginBottom: 20, background: '#fff', padding: 14, borderRadius: 8, border: '1px solid #d5dfcf'}}>
        {isInternal && <input type="hidden" name="mode" value="internal" />}
        <label style={{flex: '2 1 200px'}}>
          Search Student Name or Chest #
          <input
            type="search"
            name="q"
            defaultValue={q.q ?? ''}
            placeholder="e.g. John, #104"
            style={{padding: '8px 10px', width: '100%'}}
          />
        </label>
        <label style={{flex: '1 1 160px'}}>
          Filter by Team
          <select name="team" defaultValue={teamFilter} style={{padding: '8px 10px', width: '100%'}}>
            <option value="">All Teams ({teamsMap.size})</option>
            {Array.from(teamsMap.entries()).map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <div style={{display: 'flex', gap: 8, alignItems: 'flex-end'}}>
          <button
            type="submit"
            style={{
              padding: '9px 18px',
              background: '#150B3B',
              color: '#fff',
              border: 'none',
              borderRadius: 6,
              cursor: 'pointer',
              fontWeight: 600
            }}
          >
            Apply Filters
          </button>
          {(q.q || q.team) && (
            <Link
              href={isInternal ? '?mode=internal' : '?'}
              style={{
                padding: '9px 14px',
                background: '#e0e0e0',
                color: '#333',
                borderRadius: 6,
                textDecoration: 'none',
                fontSize: 13,
                fontWeight: 600
              }}
            >
              Reset
            </Link>
          )}
        </div>
      </form>

      {/* Rules Explanatory Banner */}
      <div style={{marginBottom: 16, fontSize: 13, color: '#555', background: '#f8f9f6', padding: '10px 14px', borderRadius: 6, border: '1px solid #e2e8de'}}>
        <strong>Official Scoring Rules:</strong> Category A points decide rank (1st: 15 pts, 2nd: 10 pts, 3rd: 5 pts).
        Marathon is completely excluded from Individual Championship. Category B & C podium achievements (1st: 3, 2nd: 2, 3rd: 1 pts) break ties between equal Category A scores.
      </div>

      {/* Desktop / Tablet Leaderboard Table */}
      <div className="scroll-table ind-lb-desktop-table" style={{borderRadius: 8, border: '1px solid #d5dfcf', background: '#fff', overflowX: 'auto'}}>
        <table style={{width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: 760}}>
          <thead>
            <tr style={{background: '#150B3B', color: '#fff', fontSize: 13}}>
              <th style={{padding: '12px 14px', width: 65}}>Rank</th>
              <th style={{padding: '12px 10px', width: 48}}>Photo</th>
              <th style={{padding: '12px 14px'}}>Student Name</th>
              <th style={{padding: '12px 10px'}}>Chest #</th>
              <th style={{padding: '12px 14px'}}>Team</th>
              <th style={{padding: '12px 14px', textAlign: 'right', background: 'rgba(0,184,132,0.15)'}}>Cat A Pts</th>
              <th style={{padding: '12px 10px', textAlign: 'right'}}>Cat B</th>
              <th style={{padding: '12px 10px', textAlign: 'right'}}>Cat C</th>
              <th style={{padding: '12px 14px', textAlign: 'right', background: 'rgba(255,255,255,0.1)'}}>Tie-Break</th>
              <th style={{padding: '12px 14px', textAlign: 'center'}}>Medals</th>
              <th style={{padding: '12px 14px', textAlign: 'center'}}>Details</th>
            </tr>
          </thead>
          <tbody>
            {pagedRows.map(athlete => {
              const isGold = athlete.rank === 1 && athlete.a > 0
              const isSilver = athlete.rank === 2 && athlete.a > 0
              const isBronze = athlete.rank === 3 && athlete.a > 0

              const rankBadgeStyle = isGold
                ? {background: '#D4AF37', color: '#000', fontWeight: 800}
                : isSilver
                ? {background: '#C0C0C0', color: '#000', fontWeight: 800}
                : isBronze
                ? {background: '#CD7F32', color: '#fff', fontWeight: 800}
                : {background: '#edf2f7', color: '#514A70', fontWeight: 600}

              return (
                <tr
                  key={athlete.student_id}
                  style={{
                    borderBottom: '1px solid #edf2f7',
                    background: isGold ? '#fffdf0' : isSilver ? '#fafafa' : isBronze ? '#fdfbf7' : '#fff'
                  }}
                >
                  {/* Rank */}
                  <td style={{padding: '12px 14px', verticalAlign: 'middle'}}>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        width: 32,
                        height: 32,
                        borderRadius: '50%',
                        fontSize: 14,
                        ...rankBadgeStyle
                      }}
                    >
                      {athlete.rank}
                    </span>
                  </td>

                  {/* Profile Photo */}
                  <td style={{padding: '12px 10px', verticalAlign: 'middle'}}>
                    <Avatar name={athlete.name} src={athlete.photo} />
                  </td>

                  {/* Student Name */}
                  <td style={{padding: '12px 14px', verticalAlign: 'middle'}}>
                    <Link
                      href={`/admin/students/${athlete.student_id}`}
                      style={{fontWeight: 700, color: '#150B3B', textDecoration: 'none'}}
                    >
                      {athlete.name}
                    </Link>
                  </td>

                  {/* Chest Number */}
                  <td style={{padding: '12px 10px', verticalAlign: 'middle', color: '#666', fontSize: 13}}>
                    {athlete.chest_number ? (
                      <span style={{background: '#f1f5f9', padding: '2px 6px', borderRadius: 4, fontWeight: 600}}>
                        #{athlete.chest_number}
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>

                  {/* Team */}
                  <td style={{padding: '12px 14px', verticalAlign: 'middle', color: '#333'}}>
                    <span style={{display: 'inline-flex', alignItems: 'center', gap: 6}}>
                      <Photo src={athlete.logo} name="" />
                      {athlete.team}
                    </span>
                  </td>

                  {/* Category A Championship Points */}
                  <td style={{padding: '12px 14px', textAlign: 'right', verticalAlign: 'middle', background: 'rgba(0,184,132,0.06)'}}>
                    <strong style={{fontSize: 16, color: '#150B3B'}}>{athlete.a}</strong>
                  </td>

                  {/* Category B Tie-break */}
                  <td style={{padding: '12px 10px', textAlign: 'right', verticalAlign: 'middle', color: '#555', fontSize: 13}}>
                    {athlete.b}
                  </td>

                  {/* Category C Tie-break */}
                  <td style={{padding: '12px 10px', textAlign: 'right', verticalAlign: 'middle', color: '#555', fontSize: 13}}>
                    {athlete.c}
                  </td>

                  {/* Combined Tie-Break Points */}
                  <td style={{padding: '12px 14px', textAlign: 'right', verticalAlign: 'middle'}}>
                    <strong style={{color: '#5D1DF2', fontSize: 15}}>{athlete.tie_break}</strong>
                  </td>

                  {/* Medal Counts */}
                  <td style={{padding: '12px 14px', textAlign: 'center', verticalAlign: 'middle', fontSize: 12}}>
                    <span title="Gold / Silver / Bronze">
                      {athlete.firsts}🥇 {athlete.seconds}🥈 {athlete.thirds}🥉
                    </span>
                  </td>

                  {/* View Details Action */}
                  <td style={{padding: '12px 14px', textAlign: 'center', verticalAlign: 'middle'}}>
                    <StudentDetailsDrawer athlete={athlete} />
                  </td>
                </tr>
              )
            })}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={11} style={{padding: 30, textAlign: 'center', color: '#888'}}>
                  No students found matching your filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile Card List */}
      <div className="ind-lb-mobile-cards" role="list" aria-label="Individual leaderboard rankings">
        {pagedRows.map(athlete => {
          const isGold = athlete.rank === 1 && athlete.a > 0
          const isSilver = athlete.rank === 2 && athlete.a > 0
          const isBronze = athlete.rank === 3 && athlete.a > 0
          const tierClass = isGold ? 'tier-gold' : isSilver ? 'tier-silver' : isBronze ? 'tier-bronze' : ''

          return (
            <article key={athlete.student_id} role="listitem" className={`ind-lb-mobile-card ${tierClass}`}>
              <div className="ind-lb-card-top">
                <span className={`ind-lb-rank-circle ${tierClass}`}>#{athlete.rank}</span>
                <Avatar name={athlete.name} src={athlete.photo} />
                <div className="ind-lb-card-identity">
                  <Link href={`/admin/students/${athlete.student_id}`} className="ind-lb-card-name">
                    {athlete.name}
                  </Link>
                  <div className="ind-lb-card-sub">
                    <span className="ind-lb-card-team">
                      <Photo src={athlete.logo} name="" />
                      {athlete.team}
                    </span>
                    {athlete.chest_number && (
                      <span className="ind-lb-card-chest">#{athlete.chest_number}</span>
                    )}
                  </div>
                </div>
              </div>

              <div className="ind-lb-card-scores">
                <div className="ind-lb-score-box primary">
                  <small>Cat A Pts</small>
                  <strong>{athlete.a}</strong>
                </div>
                <div className="ind-lb-score-box">
                  <small>Tie-Break</small>
                  <strong>{athlete.tie_break}</strong>
                </div>
                <div className="ind-lb-score-box">
                  <small>B / C</small>
                  <span>{athlete.b} / {athlete.c}</span>
                </div>
                <div className="ind-lb-score-box">
                  <small>Medals</small>
                  <span>{athlete.firsts}🥇 {athlete.seconds}🥈 {athlete.thirds}🥉</span>
                </div>
              </div>

              <div className="ind-lb-card-footer">
                <StudentDetailsDrawer athlete={athlete} />
              </div>
            </article>
          )
        })}
        {filtered.length === 0 && (
          <div className="ind-lb-empty-card">No students found matching your filters.</div>
        )}
      </div>

      {/* Pagination Controls */}
      <div
        className="pagination-bar"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginTop: 18,
          flexWrap: 'wrap',
          gap: 12,
          padding: '12px 16px',
          background: '#fff',
          borderRadius: 8,
          border: '1px solid #d5dfcf'
        }}
      >
        <span style={{fontSize: 13, color: '#666'}}>
          Showing <b>{filtered.length > 0 ? startIndex + 1 : 0}</b> to{' '}
          <b>{Math.min(startIndex + PAGE_SIZE, filtered.length)}</b> of <b>{filtered.length}</b> registered students · Page <b>{currentPage}</b> of <b>{totalPages}</b>
        </span>

        <div style={{display: 'flex', gap: 8}}>
          {currentPage > 1 ? (
            <Link
              href={buildUrl({page: String(currentPage - 1)})}
              style={{
                padding: '6px 14px',
                borderRadius: 6,
                background: '#150B3B',
                color: '#fff',
                textDecoration: 'none',
                fontSize: 13,
                fontWeight: 600
              }}
            >
              ← Previous
            </Link>
          ) : (
            <span
              style={{
                padding: '6px 14px',
                borderRadius: 6,
                background: '#edf2f7',
                color: '#a0aec0',
                fontSize: 13
              }}
            >
              ← Previous
            </span>
          )}

          {currentPage < totalPages ? (
            <Link
              href={buildUrl({page: String(currentPage + 1)})}
              style={{
                padding: '6px 14px',
                borderRadius: 6,
                background: '#150B3B',
                color: '#fff',
                textDecoration: 'none',
                fontSize: 13,
                fontWeight: 600
              }}
            >
              Next →
            </Link>
          ) : (
            <span
              style={{
                padding: '6px 14px',
                borderRadius: 6,
                background: '#edf2f7',
                color: '#a0aec0',
                fontSize: 13
              }}
            >
              Next →
            </span>
          )}
        </div>
      </div>
    </div>
  )
}

function StudentDetailsDrawer({athlete}: {athlete: IndividualAthlete}) {
  const details = athlete.details ?? []
  return (
    <details className="student-details-popover">
      <summary
        style={{
          cursor: 'pointer',
          padding: '5px 10px',
          background: '#EFE9FA',
          color: '#150B3B',
          borderRadius: 4,
          fontWeight: 600,
          fontSize: 12,
          border: '1px solid #b8e2cb',
          listStyle: 'none',
          display: 'inline-block'
        }}
      >
        View Details ({details.length})
      </summary>
      <div
        style={{
          marginTop: 10,
          textAlign: 'left',
          background: '#F7F6FB',
          padding: 14,
          borderRadius: 8,
          border: '1px solid #cbd5e1',
          fontSize: 13
        }}
      >
        <div style={{fontWeight: 700, marginBottom: 8, color: '#150B3B', borderBottom: '1px solid #D4CDE6', paddingBottom: 4}}>
          {athlete.name} — Scoring Breakdown
        </div>
        <div style={{marginBottom: 8, display: 'flex', flexWrap: 'wrap', gap: 10, fontSize: 12}}>
          <span><b>Cat A:</b> {athlete.a} pts</span>
          <span><b>Cat B:</b> {athlete.b} pts</span>
          <span><b>Cat C:</b> {athlete.c} pts</span>
          <span><b>Tie-Break:</b> {athlete.tie_break} pts</span>
        </div>
        {details.length > 0 ? (
          <ul style={{margin: 0, paddingLeft: 18, lineHeight: 1.6}}>
            {details.map((d, i) => (
              <li key={i}>
                <b>{d.event}</b> (Category {d.category}) ·{' '}
                <span style={{color: d.place === 1 ? '#b7791f' : d.place === 2 ? '#514A70' : '#744210'}}>
                  {d.place === 1 ? '1st Place' : d.place === 2 ? '2nd Place' : '3rd Place'}
                </span>{' '}
                · <strong>{d.points}</strong> {d.kind === 'championship' ? 'championship pts (Cat A)' : 'tie-break pts'}
              </li>
            ))}
          </ul>
        ) : (
          <p style={{margin: 0, color: '#888', fontStyle: 'italic'}}>
            No podium finishes recorded yet for this student.
          </p>
        )}
      </div>
    </details>
  )
}
