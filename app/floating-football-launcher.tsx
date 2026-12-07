'use client'

import { useState } from 'react'
import dynamic from 'next/dynamic'
import { usePathname } from 'next/navigation'

const PenaltyShootoutGame = dynamic(() => import('./penalty-shootout-game'), {
  ssr: false,
  loading: () => (
    <div className="penalty-loading-backdrop" role="status" aria-live="polite">
      <div className="penalty-loading-pill">Loading Stadium Pitch…</div>
    </div>
  )
})

const EXCLUDED_PREFIXES = ['/admin', '/staff', '/draw']

export default function FloatingFootballLauncher() {
  const pathname = usePathname()
  const [gameOpen, setGameOpen] = useState(false)

  const isExcluded = EXCLUDED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  )
  if (isExcluded) return null

  return (
    <>
      <div className="floating-game-launcher">
        <button
          type="button"
          className="floating-game-btn"
          aria-label="Play Penalty Shootout Mini Game"
          onClick={() => setGameOpen(true)}
        >
          <span className="floating-game-icon" aria-hidden="true">
            <svg viewBox="0 0 48 48" width="28" height="28">
              <defs>
                <radialGradient id="fgBallGrad" cx="34%" cy="30%" r="70%">
                  <stop offset="0%" stopColor="#ffffff" />
                  <stop offset="55%" stopColor="#d8d4e8" />
                  <stop offset="100%" stopColor="#352b59" />
                </radialGradient>
              </defs>
              <circle cx="24" cy="24" r="21" fill="url(#fgBallGrad)" stroke="rgba(255,225,105,0.45)" strokeWidth="1.5" />
              <polygon points="24,15 31,20 28,28 20,28 17,20" fill="#17122e" />
              <polygon points="24,4 28,8 24,12 20,8" fill="#17122e" opacity="0.88" />
              <polygon points="41,19 37,24 39,30 43,26" fill="#17122e" opacity="0.85" />
              <polygon points="7,19 11,24 9,30 5,26" fill="#17122e" opacity="0.85" />
              <polygon points="15,38 20,35 22,41 16,42" fill="#17122e" opacity="0.82" />
              <polygon points="33,38 28,35 26,41 32,42" fill="#17122e" opacity="0.82" />
              <path
                d="M24 15V12M31 20L37 24M17 20L11 24M20 28L18 35M28 28L30 35"
                stroke="#2c244d"
                strokeWidth="1.2"
                strokeLinecap="round"
              />
            </svg>
          </span>
          <span className="floating-game-tooltip" role="tooltip">
            Play Mini Game
          </span>
        </button>
      </div>

      {gameOpen && <PenaltyShootoutGame onClose={() => setGameOpen(false)} />}
    </>
  )
}
