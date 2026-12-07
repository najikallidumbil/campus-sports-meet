/**
 * Lightweight 3D-projected Canvas 2D football renderer.
 * Renders a realistic match ball with true 3D panel rotation,
 * stadium floodlight specular highlights, warm tunnel rim lighting,
 * and dynamic ground shadow.
 */

export interface Vec3 {
  x: number
  y: number
  z: number
}

export interface BallLighting {
  /** Warm ambient/rim tint intensity (0..1), e.g. stronger inside the tunnel */
  tunnelWarmth?: number
  /** Overall opacity (0..1) */
  opacity?: number
}

const PHI = (1 + Math.sqrt(5)) / 2

function normalize(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z) || 1
  return { x: v.x / len, y: v.y / len, z: v.z / len }
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x
  }
}

// 12 icosahedron vertices = 12 pentagon centers on a standard soccer ball
const PENTAGON_CENTERS: Vec3[] = [
  [0, 1, PHI],
  [0, -1, PHI],
  [0, 1, -PHI],
  [0, -1, -PHI],
  [1, PHI, 0],
  [-1, PHI, 0],
  [1, -PHI, 0],
  [-1, -PHI, 0],
  [PHI, 0, 1],
  [-PHI, 0, 1],
  [PHI, 0, -1],
  [-PHI, 0, -1]
].map(([x, y, z]) => normalize({ x, y, z }))

// Precompute 5-vertex pentagon rings + seam spoke endpoints on the unit sphere
interface PentagonPatch {
  center: Vec3
  verts: Vec3[]
}

const PENTAGONS: PentagonPatch[] = PENTAGON_CENTERS.map((center) => {
  const ref: Vec3 = Math.abs(center.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 }
  const u = normalize(cross(ref, center))
  const v = normalize(cross(center, u))
  const angularRadius = 0.365
  const cosA = Math.cos(angularRadius)
  const sinA = Math.sin(angularRadius)

  const verts: Vec3[] = []
  for (let i = 0; i < 5; i++) {
    const theta = (i * 2 * Math.PI) / 5
    const ct = Math.cos(theta)
    const st = Math.sin(theta)
    verts.push(
      normalize({
        x: center.x * cosA + (u.x * ct + v.x * st) * sinA,
        y: center.y * cosA + (u.y * ct + v.y * st) * sinA,
        z: center.z * cosA + (u.z * ct + v.z * st) * sinA
      })
    )
  }
  return { center, verts }
})

export function rotateVec3(v: Vec3, rx: number, ry: number, rz: number): Vec3 {
  // Rotate around X
  const cx = Math.cos(rx)
  const sx = Math.sin(rx)
  const y1 = v.y * cx - v.z * sx
  const z1 = v.y * sx + v.z * cx
  const x1 = v.x

  // Rotate around Y
  const cy = Math.cos(ry)
  const sy = Math.sin(ry)
  const x2 = x1 * cy + z1 * sy
  const z2 = -x1 * sy + z1 * cy
  const y2 = y1

  // Rotate around Z
  const cz = Math.cos(rz)
  const sz = Math.sin(rz)
  return {
    x: x2 * cz - y2 * sz,
    y: x2 * sz + y2 * cz,
    z: z2
  }
}

export function drawBallShadow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  heightRatio = 0,
  opacity = 1
): void {
  if (radius <= 0.5 || opacity <= 0.01) return
  const spread = 1 + Math.min(heightRatio, 4) * 0.22
  const alpha = Math.max(0.08, 0.62 - heightRatio * 0.16) * opacity
  const rx = radius * 1.18 * spread
  const ry = radius * 0.34 * spread

  ctx.save()
  const grad = ctx.createRadialGradient(x, y, rx * 0.1, x, y, rx)
  grad.addColorStop(0, `rgba(4, 2, 12, ${alpha.toFixed(3)})`)
  grad.addColorStop(0.55, `rgba(6, 3, 16, ${(alpha * 0.52).toFixed(3)})`)
  grad.addColorStop(1, 'rgba(6, 3, 16, 0)')

  ctx.translate(x, y)
  ctx.scale(1, ry / rx)
  ctx.fillStyle = grad
  ctx.beginPath()
  ctx.arc(0, 0, rx, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

export function drawFootball(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  rx: number,
  ry: number,
  rz: number,
  lighting: BallLighting = {}
): void {
  if (radius <= 0.8) return
  const opacity = lighting.opacity ?? 1
  if (opacity <= 0.01) return
  const tunnelWarmth = lighting.tunnelWarmth ?? 0.65

  ctx.save()
  ctx.globalAlpha = opacity

  // Clip to ball silhouette
  ctx.beginPath()
  ctx.arc(cx, cy, radius, 0, Math.PI * 2)
  ctx.clip()

  // 1. Base sphere shading (stadium overhead + tunnel ambient)
  const lightX = cx - radius * 0.28
  const lightY = cy - radius * 0.36
  const baseGrad = ctx.createRadialGradient(
    lightX,
    lightY,
    radius * 0.08,
    cx + radius * 0.12,
    cy + radius * 0.18,
    radius * 1.18
  )
  baseGrad.addColorStop(0, '#f8f7fc')
  baseGrad.addColorStop(0.42, '#dcd8ea')
  baseGrad.addColorStop(0.76, '#7e769c')
  baseGrad.addColorStop(1, '#1a1233')

  ctx.fillStyle = baseGrad
  ctx.fillRect(cx - radius - 2, cy - radius - 2, radius * 2 + 4, radius * 2 + 4)

  // 2. Project 3D pentagons & panel seams
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'

  for (let i = 0; i < PENTAGONS.length; i++) {
    const patch = PENTAGONS[i]
    const rc = rotateVec3(patch.center, rx, ry, rz)
    if (rc.z < -0.22) continue

    const projected = patch.verts.map((v) => {
      const rv = rotateVec3(v, rx, ry, rz)
      return {
        x: cx + rv.x * radius,
        y: cy + rv.y * radius,
        z: rv.z
      }
    })

    // Subtle seam lines radiating from pentagon vertices
    if (radius > 9) {
      ctx.strokeStyle = `rgba(38, 30, 66, ${(0.28 * Math.max(0, rc.z + 0.3)).toFixed(3)})`
      ctx.lineWidth = Math.max(0.6, radius * 0.032)
      for (let j = 0; j < projected.length; j++) {
        const p = projected[j]
        const dx = p.x - cx
        const dy = p.y - cy
        const len = Math.hypot(dx, dy) || 1
        ctx.beginPath()
        ctx.moveTo(p.x, p.y)
        ctx.lineTo(p.x + (dx / len) * radius * 0.32, p.y + (dy / len) * radius * 0.32)
        ctx.stroke()
      }
    }

    // Dark match-ball pentagon panel
    ctx.beginPath()
    ctx.moveTo(projected[0].x, projected[0].y)
    for (let j = 1; j < projected.length; j++) {
      ctx.lineTo(projected[j].x, projected[j].y)
    }
    ctx.closePath()

    const shade = Math.max(0, Math.min(1, (rc.z + 0.35) / 1.35))
    const rCol = Math.round(16 + shade * 24)
    const gCol = Math.round(14 + shade * 24)
    const bCol = Math.round(34 + shade * 30)
    ctx.fillStyle = `rgb(${rCol}, ${gCol}, ${bCol})`
    ctx.fill()

    // Fine panel edge highlight
    if (radius > 10) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)'
      ctx.lineWidth = Math.max(0.5, radius * 0.025)
      ctx.stroke()
    }
  }

  // 3. Warm amber tunnel sconce rim-light (matches left/right tunnel wall lights)
  if (tunnelWarmth > 0.05) {
    const warmRim = ctx.createRadialGradient(
      cx + radius * 0.72,
      cy + radius * 0.12,
      radius * 0.1,
      cx + radius * 0.2,
      cy,
      radius * 1.05
    )
    warmRim.addColorStop(0, `rgba(255, 164, 72, ${(0.34 * tunnelWarmth).toFixed(3)})`)
    warmRim.addColorStop(0.55, `rgba(255, 130, 48, ${(0.1 * tunnelWarmth).toFixed(3)})`)
    warmRim.addColorStop(1, 'rgba(255, 130, 48, 0)')
    ctx.fillStyle = warmRim
    ctx.fillRect(cx - radius - 2, cy - radius - 2, radius * 2 + 4, radius * 2 + 4)

    const leftRim = ctx.createRadialGradient(
      cx - radius * 0.78,
      cy + radius * 0.08,
      radius * 0.08,
      cx - radius * 0.25,
      cy,
      radius * 0.95
    )
    leftRim.addColorStop(0, `rgba(255, 178, 92, ${(0.24 * tunnelWarmth).toFixed(3)})`)
    leftRim.addColorStop(1, 'rgba(255, 178, 92, 0)')
    ctx.fillStyle = leftRim
    ctx.fillRect(cx - radius - 2, cy - radius - 2, radius * 2 + 4, radius * 2 + 4)
  }

  // 4. Cool overhead stadium floodlight specular sheen
  const specGrad = ctx.createRadialGradient(
    cx - radius * 0.34,
    cy - radius * 0.38,
    radius * 0.02,
    cx - radius * 0.34,
    cy - radius * 0.38,
    radius * 0.56
  )
  specGrad.addColorStop(0, 'rgba(255, 255, 255, 0.48)')
  specGrad.addColorStop(0.45, 'rgba(220, 232, 255, 0.14)')
  specGrad.addColorStop(1, 'rgba(255, 255, 255, 0)')
  ctx.fillStyle = specGrad
  ctx.fillRect(cx - radius - 2, cy - radius - 2, radius * 2 + 4, radius * 2 + 4)

  // 5. Bottom contact occlusion so the ball sits naturally on the floor
  const bottomOcclusion = ctx.createLinearGradient(cx, cy + radius * 0.35, cx, cy + radius)
  bottomOcclusion.addColorStop(0, 'rgba(9, 4, 24, 0)')
  bottomOcclusion.addColorStop(1, 'rgba(9, 4, 24, 0.62)')
  ctx.fillStyle = bottomOcclusion
  ctx.fillRect(cx - radius - 2, cy - radius - 2, radius * 2 + 4, radius * 2 + 4)

  ctx.restore()
}
