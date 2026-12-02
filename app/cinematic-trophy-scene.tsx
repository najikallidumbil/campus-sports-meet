'use client'

import { useEffect, useRef, type CSSProperties } from 'react'
import Link from 'next/link'
import { BrandMark } from './wafy-brand'
import ManualDownload from './manual-download'
import './cinematic-scene6.css'

interface CinematicTrophySceneProps {
  institution?: string
  year?: string
  publishedEvents: number
  totalEvents: number
  officialChampion?: string | null
}

interface ConfettiSpec {
  id: number
  left: string
  top: string
  w: number
  h: number
  dx: string
  dy: string
  rot: string
  dur: string
  delay: string
  extra?: boolean
}

const CONFETTI: ConfettiSpec[] = [
  { id: 1, left: '24%', top: '26%', w: 8, h: 5, dx: '14px', dy: '26px', rot: '110deg', dur: '10s', delay: '-2s' },
  { id: 2, left: '38%', top: '18%', w: 6, h: 4, dx: '-12px', dy: '22px', rot: '-90deg', dur: '12s', delay: '-5s' },
  { id: 3, left: '54%', top: '14%', w: 9, h: 5, dx: '18px', dy: '28px', rot: '140deg', dur: '9.5s', delay: '-1s' },
  { id: 4, left: '72%', top: '22%', w: 7, h: 4, dx: '-16px', dy: '24px', rot: '-120deg', dur: '11s', delay: '-4s' },
  { id: 5, left: '84%', top: '34%', w: 8, h: 5, dx: '-14px', dy: '20px', rot: '85deg', dur: '13s', delay: '-6s', extra: true },
  { id: 6, left: '44%', top: '38%', w: 6, h: 4, dx: '10px', dy: '18px', rot: '-75deg', dur: '11.5s', delay: '-3s', extra: true },
  { id: 7, left: '66%', top: '44%', w: 7, h: 4, dx: '12px', dy: '22px', rot: '100deg', dur: '10.5s', delay: '-7s', extra: true }
]

export default function CinematicTrophyScene({
  institution,
  year,
  publishedEvents,
  totalEvents,
  officialChampion
}: CinematicTrophySceneProps) {
  const rootRef = useRef<HTMLElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const copyRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const root = rootRef.current
    if (!root) return

    const activeObserver = new IntersectionObserver(
      ([entry]) => {
        root.setAttribute('data-active', entry.isIntersecting ? 'true' : 'false')
      },
      { rootMargin: '120px 0px' }
    )
    activeObserver.observe(root)

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reducedMotion) return () => activeObserver.disconnect()

    let cancelled = false
    let ctx: { revert: () => void } | undefined

    const loadObserver = new IntersectionObserver(
      async ([entry]) => {
        if (!entry.isIntersecting || cancelled) return
        loadObserver.disconnect()

        const [{ default: gsap }, { ScrollTrigger }] = await Promise.all([
          import('gsap'),
          import('gsap/ScrollTrigger')
        ])
        if (cancelled) return

        gsap.registerPlugin(ScrollTrigger)
        const isMobile = window.matchMedia('(max-width: 767px)').matches

        ctx = gsap.context(() => {
          if (stageRef.current) {
            gsap.fromTo(
              stageRef.current,
              { scale: isMobile ? 1.04 : 1.07 },
              {
                scale: 1,
                ease: 'none',
                scrollTrigger: {
                  trigger: root,
                  start: 'top bottom',
                  end: 'center center',
                  scrub: 0.6,
                  invalidateOnRefresh: true
                }
              }
            )
          }

          if (copyRef.current) {
            gsap.from(copyRef.current, {
              y: 18,
              duration: 0.65,
              ease: 'power2.out',
              scrollTrigger: {
                trigger: root,
                start: 'top 72%',
                once: true
              }
            })
          }
        }, rootRef)
      },
      { rootMargin: '350px 0px' }
    )
    loadObserver.observe(root)

    return () => {
      cancelled = true
      activeObserver.disconnect()
      loadObserver.disconnect()
      ctx?.revert()
    }
  }, [])

  const isFinalized = totalEvents > 0 && publishedEvents >= totalEvents && Boolean(officialChampion)

  return (
    <section
      ref={rootRef}
      className="scene6-glory"
      data-scene="6"
      data-active="false"
      aria-label="Championship Trophy and Official Meet Footer"
    >
      {/* Background Golden Trophy Illustration */}
      <div ref={stageRef} className="scene6-stage" aria-hidden="true">
        <picture className="scene6-picture">
          <source media="(max-width: 767px)" srcSet="/cinematic/scene-6/trophy-mobile.webp" />
          <img
            src="/cinematic/scene-6/trophy-desktop.webp"
            alt=""
            className="scene6-image"
            width={1024}
            height={576}
            decoding="async"
            loading="lazy"
          />
        </picture>
      </div>

      {/* Atmospheric Blending & Golden Light Rays */}
      <div className="scene6-scrim" aria-hidden="true" />
      <div className="scene6-gold-rays" aria-hidden="true" />

      {/* Subtle Floating Golden Confetti */}
      <div className="scene6-particles" aria-hidden="true">
        {CONFETTI.map((c) => (
          <span
            key={c.id}
            className={`glory-confetti ${c.extra ? 'glory-confetti--extra' : ''}`}
            style={
              {
                left: c.left,
                top: c.top,
                width: `${c.w}px`,
                height: `${c.h}px`,
                '--dx': c.dx,
                '--dy': c.dy,
                '--rot': c.rot,
                '--dur': c.dur,
                '--delay': c.delay
              } as CSSProperties
            }
          />
        ))}
      </div>

      {/* Closing Championship Typography */}
      <div className="scene6-content">
        <div ref={copyRef} className="scene6-copy">
          <span className="scene6-eyebrow">Determination · Teamwork · Excellence</span>
          <h2 className="scene6-title">
            The Pursuit
            <br />
            <em>of Glory</em>
          </h2>
          <p className="scene6-lead">
            {isFinalized
              ? `All ${totalEvents} official events are complete. Congratulations to ${officialChampion} on claiming the championship.`
              : 'Every stride, every rally, and every finish builds the championship. Follow live standings as official results are published.'}
          </p>
          {totalEvents > 0 && (
            <div className="scene6-status-pill">
              {isFinalized
                ? `Official Champion · ${officialChampion}`
                : `${publishedEvents} of ${totalEvents} official events published`}
            </div>
          )}
        </div>
      </div>

      {/* Integrated Cinematic Victory Footer */}
      <footer className="scene6-victory-footer">
        <div className="scene6-footer-inner">
          <div className="scene6-footer-brand">
            <BrandMark />
            <div>
              <strong>Campus Sports Meet</strong>
              <span>
                {institution ? institution : 'Official Sports Portal'}
              </span>
            </div>
          </div>

          <nav className="scene6-footer-links" aria-label="Footer navigation">
            <Link href="/leaderboard">Standings</Link>
            <Link href="/results">Official results</Link>
            <Link href="/schedule">Schedule</Link>
            <Link href="/fixtures">Fixtures</Link>
            <Link href="/staff">Staff portal</Link>
            <ManualDownload />
          </nav>

          <div className="scene6-footer-meta">
            <span>© {year || '2026'} Campus Sports Meet</span>
            <span>Official live championship portal</span>
          </div>
        </div>
      </footer>
    </section>
  )
}
