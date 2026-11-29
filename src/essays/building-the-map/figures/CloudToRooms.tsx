import { useEffect, useRef, useState } from 'react'
import type { FigureProps } from './registry'
import { str } from '../../runtime/lib/params'
import { reducedMotion, useOnScreen } from './lib/useOnScreen'
import { loadBakedWorld, type ParsedVoxels, type WorldData } from './lib/worldMesh'
import './arrivals.css'
import './step-guide.css'
import './world-hero.css'

// Interactive 4-stage story animation in "Turning a 3D cloud into rooms you can fly through":
//   1. 3D point cloud   (dense fine dots across the raw 3D map)
//   2. Fine centroids   (dots bin directly into tightly packed 3D fine-centroid cells on the map — no sparse gaps!)
//   3. Cut into rooms   (those exact 3D cells MOVE smoothly into their 1,790 discrete, bigger 3D room shapes — no collapse!)
//   4. Spaced apart     (all 1,790 bigger 3D rooms push outward into a compact, overlap-free navigable layout)
// Auto-play starts only once scrolled into view (useOnScreen).

export const DEFAULTS = { stage: 'cloud' }
type StageKey = 'cloud' | 'centroids' | 'rooms' | 'spaced'

const STAGES: { key: StageKey; label: string; head: string; body: string }[] = [
  {
    key: 'cloud',
    label: '1. 3D point cloud',
    head: 'Raw 3D point cloud from the centroid ladder.',
    body: 'Every image sits where its local neighbourhood frame placed it in 3D. Continents of photography are already visible, yet the interior is one dense, continuous cloud with no room boundaries.',
  },
  {
    key: 'centroids',
    label: '2. Fine centroids',
    head: 'Points bin into tightly packed fine-centroid cells on the map.',
    body: 'Nearby images quantise into small fine-centroid cells right where they sit on the raw map (shown in cool cyan, blue, and indigo tones). Room clustering works directly on these fine cells rather than all 104 million raw points.',
  },
  {
    key: 'rooms',
    label: '3. Cut into rooms',
    head: 'Fine cells partition into 1,790 solid 3D rooms.',
    body: 'Mass-weighted clustering groups adjacent fine cells into 1,790 balanced rooms (warm gold, amber, and coral) right where they sit on the raw map, packed tightly before spacing.',
  },
  {
    key: 'spaced',
    label: '4. Spaced apart',
    head: 'Rooms push apart into a navigable 3D world with zero overlap.',
    body: 'PRISM 3D spacing eases every room outward until none collide while keeping 91% of 5-nearest neighbours intact, opening clear flight corridors across all 1,790 rooms.',
  },
]

const STAGE_ORDER: StageKey[] = ['cloud', 'centroids', 'rooms', 'spaced']

const DIRS: [number, number, number][] = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
]

const FACE_VERTS: [number, number, number][][] = DIRS.map(([nx, ny, nz]) => {
  const up: [number, number, number] = ny === 0 ? [0, 1, 0] : [0, 0, -ny]
  const r: [number, number, number] = ny === 0 ? [nz, 0, -nx] : [1, 0, 0]
  const c = (a: number, b: number): [number, number, number] => [
    (nx + r[0] * a + up[0] * b) * 0.5,
    (ny + r[1] * a + up[1] * b) * 0.5,
    (nz + r[2] * a + up[2] * b) * 0.5,
  ]
  const tl = c(-1, 1)
  const tr = c(1, 1)
  const br = c(1, -1)
  const bl = c(-1, -1)
  return [tl, bl, br, tl, br, tr]
})

function hexToRgb01(hex: string, fb: [number, number, number]): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return fb
  const n = parseInt(m[1], 16)
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hue2rgb = (p: number, q: number, t: number) => {
    if (t < 0) t += 1
    if (t > 1) t -= 1
    if (t < 1 / 6) return p + (q - p) * 6 * t
    if (t < 1 / 2) return q
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6
    return p
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s
  const p = 2 * l - q
  return [hue2rgb(p, q, h + 1 / 3), hue2rgb(p, q, h), hue2rgb(p, q, h - 1 / 3)]
}

function makeRng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0
    return s / 4294967296
  }
}

// Build:
//   1. Dense fine point cloud (~36k small dots at raw 3D map positions) for Stage 1 -> fades into Stage 2 cubes
//   2. Persistent 3D voxel cells (one real 3D cube per cluster voxel, ~80k cells) that NEVER collapse:
//      - Stage 2: sits at its dense raw-map cell position (`aMapPos`) in cool fine-centroid colour
//      - Stage 3: MOVES smoothly from `aMapPos` directly into its parent room's bigger 3D shape (`aRoomPos`) in warm room colour
//      - Stage 4: MOVES smoothly with its room from `aRoomPos` to its compact spaced position (`aSpacedPos`) in photo colour!
// Point layout (7 floats/pt):   [rawX, rawY, rawZ, photoR, photoG, photoB, size]
// Cell mesh layout (17 floats/v): [vOff3, mapPos3, roomPos3, spacedPos3, norm3, coolH, clusterId]
function buildBuffers(world: WorldData, vox: ParsedVoxels) {
  const rng = makeRng(20261127)
  const n = world.clusters.length

  // Center on the dense core's median so the camera zooms right into the heart of the 104M map
  const xs = new Float32Array(n)
  const ys = new Float32Array(n)
  const zs = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const raw = world.clusters[i].raw ?? world.clusters[i].p
    xs[i] = raw[0]
    ys[i] = raw[1]
    zs[i] = raw[2]
  }
  const sxs = Float32Array.from(xs).sort()
  const sys = Float32Array.from(ys).sort()
  const szs = Float32Array.from(zs).sort()
  const cx = sxs[n >> 1]
  const cy = sys[n >> 1]
  const cz = szs[n >> 1]

  // Build exposed outward faces for all 1,790 rooms at true physical PRISM proportion:
  // at invG = 2.35/G, median room diameter (~0.0103) > raw NN1 (0.0050) so Stage 3 rooms pack
  // wall-to-wall, while < Stage 4 spaced NN1 (~0.0114) so PRISM visibly opens clear corridors!
  const G = world.grid || 5
  const occ = new Uint8Array(G * G * G)
  const half = (G - 1) * 0.5
  const invG = 2.35 / G

  // Sample Stage 1 dots strictly inside the real occupied voxels of each room at `raw`
  // (jittered only within ±0.55 cellSz so dots never spill past the real cluster volumes).
  const ptsPer = 36
  const ptData = new Float32Array(n * ptsPer * 7)
  let pp = 0

  for (let i = 0; i < n; i++) {
    const cl = world.clusters[i]
    const rx = xs[i] - cx
    const ry = ys[i] - cy
    const rz = zs[i] - cz
    const cellSz = cl.r * invG
    const a = vox.offsets[i]
    const b = vox.offsets[i + 1]
    const vCount = Math.max(1, b - a)
    const pr = cl.c[0] / 255
    const pg = cl.c[1] / 255
    const pb = cl.c[2] / 255
    for (let k = 0; k < ptsPer; k++) {
      const code = vox.codes[a + ((k * 7 + (i % vCount)) % vCount)]
      const x = code % G
      const y = ((code / G) | 0) % G
      const z = (code / (G * G)) | 0
      const jx = (rng() - 0.5) * cellSz * 1.15
      const jy = (rng() - 0.5) * cellSz * 1.15
      const jz = (rng() - 0.5) * cellSz * 1.15
      ptData[pp++] = rx + (x - half) * cellSz + jx
      ptData[pp++] = ry + (y - half) * cellSz + jy
      ptData[pp++] = rz + (z - half) * cellSz + jz
      ptData[pp++] = pr
      ptData[pp++] = pg
      ptData[pp++] = pb
      ptData[pp++] = 1.65 + (k % 3) * 0.25
    }
  }

  let totalFaces = 0
  for (let i = 0; i < n; i++) {
    const a = vox.offsets[i]
    const b = vox.offsets[i + 1]
    occ.fill(0)
    for (let k = a; k < b; k++) occ[vox.codes[k]] = 1
    for (let k = a; k < b; k++) {
      const code = vox.codes[k]
      const x = code % G
      const y = ((code / G) | 0) % G
      const z = (code / (G * G)) | 0
      for (let d = 0; d < 6; d++) {
        const nx = x + DIRS[d][0]
        const ny = y + DIRS[d][1]
        const nz = z + DIRS[d][2]
        if (nx < 0 || ny < 0 || nz < 0 || nx >= G || ny >= G || nz >= G || !occ[nx + G * (ny + G * nz)]) {
          totalFaces++
        }
      }
    }
  }

  // Interleaved per vertex (17 floats):
  //   0..2:  aVertOff   (unit face corner * cellSz)
  //   3..5:  aMapPos    (fine-centroid cell right inside the real raw voxel volume — zero spillover!)
  //   6..8:  aRoomPos   (cell's exact position welded into its cluster's 3D shape at raw map centre)
  //   9..11: aSpacedPos (cell's position inside its cluster's 3D shape after PRISM spacing)
  //   12..14: aNorm
  //   15:    aCoolSeed  (0..1 per-cell cool cyan-blue-indigo hue for Stage 2 fine centroid)
  //   16:    aId        (cluster index)
  const meshVerts = totalFaces * 6
  const meshData = new Float32Array(meshVerts * 17)
  let mp = 0

  for (let i = 0; i < n; i++) {
    const cl = world.clusters[i]
    const raw = cl.raw ?? cl.p
    const spFull = cl.p
    const rx = raw[0] - cx
    const ry = raw[1] - cy
    const rz = raw[2] - cz
    // Full PRISM outward push (1.28x raw->spaced vector) with camera locked so separation is dramatic & unmistakable
    const spX0 = rx + (spFull[0] - raw[0]) * 1.28
    const spY0 = ry + (spFull[1] - raw[1]) * 1.28
    const spZ0 = rz + (spFull[2] - raw[2]) * 1.28
    const cellSz = cl.r * invG
    const a = vox.offsets[i]
    const b = vox.offsets[i + 1]
    occ.fill(0)
    for (let k = a; k < b; k++) occ[vox.codes[k]] = 1

    for (let k = a; k < b; k++) {
      const code = vox.codes[k]
      const x = code % G
      const y = ((code / G) | 0) % G
      const z = (code / (G * G)) | 0
      const lx = (x - half) * cellSz
      const ly = (y - half) * cellSz
      const lz = (z - half) * cellSz

      const roomX = rx + lx
      const roomY = ry + ly
      const roomZ = rz + lz

      // Stage 2 fine-centroid cell: stays strictly within the real occupied cloud volume
      // (tiny ±0.22 cellSz jitter so individual fine cells read cleanly without spilling beyond rooms)
      const mapX = roomX + (rng() - 0.5) * cellSz * 0.44
      const mapY = roomY + (rng() - 0.5) * cellSz * 0.44
      const mapZ = roomZ + (rng() - 0.5) * cellSz * 0.44

      const spX = spX0 + lx
      const spY = spY0 + ly
      const spZ = spZ0 + lz

      // Per-cell random hue so Stage 2 reads as individual fine cells before room grouping
      const coolSeed = rng()

      for (let d = 0; d < 6; d++) {
        const nx = x + DIRS[d][0]
        const ny = y + DIRS[d][1]
        const nz = z + DIRS[d][2]
        if (nx < 0 || ny < 0 || nz < 0 || nx >= G || ny >= G || nz >= G || !occ[nx + G * (ny + G * nz)]) {
          const [fnx, fny, fnz] = DIRS[d]
          const fv = FACE_VERTS[d]
          for (let v = 0; v < 6; v++) {
            meshData[mp++] = fv[v][0] * cellSz
            meshData[mp++] = fv[v][1] * cellSz
            meshData[mp++] = fv[v][2] * cellSz
            meshData[mp++] = mapX
            meshData[mp++] = mapY
            meshData[mp++] = mapZ
            meshData[mp++] = roomX
            meshData[mp++] = roomY
            meshData[mp++] = roomZ
            meshData[mp++] = spX
            meshData[mp++] = spY
            meshData[mp++] = spZ
            meshData[mp++] = fnx
            meshData[mp++] = fny
            meshData[mp++] = fnz
            meshData[mp++] = coolSeed
            meshData[mp++] = i
          }
        }
      }
    }
  }

  // Palette texture (2048 x 2 RGBA: row 0 = warm cluster colour, row 1 = real photo colour)
  const texW = 2048
  const palTex = new Uint8Array(texW * 2 * 4)
  for (let i = 0; i < n; i++) {
    const cl = world.clusters[i]
    const t = (i * 0.61803398875) % 1
    const h = (0.94 + 0.21 * t) % 1
    const [wr, wg, wb] = hslToRgb(h, 0.78, [0.46, 0.56, 0.64][i % 3])
    const o0 = i * 4
    palTex[o0] = Math.round(wr * 255)
    palTex[o0 + 1] = Math.round(wg * 255)
    palTex[o0 + 2] = Math.round(wb * 255)
    palTex[o0 + 3] = 255

    const o1 = (texW + i) * 4
    palTex[o1] = cl.c[0]
    palTex[o1 + 1] = cl.c[1]
    palTex[o1 + 2] = cl.c[2]
    palTex[o1 + 3] = 255
  }

  return { ptData, ptCount: n * ptsPer, meshData, meshVerts, palTex, texW }
}

const PT_VS = `
attribute vec3 aRaw;
attribute vec3 aPhoto;
attribute float aSize;

uniform mat4 uProj;
uniform mat4 uView;
uniform float uDpr;
uniform float uCentroid;

varying vec3 vCol;
varying float vAlpha;

void main() {
  vec4 vp = uView * vec4(aRaw, 1.0);
  gl_Position = uProj * vp;
  float depth = max(0.22, -vp.z);
  gl_PointSize = clamp(aSize * uDpr * (0.72 / depth), 1.3 * uDpr, 3.6 * uDpr);
  vCol = aPhoto;
  // Points stay in place and cross-fade directly into the Stage 2 fine-centroid cells
  vAlpha = 1.0 - smoothstep(0.15, 0.75, uCentroid);
}
`

const PT_FS = `
precision mediump float;
uniform vec3 uBg;
varying vec3 vCol;
varying float vAlpha;

void main() {
  if (vAlpha < 0.02) discard;
  vec2 d = gl_PointCoord - 0.5;
  float r2 = dot(d, d);
  if (r2 > 0.25) discard;
  float edge = 1.0 - smoothstep(0.14, 0.25, r2);
  vec3 col = mix(uBg, vCol, edge * vAlpha * 0.92);
  gl_FragColor = vec4(col, 1.0);
}
`

const MESH_VS = `
attribute vec3 aVertOff;
attribute vec3 aMapPos;
attribute vec3 aRoomPos;
attribute vec3 aSpacedPos;
attribute vec3 aNorm;
attribute float aCoolSeed;
attribute float aId;

uniform mat4 uProj;
uniform mat4 uView;
uniform sampler2D uPalTex;
uniform float uTexW;
uniform float uCentroid;
uniform float uCut;
uniform float uSpace;

varying vec3 vNorm;
varying vec3 vCol;
varying float vDepth;

vec3 coolPalette(float t) {
  // Crisp cyan -> sky blue -> indigo ramp for fine centroids
  vec3 c0 = vec3(0.12, 0.72, 0.85);
  vec3 c1 = vec3(0.22, 0.50, 0.92);
  vec3 c2 = vec3(0.42, 0.36, 0.88);
  return t < 0.5 ? mix(c0, c1, t * 2.0) : mix(c1, c2, (t - 0.5) * 2.0);
}

void main() {
  // Crisp distinct fine-centroid cells in Stage 2 (0.82), welding cleanly into solid rooms in Stages 3-4 (1.0)
  float appear = smoothstep(0.05, 0.80, uCentroid);
  float cellScale = appear * mix(0.82, 1.0, smoothstep(0.0, 1.0, uCut));

  // Cells MOVE smoothly: raw map fine-cell spot -> cluster shape -> spaced cluster shape (ZERO collapse!)
  vec3 cutPos = mix(aMapPos, aRoomPos, smoothstep(0.0, 1.0, uCut));
  vec3 center = mix(cutPos, aSpacedPos, smoothstep(0.0, 1.0, uSpace));
  vec3 pos = center + aVertOff * cellScale;

  vec4 vp = uView * vec4(pos, 1.0);
  gl_Position = uProj * vp;
  vDepth = -vp.z;
  vNorm = aNorm;

  float u = (aId + 0.5) / uTexW;
  vec3 coolCol = coolPalette(aCoolSeed);
  vec3 warmCol = texture2D(uPalTex, vec2(u, 0.25)).rgb;
  vec3 photoCol = texture2D(uPalTex, vec2(u, 0.75)).rgb;
  vec3 c12 = mix(coolCol, warmCol, smoothstep(0.15, 0.9, uCut));
  vCol = mix(c12, photoCol, smoothstep(0.2, 1.0, uSpace));
}
`

const MESH_FS = `
precision mediump float;
uniform vec3 uBg;
uniform float uIsDark;
varying vec3 vNorm;
varying vec3 vCol;
varying float vDepth;

void main() {
  vec3 N = normalize(gl_FrontFacing ? vNorm : -vNorm);
  vec3 L1 = normalize(vec3(0.45, 0.82, 0.55));
  vec3 L2 = normalize(vec3(-0.6, -0.25, -0.45));
  float shade = 0.56 + 0.44 * max(dot(N, L1), 0.0) + 0.14 * max(dot(N, L2), 0.0);
  vec3 col = vCol * shade;
  float fogAmt = smoothstep(0.68, 1.45, vDepth) * (uIsDark > 0.5 ? 0.34 : 0.24);
  col = mix(col, uBg, fogAmt);
  gl_FragColor = vec4(col, 1.0);
}
`

function compile(gl: WebGLRenderingContext, type: number, src: string) {
  const sh = gl.createShader(type)!
  gl.shaderSource(sh, src)
  gl.compileShader(sh)
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(sh) || 'shader error')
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

function makeOrbitView(dist: number, yaw: number, pitch: number): Float32Array {
  const cp = Math.cos(pitch)
  const sp = Math.sin(pitch)
  const cy = Math.cos(yaw)
  const sy = Math.sin(yaw)
  const ex = dist * cp * sy
  const ey = dist * sp
  const ez = dist * cp * cy
  const zl = Math.hypot(ex, ey, ez) || 1
  const zx = ex / zl, zy = ey / zl, zz = ez / zl
  let xx = zz, xz = -zx
  const xl = Math.hypot(xx, xz) || 1
  xx /= xl; xz /= xl
  const yx = zy * xz, yy = zz * xx - zx * xz, yz = -zy * xx
  const m = new Float32Array(16)
  m[0] = xx; m[4] = 0; m[8] = xz; m[12] = -(xx * ex + xz * ez)
  m[1] = yx; m[5] = yy; m[9] = yz; m[13] = -(yx * ex + yy * ey + yz * ez)
  m[2] = zx; m[6] = zy; m[10] = zz; m[14] = -(zx * ex + zy * ey + zz * ez)
  m[15] = 1
  return m
}

export default function CloudToRooms(props: FigureProps) {
  const initStage = (STAGE_ORDER.includes(str(props.stage, DEFAULTS.stage) as StageKey)
    ? str(props.stage, DEFAULTS.stage)
    : 'cloud') as StageKey

  const wrapRef = useRef<HTMLDivElement>(null)
  const onScreen = useOnScreen(wrapRef, '0px')
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [stage, setStage] = useState<StageKey>(initStage)
  const [autoPlay, setAutoPlay] = useState(() => !reducedMotion())
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState('')

  const buffersRef = useRef<ReturnType<typeof buildBuffers> | null>(null)
  const animRef = useRef({
    yaw: 0.48,
    pitch: 0.25,
    tCentroid: initStage === 'cloud' ? 0 : 1,
    tCut: initStage === 'rooms' || initStage === 'spaced' ? 1 : 0,
    tSpace: initStage === 'spaced' ? 1 : 0,
    wantCentroid: initStage === 'cloud' ? 0 : 1,
    wantCut: initStage === 'rooms' || initStage === 'spaced' ? 1 : 0,
    wantSpace: initStage === 'spaced' ? 1 : 0,
    autoPlay: !reducedMotion(),
    onScreen: false,
    stageTimer: 0,
    stageIdx: STAGE_ORDER.indexOf(initStage),
    drag: null as null | { x: number; y: number; yaw: number; pitch: number },
  })
  animRef.current.autoPlay = autoPlay
  animRef.current.onScreen = onScreen

  useEffect(() => {
    const idx = STAGE_ORDER.indexOf(stage)
    animRef.current.stageIdx = idx
    animRef.current.wantCentroid = idx >= 1 ? 1 : 0
    animRef.current.wantCut = idx >= 2 ? 1 : 0
    animRef.current.wantSpace = idx >= 3 ? 1 : 0
    animRef.current.stageTimer = 0
  }, [stage])

  useEffect(() => {
    let dead = false
    loadBakedWorld(`${import.meta.env.BASE_URL}essays/building-the-map/`, 'world-104m')
      .then(({ world, vox }) => {
        if (dead) return
        buffersRef.current = buildBuffers(world, vox)
        setReady(true)
      })
      .catch((e) => {
        if (!dead) setFailed(String(e.message || e))
      })
    return () => {
      dead = true
    }
  }, [])

  useEffect(() => {
    if (!ready || !buffersRef.current || !canvasRef.current) return
    const cv = canvasRef.current
    const gl = cv.getContext('webgl', { alpha: false, antialias: true })
    if (!gl) {
      setFailed('WebGL unavailable')
      return
    }
    let dead = false
    let raf = 0

    const B = buffersRef.current

    const ptProg = gl.createProgram()!
    const pvs = compile(gl, gl.VERTEX_SHADER, PT_VS)
    const pfs = compile(gl, gl.FRAGMENT_SHADER, PT_FS)
    gl.attachShader(ptProg, pvs)
    gl.attachShader(ptProg, pfs)
    gl.linkProgram(ptProg)

    const ptBuf = gl.createBuffer()!
    gl.bindBuffer(gl.ARRAY_BUFFER, ptBuf)
    gl.bufferData(gl.ARRAY_BUFFER, B.ptData, gl.STATIC_DRAW)

    const meshProg = gl.createProgram()!
    const mvs = compile(gl, gl.VERTEX_SHADER, MESH_VS)
    const mfs = compile(gl, gl.FRAGMENT_SHADER, MESH_FS)
    gl.attachShader(meshProg, mvs)
    gl.attachShader(meshProg, mfs)
    gl.linkProgram(meshProg)

    const meshBuf = gl.createBuffer()!
    gl.bindBuffer(gl.ARRAY_BUFFER, meshBuf)
    gl.bufferData(gl.ARRAY_BUFFER, B.meshData, gl.STATIC_DRAW)

    const palTex = gl.createTexture()!
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, palTex)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, B.texW, 2, 0, gl.RGBA, gl.UNSIGNED_BYTE, B.palTex)

    const readBg = () => {
      const cs = getComputedStyle(document.documentElement)
      const isDark =
        document.documentElement.dataset.theme === 'dark' ||
        document.documentElement.classList.contains('dark') ||
        matchMedia('(prefers-color-scheme: dark)').matches
      const bg = hexToRgb01(cs.getPropertyValue('--fig-bg').trim() || (isDark ? '#1a1c28' : '#ffffff'), isDark ? [0.1, 0.11, 0.16] : [1, 1, 1])
      return { isDark, bg }
    }
    let theme = readBg()
    const onTheme = () => {
      theme = readBg()
    }
    const mq = matchMedia('(prefers-color-scheme: dark)')
    mq.addEventListener('change', onTheme)
    const mo = new MutationObserver(onTheme)
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] })

    const ptLoc = {
      aRaw: gl.getAttribLocation(ptProg, 'aRaw'),
      aPhoto: gl.getAttribLocation(ptProg, 'aPhoto'),
      aSize: gl.getAttribLocation(ptProg, 'aSize'),
      uProj: gl.getUniformLocation(ptProg, 'uProj'),
      uView: gl.getUniformLocation(ptProg, 'uView'),
      uDpr: gl.getUniformLocation(ptProg, 'uDpr'),
      uCentroid: gl.getUniformLocation(ptProg, 'uCentroid'),
      uBg: gl.getUniformLocation(ptProg, 'uBg'),
    }

    const meshLoc = {
      aVertOff: gl.getAttribLocation(meshProg, 'aVertOff'),
      aMapPos: gl.getAttribLocation(meshProg, 'aMapPos'),
      aRoomPos: gl.getAttribLocation(meshProg, 'aRoomPos'),
      aSpacedPos: gl.getAttribLocation(meshProg, 'aSpacedPos'),
      aNorm: gl.getAttribLocation(meshProg, 'aNorm'),
      aCoolSeed: gl.getAttribLocation(meshProg, 'aCoolSeed'),
      aId: gl.getAttribLocation(meshProg, 'aId'),
      uProj: gl.getUniformLocation(meshProg, 'uProj'),
      uView: gl.getUniformLocation(meshProg, 'uView'),
      uPalTex: gl.getUniformLocation(meshProg, 'uPalTex'),
      uTexW: gl.getUniformLocation(meshProg, 'uTexW'),
      uCentroid: gl.getUniformLocation(meshProg, 'uCentroid'),
      uCut: gl.getUniformLocation(meshProg, 'uCut'),
      uSpace: gl.getUniformLocation(meshProg, 'uSpace'),
      uBg: gl.getUniformLocation(meshProg, 'uBg'),
      uIsDark: gl.getUniformLocation(meshProg, 'uIsDark'),
    }

    gl.enable(gl.DEPTH_TEST)

    let last = performance.now()
    const frame = (now: number) => {
      if (dead) return
      const dt = Math.max(0, Math.min(0.05, (now - last) / 1000))
      last = now
      const A = animRef.current

      if (A.onScreen && !A.drag) {
        A.yaw += dt * 0.14
        if (A.autoPlay) {
          A.stageTimer += dt
          if (A.stageTimer >= 3.4) {
            A.stageTimer = 0
            const nextIdx = (A.stageIdx + 1) % STAGE_ORDER.length
            A.stageIdx = nextIdx
            setStage(STAGE_ORDER[nextIdx])
          }
        }
      }

      const ease = 1 - Math.exp(-dt * 2.5)
      A.tCentroid += (A.wantCentroid - A.tCentroid) * ease
      A.tCut += (A.wantCut - A.tCut) * ease
      A.tSpace += (A.wantSpace - A.tSpace) * ease

      const dpr = Math.min(2, devicePixelRatio || 1)
      const w = cv.clientWidth || 720
      const h = Math.round(w < 520 ? 340 : Math.min(480, Math.max(390, w * 0.56)))
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
        cv.width = Math.round(w * dpr)
        cv.height = Math.round(h * dpr)
        cv.style.height = `${h}px`
      }

      gl.viewport(0, 0, cv.width, cv.height)
      gl.clearColor(theme.bg[0], theme.bg[1], theme.bg[2], 1.0)
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)

      // Zoomed right into the dense core of the 104M map — LOCKED distance so Stage 4's
      // outward PRISM expansion reads dramatically across the entire frame!
      // Near plane at 0.24 keeps any outer-rim outlier from photobombing right in front of the lens.
      const dist = 0.62
      const proj = makePerspective(0.60, w / h, 0.24, 20)
      const view = makeOrbitView(dist, A.yaw, A.pitch)

      // 1. Draw persistent 3D voxel cells from Stage 2 onward (cells MOVE from map -> room shape -> spaced!)
      if (A.tCentroid > 0.06) {
        if (A.tCut > 0.85) gl.enable(gl.CULL_FACE)
        else gl.disable(gl.CULL_FACE)
        gl.useProgram(meshProg)
        gl.bindBuffer(gl.ARRAY_BUFFER, meshBuf)
        const s = 17 * 4
        gl.enableVertexAttribArray(meshLoc.aVertOff)
        gl.vertexAttribPointer(meshLoc.aVertOff, 3, gl.FLOAT, false, s, 0)
        gl.enableVertexAttribArray(meshLoc.aMapPos)
        gl.vertexAttribPointer(meshLoc.aMapPos, 3, gl.FLOAT, false, s, 12)
        gl.enableVertexAttribArray(meshLoc.aRoomPos)
        gl.vertexAttribPointer(meshLoc.aRoomPos, 3, gl.FLOAT, false, s, 24)
        gl.enableVertexAttribArray(meshLoc.aSpacedPos)
        gl.vertexAttribPointer(meshLoc.aSpacedPos, 3, gl.FLOAT, false, s, 36)
        gl.enableVertexAttribArray(meshLoc.aNorm)
        gl.vertexAttribPointer(meshLoc.aNorm, 3, gl.FLOAT, false, s, 48)
        gl.enableVertexAttribArray(meshLoc.aCoolSeed)
        gl.vertexAttribPointer(meshLoc.aCoolSeed, 1, gl.FLOAT, false, s, 60)
        gl.enableVertexAttribArray(meshLoc.aId)
        gl.vertexAttribPointer(meshLoc.aId, 1, gl.FLOAT, false, s, 64)

        gl.activeTexture(gl.TEXTURE0)
        gl.bindTexture(gl.TEXTURE_2D, palTex)
        gl.uniform1i(meshLoc.uPalTex, 0)
        gl.uniform1f(meshLoc.uTexW, B.texW)
        gl.uniformMatrix4fv(meshLoc.uProj, false, proj)
        gl.uniformMatrix4fv(meshLoc.uView, false, view)
        gl.uniform1f(meshLoc.uCentroid, A.tCentroid)
        gl.uniform1f(meshLoc.uCut, A.tCut)
        gl.uniform1f(meshLoc.uSpace, A.tSpace)
        gl.uniform3f(meshLoc.uBg, theme.bg[0], theme.bg[1], theme.bg[2])
        gl.uniform1f(meshLoc.uIsDark, theme.isDark ? 1.0 : 0.0)
        gl.drawArrays(gl.TRIANGLES, 0, B.meshVerts)

        gl.disableVertexAttribArray(meshLoc.aVertOff)
        gl.disableVertexAttribArray(meshLoc.aMapPos)
        gl.disableVertexAttribArray(meshLoc.aRoomPos)
        gl.disableVertexAttribArray(meshLoc.aSpacedPos)
        gl.disableVertexAttribArray(meshLoc.aNorm)
        gl.disableVertexAttribArray(meshLoc.aCoolSeed)
        gl.disableVertexAttribArray(meshLoc.aId)
      }

      // 2. Draw crisp small point cloud in Stage 1 (cross-fades cleanly into the Stage 2 cells in place)
      if (A.tCentroid < 0.78) {
        gl.disable(gl.CULL_FACE)
        gl.useProgram(ptProg)
        gl.bindBuffer(gl.ARRAY_BUFFER, ptBuf)
        const s = 7 * 4
        gl.enableVertexAttribArray(ptLoc.aRaw)
        gl.vertexAttribPointer(ptLoc.aRaw, 3, gl.FLOAT, false, s, 0)
        gl.enableVertexAttribArray(ptLoc.aPhoto)
        gl.vertexAttribPointer(ptLoc.aPhoto, 3, gl.FLOAT, false, s, 12)
        gl.enableVertexAttribArray(ptLoc.aSize)
        gl.vertexAttribPointer(ptLoc.aSize, 1, gl.FLOAT, false, s, 24)

        gl.uniformMatrix4fv(ptLoc.uProj, false, proj)
        gl.uniformMatrix4fv(ptLoc.uView, false, view)
        gl.uniform1f(ptLoc.uDpr, dpr)
        gl.uniform1f(ptLoc.uCentroid, A.tCentroid)
        gl.uniform3f(ptLoc.uBg, theme.bg[0], theme.bg[1], theme.bg[2])
        gl.drawArrays(gl.POINTS, 0, B.ptCount)

        gl.disableVertexAttribArray(ptLoc.aRaw)
        gl.disableVertexAttribArray(ptLoc.aPhoto)
        gl.disableVertexAttribArray(ptLoc.aSize)
      }

      raf = requestAnimationFrame(frame)
    }

    raf = requestAnimationFrame(frame)
    return () => {
      dead = true
      cancelAnimationFrame(raf)
      mq.removeEventListener('change', onTheme)
      mo.disconnect()
      gl.deleteBuffer(ptBuf)
      gl.deleteBuffer(meshBuf)
      gl.deleteTexture(palTex)
      gl.deleteProgram(ptProg)
      gl.deleteProgram(meshProg)
      gl.deleteShader(pvs)
      gl.deleteShader(pfs)
      gl.deleteShader(mvs)
      gl.deleteShader(mfs)
    }
  }, [ready])

  const down = (e: React.PointerEvent) => {
    ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
    animRef.current.drag = { x: e.clientX, y: e.clientY, yaw: animRef.current.yaw, pitch: animRef.current.pitch }
  }
  const move = (e: React.PointerEvent) => {
    const d = animRef.current.drag
    if (!d) return
    animRef.current.yaw = d.yaw - (e.clientX - d.x) * 0.007
    animRef.current.pitch = Math.max(-1.0, Math.min(1.0, d.pitch + (e.clientY - d.y) * 0.007))
  }
  const up = () => {
    animRef.current.drag = null
  }

  if (failed) return <div className="arr-missing">Could not load animation ({failed}).</div>
  if (!ready) return <div className="arr-missing" ref={wrapRef}>Loading 104M cloud-to-rooms transition…</div>

  const cur = STAGES.find((s) => s.key === stage) ?? STAGES[0]

  return (
    <div className="arr" ref={wrapRef}>
      <div className="arr-stage">
        <canvas
          ref={canvasRef}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          aria-label={`Animated transition from 3D point cloud to 1,790 spaced rooms: ${cur.label}`}
        />
        <div
          className="arr-now"
          style={{
            right: 'auto',
            width: 'fit-content',
            background: 'color-mix(in srgb, var(--fig-bg, #ffffff) 86%, transparent)',
            backdropFilter: 'blur(4px)',
            padding: '4px 9px',
            borderRadius: '6px',
          }}
        >
          <b>{cur.label}</b>
          <span>104M MONET map · drag to orbit</span>
        </div>
      </div>

      <div className="sg-controls">
        <div className="sg-group">
          <button
            type="button"
            aria-pressed={!autoPlay}
            onClick={() => setAutoPlay((p) => !p)}
          >
            {autoPlay ? 'Pause' : 'Play'}
          </button>
          {STAGES.map((st) => (
            <button
              type="button"
              key={st.key}
              aria-pressed={stage === st.key}
              onClick={() => {
                setAutoPlay(false)
                setStage(st.key)
              }}
            >
              {st.label}
            </button>
          ))}
        </div>
      </div>

      <p className="sg-say">
        <b>{cur.head}</b> {cur.body}
      </p>
    </div>
  )
}
