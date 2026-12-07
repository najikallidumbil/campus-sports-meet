'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js'
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { PenaltyAudioEngine } from './penalty-audio'
import { KeeperRigController, type KeeperAnimName } from './penalty-goalkeeper-anims'
import './penalty-game.css'

const BEST_SCORE_STORAGE_KEY = 'csm_penalty_shootout_best'
const SHOTS_PER_ROUND = 5
const GOAL_Z = -11.0
const GOAL_HALF_W = 3.66
const GOAL_H = 2.44
const GOAL_DEPTH = 2.1
const POST_R = 0.065
const BALL_R = 0.12

type ShotOutcome = 'goal' | 'saved' | 'missed' | 'post'
type GamePhase = 'aiming' | 'charging' | 'in_flight' | 'outcome' | 'round_over'

interface PenaltyShootoutGameProps {
  onClose: () => void
}

interface BallPhysics {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  spinX: number
  spinY: number
  checkedGoalLine: boolean
}

interface KeeperPhysics {
  x: number
  y: number
  targetX: number
  targetY: number
  committed: boolean
  reactTimer: number
  diveSpeed: number
  anim: KeeperAnimName
}

function readPersonalBest(): number {
  try {
    const raw = window.localStorage.getItem(BEST_SCORE_STORAGE_KEY)
    const parsed = raw ? parseInt(raw, 10) : 0
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0
  } catch {
    return 0
  }
}

function writePersonalBest(score: number): void {
  try {
    window.localStorage.setItem(BEST_SCORE_STORAGE_KEY, String(score))
  } catch {
    // Ignore storage errors
  }
}

function createNetTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, 128, 128)
  ctx.strokeStyle = 'rgba(244, 246, 255, 0.85)'
  ctx.lineWidth = 4
  for (let i = 0; i <= 128; i += 32) {
    ctx.beginPath()
    ctx.moveTo(i, 0)
    ctx.lineTo(i, 128)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(0, i)
    ctx.lineTo(128, i)
    ctx.stroke()
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(14, 5)
  return tex
}

function createAdBoardTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 128
  const ctx = canvas.getContext('2d')!
  const grad = ctx.createLinearGradient(0, 0, 1024, 0)
  grad.addColorStop(0, '#150B3B')
  grad.addColorStop(0.5, '#2A146B')
  grad.addColorStop(1, '#150B3B')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 1024, 128)

  ctx.fillStyle = '#FFB800'
  ctx.fillRect(0, 0, 1024, 6)
  ctx.fillStyle = '#FF7A00'
  ctx.fillRect(0, 122, 1024, 6)

  ctx.fillStyle = '#FFFFFF'
  ctx.font = 'bold 42px sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('CAMPUS SPORTS MEET  ·  OFFICIAL PENALTY ARENA', 512, 64)

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function addPitchLines(scene: THREE.Scene) {
  const mat = new THREE.MeshBasicMaterial({ color: 0xf4f6fc })
  const addRectLine = (x: number, z: number, w: number, d: number) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat)
    mesh.rotation.x = -Math.PI / 2
    mesh.position.set(x, 0.005, z)
    scene.add(mesh)
  }

  const lw = 0.11
  // Goal line & touchlines
  addRectLine(0, GOAL_Z, 52, lw)
  // 6-yard box
  addRectLine(0, GOAL_Z + 5.5, 18.32, lw)
  addRectLine(-9.16, GOAL_Z + 2.75, lw, 5.5)
  addRectLine(9.16, GOAL_Z + 2.75, lw, 5.5)
  // 18-yard penalty area
  addRectLine(0, GOAL_Z + 16.5, 40.32, lw)
  addRectLine(-20.16, GOAL_Z + 8.25, lw, 16.5)
  addRectLine(20.16, GOAL_Z + 8.25, lw, 16.5)

  // Penalty spot
  const spot = new THREE.Mesh(new THREE.CircleGeometry(0.085, 24), mat)
  spot.rotation.x = -Math.PI / 2
  spot.position.set(0, 0.005, 0)
  scene.add(spot)

  // Penalty arc
  const arc = new THREE.Mesh(new THREE.RingGeometry(9.05, 9.16, 48, 1, Math.PI * 0.21, Math.PI * 0.58), mat)
  arc.rotation.x = -Math.PI / 2
  arc.position.set(0, 0.005, 0)
  scene.add(arc)
}

export default function PenaltyShootoutGame({ onClose }: PenaltyShootoutGameProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const audioRef = useRef<PenaltyAudioEngine | null>(null)
  const closeBtnRef = useRef<HTMLButtonElement>(null)

  const [score, setScore] = useState(0)
  const [remainingShots, setRemainingShots] = useState(SHOTS_PER_ROUND)
  const [personalBest, setPersonalBest] = useState(0)
  const [shotHistory, setShotHistory] = useState<ShotOutcome[]>([])
  const [roundNum, setRoundNum] = useState(1)
  const [powerPct, setPowerPct] = useState(0)
  const [paused, setPaused] = useState(false)
  const [soundOn, setSoundOn] = useState(false)
  const [feedback, setFeedback] = useState<{ label: string; kind: ShotOutcome } | null>(null)
  const [roundOver, setRoundOver] = useState(false)
  const [assetsReady, setAssetsReady] = useState(false)
  const [webglError, setWebglError] = useState<string | null>(null)

  const gameRef = useRef({
    phase: 'aiming' as GamePhase,
    aimX: 0,
    aimY: 1.15,
    power: 0,
    chargeDir: 1,
    outcomeTimer: 0,
    roundScore: 0,
    shotsTaken: 0,
    best: 0,
    paused: false,
    netRippleAge: -1,
    netImpactX: 0,
    netImpactY: 1.2,
    ball: {
      x: 0,
      y: BALL_R,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      spinX: 0,
      spinY: 0,
      checkedGoalLine: false
    } as BallPhysics,
    keeper: {
      x: 0,
      y: 0,
      targetX: 0,
      targetY: 0,
      committed: false,
      reactTimer: 0,
      diveSpeed: 6.2,
      anim: 'ready'
    } as KeeperPhysics,
    dragActive: false,
    dragStartX: 0,
    dragStartY: 0,
    dragCurrX: 0,
    dragCurrY: 0,
    keys: new Set<string>(),
    setKeeperAnim: null as ((name: KeeperAnimName, fade?: number) => void) | null
  })

  useEffect(() => {
    const saved = readPersonalBest()
    setPersonalBest(saved)
    gameRef.current.best = saved

    const audio = new PenaltyAudioEngine()
    audioRef.current = audio

    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeBtnRef.current?.focus()

    return () => {
      document.body.style.overflow = prevOverflow
      audio.dispose()
    }
  }, [])

  const resetForNextShot = useCallback(() => {
    const g = gameRef.current
    g.phase = 'aiming'
    g.power = 0
    g.chargeDir = 1
    g.netRippleAge = -1
    g.ball = {
      x: 0,
      y: BALL_R,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      spinX: 0,
      spinY: 0,
      checkedGoalLine: false
    }
    g.keeper = {
      x: 0,
      y: 0,
      targetX: 0,
      targetY: 0,
      committed: false,
      reactTimer: 0,
      diveSpeed: 6.2,
      anim: 'ready'
    }
    g.setKeeperAnim?.('ready', 0.2)
    setPowerPct(0)
    setFeedback(null)
  }, [])

  const startNewRound = useCallback(
    (advanceRound = false) => {
      const g = gameRef.current
      g.roundScore = 0
      g.shotsTaken = 0
      g.paused = false
      setPaused(false)
      setRoundOver(false)
      setScore(0)
      setRemainingShots(SHOTS_PER_ROUND)
      setShotHistory([])
      if (advanceRound) setRoundNum((n) => n + 1)
      resetForNextShot()
      audioRef.current?.playWhistle()
    },
    [resetForNextShot]
  )

  const recordOutcome = useCallback((outcome: ShotOutcome) => {
    const g = gameRef.current
    if (g.phase === 'outcome' || g.phase === 'round_over') return
    g.phase = 'outcome'
    g.outcomeTimer = 1.65
    g.shotsTaken += 1

    let nextScore = g.roundScore
    if (outcome === 'goal') {
      nextScore += 1
      g.roundScore = nextScore
      setScore(nextScore)
      if (nextScore > g.best) {
        g.best = nextScore
        setPersonalBest(nextScore)
        writePersonalBest(nextScore)
      }
      audioRef.current?.playNetSwish()
      audioRef.current?.playCrowdCheer()
      g.setKeeperAnim?.('recovery', 0.25)
    } else if (outcome === 'saved') {
      audioRef.current?.playSave()
      g.setKeeperAnim?.('save', 0.14)
    } else if (outcome === 'post') {
      audioRef.current?.playPostClang()
      g.setKeeperAnim?.('recovery', 0.22)
    } else {
      g.setKeeperAnim?.('idle', 0.25)
    }

    const label =
      outcome === 'goal'
        ? 'GOAL!'
        : outcome === 'saved'
          ? 'SAVED!'
          : outcome === 'post'
            ? 'OFF THE POST!'
            : 'WIDE!'

    setFeedback({ label, kind: outcome })
    setRemainingShots(Math.max(0, SHOTS_PER_ROUND - g.shotsTaken))
    setShotHistory((prev) => [...prev, outcome])
  }, [])

  const fireShot = useCallback((targetX: number, targetY: number, powerNorm: number) => {
    const g = gameRef.current
    if (g.phase !== 'aiming' && g.phase !== 'charging') return

    const clampedPower = Math.max(0.28, Math.min(1, powerNorm))
    const speed = 19 + clampedPower * 12.5 // 19 - 31.5 m/s
    const dz = GOAL_Z // -11.0
    const flightTime = Math.abs(dz) / speed

    const tx = Math.max(-GOAL_HALF_W - 1.4, Math.min(GOAL_HALF_W + 1.4, targetX))
    const ty = Math.max(0.2, Math.min(GOAL_H + 1.15, targetY))

    const vx = tx / flightTime
    const vy = (ty - BALL_R + 0.5 * 9.81 * flightTime * flightTime) / flightTime
    const vz = -speed

    g.ball = {
      x: 0,
      y: BALL_R,
      z: 0,
      vx,
      vy,
      vz,
      spinX: -12 - clampedPower * 8,
      spinY: (tx / GOAL_HALF_W) * 6.5,
      checkedGoalLine: false
    }

    // Keeper AI prediction with natural human reaction delay
    const correctRead = Math.random() < 0.62
    const guessDir = correctRead ? Math.sign(tx || (Math.random() < 0.5 ? -1 : 1)) : Math.random() < 0.5 ? -1 : 1
    const diveMag = Math.min(GOAL_HALF_W - 0.55, Math.abs(tx) * (correctRead ? 0.9 : 0.72) + Math.random() * 0.65)
    const kTargetX = Math.abs(tx) < 0.55 && correctRead ? tx * 0.4 : guessDir * diveMag
    const kTargetY = ty > 1.55 ? 0.65 : 0.05

    g.keeper.targetX = kTargetX
    g.keeper.targetY = kTargetY
    g.keeper.committed = false
    g.keeper.reactTimer = 0.09 + Math.random() * 0.09
    g.keeper.diveSpeed = 5.4 + clampedPower * 1.4

    g.phase = 'in_flight'
    audioRef.current?.playKick()
  }, [])

  // Main Three.js WebGL Lifecycle
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    let renderer: THREE.WebGLRenderer
    try {
      const isMobile = window.innerWidth < 768 || (navigator.hardwareConcurrency ?? 8) <= 4
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: !isMobile,
        powerPreference: 'high-performance'
      })
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2))
      renderer.toneMapping = THREE.ACESFilmicToneMapping
      renderer.toneMappingExposure = 1.1
      renderer.shadowMap.enabled = true
      renderer.shadowMap.type = THREE.PCFSoftShadowMap
    } catch {
      setWebglError('WebGL 3D graphics are unavailable on this browser or device.')
      return
    }

    const isMobile = window.innerWidth < 768
    const scene = new THREE.Scene()
    scene.background = new THREE.Color(0x100826)
    scene.fog = new THREE.FogExp2(0x12092b, 0.0085)

    const camera = new THREE.PerspectiveCamera(
      isMobile ? 54 : 46,
      canvas.clientWidth / Math.max(1, canvas.clientHeight),
      0.1,
      140
    )
    const baseCamPos = new THREE.Vector3(0, 1.52, 3.8)
    const baseCamLook = new THREE.Vector3(0, 1.12, GOAL_Z)
    camera.position.copy(baseCamPos)
    camera.lookAt(baseCamLook)

    const pmrem = new THREE.PMREMGenerator(renderer)
    pmrem.compileEquirectangularShader()

    const disposables: { dispose: () => void }[] = [pmrem]
    const textures: THREE.Texture[] = []

    // Lighting: Stadium Floodlights + Sunset Rim + Ambient Bounce
    const hemiLight = new THREE.HemisphereLight(0xb8c8ff, 0x1d4022, 0.75)
    scene.add(hemiLight)

    const keyLight = new THREE.DirectionalLight(0xfff4de, 2.35)
    keyLight.position.set(12, 22, 10)
    keyLight.castShadow = true
    const shadowSize = isMobile ? 1024 : 2048
    keyLight.shadow.mapSize.set(shadowSize, shadowSize)
    keyLight.shadow.camera.near = 2
    keyLight.shadow.camera.far = 55
    keyLight.shadow.camera.left = -14
    keyLight.shadow.camera.right = 14
    keyLight.shadow.camera.top = 14
    keyLight.shadow.camera.bottom = -14
    keyLight.shadow.bias = -0.0005
    scene.add(keyLight)

    const rimLight = new THREE.DirectionalLight(0xff9c4a, 1.15)
    rimLight.position.set(-14, 12, -22)
    scene.add(rimLight)

    // Textures & Environment
    const texLoader = new THREE.TextureLoader()
    const loadTex = (url: string, repeatX = 1, repeatY = 1, srgb = false) => {
      const t = texLoader.load(url)
      if (srgb) t.colorSpace = THREE.SRGBColorSpace
      t.wrapS = THREE.RepeatWrapping
      t.wrapT = THREE.RepeatWrapping
      t.repeat.set(repeatX, repeatY)
      t.anisotropy = isMobile ? 4 : 8
      textures.push(t)
      return t
    }

    const grassColor = loadTex('/game-assets/textures/grass-color.webp', 18, 15, true)
    const grassNormal = loadTex('/game-assets/textures/grass-normal.webp', 18, 15)
    const grassRough = loadTex('/game-assets/textures/grass-roughness.webp', 18, 15)

    const pitchMat = new THREE.MeshStandardMaterial({
      map: grassColor,
      normalMap: grassNormal,
      roughnessMap: grassRough,
      roughness: 0.88,
      metalness: 0.02
    })
    const pitchGeo = new THREE.PlaneGeometry(76, 62)
    const pitchMesh = new THREE.Mesh(pitchGeo, pitchMat)
    pitchMesh.rotation.x = -Math.PI / 2
    pitchMesh.receiveShadow = true
    scene.add(pitchMesh)
    disposables.push(pitchGeo, pitchMat)

    addPitchLines(scene)

    // Stadium Backdrop Cyclorama (existing stadium illustration)
    const stadiumBgTex = texLoader.load('/cinematic/scene-2/stadium-desktop.webp')
    stadiumBgTex.colorSpace = THREE.SRGBColorSpace
    textures.push(stadiumBgTex)
    const skyGeo = new THREE.CylinderGeometry(54, 54, 34, 40, 1, true, Math.PI * 0.52, Math.PI * 0.96)
    const skyMat = new THREE.MeshBasicMaterial({ map: stadiumBgTex, side: THREE.BackSide, fog: false })
    const skyMesh = new THREE.Mesh(skyGeo, skyMat)
    skyMesh.position.set(0, 6.5, -4)
    scene.add(skyMesh)
    disposables.push(skyGeo, skyMat)

    // 3D Advertising Perimeter Boards & Stepped Stands
    const adTex = createAdBoardTexture()
    textures.push(adTex)
    const adGeo = new THREE.BoxGeometry(36, 0.95, 0.25)
    const adMat = new THREE.MeshStandardMaterial({ map: adTex, roughness: 0.45 })
    const adBoard = new THREE.Mesh(adGeo, adMat)
    adBoard.position.set(0, 0.47, GOAL_Z - 4.4)
    adBoard.receiveShadow = true
    scene.add(adBoard)
    disposables.push(adGeo, adMat)

    const standGeo = new THREE.BoxGeometry(52, 0.7, 3.2)
    const standMat = new THREE.MeshStandardMaterial({ color: 0x160d3a, roughness: 0.9 })
    const tier = new THREE.Mesh(standGeo, standMat)
    tier.position.set(0, 0.35, GOAL_Z - 6.2)
    scene.add(tier)
    disposables.push(standGeo, standMat)

    // 3D Goalpost & Animated Net
    const postMat = new THREE.MeshStandardMaterial({ color: 0xf6f7fc, roughness: 0.24, metalness: 0.35 })
    const postGeo = new THREE.CylinderGeometry(POST_R, POST_R, GOAL_H, 16)
    const barGeo = new THREE.CylinderGeometry(POST_R, POST_R, GOAL_HALF_W * 2 + POST_R * 2, 16)
    const sideBaseGeo = new THREE.CylinderGeometry(POST_R * 0.72, POST_R * 0.72, GOAL_DEPTH, 12)
    const backBarGeo = new THREE.CylinderGeometry(POST_R * 0.72, POST_R * 0.72, GOAL_HALF_W * 2, 12)

    const leftPost = new THREE.Mesh(postGeo, postMat)
    leftPost.position.set(-GOAL_HALF_W, GOAL_H / 2, GOAL_Z)
    leftPost.castShadow = true
    const rightPost = new THREE.Mesh(postGeo, postMat)
    rightPost.position.set(GOAL_HALF_W, GOAL_H / 2, GOAL_Z)
    rightPost.castShadow = true
    const crossbar = new THREE.Mesh(barGeo, postMat)
    crossbar.rotation.z = Math.PI / 2
    crossbar.position.set(0, GOAL_H, GOAL_Z)
    crossbar.castShadow = true

    const leftBase = new THREE.Mesh(sideBaseGeo, postMat)
    leftBase.rotation.x = Math.PI / 2
    leftBase.position.set(-GOAL_HALF_W, POST_R * 0.7, GOAL_Z - GOAL_DEPTH / 2)
    const rightBase = new THREE.Mesh(sideBaseGeo, postMat)
    rightBase.rotation.x = Math.PI / 2
    rightBase.position.set(GOAL_HALF_W, POST_R * 0.7, GOAL_Z - GOAL_DEPTH / 2)
    const backBar = new THREE.Mesh(backBarGeo, postMat)
    backBar.rotation.z = Math.PI / 2
    backBar.position.set(0, POST_R * 0.7, GOAL_Z - GOAL_DEPTH)

    scene.add(leftPost, rightPost, crossbar, leftBase, rightBase, backBar)
    disposables.push(postMat, postGeo, barGeo, sideBaseGeo, backBarGeo)

    const netTex = createNetTexture()
    textures.push(netTex)
    const netMat = new THREE.MeshStandardMaterial({
      map: netTex,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      roughness: 0.75,
      depthWrite: false
    })

    const backNetGeo = new THREE.PlaneGeometry(GOAL_HALF_W * 2, GOAL_H, 24, 10)
    const backNetBasePos = new Float32Array(backNetGeo.attributes.position.array)
    const backNet = new THREE.Mesh(backNetGeo, netMat)
    backNet.position.set(0, GOAL_H / 2, GOAL_Z - GOAL_DEPTH)

    const sideNetGeo = new THREE.PlaneGeometry(GOAL_DEPTH, GOAL_H, 8, 8)
    const leftNet = new THREE.Mesh(sideNetGeo, netMat)
    leftNet.rotation.y = Math.PI / 2
    leftNet.position.set(-GOAL_HALF_W, GOAL_H / 2, GOAL_Z - GOAL_DEPTH / 2)
    const rightNet = new THREE.Mesh(sideNetGeo, netMat)
    rightNet.rotation.y = -Math.PI / 2
    rightNet.position.set(GOAL_HALF_W, GOAL_H / 2, GOAL_Z - GOAL_DEPTH / 2)

    const topNetGeo = new THREE.PlaneGeometry(GOAL_HALF_W * 2, GOAL_DEPTH, 16, 6)
    const topNet = new THREE.Mesh(topNetGeo, netMat)
    topNet.rotation.x = Math.PI / 2
    topNet.position.set(0, GOAL_H, GOAL_Z - GOAL_DEPTH / 2)

    scene.add(backNet, leftNet, rightNet, topNet)
    disposables.push(netMat, backNetGeo, sideNetGeo, topNetGeo)

    // Aiming Target Ring on Goal Plane
    const aimRingGeo = new THREE.RingGeometry(0.18, 0.25, 32)
    const aimRingMat = new THREE.MeshBasicMaterial({
      color: 0xffe169,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85
    })
    const aimRing = new THREE.Mesh(aimRingGeo, aimRingMat)
    aimRing.position.set(0, 1.15, GOAL_Z + 0.04)
    scene.add(aimRing)
    disposables.push(aimRingGeo, aimRingMat)

    // Soft Contact Shadow under Ball
    const contactGeo = new THREE.CircleGeometry(BALL_R * 1.15, 24)
    const contactMat = new THREE.MeshBasicMaterial({
      color: 0x05020a,
      transparent: true,
      opacity: 0.48
    })
    const contactShadow = new THREE.Mesh(contactGeo, contactMat)
    contactShadow.rotation.x = -Math.PI / 2
    contactShadow.position.set(0, 0.008, 0)
    scene.add(contactShadow)
    disposables.push(contactGeo, contactMat)

    // Load HDRI + Football + Rigged Goalkeeper
    let disposed = false
    let envRT: THREE.WebGLRenderTarget | null = null
    let ballGroup: THREE.Group | null = null
    let keeperGroup: THREE.Group | null = null
    let keeperRig: KeeperRigController | null = null

    const setKeeperAnim = (name: KeeperAnimName, _fade?: number) => {
      keeperRig?.setState(name)
    }
    gameRef.current.setKeeperAnim = setKeeperAnim

    const rgbe = new RGBELoader()
    rgbe.load('/game-assets/textures/stadium_sky_1k.hdr', (hdrTex) => {
      if (disposed) {
        hdrTex.dispose()
        return
      }
      envRT = pmrem.fromEquirectangular(hdrTex)
      scene.environment = envRT.texture
      hdrTex.dispose()
    })

    const ktx2Loader = new KTX2Loader()
    ktx2Loader.setTranscoderPath('/game-assets/basis/')
    ktx2Loader.detectSupport(renderer)
    disposables.push(ktx2Loader)

    const gltfLoader = new GLTFLoader()
    gltfLoader.setMeshoptDecoder(MeshoptDecoder)
    gltfLoader.setKTX2Loader(ktx2Loader)
    const loadAssets = async () => {
      try {
        const [ballGltf, keeperGltf] = await Promise.all([
          gltfLoader.loadAsync('/game-assets/football.glb'),
          gltfLoader.loadAsync('/game-assets/goalkeeper.glb')
        ])
        if (disposed) return

        // Normalize football.glb to BALL_R
        const bWrap = new THREE.Group()
        const bScene = ballGltf.scene
        const bBox = new THREE.Box3().setFromObject(bScene)
        const bSize = new THREE.Vector3()
        const bCenter = new THREE.Vector3()
        bBox.getSize(bSize)
        bBox.getCenter(bCenter)
        const maxDim = Math.max(bSize.x, bSize.y, bSize.z, 0.001)
        const bScale = (BALL_R * 2) / maxDim
        bScene.scale.setScalar(bScale)
        bScene.position.set(-bCenter.x * bScale, -bCenter.y * bScale, -bCenter.z * bScale)
        bScene.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) {
            o.castShadow = true
            o.receiveShadow = true
          }
        })
        bWrap.add(bScene)
        bWrap.position.set(0, BALL_R, 0)
        scene.add(bWrap)
        ballGroup = bWrap

        // Normalize goalkeeper.glb to 1.88m tall standing on goal line facing +Z
        const kWrap = new THREE.Group()
        const kScene = keeperGltf.scene
        const kBox = new THREE.Box3().setFromObject(kScene)
        const kSize = new THREE.Vector3()
        const kCenter = new THREE.Vector3()
        kBox.getSize(kSize)
        kBox.getCenter(kCenter)
        const kScale = 1.88 / Math.max(kSize.y, 0.001)
        kScene.scale.setScalar(kScale)
        kScene.position.set(-kCenter.x * kScale, -kBox.min.y * kScale, -kCenter.z * kScale)
        kScene.traverse((o) => {
          const mesh = o as THREE.Mesh
          if (mesh.isMesh) {
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
            if (mats.some((m) => m?.name === 'prop' || m?.name === 'propDark')) {
              mesh.visible = false
            }
            mesh.castShadow = true
            mesh.receiveShadow = true
          }
        })
        kWrap.add(kScene)
        kWrap.position.set(0, 0, GOAL_Z + 0.35)
        scene.add(kWrap)
        keeperGroup = kWrap

        // Attach direct skeletal bone controller (snaps immediately to ready crouch)
        keeperRig = new KeeperRigController(kScene)

        setAssetsReady(true)
        audioRef.current?.playWhistle()
      } catch {
        if (!disposed) {
          setWebglError('Unable to load 3D stadium models. Please retry.')
        }
      }
    }
    void loadAssets()

    const handleResize = () => {
      const parent = canvas.parentElement
      if (!parent) return
      const w = parent.clientWidth
      const h = Math.max(1, parent.clientHeight)
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
    }
    handleResize()
    window.addEventListener('resize', handleResize)

    let rafId = 0
    let lastTime = performance.now()

    const tick = (now: number) => {
      const dt = Math.min(0.04, (now - lastTime) / 1000)
      lastTime = now
      const g = gameRef.current

      if (!g.paused) {
        keeperRig?.update(dt)

        // Keyboard aiming & charging
        if (g.phase === 'aiming' || g.phase === 'charging') {
          if (g.keys.has('ArrowLeft')) g.aimX = Math.max(-GOAL_HALF_W - 0.8, g.aimX - dt * 4.5)
          if (g.keys.has('ArrowRight')) g.aimX = Math.min(GOAL_HALF_W + 0.8, g.aimX + dt * 4.5)
          if (g.keys.has('ArrowUp')) g.aimY = Math.min(GOAL_H + 0.6, g.aimY + dt * 2.6)
          if (g.keys.has('ArrowDown')) g.aimY = Math.max(0.25, g.aimY - dt * 2.6)

          if (g.phase === 'charging') {
            g.power += g.chargeDir * dt * 1.25
            if (g.power >= 1) {
              g.power = 1
              g.chargeDir = -1
            } else if (g.power <= 0.15) {
              g.power = 0.15
              g.chargeDir = 1
            }
            setPowerPct(Math.round(g.power * 100))
          }

          // Subtle keeper lateral sway while waiting
          g.keeper.x = Math.sin(now * 0.0022) * 0.25
        }

        // Aiming reticle visibility
        aimRing.visible = g.phase === 'aiming' || g.phase === 'charging'
        aimRing.position.set(g.aimX, g.aimY, GOAL_Z + 0.04)

        // In-flight ball physics & 3D collision detection
        if (g.phase === 'in_flight') {
          const b = g.ball
          b.vy -= 9.81 * dt
          // Magnus spin curve & air drag
          b.vx += b.spinY * 0.26 * dt
          b.vx *= 1 - 0.12 * dt
          b.vz *= 1 - 0.08 * dt

          b.x += b.vx * dt
          b.y += b.vy * dt
          b.z += b.vz * dt

          if (ballGroup) {
            ballGroup.rotation.x += b.spinX * dt
            ballGroup.rotation.y += b.spinY * dt
          }

          // Turf bounce
          if (b.y < BALL_R) {
            b.y = BALL_R
            b.vy = Math.abs(b.vy) * 0.56
            b.vx *= 0.86
            b.vz *= 0.86
          }

          // Keeper reaction & dive animation
          const k = g.keeper
          if (!k.committed) {
            k.reactTimer -= dt
            if (k.reactTimer <= 0) {
              k.committed = true
              if (k.targetX < -0.55) {
                setKeeperAnim('dive_left', 0.12)
              } else if (k.targetX > 0.55) {
                setKeeperAnim('dive_right', 0.12)
              } else if (k.targetY > 0.3) {
                setKeeperAnim('jump', 0.12)
              } else {
                setKeeperAnim('catch', 0.12)
              }
            }
          } else {
            const dx = k.targetX - k.x
            const dy = k.targetY - k.y
            k.x += dx * Math.min(1, k.diveSpeed * dt)
            k.y += dy * Math.min(1, k.diveSpeed * dt)
          }

          // Goalpost & crossbar 3D collision
          if (Math.abs(b.z - GOAL_Z) <= POST_R + BALL_R) {
            const hitLeft = Math.hypot(b.x + GOAL_HALF_W, b.z - GOAL_Z) < POST_R + BALL_R && b.y <= GOAL_H + BALL_R
            const hitRight = Math.hypot(b.x - GOAL_HALF_W, b.z - GOAL_Z) < POST_R + BALL_R && b.y <= GOAL_H + BALL_R
            const hitBar = Math.hypot(b.y - GOAL_H, b.z - GOAL_Z) < POST_R + BALL_R && Math.abs(b.x) <= GOAL_HALF_W + BALL_R
            if (hitLeft || hitRight || hitBar) {
              b.vz = Math.abs(b.vz) * 0.48
              b.vx *= -0.5
              b.vy = Math.abs(b.vy) * 0.4 + 1.5
              recordOutcome('post')
            }
          }

          // Keeper save collision near goal plane
          if (g.phase === 'in_flight' && b.z <= GOAL_Z + 0.65 && b.z >= GOAL_Z - 0.25) {
            const keeperReachX = k.x
            const keeperReachY = k.y + 0.95
            const dist = Math.hypot((b.x - keeperReachX) * 0.85, (b.y - keeperReachY) * 0.95)
            if (dist < 0.72) {
              b.vz = Math.abs(b.vz) * 0.42
              b.vx = (b.x - keeperReachX) * 5.2
              b.vy = 2.4
              recordOutcome('saved')
            }
          }

          // Goal line or wide miss
          if (g.phase === 'in_flight' && b.z <= GOAL_Z && !b.checkedGoalLine) {
            b.checkedGoalLine = true
            if (Math.abs(b.x) < GOAL_HALF_W - BALL_R * 0.4 && b.y < GOAL_H - BALL_R * 0.3) {
              g.netRippleAge = 0
              g.netImpactX = b.x
              g.netImpactY = b.y
              recordOutcome('goal')
            } else {
              recordOutcome('missed')
            }
          }
        } else if (g.phase === 'outcome') {
          const b = g.ball
          b.vy -= 9.81 * dt
          b.x += b.vx * dt
          b.y += b.vy * dt
          b.z += b.vz * dt
          if (b.y < BALL_R) {
            b.y = BALL_R
            b.vy = Math.abs(b.vy) * 0.45
            b.vx *= 0.82
            b.vz *= 0.82
          }
          // Keep ball inside goal net if it crossed goal line
          if (b.checkedGoalLine && Math.abs(b.x) < GOAL_HALF_W) {
            if (b.z < GOAL_Z - GOAL_DEPTH + BALL_R) {
              b.z = GOAL_Z - GOAL_DEPTH + BALL_R
              b.vz = Math.abs(b.vz) * 0.2
            }
            if (b.x < -GOAL_HALF_W + BALL_R) {
              b.x = -GOAL_HALF_W + BALL_R
              b.vx = Math.abs(b.vx) * 0.25
            } else if (b.x > GOAL_HALF_W - BALL_R) {
              b.x = GOAL_HALF_W - BALL_R
              b.vx = -Math.abs(b.vx) * 0.25
            }
          }

          g.outcomeTimer -= dt
          if (g.outcomeTimer <= 0) {
            if (g.shotsTaken >= SHOTS_PER_ROUND) {
              g.phase = 'round_over'
              setRoundOver(true)
            } else {
              resetForNextShot()
            }
          }
        }

        // Animated 3D net ripple on goal
        if (g.netRippleAge >= 0) {
          g.netRippleAge += dt
          const posAttr = backNetGeo.attributes.position as THREE.BufferAttribute
          const amp = Math.max(0, 1 - g.netRippleAge * 0.85) * 0.48
          for (let i = 0; i < posAttr.count; i++) {
            const bx = backNetBasePos[i * 3]
            const by = backNetBasePos[i * 3 + 1] + GOAL_H / 2
            const d = Math.hypot(bx - g.netImpactX, by - g.netImpactY)
            const wave = Math.exp(-d * 0.7) * Math.sin(g.netRippleAge * 14 - d * 2.5) * amp
            posAttr.setZ(i, backNetBasePos[i * 3 + 2] - Math.abs(wave) - Math.exp(-d * 0.8) * amp * 0.5)
          }
          posAttr.needsUpdate = true
          if (g.netRippleAge > 1.3) g.netRippleAge = -1
        }

        // Sync 3D transforms & camera follow
        if (ballGroup) {
          ballGroup.position.set(g.ball.x, g.ball.y, g.ball.z)
        }
        contactShadow.position.set(g.ball.x, 0.008, g.ball.z)
        const shadowScale = Math.max(0.45, 1 - (g.ball.y - BALL_R) * 0.22)
        contactShadow.scale.setScalar(shadowScale)
        contactMat.opacity = 0.48 * shadowScale

        if (keeperGroup) {
          keeperGroup.position.set(g.keeper.x, g.keeper.y, GOAL_Z + 0.35)
        }

        // Smooth camera tracking
        const desiredCamX = g.phase === 'in_flight' || g.phase === 'outcome' ? g.ball.x * 0.22 : 0
        const desiredCamZ = g.phase === 'in_flight' || g.phase === 'outcome' ? Math.max(1.2, 3.8 + g.ball.z * 0.16) : 3.8
        camera.position.x += (desiredCamX - camera.position.x) * Math.min(1, dt * 4.5)
        camera.position.z += (desiredCamZ - camera.position.z) * Math.min(1, dt * 4.5)
        camera.lookAt(g.ball.x * 0.35, 1.12, GOAL_Z)
      }

      renderer.render(scene, camera)
      rafId = requestAnimationFrame(tick)
    }

    rafId = requestAnimationFrame(tick)

    return () => {
      disposed = true
      cancelAnimationFrame(rafId)
      window.removeEventListener('resize', handleResize)
      if (ballGroup) {
        ballGroup.traverse((o) => {
          const m = o as THREE.Mesh
          if (m.geometry) m.geometry.dispose()
          if (m.material) {
            const mats = Array.isArray(m.material) ? m.material : [m.material]
            mats.forEach((mat) => mat.dispose())
          }
        })
      }
      if (keeperGroup) {
        keeperGroup.traverse((o) => {
          const m = o as THREE.Mesh
          if (m.geometry) m.geometry.dispose()
          if (m.material) {
            const mats = Array.isArray(m.material) ? m.material : [m.material]
            mats.forEach((mat) => mat.dispose())
          }
        })
      }
      envRT?.dispose()
      textures.forEach((t) => t.dispose())
      disposables.forEach((d) => d.dispose())
      renderer.dispose()
    }
  }, [recordOutcome, resetForNextShot])

  // Keyboard Controls (Arrow keys + Space + Escape)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
        return
      }
      const g = gameRef.current
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '].includes(e.key)) {
        e.preventDefault()
      }
      g.keys.add(e.key)
      if (e.key === ' ' && g.phase === 'aiming' && !g.paused && !roundOver) {
        g.phase = 'charging'
        g.power = 0.25
        g.chargeDir = 1
      }
    }

    const onKeyUp = (e: KeyboardEvent) => {
      const g = gameRef.current
      g.keys.delete(e.key)
      if (e.key === ' ' && g.phase === 'charging' && !g.paused) {
        fireShot(g.aimX, g.aimY, g.power)
      }
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
    }
  }, [fireShot, onClose, roundOver])

  // Pointer / Touch Swipe Shooting
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const g = gameRef.current
    if ((g.phase !== 'aiming' && g.phase !== 'charging') || g.paused || !assetsReady) return
    e.currentTarget.setPointerCapture(e.pointerId)
    g.dragActive = true
    g.dragStartX = e.clientX
    g.dragStartY = e.clientY
    g.dragCurrX = e.clientX
    g.dragCurrY = e.clientY
    setPowerPct(20)
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const g = gameRef.current
    const rect = e.currentTarget.getBoundingClientRect()
    const nx = (e.clientX - rect.left) / Math.max(1, rect.width)
    const ny = (e.clientY - rect.top) / Math.max(1, rect.height)
    g.aimX = (nx - 0.5) * (GOAL_HALF_W * 2.2)
    g.aimY = Math.max(0.25, Math.min(GOAL_H + 0.6, (1 - ny) * (GOAL_H * 1.45)))

    if (!g.dragActive) return
    g.dragCurrX = e.clientX
    g.dragCurrY = e.clientY
    const swipeDist = Math.hypot(g.dragCurrX - g.dragStartX, g.dragStartY - g.dragCurrY)
    setPowerPct(Math.round(Math.min(1, Math.max(0.2, swipeDist / 160)) * 100))
  }

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const g = gameRef.current
    if (!g.dragActive) return
    g.dragActive = false
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {
      // Ignore if already released
    }

    const dx = g.dragCurrX - g.dragStartX
    const dy = g.dragStartY - g.dragCurrY
    const swipeDist = Math.hypot(dx, dy)
    if (swipeDist > 26 && dy > 14) {
      const powerNorm = Math.min(1, Math.max(0.32, swipeDist / 170))
      const targetX = g.aimX + (dx / Math.max(1, window.innerWidth)) * 6.5
      const targetY = Math.max(0.28, Math.min(GOAL_H + 0.45, 0.4 + (dy / 200) * 2.1))
      fireShot(targetX, targetY, powerNorm)
    } else {
      // Quick tap-to-shoot at aimed spot
      fireShot(g.aimX, g.aimY, 0.72)
    }
  }

  const togglePause = () => {
    const next = !paused
    gameRef.current.paused = next
    setPaused(next)
  }

  const toggleSound = () => {
    const next = !soundOn
    setSoundOn(next)
    audioRef.current?.setEnabled(next)
  }

  return (
    <div className="penalty-modal-backdrop" role="dialog" aria-modal="true" aria-label="3D Penalty Shootout Mini Game">
      <div className="penalty-game-shell">
        <canvas
          ref={canvasRef}
          className="penalty-canvas"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
        />

        {!assetsReady && !webglError && (
          <div className="penalty-overlay" role="status" aria-live="polite">
            <div className="penalty-overlay-card">
              <span className="penalty-round-badge">3D WebGL Arena</span>
              <h2>Loading 3D Stadium…</h2>
              <p>Preparing pitch textures, match ball, and goalkeeper.</p>
            </div>
          </div>
        )}

        {webglError && (
          <div className="penalty-overlay" role="alert">
            <div className="penalty-overlay-card">
              <h2>3D Mode Unavailable</h2>
              <p>{webglError}</p>
              <div className="penalty-overlay-actions">
                <button type="button" className="penalty-primary-btn" onClick={onClose}>
                  Return to Homepage
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="penalty-hud-top">
          <div className="penalty-scorebug">
            <div className="penalty-stat">
              <span className="penalty-stat-label">Score</span>
              <strong className="penalty-stat-value">{score}</strong>
            </div>
            <div className="penalty-stat">
              <span className="penalty-stat-label">Left</span>
              <strong className="penalty-stat-value">{remainingShots}</strong>
            </div>
            <div className="penalty-stat">
              <span className="penalty-stat-label">Best</span>
              <strong className="penalty-stat-value penalty-stat-best">{personalBest}</strong>
            </div>
          </div>

          <div className="penalty-shots-track" aria-label={`Round ${roundNum} shot tracker`}>
            {Array.from({ length: SHOTS_PER_ROUND }).map((_, idx) => {
              const res = shotHistory[idx]
              return (
                <span
                  key={idx}
                  className={`penalty-shot-dot ${res ? `is-${res}` : idx === shotHistory.length ? 'is-current' : ''}`}
                  title={res ? `Shot ${idx + 1}: ${res}` : `Shot ${idx + 1}`}
                />
              )
            })}
          </div>

          <div className="penalty-controls">
            <button type="button" className="penalty-ctrl-btn" onClick={() => startNewRound(false)}>
              Replay
            </button>
            <button type="button" className="penalty-ctrl-btn" onClick={togglePause} aria-pressed={paused}>
              {paused ? 'Resume' : 'Pause'}
            </button>
            <button type="button" className="penalty-ctrl-btn" onClick={toggleSound} aria-pressed={soundOn}>
              {soundOn ? 'Sound On' : 'Muted'}
            </button>
            <button
              ref={closeBtnRef}
              type="button"
              className="penalty-ctrl-btn penalty-ctrl-exit"
              onClick={onClose}
            >
              Exit
            </button>
          </div>
        </div>

        <div className="penalty-hud-bottom">
          <div className="penalty-power-wrap" aria-label={`Shot power ${powerPct}%`}>
            <span className="penalty-power-label">Power</span>
            <div className="penalty-power-bar">
              <div className="penalty-power-fill" style={{ width: `${powerPct}%` }} />
            </div>
            <span className="penalty-power-val">{powerPct}%</span>
          </div>
          <p className="penalty-hint">
            Tap or swipe toward the goal to shoot · Arrow keys + Space
          </p>
        </div>

        {feedback && !roundOver && !paused && (
          <div className={`penalty-feedback is-${feedback.kind}`} role="status" aria-live="polite">
            {feedback.label}
          </div>
        )}

        {paused && !roundOver && (
          <div className="penalty-overlay">
            <div className="penalty-overlay-card">
              <h2>Game Paused</h2>
              <p>Catch your breath before the next spot kick.</p>
              <div className="penalty-overlay-actions">
                <button type="button" className="penalty-primary-btn" onClick={togglePause}>
                  Resume
                </button>
                <button type="button" className="penalty-secondary-btn" onClick={onClose}>
                  Exit Game
                </button>
              </div>
            </div>
          </div>
        )}

        {roundOver && (
          <div className="penalty-overlay">
            <div className="penalty-overlay-card">
              <span className="penalty-round-badge">Round {roundNum} Complete</span>
              <h2>
                {score >= 4 ? 'Clinical Finish!' : score >= 2 ? 'Solid Shootout!' : 'Keep Practicing!'}
              </h2>
              <p className="penalty-summary-score">
                Score: <strong>{score} / {SHOTS_PER_ROUND}</strong> · Personal Best:{' '}
                <strong>{personalBest}</strong>
              </p>
              <div className="penalty-overlay-actions">
                <button type="button" className="penalty-primary-btn" onClick={() => startNewRound(true)}>
                  Play Again
                </button>
                <button type="button" className="penalty-secondary-btn" onClick={onClose}>
                  Exit Game
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
