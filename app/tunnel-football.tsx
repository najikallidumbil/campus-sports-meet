'use client'

import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { drawBallShadow, drawFootball } from './football-renderer'

type BallPhase = 'resting' | 'aiming' | 'flying' | 'respawning'

interface BallState {
  phase: BallPhase
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  rx: number
  ry: number
  rz: number
  wx: number
  wy: number
  wz: number
  opacity: number
  elapsed: number
}

interface DragState {
  active: boolean
  pointerId: number | null
  startX: number
  startY: number
  currX: number
  currY: number
}

interface RestingAnchor {
  x: number
  y: number
  radius: number
  vanishX: number
  vanishY: number
}

function getRestingAnchor(width: number, height: number): RestingAnchor {
  const isMobile = width < 768
  if (isMobile) {
    const radius = Math.max(18, Math.min(24, width * 0.055))
    return {
      x: Math.max(44, width * 0.14),
      y: height - 48,
      radius,
      vanishX: width * 0.5,
      vanishY: height * 0.42
    }
  }
  const radius = Math.max(25, Math.min(34, Math.min(width, height) * 0.041))
  const offsetFromCenter = Math.min(width * 0.31, 415)
  return {
    x: Math.min(width - radius * 2.2, width * 0.5 + offsetFromCenter),
    y: height * 0.83,
    radius,
    vanishX: width * 0.5,
    vanishY: height * 0.52
  }
}

export interface TunnelFootballHandle {
  setScrollFade: (opacity: number, scale: number) => void
}

const TunnelFootball = forwardRef<TunnelFootballHandle>(function TunnelFootball(_, ref) {
  const stageRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const hitBtnRef = useRef<HTMLButtonElement>(null)

  const [phaseLabel, setPhaseLabel] = useState<BallPhase>('resting')
  const [isTouchDevice, setIsTouchDevice] = useState(false)
  const [reducedMotion, setReducedMotion] = useState(false)
  const [scrollInteractive, setScrollInteractive] = useState(true)

  const ballRef = useRef<BallState>({
    phase: 'resting',
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    rx: 0.28,
    ry: 0.42,
    rz: 0,
    wx: 0,
    wy: 0,
    wz: 0,
    opacity: 1,
    elapsed: 0
  })

  const dragRef = useRef<DragState>({
    active: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    currX: 0,
    currY: 0
  })

  const anchorRef = useRef<RestingAnchor>({
    x: 920,
    y: 600,
    radius: 30,
    vanishX: 640,
    vanishY: 360
  })

  const isVisibleRef = useRef(true)
  const scrollOpacityRef = useRef(1)
  const rafRef = useRef<number>(0)
  const lastTimeRef = useRef<number>(0)

  useImperativeHandle(ref, () => ({
    setScrollFade(opacity: number, scale: number) {
      scrollOpacityRef.current = opacity
      const stage = stageRef.current
      if (stage) {
        stage.style.opacity = String(opacity)
        stage.style.transform = `scale(${scale})`
      }
      setScrollInteractive(opacity > 0.35)
    }
  }))

  const computeKickVector = useCallback((dx: number, dy: number) => {
    const dist = Math.hypot(dx, dy)
    const anchor = anchorRef.current
    const toPitchX = anchor.vanishX - anchor.x
    const toPitchY = anchor.vanishY - anchor.y

    if (dist < 10) {
      return {
        dirX: toPitchX * 0.78,
        dirY: -275,
        power: 0.8
      }
    }

    const power = Math.min(1, Math.max(0.3, dist / 145))
    const sign = dy > 16 ? -1 : 1
    const rawX = dx * sign
    const rawY = dy * sign

    const dirX = rawX * 2.15 + toPitchX * 0.45
    const dirY = Math.min(-150, rawY * 1.48 - 125)

    return { dirX, dirY, power }
  }, [])

  const launchKick = useCallback(
    (dx: number, dy: number) => {
      const b = ballRef.current
      if (b.phase !== 'resting' && b.phase !== 'aiming') return

      const { dirX, dirY, power } = computeKickVector(dx, dy)
      b.phase = 'flying'
      b.x = 0
      b.y = 0
      b.z = 0
      b.vx = dirX * (0.88 + power * 0.56)
      b.vy = dirY * (0.78 + power * 0.52)
      b.vz = 380 + power * 420
      b.wx = -6.2 - power * 6.5
      b.wy = (dirX / 220) * 5.0
      b.wz = (dirX / 280) * 3.4
      b.opacity = 1
      b.elapsed = 0
      setPhaseLabel('flying')
    },
    [computeKickVector]
  )

  useEffect(() => {
    setIsTouchDevice(window.matchMedia('(pointer: coarse)').matches)
    const rmQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    setReducedMotion(rmQuery.matches)
    const onRmChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches)
    rmQuery.addEventListener('change', onRmChange)

    const stage = stageRef.current
    const canvas = canvasRef.current
    if (!stage || !canvas) return () => rmQuery.removeEventListener('change', onRmChange)

    const ctx = canvas.getContext('2d')
    if (!ctx) return () => rmQuery.removeEventListener('change', onRmChange)

    let width = 0
    let height = 0
    let dpr = 1

    const syncSize = () => {
      const rect = stage.getBoundingClientRect()
      width = rect.width
      height = rect.height
      if (width <= 0 || height <= 0) return

      const isMobile = width < 768
      dpr = Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2)
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)

      anchorRef.current = getRestingAnchor(width, height)
      if (hitBtnRef.current) {
        const { x, y, radius } = anchorRef.current
        const hitSize = Math.max(66, radius * 2.75)
        hitBtnRef.current.style.left = `${x - hitSize / 2}px`
        hitBtnRef.current.style.top = `${y - hitSize / 2}px`
        hitBtnRef.current.style.width = `${hitSize}px`
        hitBtnRef.current.style.height = `${hitSize}px`
      }
    }

    syncSize()
    const resizeObs = new ResizeObserver(syncSize)
    resizeObs.observe(stage)

    const interObs = new IntersectionObserver(
      ([entry]) => {
        isVisibleRef.current = entry.isIntersecting
        if (entry.isIntersecting && !document.hidden && !rafRef.current) {
          lastTimeRef.current = performance.now()
          rafRef.current = requestAnimationFrame(tick)
        }
      },
      { threshold: 0.02 }
    )
    interObs.observe(stage)

    const onVisibility = () => {
      if (!document.hidden && isVisibleRef.current && !rafRef.current) {
        lastTimeRef.current = performance.now()
        rafRef.current = requestAnimationFrame(tick)
      }
    }
    document.addEventListener('visibilitychange', onVisibility)

    const focal = 360
    const gravity = 820

    const tick = (now: number) => {
      rafRef.current = 0
      if (document.hidden || !isVisibleRef.current || width <= 0 || height <= 0) return

      const dt = Math.min(0.05, Math.max(0.001, (now - lastTimeRef.current) / 1000))
      lastTimeRef.current = now

      // Skip expensive canvas draws when scrolled completely past Scene 1
      if (scrollOpacityRef.current <= 0.02) {
        rafRef.current = requestAnimationFrame(tick)
        return
      }

      const b = ballRef.current
      const anchor = anchorRef.current

      if (b.phase === 'resting') {
        b.elapsed += dt
        if (!rmQuery.matches) {
          b.ry += dt * 0.22
          b.rx = 0.28 + Math.sin(b.elapsed * 1.3) * 0.035
        }
      } else if (b.phase === 'aiming') {
        b.elapsed += dt
      } else if (b.phase === 'flying') {
        b.elapsed += dt
        b.vy += gravity * dt
        // Air drag & subtle spin curve
        b.vx *= Math.max(0, 1 - 0.32 * dt)
        b.vx += b.wy * 14 * dt
        b.x += b.vx * dt
        b.y += b.vy * dt
        b.z += b.vz * dt

        if (b.y > 0) {
          b.y = 0
          b.vy = -Math.abs(b.vy) * 0.46
          b.vx *= 0.84
          b.vz *= 0.91
          b.wx *= 0.76
        }

        b.rx += b.wx * dt
        b.ry += b.wy * dt
        b.rz += b.wz * dt

        if (b.z > 740) {
          b.opacity = Math.max(0, 1 - (b.z - 740) / 340)
        }

        if (b.z > 1080 || b.opacity <= 0.02 || b.elapsed > 3.0) {
          b.phase = 'respawning'
          b.elapsed = 0
          b.x = 24
          b.y = 0
          b.z = 0
          b.opacity = 0
          setPhaseLabel('respawning')
        }
      } else if (b.phase === 'respawning') {
        b.elapsed += dt
        if (b.elapsed > 0.65) {
          const t = Math.min(1, (b.elapsed - 0.65) / 0.65)
          const ease = 1 - Math.pow(1 - t, 3)
          b.x = (1 - ease) * 38
          b.ry -= dt * 2.2 * (1 - ease * 0.7)
          b.opacity = ease
          if (t >= 1) {
            b.phase = 'resting'
            b.x = 0
            b.y = 0
            b.z = 0
            b.opacity = 1
            b.elapsed = 0
            setPhaseLabel('resting')
          }
        }
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, width, height)

      const persp = focal / (focal + Math.max(0, b.z))
      const groundTargetY = anchor.y + (anchor.vanishY - anchor.y) * (1 - persp) * 0.92
      const screenX = anchor.x + (anchor.vanishX - anchor.x) * (1 - persp) * 0.85 + b.x * persp
      const screenY = groundTargetY + b.y * persp
      const drawRadius = anchor.radius * persp
      const heightRatio = Math.max(0, -b.y / Math.max(18, anchor.radius))

      // Subtle glossy tunnel stone reflection
      if (b.opacity > 0.05 && heightRatio < 1.2 && b.z < 500) {
        ctx.save()
        ctx.globalAlpha = b.opacity * 0.16 * (1 - heightRatio * 0.7) * (1 - b.z / 500)
        ctx.translate(screenX, groundTargetY + drawRadius * 1.12)
        ctx.scale(1, -0.32)
        drawFootball(ctx, 0, 0, drawRadius, b.rx, b.ry, b.rz, { tunnelWarmth: 0.85, opacity: 1 })
        ctx.restore()
      }

      // Ground contact shadow
      drawBallShadow(
        ctx,
        screenX,
        groundTargetY + drawRadius * 0.86,
        drawRadius,
        heightRatio,
        b.opacity
      )

      // Aim trajectory preview
      if (b.phase === 'aiming' && dragRef.current.active) {
        const dx = dragRef.current.currX - dragRef.current.startX
        const dy = dragRef.current.currY - dragRef.current.startY
        const { dirX, dirY, power } = computeKickVector(dx, dy)

        ctx.save()
        for (let i = 1; i <= 7; i++) {
          const t = i * 0.09
          const pz = (380 + power * 420) * t
          const pp = focal / (focal + pz)
          const pgY = anchor.y + (anchor.vanishY - anchor.y) * (1 - pp) * 0.92
          const px = anchor.x + (anchor.vanishX - anchor.x) * (1 - pp) * 0.85 + dirX * (0.88 + power * 0.56) * t * pp
          const py = pgY + (dirY * (0.78 + power * 0.52) * t + 0.5 * gravity * t * t) * pp
          const dotR = Math.max(2, (5.5 - i * 0.45) * pp)

          ctx.fillStyle = `rgba(255, 225, 105, ${(0.84 - i * 0.09).toFixed(2)})`
          ctx.beginPath()
          ctx.arc(px, py, dotR, 0, Math.PI * 2)
          ctx.fill()
        }
        ctx.restore()
      }

      drawFootball(ctx, screenX, screenY, drawRadius, b.rx, b.ry, b.rz, {
        tunnelWarmth: Math.max(0.15, 0.78 * (1 - b.z / 850)),
        opacity: b.opacity
      })

      rafRef.current = requestAnimationFrame(tick)
    }

    lastTimeRef.current = performance.now()
    rafRef.current = requestAnimationFrame(tick)

    return () => {
      rmQuery.removeEventListener('change', onRmChange)
      resizeObs.disconnect()
      interObs.disconnect()
      document.removeEventListener('visibilitychange', onVisibility)
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current)
        rafRef.current = 0
      }
    }
  }, [computeKickVector])

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    const b = ballRef.current
    if (b.phase !== 'resting' || !scrollInteractive) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      currX: e.clientX,
      currY: e.clientY
    }
    b.phase = 'aiming'
    setPhaseLabel('aiming')
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragRef.current.active || dragRef.current.pointerId !== e.pointerId) return
    dragRef.current.currX = e.clientX
    dragRef.current.currY = e.clientY
  }

  const handlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragRef.current.active || dragRef.current.pointerId !== e.pointerId) return
    const dx = e.clientX - dragRef.current.startX
    const dy = e.clientY - dragRef.current.startY
    dragRef.current.active = false
    dragRef.current.pointerId = null
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
    launchKick(dx, dy)
  }

  const handlePointerCancel = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragRef.current.active) return
    dragRef.current.active = false
    dragRef.current.pointerId = null
    if (ballRef.current.phase === 'aiming') {
      ballRef.current.phase = 'resting'
      setPhaseLabel('resting')
    }
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      launchKick(0, -95)
    }
  }

  return (
    <div ref={stageRef} className="tunnel-football-stage" aria-hidden={!scrollInteractive}>
      <canvas ref={canvasRef} className="tunnel-football-canvas" aria-hidden="true" />
      <button
        ref={hitBtnRef}
        type="button"
        tabIndex={scrollInteractive ? 0 : -1}
        style={{ pointerEvents: scrollInteractive ? 'auto' : 'none' }}
        className={`tunnel-football-hitbox ${phaseLabel !== 'resting' || !scrollInteractive ? 'is-hidden' : ''} ${reducedMotion ? 'is-reduced' : ''}`}
        aria-label="Interactive football on stadium tunnel floor. Drag or press Enter to kick toward the pitch."
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onKeyDown={handleKeyDown}
      >
        <span className="tunnel-football-tooltip" aria-hidden="true">
          {isTouchDevice ? 'Swipe to Kick' : 'Drag to Kick'}
        </span>
      </button>
    </div>
  )
})

export default TunnelFootball
