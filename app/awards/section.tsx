import Link from 'next/link'
import {service, missingSchema, publicIndividualAwards} from '@/lib/sports'
import {requireAdmin} from '@/lib/admin'
import Photo from '../photo'
import {PublishedRefresh} from '../auto-refresh'
import AwardActions, {VisibilityControl} from './controls'
import PublicIndividualChampionship from '../live-individual-championship'
import type {IndividualAwardsData, IndividualAthlete} from '@/lib/types'

type Query = Record<string, string | undefined>

function Emblem({title}: {title: string}) {
  if (title !== 'Individual Champion')
    return (
      <svg viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.5">
        {title === 'Sprinter Award' ? (
          <path d="M3 14h18m-16 8h12m-9 8h8m2 4 14-24h9L27 34z" />
        ) : (
          <path d="m3 36 13-23 6 10 7-14 16 27H3zm17-3 9-16 9 16" />
        )}
      </svg>
    )
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4">
      <path d="M14 7h20v10c0 8-4 13-10 13s-10-5-10-13zM14 11H7c0 8 3 12 9 13m18-13h7c0 8-3 12-9 13M24 30v8m-9 3h18m-14-3h10" />
    </svg>
  )
}

function Award({title, person, caption}: {title: string; person?: IndividualAthlete | null; caption: string}) {
  return (
    <article className="award-banner" style={{borderBottomColor: person?.color ?? undefined}}>
      <Emblem title={title} />
      <small>{caption}</small>
      <h3>{title}</h3>
      {person ? (
        <>
          <Photo src={person.photo} name="" />
          <strong>{person.name}</strong>
          <span>
            <Photo src={person.logo} name="" />
            {person.team}
          </span>
          {person.details && (
            <p>
              {person.a} Category A pts · {[1, 2, 3].map(place => person.details!.filter(d => d.place === place).length).join(' / ')} gold / silver / bronze
            </p>
          )}
        </>
      ) : (
        <p>Announcement pending</p>
      )}
    </article>
  )
}

export default async function AwardSection({
  compact = false,
  admin = false,
  q = {},
  team
}: {
  compact?: boolean
  admin?: boolean
  q?: Query
  team?: number
}) {
  const internal = admin && q.mode === 'internal'
  let data: IndividualAwardsData

  try {
    data = admin
      ? await (await requireAdmin()).db<IndividualAwardsData>('rpc/individual_awards', 'POST', {
          internal,
          management: true
        })
      : await publicIndividualAwards(compact)
  } catch (e) {
    if (admin && !missingSchema(e)) throw e
    return (
      <section>
        <h2>Individual awards</h2>
        <p>Awards are temporarily unavailable.</p>
      </section>
    )
  }

  if (!data || !Array.isArray(data.rows)) {
    return (
      <section>
        <h2>Individual awards</h2>
        <p>Awards are temporarily unavailable.</p>
      </section>
    )
  }

  const teamFilter = q.team ?? (team ? String(team) : '')
  const filtered = data.rows.filter(
    r =>
      (!teamFilter || String(r.team_id) === teamFilter) &&
      r.name.toLowerCase().includes((q.q ?? '').toLowerCase()) &&
      (q.rank !== 'first' || r.rank === 1)
  )

  return (
    <section className="individual-awards">
      {!compact && <PublishedRefresh />}
      <div className="section-title">
        <div>
          <h2>Individual awards</h2>
          {admin && <p style={{margin: '4px 0 0', fontSize: 13, color: '#666'}}>Championship honours and public visibility management</p>}
        </div>
        <div style={{display: 'flex', gap: 12, alignItems: 'center'}}>
          {admin && (
            <Link
              href="/admin/individual-awards/leaderboard"
              style={{
                background: '#150B3B',
                color: '#fff',
                padding: '8px 14px',
                borderRadius: 6,
                fontWeight: 700,
                fontSize: 13,
                textDecoration: 'none'
              }}
            >
              Complete Individual Leaderboard ↗
            </Link>
          )}
          {compact && <Link href="/awards">Award standings ↗</Link>}
        </div>
      </div>

      {admin && (
        <>
          <nav className="portal-tabs">
            <Link href="?mode=official" aria-current={!internal ? 'page' : undefined}>
              Published only
            </Link>
            <Link href="?mode=internal" aria-current={internal ? 'page' : undefined}>
              All results (Includes Drafts)
            </Link>
          </nav>
          <h3>{internal ? 'Internal Standings — Includes Draft Results' : 'Official Standings — Published Results Only'}</h3>
        </>
      )}

      {/* Awards Stage: Individual Champion, Sprinter Award, Stamina Award */}
      <div className="award-stage">
        <Award
          title="Individual Champion"
          person={admin ? data.candidate : data.champion}
          caption={admin ? 'Candidate preview' : 'Championship announcement'}
        />
        <Award title="Sprinter Award" person={data.sprinter} caption="100m champion" />
        <Award title="Stamina Award" person={data.stamina} caption="Marathon champion" />
      </div>

      {/* Super Admin Visibility Management Interface */}
      {admin && (
        <VisibilityControl
          visible={!!data.public_leaderboard}
          publishedContributing={data.published_contributing ?? 0}
          updatedAt={data.leaderboard_updated_at}
          topThree={data.top_three ?? data.rows.slice(0, 3)}
        />
      )}

      {/* Super Admin Championship Announcement Workflow */}
      {admin && (
        <section className="panel" style={{marginTop: 20, padding: 18, borderRadius: 10, border: '1px solid #d5dfcf'}}>
          <h3 style={{marginTop: 0}}>Official Champion Publication Workflow</h3>
          <p style={{fontSize: 13, color: '#555'}}>
            The live Individual Championship Leaderboard is an ongoing standing. The final Individual Champion is a separate confirmed award requiring full meet completion.
          </p>
          <p>
            {data.review ? 'Review required' : data.published ? 'Published' : 'Unpublished'} ·{' '}
            {data.unfinished ?? 0} required results outstanding · {data.corrections ?? 0} pending corrections
          </p>
          {data.tied && <p role="alert" style={{color: '#856404', fontWeight: 600}}>Unresolved tie for first place.</p>}
          {data.draft && <p>Saved draft · {data.draft.name}</p>}
          <AwardActions
            internal={internal}
            candidate={data.candidate?.student_id}
            ready={!data.unfinished && !data.corrections}
            published={!!data.published}
          />
          {Object.entries(data.sources ?? {}).map(([key, s]) => (
            <p key={key} style={{fontSize: 13}}>
              <Link href={'/admin/results?event=' + s.id}>
                {s.name} · View source result
              </Link>{' '}
              · {s.status ?? 'Not entered'}
              {s.pending_edit ? ' · Pending correction' : ''} · Automatic award
              {s.status && s.status !== 'NOT_ENTERED' && !s.winner ? ' · Review first place' : ''}
            </p>
          ))}
        </section>
      )}

      {/* Public Top Three Leaderboard on public awards page when enabled (skip in compact mode on homepage where individualNode already renders it) */}
      {!admin && !compact && data.public_leaderboard && (
        <PublicIndividualChampionship
          visible={data.public_leaderboard}
          topThree={data.top_three ?? data.rows}
          publishedCount={data.published_contributing ?? 0}
          updatedAt={data.leaderboard_updated_at}
          cutoffTied={data.cutoff_tied}
        />
      )}

      {/* Admin Quick Table of Filtered Rows */}
      {admin && !compact && (
        <section style={{marginTop: 24}}>
          <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10}}>
            <h3 style={{margin: 0}}>Roster Preview & Filter</h3>
            <Link href="/admin/individual-awards/leaderboard" style={{fontSize: 13, color: 'var(--teal)', fontWeight: 600}}>
              Open Full Leaderboard Page ↗
            </Link>
          </div>
          <form className="admin-filters">
            {internal && <input type="hidden" name="mode" value="internal" />}
            <label>
              Student search
              <input name="q" defaultValue={q.q} />
            </label>
            <label>
              Team
              <select name="team" defaultValue={teamFilter}>
                <option value="">All teams</option>
                {[...new Map(data.rows.map(r => [r.team_id, r.team]))].map(([id, n]) => (
                  <option key={id} value={id}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Rank
              <select name="rank" defaultValue={q.rank}>
                <option value="">All ranks</option>
                <option value="first">First place</option>
              </select>
            </label>
            <button>Filter</button>
          </form>
          {filtered.slice(0, 15).map(r => (
            <details key={r.student_id} className="award-row">
              <summary>
                <Photo src={r.photo} name="" /> #{r.rank} · {r.name} · {r.team}　 <b>{r.a} A pts</b> · {r.tie_break ?? (r.b + r.c)} tie-break
              </summary>
              <p>Category B · {r.b}　Category C · {r.c}</p>
              {r.details?.map(d => (
                <p key={d.event + d.category}>
                  {d.event} · Place {d.place} · {d.points} {d.category === 'A' ? 'championship' : 'tie-break'} pts
                </p>
              ))}
            </details>
          ))}
          {filtered.length > 15 && (
            <p style={{fontSize: 13, color: '#666'}}>
              Showing 15 of {filtered.length} students.{' '}
              <Link href="/admin/individual-awards/leaderboard" style={{fontWeight: 600}}>
                View all with pagination on the dedicated Individual Leaderboard page ↗
              </Link>
            </p>
          )}
          {!filtered.length && <p>No matching achievements.</p>}
        </section>
      )}
    </section>
  )
}
