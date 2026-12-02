'use client'

import { useEffect, useRef, type ReactNode } from 'react'
import Link from 'next/link'
import './cinematic-scene4-5.css'

export interface TeamScoreSnapshot {
  id: number
  points: number
  rank: number
}

interface CinematicScoreboardProps {
  teamsSnapshot: TeamScoreSnapshot[]
  podiumNode: ReactNode
  individualNode?: ReactNode
  awardsNode: ReactNode
  resultsNode?: ReactNode
}

async function tweenScoreText(el: Element, from: number, to: number) {
  const textNode = Array.from(el.childNodes).find((n) => n.nodeType === Node.TEXT_NODE)
  if (!textNode) return
  const { default: gsap } = await import('gsap')
  const counter = { val: from }
  gsap.to(counter, {
    val: to,
    duration: 0.75,
    ease: 'power2.out',
    onUpdate: () => {
      textNode.textContent = String(Math.round(counter.val))
    }
  })
}

export default function CinematicScoreboard({
  teamsSnapshot,
  podiumNode,
  individualNode,
  awardsNode,
  resultsNode
}: CinematicScoreboardProps) {
  const scene4Ref = useRef<HTMLElement>(null)
  const scene5Ref = useRef<HTMLElement>(null)
  const hasEnteredScene4Ref = useRef(false)
  const prevTeamsRef = useRef<Map<number, TeamScoreSnapshot>>(new Map())

  // Progressive viewport-driven initialization (zero initial hydration GSAP cost)
  useEffect(() => {
    const scene4 = scene4Ref.current
    const scene5 = scene5Ref.current
    if (!scene4) return

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reducedMotion) {
      hasEnteredScene4Ref.current = true
      return
    }

    let cancelled = false
    let ctx: { revert: () => void } | undefined

    const observer = new IntersectionObserver(
      async ([entry]) => {
        if (!entry.isIntersecting || cancelled) return
        observer.disconnect()

        const [{ default: gsap }, { ScrollTrigger }] = await Promise.all([
          import('gsap'),
          import('gsap/ScrollTrigger')
        ])
        if (cancelled) return

        gsap.registerPlugin(ScrollTrigger)

        ctx = gsap.context(() => {
          ScrollTrigger.create({
            trigger: scene4,
            start: 'top 78%',
            once: true,
            onEnter: () => {
              hasEnteredScene4Ref.current = true
              const pointEls = scene4.querySelectorAll('.score-lane .lane-points')
              pointEls.forEach((el) => {
                const textNode = Array.from(el.childNodes).find((n) => n.nodeType === Node.TEXT_NODE)
                const target = Number.parseInt(textNode?.textContent?.trim() || '0', 10)
                if (Number.isFinite(target) && target > 0) {
                  void tweenScoreText(el, 0, target)
                }
              })
            }
          })

          if (scene5) {
            const cards = scene5.querySelectorAll('.race-card, .opening-story')
            if (cards.length > 0) {
              gsap.from(cards, {
                y: 18,
                duration: 0.6,
                stagger: 0.08,
                ease: 'power2.out',
                scrollTrigger: {
                  trigger: scene5,
                  start: 'top 82%',
                  once: true
                }
              })
            }
          }
        }, scene4Ref)
      },
      { rootMargin: '350px 0px' }
    )

    observer.observe(scene4)

    return () => {
      cancelled = true
      observer.disconnect()
      ctx?.revert()
    }
  }, [])

  // Live 30s PublishedRefresh delta animation: animate ONLY teams whose points or rank changed
  useEffect(() => {
    const scene4 = scene4Ref.current
    const prevMap = prevTeamsRef.current

    if (prevMap.size === 0) {
      teamsSnapshot.forEach((t) => prevMap.set(t.id, t))
      return
    }

    if (!scene4 || !hasEnteredScene4Ref.current) {
      teamsSnapshot.forEach((t) => prevMap.set(t.id, t))
      return
    }

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const lanes = scene4.querySelectorAll('.score-lane')

    teamsSnapshot.forEach((team, idx) => {
      const prev = prevMap.get(team.id)
      if (!prev) return

      const lane = lanes[idx]
      if (!lane) return

      if (prev.points !== team.points) {
        lane.classList.remove('score-updated')
        void (lane as HTMLElement).offsetWidth
        lane.classList.add('score-updated')

        if (!reducedMotion) {
          const pointsEl = lane.querySelector('.lane-points')
          if (pointsEl) void tweenScoreText(pointsEl, prev.points, team.points)
        }
      }

      if (prev.rank !== team.rank) {
        lane.classList.remove('rank-shifted')
        void (lane as HTMLElement).offsetWidth
        lane.classList.add('rank-shifted')
      }
    })

    prevMap.clear()
    teamsSnapshot.forEach((t) => prevMap.set(t.id, t))
  }, [teamsSnapshot])

  return (
    <>
      {/* SCENE 4: Stadium Scoreboard & Individual Honours */}
      <section
        ref={scene4Ref}
        className="scene4-scoreboard"
        data-scene="4"
        data-next-scene="5"
        aria-label="Championship Scoreboard and Individual Awards"
      >
        <div className="scene4-inner">
          <div className="scene4-standings-wrap">
            {podiumNode}
            <div className="scene4-standings-actions">
              <Link href="/leaderboard" className="scene4-pill-link">
                Full standings ↗
              </Link>
            </div>
          </div>
          {individualNode}
          {awardsNode}
        </div>
      </section>

      {/* SCENE 5: Official Results & Winner Showcase */}
      {resultsNode && (
        <section
          ref={scene5Ref}
          className="scene5-results"
          data-scene="5"
          data-next-scene="6"
          aria-label="Latest Official Results and Winners"
        >
          <div className="scene5-inner">{resultsNode}</div>
        </section>
      )}
    </>
  )
}
