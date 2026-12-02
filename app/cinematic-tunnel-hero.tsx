'use client'

import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import Link from 'next/link'
import { BrandMark } from './wafy-brand'
import ManualDownload from './manual-download'
import './cinematic-scene1.css'
import './cinematic-scene3.css'

export interface TunnelFact {
  value: string | number
  label: string
}

export interface DisciplinePortal {
  code: string
  kind: string
  eventCount: number | null
}

interface CinematicTunnelHeroProps {
  edition: string
  facts: TunnelFact[]
  scheduleNode?: ReactNode
  disciplines: DisciplinePortal[]
  teamsNode?: ReactNode
  matchNode?: ReactNode
}

interface DustMote {
  id: number
  left: string
  top: string
  size: number
  dx: string
  dy: string
  dur: string
  delay: string
  plane: 'far' | 'near'
}

const DUST_MOTES: DustMote[] = [
  { id: 1, left: '14%', top: '28%', size: 4, dx: '12px', dy: '-22px', dur: '11s', delay: '-2s', plane: 'far' },
  { id: 2, left: '26%', top: '62%', size: 3, dx: '-10px', dy: '-18px', dur: '13s', delay: '-5s', plane: 'far' },
  { id: 3, left: '39%', top: '22%', size: 5, dx: '16px', dy: '-28px', dur: '10s', delay: '-1s', plane: 'near' },
  { id: 4, left: '47%', top: '48%', size: 3, dx: '8px', dy: '-16px', dur: '14s', delay: '-6s', plane: 'far' },
  { id: 5, left: '58%', top: '34%', size: 6, dx: '-14px', dy: '-26px', dur: '9.5s', delay: '-3s', plane: 'near' },
  { id: 6, left: '66%', top: '68%', size: 4, dx: '12px', dy: '-20px', dur: '12s', delay: '-4s', plane: 'far' },
  { id: 7, left: '75%', top: '26%', size: 5, dx: '-16px', dy: '-24px', dur: '11.5s', delay: '-7s', plane: 'near' },
  { id: 8, left: '84%', top: '54%', size: 3, dx: '-10px', dy: '-18px', dur: '13.5s', delay: '-2.5s', plane: 'far' },
  { id: 9, left: '32%', top: '76%', size: 5, dx: '14px', dy: '-22px', dur: '10.5s', delay: '-8s', plane: 'near' },
  { id: 10, left: '69%', top: '42%', size: 4, dx: '-12px', dy: '-19px', dur: '12.5s', delay: '-1.5s', plane: 'far' }
]

// Module-level guard prevents 30s PublishedRefresh (router.refresh) from replaying the intro.
let hasPlayedScene1Intro = false

export default function CinematicTunnelHero({
  edition,
  facts,
  scheduleNode,
  disciplines,
  teamsNode,
  matchNode
}: CinematicTunnelHeroProps) {
  const journeyRef = useRef<HTMLDivElement>(null)
  const backdropRef = useRef<HTMLDivElement>(null)
  const tunnelLayerRef = useRef<HTMLDivElement>(null)
  const stadiumLayerRef = useRef<HTMLDivElement>(null)
  const sportsworldLayerRef = useRef<HTMLDivElement>(null)
  const sportsworldImgRef = useRef<HTMLImageElement>(null)
  const scene3AtmoRef = useRef<HTMLDivElement>(null)
  const bloomRef = useRef<HTMLDivElement>(null)
  const scene1Ref = useRef<HTMLElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const scrollCueRef = useRef<HTMLDivElement>(null)
  const scene2Ref = useRef<HTMLElement>(null)
  const scene3Ref = useRef<HTMLElement>(null)
  const dustRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const journey = journeyRef.current
    if (!journey) return

    if (!hasPlayedScene1Intro) {
      hasPlayedScene1Intro = true
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        journey.setAttribute('data-active', entry.isIntersecting ? 'true' : 'false')
      },
      { rootMargin: '120px 0px' }
    )
    observer.observe(journey)

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reducedMotion) {
      return () => observer.disconnect()
    }

    let cancelled = false
    let initialized = false
    let ctx: { revert: () => void } | undefined
    let cleanupPointer: (() => void) | undefined

    const initScrollMotion = async () => {
      if (initialized || cancelled) return
      initialized = true

      const [{ default: gsap }, { ScrollTrigger }] = await Promise.all([
        import('gsap'),
        import('gsap/ScrollTrigger')
      ])
      if (cancelled) return

      gsap.registerPlugin(ScrollTrigger)
      journey.setAttribute('data-scrolling', 'true')

      const isMobile = window.matchMedia('(max-width: 767px)').matches
      const isFinePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches

      ctx = gsap.context(() => {
        // Scene 1 foreground lift & fade briskly before Scene 2 enters
        gsap.to(contentRef.current, {
          y: isMobile ? -20 : -36,
          scale: isMobile ? 1.02 : 1.03,
          opacity: 0,
          ease: 'none',
          scrollTrigger: {
            trigger: scene1Ref.current,
            start: 'top top',
            end: '36% top',
            scrub: 0.45,
            invalidateOnRefresh: true
          }
        })

        // Multi-layer depth: independent dust plane drifts faster than background
        if (dustRef.current) {
          gsap.to(dustRef.current, {
            y: isMobile ? -24 : -56,
            ease: 'none',
            scrollTrigger: {
              trigger: journey,
              start: 'top top',
              end: 'bottom top',
              scrub: 0.5,
              invalidateOnRefresh: true
            }
          })
        }

        gsap.to(scrollCueRef.current, {
          opacity: 0,
          y: 10,
          ease: 'none',
          scrollTrigger: {
            trigger: scene1Ref.current,
            start: 'top top',
            end: '25% top',
            scrub: true
          }
        })

        // Continuous Scene 1 (Tunnel) -> Scene 2 (Stadium) camera walk-out
        const walkoutTl = gsap.timeline({
          scrollTrigger: {
            trigger: journey,
            start: 'top top',
            endTrigger: scene2Ref.current,
            end: 'top 65%',
            scrub: 0.55,
            invalidateOnRefresh: true
          }
        })

        walkoutTl
          .fromTo(
            tunnelLayerRef.current,
            { scale: 1, opacity: 1 },
            { scale: isMobile ? 1.3 : 1.48, opacity: 0, ease: 'power1.inOut', duration: 1 },
            0
          )
          .fromTo(
            stadiumLayerRef.current,
            { scale: 0.94, opacity: 0 },
            { scale: 1, opacity: 1, ease: 'power1.out', duration: 0.9 },
            0.1
          )
          .fromTo(
            bloomRef.current,
            { opacity: 0 },
            { opacity: 0.5, ease: 'sine.in', duration: 0.45 },
            0.1
          )
          .to(
            bloomRef.current,
            { opacity: 0.12, ease: 'sine.out', duration: 0.45 },
            0.55
          )

        // Subtle forward drift inside Scene 2 before Scene 3 arrives
        gsap.fromTo(
          stadiumLayerRef.current,
          { scale: 1 },
          {
            scale: isMobile ? 1.04 : 1.07,
            ease: 'none',
            scrollTrigger: {
              trigger: scene2Ref.current,
              start: 'top 65%',
              end: 'bottom 80%',
              scrub: 0.6,
              invalidateOnRefresh: true
            }
          }
        )

        // Scroll-triggered Scene 2 programme tracker reveal (opacity: 1 for contrast)
        if (scene2Ref.current) {
          gsap.from(scene2Ref.current, {
            y: 22,
            duration: 0.6,
            ease: 'power2.out',
            scrollTrigger: {
              trigger: scene2Ref.current,
              start: 'top 84%',
              once: true
            }
          })
        }

        // Continuous Scene 2 (Stadium) -> Scene 3 (Sports World) transition
        if (scene3Ref.current) {
          const toSportsTl = gsap.timeline({
            scrollTrigger: {
              trigger: scene3Ref.current,
              start: 'top 115%',
              end: 'top 25%',
              scrub: 0.55,
              invalidateOnRefresh: true
            }
          })

          toSportsTl
            .to(
              stadiumLayerRef.current,
              {
                scale: isMobile ? 1.12 : 1.18,
                opacity: 0,
                ease: 'power1.inOut',
                duration: 1
              },
              0
            )
            .fromTo(
              sportsworldLayerRef.current,
              { scale: 0.95, opacity: 0 },
              { scale: 1, opacity: 1, ease: 'power1.out', duration: 0.9 },
              0.1
            )
            .fromTo(
              scene3AtmoRef.current,
              { opacity: 0 },
              { opacity: 1, ease: 'power1.out', duration: 0.8 },
              0.2
            )

          // Scene 3 environmental motion: subtle desktop zoom or mobile panoramic pan
          if (isMobile && sportsworldImgRef.current) {
            gsap.fromTo(
              sportsworldImgRef.current,
              { x: '0%' },
              {
                x: '-26%',
                ease: 'none',
                scrollTrigger: {
                  trigger: scene3Ref.current,
                  start: 'top 45%',
                  end: 'bottom top',
                  scrub: 0.6,
                  invalidateOnRefresh: true
                }
              }
            )
          } else {
            gsap.fromTo(
              sportsworldLayerRef.current,
              { scale: 1 },
              {
                scale: 1.06,
                ease: 'none',
                scrollTrigger: {
                  trigger: scene3Ref.current,
                  start: 'top 25%',
                  end: 'bottom top',
                  scrub: 0.6,
                  invalidateOnRefresh: true
                }
              }
            )
          }

          gsap.from(scene3Ref.current.querySelectorAll('.scene3-reveal'), {
            y: 18,
            duration: 0.55,
            stagger: 0.08,
            ease: 'power2.out',
            scrollTrigger: {
              trigger: scene3Ref.current,
              start: 'top 78%',
              once: true
            }
          })
        }
      }, journeyRef)

      // Subtle desktop pointer parallax on backdrop & Scene 1 content
      if (isFinePointer && backdropRef.current && contentRef.current) {
        const bgX = gsap.quickTo(backdropRef.current, 'x', { duration: 0.75, ease: 'power2.out' })
        const bgY = gsap.quickTo(backdropRef.current, 'y', { duration: 0.75, ease: 'power2.out' })
        const contentX = gsap.quickTo(contentRef.current, 'x', { duration: 0.8, ease: 'power2.out' })

        const handlePointerMove = (e: PointerEvent) => {
          const nx = e.clientX / window.innerWidth - 0.5
          const ny = e.clientY / window.innerHeight - 0.5
          bgX(-nx * 14)
          bgY(-ny * 10)
          contentX(nx * 6)
        }

        const handlePointerLeave = () => {
          bgX(0)
          bgY(0)
          contentX(0)
        }

        journey.addEventListener('pointermove', handlePointerMove, { passive: true })
        journey.addEventListener('pointerleave', handlePointerLeave)
        cleanupPointer = () => {
          journey.removeEventListener('pointermove', handlePointerMove)
          journey.removeEventListener('pointerleave', handlePointerLeave)
        }
      }
    }

    // If user is already scrolled (e.g. reload mid-page), initialize right away;
    // otherwise defer GSAP/ScrollTrigger until first interaction (zero initial paint TBT).
    if (window.scrollY > 4) {
      void initScrollMotion()
    } else {
      const triggerInit = () => {
        void initScrollMotion()
      }
      window.addEventListener('scroll', triggerInit, { once: true, passive: true })
      window.addEventListener('wheel', triggerInit, { once: true, passive: true })
      window.addEventListener('touchstart', triggerInit, { once: true, passive: true })
      window.addEventListener('pointermove', triggerInit, { once: true, passive: true })

      return () => {
        cancelled = true
        window.removeEventListener('scroll', triggerInit)
        window.removeEventListener('wheel', triggerInit)
        window.removeEventListener('touchstart', triggerInit)
        window.removeEventListener('pointermove', triggerInit)
        observer.disconnect()
        cleanupPointer?.()
        ctx?.revert()
      }
    }

    return () => {
      cancelled = true
      observer.disconnect()
      cleanupPointer?.()
      ctx?.revert()
    }
  }, [])

  return (
    <div
      ref={journeyRef}
      className="cinematic-journey-12"
      data-journey="scene-1-to-3"
      data-intro={hasPlayedScene1Intro ? 'done' : 'play'}
      data-active="true"
    >
      {/* Sticky Camera Viewport holding aligned Scene 1, Scene 2 & Scene 3 Layers */}
      <div className="journey-backdrop" aria-hidden="true">
        <div ref={backdropRef} style={{ position: 'absolute', inset: 0 }}>
          {/* Layer 1: Dark Stadium Tunnel */}
          <div ref={tunnelLayerRef} className="journey-layer journey-layer--tunnel">
            <picture className="tunnel-picture">
              <source media="(max-width: 767px)" srcSet="/cinematic/scene-1/tunnel-mobile.webp" />
              <img
                src="/cinematic/scene-1/tunnel-desktop.webp"
                alt=""
                className="tunnel-image"
                width={1024}
                height={576}
                decoding="async"
                fetchPriority="high"
              />
            </picture>
          </div>

          {/* Layer 2: Illuminated Sports Stadium */}
          <div ref={stadiumLayerRef} className="journey-layer journey-layer--stadium">
            <picture className="tunnel-picture">
              <source media="(max-width: 767px)" srcSet="/cinematic/scene-2/stadium-mobile.webp" />
              <img
                src="/cinematic/scene-2/stadium-desktop.webp"
                alt=""
                className="tunnel-image"
                width={1024}
                height={576}
                decoding="async"
                loading="lazy"
              />
            </picture>
          </div>

          {/* Layer 3: Immersive Sports World */}
          <div ref={sportsworldLayerRef} className="journey-layer journey-layer--sportsworld">
            <picture className="tunnel-picture">
              <source media="(max-width: 767px)" srcSet="/cinematic/scene-3/sportsworld-mobile.webp" />
              <img
                ref={sportsworldImgRef}
                src="/cinematic/scene-3/sportsworld-desktop.webp"
                alt=""
                className="tunnel-image"
                width={1024}
                height={576}
                decoding="async"
                loading="lazy"
              />
            </picture>
          </div>
        </div>

        {/* Depth Scrim & Atmospheric Arch Bloom */}
        <div className="tunnel-scrim" />
        <div ref={bloomRef} className="journey-arch-bloom" />

        {/* Scene 3 Water Reflection & Sun Flare Atmosphere */}
        <div ref={scene3AtmoRef} className="scene3-atmosphere">
          <div className="scene3-sun-flare" />
          <div className="scene3-water-shimmer" />
        </div>

        {/* Independent Volumetric Light Rays */}
        <div className="tunnel-light-rays">
          <div className="tunnel-ray tunnel-ray--left" />
          <div className="tunnel-ray tunnel-ray--right" />
          <div className="tunnel-ray tunnel-ray--arch" />
        </div>

        {/* Floating Dust & Stadium Particles */}
        <div ref={dustRef} className="tunnel-dust">
          {DUST_MOTES.map((mote) => (
            <span
              key={mote.id}
              className={`dust-mote dust-mote--${mote.plane}`}
              style={
                {
                  left: mote.left,
                  top: mote.top,
                  width: `${mote.size}px`,
                  height: `${mote.size}px`,
                  '--dx': mote.dx,
                  '--dy': mote.dy,
                  '--dur': mote.dur,
                  '--delay': mote.delay
                } as CSSProperties
              }
            />
          ))}
        </div>
      </div>

      {/* Scrollable Foreground Journey */}
      <div className="journey-foreground">
        {/* SCENE 1: Tunnel Opening & Logo Reveal */}
        <section
          ref={scene1Ref}
          className="scene1-foreground"
          data-scene="1"
          aria-label="Campus Sports Meet 2026 Stadium Tunnel Opening"
        >
          <div ref={contentRef} className="tunnel-content">
            <div className="tunnel-brand-lockup">
              <BrandMark />
              <span className="tunnel-brand-name">Campus Sports Meet</span>
              {edition && <span className="tunnel-edition">{edition}</span>}
            </div>

            <h1 className="tunnel-title">
              CAMPUS
              <br />
              <em>SPORTS MEET</em>
            </h1>

            <div
              className="tunnel-support-wrap"
              style={{ display: 'grid', justifyItems: 'center', gap: '12px', width: '100%' }}
            >
              <p className="tunnel-subtitle">
                Step out of the tunnel into live championship standings, official results, fixtures, and real-time schedules.
              </p>

              <div className="tunnel-actions">
                <Link className="tunnel-cta-primary" href="/results">
                  View official results ↗
                </Link>
                <div className="tunnel-secondary-links">
                  <Link className="tunnel-cta-link" href="/leaderboard">
                    Standings
                  </Link>
                  <Link className="tunnel-cta-link" href="/schedule">
                    Schedule
                  </Link>
                  <ManualDownload className="tunnel-cta-link" />
                </div>
              </div>

              {facts.length > 0 && (
                <div className="tunnel-facts" aria-label="Live meet summary">
                  {facts.map((fact) => (
                    <div className="tunnel-fact" key={fact.label}>
                      <strong>{fact.value}</strong>
                      <span>{fact.label}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div ref={scrollCueRef} className="tunnel-scroll-cue" aria-hidden="true">
            <span>Enter the arena</span>
            <span className="tunnel-scroll-line" />
          </div>
        </section>

        {/* Camera Walkout Transition Space */}
        <div className="journey-walkout-space" aria-hidden="true" />

        {/* SCENE 2: Illuminated Stadium & Live Programme Tracker */}
        <section
          ref={scene2Ref}
          className="scene2-foreground"
          data-scene="2"
          data-next-scene="3"
          aria-label="Stadium Arena & Live Programme Tracker"
        >
          <div className="scene2-arena-banner">
            <div>
              <span className="scene2-eyebrow">Inside the Stadium Arena</span>
              <h2 className="scene2-title">Live Meet Control</h2>
              <p className="scene2-subtitle">
                Real-time programme status, upcoming events, and official meet cutoffs.
              </p>
            </div>
            <div className="scene2-arena-actions">
              <Link href="/schedule" className="scene2-arena-link">
                Full schedule ↗
              </Link>
              <Link href="/leaderboard" className="scene2-arena-link">
                Standings →
              </Link>
            </div>
          </div>

          {scheduleNode && (
            <div className="scene2-schedule-broadcast">{scheduleNode}</div>
          )}
        </section>

        {/* Stadium to Sports World Transition Space */}
        <div className="journey-scene3-bridge" aria-hidden="true" />

        {/* SCENE 3: Immersive Sports World (Disciplines, Teams & Match Centre) */}
        <section
          ref={scene3Ref}
          className="scene3-foreground"
          data-scene="3"
          data-next-scene="4"
          aria-label="Sports World — Disciplines, Teams, and Match Centre"
        >
          <div className="scene3-header scene3-reveal">
            <div>
              <span className="scene3-eyebrow">Track · Court · Pool · Pitch</span>
              <h2 className="scene3-title">Sports World</h2>
              <p className="scene3-subtitle">
                Explore every competition category, follow the three participating houses, and track live knockout fixtures.
              </p>
            </div>
            <Link href="/results" className="scene2-arena-link">
              All official results ↗
            </Link>
          </div>

          {/* Existing Sports Disciplines as Interactive Portals */}
          <div className="scene3-reveal">
            <div className="scene3-block-heading">
              <h3>Sports disciplines</h3>
              <Link href="/results">Browse all events ↗</Link>
            </div>
            <div className="scene3-disciplines-grid">
              {disciplines.map((d) => (
                <Link key={d.code} href={`/results/${d.code}`} className="scene3-discipline-portal">
                  <div className="scene3-portal-top">
                    <b className="scene3-portal-letter" aria-hidden="true">{d.code}</b>
                    <span className="scene3-portal-arrow" aria-hidden="true">↗</span>
                  </div>
                  <strong className="scene3-portal-name">Category {d.code}</strong>
                  <span className="scene3-portal-meta">
                    {d.kind}
                    {d.eventCount != null ? ` · ${d.eventCount} events` : ''}
                  </span>
                </Link>
              ))}
            </div>
          </div>

          {/* Existing Meet the Teams (<Clubs />) & Match Centre (<MatchHighlight />) */}
          <div className="scene3-split-grid scene3-reveal">
            {teamsNode && (
              <div className="scene3-clubs">
                <div className="scene3-block-heading">
                  <h3>Meet the teams</h3>
                  <Link href="/teams">All teams ↗</Link>
                </div>
                {teamsNode}
              </div>
            )}

            {matchNode && (
              <div className="scene3-match-box">
                <div className="scene3-block-heading" style={{ marginBottom: 0 }}>
                  <h3>Match centre</h3>
                </div>
                {matchNode}
                <Link href="/fixtures" className="scene3-match-link">
                  View all fixtures ↗
                </Link>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  )
}
