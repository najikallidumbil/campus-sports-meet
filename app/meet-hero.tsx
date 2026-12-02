import ManualDownload from './manual-download'
import Link from 'next/link'
import { TrackPrint } from './wafy-brand'

export default function MeetHero() {
  const edition = [process.env.MEET_INSTITUTION, process.env.MEET_EDITION, process.env.MEET_YEAR].filter(Boolean).join(' · ')

  return (
    <section className="programme-cover hero-3d-stage">
      <div className="cover-copy">
        <div className="cover-badge">
          <span className="cover-badge-pill">CAMPUS SPORTS MEET</span>
          {edition && <span className="cover-badge-edition">{edition}</span>}
        </div>

        <h1 className="hero-title">
          CAMPUS<br />
          <em>SPORTS MEET</em>
        </h1>

        <p className="hero-subtitle">
          Live standings, official results, fixtures &amp; championship leaderboards — built for every track, court, and house.
        </p>

        <div className="cover-actions">
          <Link className="hero-action-primary" href="/results">
            View results ↗
          </Link>
          <div className="hero-secondary-group">
            <Link className="hero-action-secondary" href="/leaderboard">
              Overall standings →
            </Link>
            <Link className="hero-action-secondary" href="/schedule">
              View schedule
            </Link>
            <ManualDownload className="hero-action-secondary manual-btn" />
          </div>
        </div>
      </div>

      {/* Responsive 3D colour-graded W letter banner (right side on laptop, stacked card on mobile) */}
      <div className="hero-graphic-banner" aria-hidden="true">
        <TrackPrint />
      </div>
    </section>
  )
}
