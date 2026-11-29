import type {CSSProperties} from 'react'
import Photo from './photo'
import {Avatar} from './result-card'
import type {IndividualAthlete} from '@/lib/types'

interface Props {
  visible?: boolean
  topThree?: IndividualAthlete[]
  publishedCount?: number
  updatedAt?: string
  cutoffTied?: boolean
}

export default function LiveIndividualChampionship({
  visible = false,
  topThree = [],
  publishedCount = 0,
  updatedAt,
  cutoffTied = false
}: Props) {
  // Section 6: When OFF, completely hide section, remove heading, cards, placeholders, and unused spacing
  if (!visible) return null

  // Section 12: Only students who have earned eligible Category A points are displayed
  const rankedAthletes = topThree.filter(a => a.a > 0 && a.rank <= 3)
  const hasAthletes = rankedAthletes.length > 0

  // For distinct rankings podium arrangement (2nd left, 1st center, 3rd right)
  let displayAthletes = [...rankedAthletes]
  if (
    rankedAthletes.length === 3 &&
    rankedAthletes[0].rank === 1 &&
    rankedAthletes[1].rank === 2 &&
    rankedAthletes[2].rank === 3
  ) {
    // Reorder for desktop podium: [2nd, 1st, 3rd]
    displayAthletes = [rankedAthletes[1], rankedAthletes[0], rankedAthletes[2]]
  }

  return (
    <section
      id="individual-championship"
      className="live-individual-championship"
      aria-label="Live Individual Championship Leaderboard"
    >
      {/* Broadcast Header */}
      <div className="championship-header">
        <div className="header-titles">
          <div className="badge-row">
            <span className="live-pill" aria-label="Live ongoing standings">
              <span className="live-dot" aria-hidden="true" />
              LIVE STANDINGS
            </span>
            <small className="discipline-tag">OFFICIAL COMPETITION</small>
          </div>
          <h2>Live Individual Championship</h2>
          <p className="subtitle">Current Top Three Standings · Category A Points</p>
        </div>

        <div className="header-meta">
          <div className="progress-note">
            <span>{publishedCount} contributing events published</span>
            <small>Updated automatically upon result publication</small>
          </div>
        </div>
      </div>

      {/* Tie notice if rank cutoff has equal scores */}
      {cutoffTied && (
        <div className="championship-tie-notice" role="status">
          <span className="tie-icon">⚖</span>
          <span>Equal scores detected among podium positions — official ties preserved.</span>
        </div>
      )}

      {/* Empty State when no Category A results are published yet */}
      {!hasAthletes ? (
        <div className="championship-pending-card">
          <div className="pending-graphic" aria-hidden="true">
            <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="2.5">
              <circle cx="32" cy="32" r="28" strokeDasharray="4 4" />
              <path d="M32 16v16l10 6" />
            </svg>
          </div>
          <h3>Championship Standings Pending</h3>
          <p>
            Individual championship rankings will appear live as soon as the first eligible Category A results
            are officially published.
          </p>
          <small>Marathon points excluded from Individual calculations.</small>
        </div>
      ) : (
        /* Podium Athletes Grid */
        <div
          className={`championship-podium-grid count-${displayAthletes.length}`}
          role="list"
          aria-label="Current Top Three Athletes"
        >
          {displayAthletes.map(athlete => {
            const isFirst = athlete.rank === 1
            const isSecond = athlete.rank === 2
            const isThird = athlete.rank === 3

            const medalName = isFirst ? 'gold' : isSecond ? 'silver' : 'bronze'
            const rankLabel = isFirst ? '1st' : isSecond ? '2nd' : '3rd'
            const medalTitle = isFirst ? 'Gold' : isSecond ? 'Silver' : 'Bronze'

            return (
              <article
                key={athlete.student_id}
                role="listitem"
                className={`championship-podium-card medal-${medalName} ${isFirst ? 'leader-card' : ''}`}
                style={
                  {
                    '--team-accent': athlete.color ?? 'var(--teal)',
                    '--podium-order': isFirst ? 2 : isSecond ? 1 : 3
                  } as CSSProperties
                }
              >
                {/* Angular Brand Accent */}
                <div className="card-shimmer" aria-hidden="true" />

                {/* Card Top: Rank Badge & Medals */}
                <div className="card-header">
                  <div className={`rank-badge badge-${medalName}`} aria-label={`Rank ${athlete.rank}`}>
                    <span className="rank-num">{athlete.rank}</span>
                    <span className="rank-suffix">{rankLabel}</span>
                  </div>
                  <div className="medal-summary" title={`${medalTitle} Position`}>
                    <span className={`podium-disc disc-${athlete.rank - 1}`} aria-hidden="true" />
                    <span className="medal-tally">
                      {athlete.firsts}🥇 {athlete.seconds}🥈 {athlete.thirds}🥉
                    </span>
                  </div>
                </div>

                {/* Athlete Portrait & Identity */}
                <div className="athlete-profile">
                  <div className="portrait-container">
                    <Avatar name={athlete.name} src={athlete.photo} />
                    <span className="team-corner-logo">
                      <Photo src={athlete.logo} name="" />
                    </span>
                  </div>

                  <div className="athlete-text">
                    <h3 className="athlete-name">{athlete.name}</h3>
                    <div className="team-line">
                      <span className="team-name">{athlete.team}</span>
                      {athlete.chest_number && (
                        <span className="chest-badge">#{athlete.chest_number}</span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Championship Points Area */}
                <div className="points-display">
                  <div className="cat-a-block">
                    <span className="points-label">Category A Points</span>
                    <div className="points-value">
                      <strong>{athlete.a}</strong>
                      <span>PTS</span>
                    </div>
                  </div>

                  {athlete.tie_break > 0 && (
                    <div className="tiebreak-block" title="Category B and C tie-breaking achievements">
                      <span className="tiebreak-label">Tie-Break (B+C)</span>
                      <strong className="tiebreak-value">{athlete.tie_break}</strong>
                      <small className="tiebreak-split">B:{athlete.b} · C:{athlete.c}</small>
                    </div>
                  )}
                </div>

                {/* Status Indicator */}
                <div className="card-footer">
                  <span className="standing-status">
                    {isFirst ? '★ Current Championship Leader' : `Rank ${athlete.rank} Standings`}
                  </span>
                </div>
              </article>
            )
          })}
        </div>
      )}

      {/* Disclaimers & Fair Play Note */}
      <footer className="championship-footer-note">
        <p>
          Rankings are calculated automatically following official competition rules. Category A points determine
          individual rank. Marathon results contribute only to team standings and the Stamina Award. Category B and C
          podium finishes break equal ties without overtaking higher Category A scores.
        </p>
      </footer>
    </section>
  )
}
