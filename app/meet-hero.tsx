import ManualDownload from './manual-download'
import Link from 'next/link'
import { TrackPrint, BrandMark } from './wafy-brand'

export default function MeetHero() {
  const edition = [process.env.MEET_INSTITUTION, process.env.MEET_EDITION, process.env.MEET_YEAR].filter(Boolean).join(' · ')

  return (
    <section className="programme-cover">
      <div className="cover-copy">
        <div className="cover-badge">
          <span className="cover-badge-pill">WAFY SPORTS</span>
          {edition && <span className="cover-badge-edition">{edition}</span>}
        </div>

        <h1 className="hero-title">
          CAMPUS<br />
          <em>SPORTS MEET</em>
        </h1>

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

      {/* Desktop sports editorial graphic — hidden on mobile to prevent narrow squished text column */}
      <div className="hero-graphic-desktop" aria-hidden="true">
        <TrackPrint />
      </div>

      {/* Subtle mobile background accent mark */}
      <div className="hero-accent-mobile" aria-hidden="true">
        <BrandMark />
      </div>
    </section>
  )
}
