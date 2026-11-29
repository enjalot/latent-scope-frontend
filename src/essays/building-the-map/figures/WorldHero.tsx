import { useEffect, useMemo, useRef, useState } from 'react'
import type { FigureProps } from './registry'
import { bool, num, str } from '../../runtime/lib/params'
import { buildStaticWorldMesh, loadBakedWorld, type FeaturedCluster, type WorldData } from './lib/worldMesh'
import './arrivals.css'
import './world-hero.css'

// Full-width interactive 3D cluster-shape hero viewer rendered in one static opaque WebGL draw call.
// Reused for both:
//   1. Hero Figure 1 (`dataset="104m"`): all 1,790 real rooms of the 104M MONET world as 5x5x5 voxel shapes
//   2. Part II closing (`dataset="r6"`): all 1,891 real rooms of the 20M R6 Outskirts world (1,805 MONET + 86 new)
// Selecting any featured cluster (or clicking any 3D shape directly) smoothly zooms the camera to it,
// highlights its 3D shape while dimming surroundings, and shows its 6 real sample photos below.

export const HERO_104M_DEFAULTS = { dataset: '104m', spin: 0.055, ghost: false }
export const HERO_R6_DEFAULTS = { dataset: 'r6', spin: 0.045, ghost: true }
export const HERO_PARAM_HINTS = { spin: { min: 0, max: 0.2, step: 0.01 } }

// Published R2 mosaic bases (256x256 4x4 WebP contact sheets per room, CORS-enabled & immutable)
const DEFAULT_PREVIEW_BASE: Record<'104m' | 'r6', string> = {
  '104m': 'https://assets.latent.download/hunt/20261127a/cluster/world-monet-104m-voronoi-flat/mosaic',
  r6: 'https://assets.latent.download/hunt/20261127a/cluster/surgery-r6-e3dbal-flat/mosaic',
}

// Slices 6 well-spaced square tiles from a hosted 4x4 (256x256) cluster mosaic WebP into a
// crisp 6:1 strip matching the baked featured strips, with zero layout shift and automatic error fallback.
function MosaicStrip({ url, alt, onError }: { url: string; alt: string; onError: () => void }) {
  const [grid, setGrid] = useState<{ cols: number; rows: number; ready: boolean }>({ cols: 4, rows: 4, ready: false })

  useEffect(() => {
    setGrid({ cols: 4, rows: 4, ready: false })
  }, [url])

  const total = Math.max(1, grid.cols * grid.rows)
  const picks =
    grid.cols === 4 && grid.rows === 4
      ? [0, 2, 5, 7, 10, 13]
      : [0, 1, 2, 3, 4, 5].map((i) => Math.floor((i * total) / 6) % total)

  return (
    <div className={`wh-mosaic-strip${grid.ready ? ' is-ready' : ''}`} role="img" aria-label={alt}>
      <img
        src={url}
        alt=""
        aria-hidden="true"
        className="wh-mosaic-probe"
        onLoad={(e) => {
          const im = e.currentTarget
          const cols = Math.max(1, Math.round(im.naturalWidth / 64))
          const rows = Math.max(1, Math.round(im.naturalHeight / 64))
          setGrid({ cols, rows, ready: true })
        }}
        onError={onError}
      />
      {picks.map((tid, idx) => {
        const r = Math.floor(tid / grid.cols)
        const c = tid % grid.cols
        const bx = grid.cols > 1 ? (c / (grid.cols - 1)) * 100 : 0
        const by = grid.rows > 1 ? (r / (grid.rows - 1)) * 100 : 0
        return (
          <span
            key={idx}
            className="wh-mosaic-tile"
            style={{
              backgroundImage: `url("${url}")`,
              backgroundSize: `${grid.cols * 100}% ${grid.rows * 100}%`,
              backgroundPosition: `${bx}% ${by}%`,
            }}
          />
        )
      })}
    </div>
  )
}

const fmt = (n: number) => n.toLocaleString('en-US')

function hexToRgb01(hex: string, fb: [number, number, number]): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return fb
  const n = parseInt(m[1], 16)
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

// Group accent colours for the 7 arriving collections in R6 (matching --set-0..6)
function readThemeColors() {
  const cs = getComputedStyle(document.documentElement)
  const isDark =
    document.documentElement.dataset.theme === 'dark' ||
    document.documentElement.classList.contains('dark') ||
    matchMedia('(prefers-color-scheme: dark)').matches
  const bg = hexToRgb01(cs.getPropertyValue('--fig-bg').trim() || (isDark ? '#1a1c28' : '#ffffff'), isDark ? [0.1, 0.11, 0.16] : [1, 1, 1])
  const sets = [0, 1, 2, 3, 4, 5, 6].map((i) =>
    hexToRgb01(cs.getPropertyValue(`--set-${i}`).trim() || '#b45309', [0.7, 0.33, 0.04]),
  )
  const muted: [number, number, number] = isDark ? [0.34, 0.36, 0.45] : [0.64, 0.66, 0.74]
  const hiGlow: [number, number, number] = isDark ? [1.0, 0.78, 0.28] : [0.95, 0.56, 0.08]
  return { isDark, bg, sets, muted, hiGlow }
}

const VS = `
attribute vec3 aPos;
attribute vec3 aNorm;
attribute float aId;

uniform mat4 uProj;
uniform mat4 uView;
uniform sampler2D uStateTex;
uniform float uTexW;

varying vec3 vNorm;
varying vec3 vCol;
varying float vHi;
varying float vAlpha;
varying float vDepth;

void main() {
  float u = (aId + 0.5) / uTexW;
  vec4 st = texture2D(uStateTex, vec2(u, 0.5));
  vCol = st.rgb;
  // alpha channel packs: 0.0..0.49 = dimmed opacity, 0.5..0.95 = normal, >0.96 = highlighted
  vHi = step(0.95, st.a);
  vAlpha = st.a;
  vec4 vp = uView * vec4(aPos, 1.0);
  vDepth = -vp.z;
  vNorm = aNorm;
  gl_Position = uProj * vp;
}
`

const FS = `
precision mediump float;
uniform vec3 uBg;
uniform vec3 uHiGlow;
uniform float uIsDark;

varying vec3 vNorm;
varying vec3 vCol;
varying float vHi;
varying float vAlpha;
varying float vDepth;

void main() {
  // Screen-door translucency for ghosted/dimmed rooms (same trick as the live 3D viewer):
  // keeps opaque WebGL (Safari-safe) while letting interior BL & Prelinger rooms shine through!
  if (vHi < 0.5 && vAlpha < 0.42) {
    float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    if (vAlpha * 1.15 < ign) discard;
  }

  // Subtle directional key + cool fill + rim lighting so voxel facets read crisply
  vec3 N = normalize(vNorm);
  vec3 L1 = normalize(vec3(0.45, 0.82, 0.55));
  vec3 L2 = normalize(vec3(-0.6, -0.25, -0.45));
  float diff1 = max(dot(N, L1), 0.0);
  float diff2 = max(dot(N, L2), 0.0);
  float shade = 0.56 + 0.44 * diff1 + 0.14 * diff2;

  vec3 col = vCol * shade;
  // Highlighted cluster gets warm golden lift
  if (vHi > 0.5) {
    col = mix(col * 1.18, uHiGlow, 0.28) + uHiGlow * (0.14 * diff1);
  } else if (vAlpha < 0.85) {
    float keep = clamp(vAlpha + 0.22, 0.28, 0.85);
    col = mix(uBg, col, keep);
  }

  // Gentle depth cue so foreground silhouettes separate cleanly from far background
  float fogAmt = smoothstep(2.2, 5.2, vDepth) * (uIsDark > 0.5 ? 0.34 : 0.22);
  col = mix(col, uBg, fogAmt * (1.0 - 0.85 * vHi));

  gl_FragColor = vec4(col, 1.0);
}
`

function compile(gl: WebGLRenderingContext, type: number, src: string) {
  const sh = gl.createShader(type)!
  gl.shaderSource(sh, src)
  gl.compileShader(sh)
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(sh) || 'shader compile failed')
  }
  return sh
}

function makePerspective(fovyRad: number, aspect: number, near: number, far: number): Float32Array {
  const f = 1 / Math.tan(fovyRad / 2)
  const nf = 1 / (near - far)
  const out = new Float32Array(16)
  out[0] = f / aspect
  out[5] = f
  out[10] = (far + near) * nf
  out[11] = -1
  out[14] = 2 * far * near * nf
  return out
}

function makeOrbitView(target: [number, number, number], dist: number, yaw: number, pitch: number): {
  view: Float32Array
  eye: [number, number, number]
} {
  const cp = Math.cos(pitch)
  const sp = Math.sin(pitch)
  const cy = Math.cos(yaw)
  const sy = Math.sin(yaw)
  const ex = target[0] + dist * cp * sy
  const ey = target[1] + dist * sp
  const ez = target[2] + dist * cp * cy

  // LookAt(eye, target, up=(0,1,0))
  let zx = ex - target[0]
  let zy = ey - target[1]
  let zz = ez - target[2]
  const zl = Math.hypot(zx, zy, zz) || 1
  zx /= zl; zy /= zl; zz /= zl

  // x = up x z
  let xx = zz
  let xy = 0
  let xz = -zx
  const xl = Math.hypot(xx, xy, xz) || 1
  xx /= xl; xy /= xl; xz /= xl

  // y = z x x
  const yx = zy * xz - zz * xy
  const yy = zz * xx - zx * xz
  const yz = zx * xy - zy * xx

  const m = new Float32Array(16)
  m[0] = xx; m[4] = xy; m[8] = xz; m[12] = -(xx * ex + xy * ey + xz * ez)
  m[1] = yx; m[5] = yy; m[9] = yz; m[13] = -(yx * ex + yy * ey + yz * ez)
  m[2] = zx; m[6] = zy; m[10] = zz; m[14] = -(zx * ex + zy * ey + zz * ez)
  m[3] = 0;  m[7] = 0;  m[11] = 0; m[15] = 1
  return { view: m, eye: [ex, ey, ez] }
}

function mulMat4Vec4(m: Float32Array, x: number, y: number, z: number): [number, number, number, number] {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
    m[3] * x + m[7] * y + m[11] * z + m[15],
  ]
}

export default function WorldHero(props: FigureProps) {
  const isR6 = str(props.dataset, props.figureId === 'outskirts-world' ? 'r6' : '104m') === 'r6'
  const dataset = (isR6 ? 'r6' : '104m') as '104m' | 'r6'
  const spin = num(props.spin, isR6 ? HERO_R6_DEFAULTS.spin : HERO_104M_DEFAULTS.spin)
  const initialGhost = bool(props.ghost, isR6)
  // Hosted mosaic base URL (defaults to published R2 release so clicking any of the 1,790 / 1,891
  // rooms streams its real 4x4 WebP preview mosaic on demand; can be overridden via props.previewBase).
  const previewBase = str(props.previewBase, DEFAULT_PREVIEW_BASE[dataset]).replace(/\/+$/, '')
  const overviewDist = isR6 ? 2.28 : 1.96
  const overviewTarget: [number, number, number] = isR6 ? [0, -0.02, 0] : [0, 0.04, 0]

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [world, setWorld] = useState<WorldData | null>(null)
  const [failed, setFailed] = useState('')
  const [selectedIdx, setSelectedIdx] = useState<number>(-1)
  const [hoveredIdx, setHoveredIdx] = useState<number>(-1)
  const [playing, setPlaying] = useState(true)
  const [ghostOriginal, setGhostOriginal] = useState<boolean>(initialGhost)
  const [activeFeatured, setActiveFeatured] = useState<FeaturedCluster | null>(null)
  const [remotePreviewFailed, setRemotePreviewFailed] = useState<Record<number, boolean>>({})

  const stateRef = useRef({
    yaw: isR6 ? -0.32 : 0.52,
    pitch: isR6 ? 0.22 : 0.22,
    dist: overviewDist,
    wantDist: overviewDist,
    target: [...overviewTarget] as [number, number, number],
    wantTarget: [...overviewTarget] as [number, number, number],
    playing: true,
    spin,
    selectedIdx: -1,
    hoveredIdx: -1,
    ghostOriginal: initialGhost,
    dirtyState: true,
    projMat: new Float32Array(16) as Float32Array,
    viewMat: new Float32Array(16) as Float32Array,
    drag: null as null | { x: number; y: number; yaw: number; pitch: number; moved: boolean },
  })
  stateRef.current.spin = spin
  stateRef.current.playing = playing

  useEffect(() => {
    stateRef.current.selectedIdx = selectedIdx
    stateRef.current.dirtyState = true
    if (world && selectedIdx >= 0) {
      const cl = world.clusters[selectedIdx]
      stateRef.current.wantTarget = [cl.p[0], cl.p[1], cl.p[2]]
      stateRef.current.wantDist = Math.max(0.28, Math.min(0.54, cl.r * 9.8))
    } else {
      stateRef.current.wantTarget = [...overviewTarget]
      stateRef.current.wantDist = overviewDist
    }
  }, [selectedIdx, world, dataset])

  useEffect(() => {
    stateRef.current.hoveredIdx = hoveredIdx
    stateRef.current.dirtyState = true
  }, [hoveredIdx])

  useEffect(() => {
    stateRef.current.ghostOriginal = ghostOriginal
    stateRef.current.dirtyState = true
  }, [ghostOriginal])

  // Load baked world + voxels
  const meshDataRef = useRef<ReturnType<typeof buildStaticWorldMesh> | null>(null)
  useEffect(() => {
    let dead = false
    const file = dataset === 'r6' ? 'world-r6' : 'world-104m'
    loadBakedWorld(`${import.meta.env.BASE_URL}essays/building-the-map/`, file)
      .then(({ world: w, vox }) => {
        if (dead) return
        meshDataRef.current = buildStaticWorldMesh(w, vox)
        setWorld(w)
        // Show the first featured example strip below right away (without zooming camera out of overview!)
        if (w.featured.length > 0) setActiveFeatured(w.featured[0])
      })
      .catch((e) => {
        if (!dead) setFailed(String(e.message || e))
      })
    return () => {
      dead = true
    }
  }, [dataset])

  // WebGL setup & render loop
  useEffect(() => {
    if (!world || !meshDataRef.current || !canvasRef.current) return
    const cv = canvasRef.current
    const gl = cv.getContext('webgl', { alpha: false, antialias: true, powerPreference: 'high-performance' })
    if (!gl) {
      setFailed('WebGL unavailable')
      return
    }

    let dead = false
    let raf = 0
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      stateRef.current.playing = false
      setPlaying(false)
    }

    const prog = gl.createProgram()!
    const vs = compile(gl, gl.VERTEX_SHADER, VS)
    const fs = compile(gl, gl.FRAGMENT_SHADER, FS)
    gl.attachShader(prog, vs)
    gl.attachShader(prog, fs)
    gl.linkProgram(prog)
    gl.useProgram(prog)

    const mesh = meshDataRef.current
    const vbo = gl.createBuffer()!
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo)
    gl.bufferData(gl.ARRAY_BUFFER, mesh.data, gl.STATIC_DRAW)

    const stride = 7 * 4
    const locPos = gl.getAttribLocation(prog, 'aPos')
    const locNorm = gl.getAttribLocation(prog, 'aNorm')
    const locId = gl.getAttribLocation(prog, 'aId')
    gl.enableVertexAttribArray(locPos)
    gl.vertexAttribPointer(locPos, 3, gl.FLOAT, false, stride, 0)
    gl.enableVertexAttribArray(locNorm)
    gl.vertexAttribPointer(locNorm, 3, gl.FLOAT, false, stride, 12)
    gl.enableVertexAttribArray(locId)
    gl.vertexAttribPointer(locId, 1, gl.FLOAT, false, stride, 24)

    // 1D state texture (2048 x 1 RGBA) updated on highlight / hover / ghost toggle
    const texW = 2048
    const stateBuf = new Uint8Array(texW * 4)
    const stateTex = gl.createTexture()!
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, stateTex)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)

    const uProj = gl.getUniformLocation(prog, 'uProj')
    const uView = gl.getUniformLocation(prog, 'uView')
    const uStateTex = gl.getUniformLocation(prog, 'uStateTex')
    const uTexW = gl.getUniformLocation(prog, 'uTexW')
    const uBg = gl.getUniformLocation(prog, 'uBg')
    const uHiGlow = gl.getUniformLocation(prog, 'uHiGlow')
    const uIsDark = gl.getUniformLocation(prog, 'uIsDark')
    gl.uniform1i(uStateTex, 0)
    gl.uniform1f(uTexW, texW)

    let theme = readThemeColors()
    const onTheme = () => {
      theme = readThemeColors()
      stateRef.current.dirtyState = true
    }
    const mq = matchMedia('(prefers-color-scheme: dark)')
    mq.addEventListener('change', onTheme)
    const mo = new MutationObserver(onTheme)
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] })

    const uploadStateTex = () => {
      const S = stateRef.current
      const hasSel = S.selectedIdx >= 0
      for (let i = 0; i < world.clusters.length; i++) {
        const cl = world.clusters[i]
        const isSel = i === S.selectedIdx
        const isHov = i === S.hoveredIdx
        const grp = cl.g ?? 0
        let r = cl.c[0] / 255
        let g = cl.c[1] / 255
        let b = cl.c[2] / 255
        let a = 0.90

        if (world.kind === 'r6') {
          if (grp > 0) {
            // Arriving collections get vibrant domain accent blended with their real RGB
            const acc = theme.sets[(grp - 1) % theme.sets.length]
            r = r * 0.28 + acc[0] * 0.72
            g = g * 0.28 + acc[1] * 0.72
            b = b * 0.28 + acc[2] * 0.72
            a = hasSel ? (isSel ? 1.0 : cl.g === world.clusters[S.selectedIdx].g ? 0.84 : 0.44) : 0.94
          } else {
            // Original 1,805 MONET rooms — never brighten neighbours on selection
            if (S.ghostOriginal) {
              r = r * 0.35 + theme.muted[0] * 0.65
              g = g * 0.35 + theme.muted[1] * 0.65
              b = b * 0.35 + theme.muted[2] * 0.65
              a = hasSel ? 0.22 : 0.32
            } else {
              a = hasSel ? (isSel ? 1.0 : 0.34) : 0.90
            }
          }
        } else {
          // 104M hero world: highlight ONLY the selected cluster; dim all others uniformly (no neighbor highlight)
          if (hasSel) {
            a = isSel ? 1.0 : 0.36
          }
        }

        if (isSel || isHov) {
          a = 1.0
        }

        const o = i * 4
        stateBuf[o] = Math.min(255, Math.max(0, Math.round(r * 255)))
        stateBuf[o + 1] = Math.min(255, Math.max(0, Math.round(g * 255)))
        stateBuf[o + 2] = Math.min(255, Math.max(0, Math.round(b * 255)))
        stateBuf[o + 3] = Math.min(255, Math.max(0, Math.round(a * 255)))
      }
      gl.bindTexture(gl.TEXTURE_2D, stateTex)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, texW, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, stateBuf)
      S.dirtyState = false
    }

    gl.enable(gl.DEPTH_TEST)
    gl.enable(gl.CULL_FACE)
    gl.cullFace(gl.BACK)

    let last = performance.now()
    const frame = (now: number) => {
      if (dead) return
      const dt = Math.max(0, Math.min(0.05, (now - last) / 1000))
      last = now

      const S = stateRef.current
      if (S.playing && !S.drag && !document.hidden) {
        S.yaw += dt * (S.selectedIdx >= 0 ? S.spin * 1.4 : S.spin)
      }

      const ease = 1 - Math.exp(-dt * 4.2)
      S.target[0] += (S.wantTarget[0] - S.target[0]) * ease
      S.target[1] += (S.wantTarget[1] - S.target[1]) * ease
      S.target[2] += (S.wantTarget[2] - S.target[2]) * ease
      S.dist += (S.wantDist - S.dist) * ease

      const dpr = Math.min(2, devicePixelRatio || 1)
      const w = cv.clientWidth || 900
      const h = Math.round(w < 560 ? 360 : Math.min(580, Math.max(460, w * 0.44)))
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
        cv.width = Math.round(w * dpr)
        cv.height = Math.round(h * dpr)
        cv.style.height = `${h}px`
      }

      if (S.dirtyState) uploadStateTex()

      gl.viewport(0, 0, cv.width, cv.height)
      gl.clearColor(theme.bg[0], theme.bg[1], theme.bg[2], 1.0)
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)

      const proj = makePerspective(w < 520 ? 0.78 : 0.68, w / h, 0.04, 24)
      const camTarget: [number, number, number] =
        w < 520 && S.selectedIdx < 0 ? [S.target[0], S.target[1] + 0.14, S.target[2]] : S.target
      const { view } = makeOrbitView(camTarget, w < 520 && S.selectedIdx < 0 ? S.dist * 1.18 : S.dist, S.yaw, S.pitch)
      S.projMat = proj
      S.viewMat = view

      gl.uniformMatrix4fv(uProj, false, proj)
      gl.uniformMatrix4fv(uView, false, view)
      gl.uniform3f(uBg, theme.bg[0], theme.bg[1], theme.bg[2])
      gl.uniform3f(uHiGlow, theme.hiGlow[0], theme.hiGlow[1], theme.hiGlow[2])
      gl.uniform1f(uIsDark, theme.isDark ? 1.0 : 0.0)

      gl.drawArrays(gl.TRIANGLES, 0, mesh.vertexCount)
      raf = requestAnimationFrame(frame)
    }

    raf = requestAnimationFrame(frame)
    return () => {
      dead = true
      cancelAnimationFrame(raf)
      mq.removeEventListener('change', onTheme)
      mo.disconnect()
      gl.deleteBuffer(vbo)
      gl.deleteTexture(stateTex)
      gl.deleteProgram(prog)
      gl.deleteShader(vs)
      gl.deleteShader(fs)
    }
  }, [world])

  // Fast CPU projected bounding-sphere pick (0.04ms across 1,891 clusters, zero GPU stall).
  // When original rooms are ghosted (transparent) in R6, ignore them so clicks only pick highlighted new clusters.
  const pickCluster = (clientX: number, clientY: number): number => {
    if (!world || !canvasRef.current) return -1
    const rect = canvasRef.current.getBoundingClientRect()
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1
    const ny = 1 - ((clientY - rect.top) / rect.height) * 2
    const S = stateRef.current
    const vm = S.viewMat
    const pm = S.projMat
    const skipGhosted = world.kind === 'r6' && S.ghostOriginal
    let bestIdx = -1
    let bestDepth = Infinity
    for (let i = 0; i < world.clusters.length; i++) {
      const cl = world.clusters[i]
      if (skipGhosted && (cl.g ?? 0) === 0) continue
      const [vx, vy, vz] = mulMat4Vec4(vm, cl.p[0], cl.p[1], cl.p[2])
      if (vz >= -0.05) continue
      const [cx, cy, , cw] = mulMat4Vec4(pm, vx, vy, vz)
      if (cw <= 0) continue
      const sx = cx / cw
      const sy = cy / cw
      // Projected screen radius in NDC
      const srX = Math.max(0.022, (cl.r * 1.15 * pm[0]) / cw)
      const srY = Math.max(0.028, (cl.r * 1.15 * pm[5]) / cw)
      const dx = (sx - nx) / srX
      const dy = (sy - ny) / srY
      if (dx * dx + dy * dy <= 1.0) {
        const depth = -vz
        if (depth < bestDepth) {
          bestDepth = depth
          bestIdx = i
        }
      }
    }
    return bestIdx
  }

  const down = (e: React.PointerEvent) => {
    stateRef.current.drag = {
      x: e.clientX,
      y: e.clientY,
      yaw: stateRef.current.yaw,
      pitch: stateRef.current.pitch,
      moved: false,
    }
  }
  const move = (e: React.PointerEvent) => {
    const d = stateRef.current.drag
    if (d) {
      const dx = e.clientX - d.x
      const dy = e.clientY - d.y
      if (Math.hypot(dx, dy) > 4) d.moved = true
      stateRef.current.yaw = d.yaw - dx * 0.0065
      stateRef.current.pitch = Math.max(-1.15, Math.min(1.15, d.pitch + dy * 0.0065))
    } else if (e.pointerType === 'mouse') {
      setHoveredIdx(pickCluster(e.clientX, e.clientY))
    }
  }
  const up = (e: React.PointerEvent) => {
    const d = stateRef.current.drag
    stateRef.current.drag = null
    if (d && !d.moved) {
      const hit = pickCluster(e.clientX, e.clientY)
      if (hit >= 0) {
        setSelectedIdx(hit)
        const feat = world?.featured.find((f) => f.idx === hit) ?? null
        if (feat) setActiveFeatured(feat)
      }
    }
  }

  const idToIdx = useMemo(() => {
    const m = new Map<number, number>()
    if (world) world.clusters.forEach((c, i) => m.set(c.id, i))
    return m
  }, [world])

  if (failed) return <div className="arr-missing">Could not load 3D world ({failed}).</div>
  if (!world) return <div className="arr-missing">Loading 3D cluster shapes…</div>

  const focusIdx = hoveredIdx >= 0 ? hoveredIdx : selectedIdx
  const focusCl = focusIdx >= 0 ? world.clusters[focusIdx] : null
  const selCl = selectedIdx >= 0 ? world.clusters[selectedIdx] : null
  const selFeat = selCl ? world.featured.find((f) => f.idx === selectedIdx) ?? null : activeFeatured
  const displayFeat = selCl ? selFeat : activeFeatured

  const selectFeatured = (feat: FeaturedCluster) => {
    if (selectedIdx === feat.idx) {
      setSelectedIdx(-1)
    } else {
      setSelectedIdx(feat.idx)
      setActiveFeatured(feat)
    }
  }

  const modeLabel = (g?: number) => {
    if (!g || !world.groups) return ''
    const m = world.groups[g]?.mode
    if (m === 'interior') return 'interior dock'
    if (m === 'paired') return 'paired island'
    if (m === 'island') return 'coastal island'
    return ''
  }

  return (
    <div className="wh">
      <div className="wh-stage">
        <canvas
          ref={canvasRef}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onPointerLeave={() => setHoveredIdx(-1)}
          aria-label={world.title}
        />
        <div className="wh-hud">
          <div className="wh-hud-text">
            <b>{focusCl ? focusCl.name : world.title}</b>
            <span>
              {focusCl
                ? `${fmt(focusCl.n)} images${focusCl.g && world.groups ? ` · ${world.groups[focusCl.g]?.label} (${modeLabel(focusCl.g)})` : ''} · click to zoom`
                : world.subtitle}
            </span>
          </div>
          <div className="wh-hud-actions">
            {world.kind === 'r6' && (
              <button
                type="button"
                aria-pressed={ghostOriginal}
                onClick={() => setGhostOriginal((g) => !g)}
              >
                {ghostOriginal ? 'Original ghosted' : 'Ghost original'}
              </button>
            )}
            {selectedIdx >= 0 && (
              <button type="button" onClick={() => setSelectedIdx(-1)}>
                Overview
              </button>
            )}
            <button type="button" aria-pressed={!playing} onClick={() => setPlaying((p) => !p)}>
              {playing ? 'Pause' : 'Spin'}
            </button>
          </div>
        </div>
      </div>

      <div className="wh-bar" role="group" aria-label="Featured example clusters">
        <button
          type="button"
          aria-pressed={selectedIdx === -1}
          onClick={() => setSelectedIdx(-1)}
        >
          Overview
        </button>
        {world.featured.map((feat) => {
          const isSel = selectedIdx === feat.idx
          const dotColor =
            world.kind === 'r6' && feat.group
              ? `var(--set-${(feat.group - 1) % 7})`
              : `rgb(${world.clusters[feat.idx].c.join(',')})`
          return (
            <button
              type="button"
              key={feat.id}
              aria-pressed={isSel}
              onClick={() => selectFeatured(feat)}
            >
              <i className="wh-dot" style={{ background: dotColor }} />
              {feat.short}
            </button>
          )
        })}
      </div>

      {/* Sample panel below: crisp 2-column layout on wide screens so the 6 photos stay razor-sharp */}
      <div className="wh-sample">
        {displayFeat ? (
          <>
            <div className="wh-sample-info">
              <div className="wh-sample-head">
                <span className="wh-sample-title">
                  {selectedIdx === displayFeat.idx ? 'Selected room: ' : 'Example room: '}
                  “{displayFeat.name}”
                </span>
                <span className="wh-sample-meta">
                  {fmt(displayFeat.n)} images
                  {world.kind === 'r6' && displayFeat.group ? ` · ${modeLabel(displayFeat.group)}` : ''}
                </span>
              </div>
              <p className="wh-sample-note">{displayFeat.note}</p>
              {selectedIdx === displayFeat.idx && world.clusters[displayFeat.idx]?.nb && world.clusters[displayFeat.idx].nb!.length > 0 && (
                <div className="wh-sample-nbs">
                  <span>Nearby rooms:</span>
                  {world.clusters[displayFeat.idx].nb!.map((nid) => {
                    const ni = idToIdx.get(nid)
                    if (ni === undefined) return null
                    const nc = world.clusters[ni]
                    if (world.kind === 'r6' && ghostOriginal && (nc.g ?? 0) === 0) return null
                    return (
                      <button
                        type="button"
                        key={nid}
                        onClick={() => {
                          setSelectedIdx(ni)
                          const f = world.featured.find((x) => x.idx === ni) ?? null
                          if (f) setActiveFeatured(f)
                        }}
                      >
                        {nc.name}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
            <img
              className="wh-sample-strip"
              src={`${`${import.meta.env.BASE_URL}essays/building-the-map/`}${displayFeat.strip}`}
              alt={`Six real images from ${displayFeat.name}`}
              width={768}
              height={128}
              loading="lazy"
            />
          </>
        ) : selCl ? (
          <>
            <div className="wh-sample-info" style={previewBase && !remotePreviewFailed[selCl.id] ? undefined : { gridColumn: '1 / -1' }}>
              <div className="wh-sample-head">
                <span className="wh-sample-title">Selected room: “{selCl.name}”</span>
                <span className="wh-sample-meta">
                  {fmt(selCl.n)} images
                  {world.kind === 'r6' && selCl.g ? ` · ${modeLabel(selCl.g)}` : ''}
                </span>
              </div>
              {selCl.nb && selCl.nb.length > 0 && (
                <div className="wh-sample-nbs">
                  <span>Nearby rooms:</span>
                  {selCl.nb.map((nid) => {
                    const ni = idToIdx.get(nid)
                    if (ni === undefined) return null
                    const nc = world.clusters[ni]
                    if (world.kind === 'r6' && ghostOriginal && (nc.g ?? 0) === 0) return null
                    return (
                      <button
                        type="button"
                        key={nid}
                        onClick={() => {
                          setSelectedIdx(ni)
                          const f = world.featured.find((x) => x.idx === ni) ?? null
                          if (f) setActiveFeatured(f)
                        }}
                      >
                        {nc.name}
                      </button>
                    )
                  })}
                </div>
              )}
              {(!previewBase || remotePreviewFailed[selCl.id]) && (
                <p className="wh-sample-note">
                  Room #{selCl.id} from the live map. Preview mosaic could not be loaded right now; pick any featured example button above to inspect a baked six-image strip.
                </p>
              )}
            </div>
            {previewBase && !remotePreviewFailed[selCl.id] && (
              <MosaicStrip
                url={`${previewBase}/${selCl.id}.webp`}
                alt={`Six sample images from ${selCl.name}`}
                onError={() => setRemotePreviewFailed((prev) => ({ ...prev, [selCl.id]: true }))}
              />
            )}
          </>
        ) : null}
      </div>
    </div>
  )
}
