import { useEffect, useRef, useState } from 'react'
import type { FigureProps } from './registry'
import { str } from '../../runtime/lib/params'
import { reducedMotion, useOnScreen } from './lib/useOnScreen'
import './arrivals.css'
import './step-guide.css'
import './build-guides.css'

// Interactive 3D WebGL shrink-wrap walkthrough matching the Latent Hunt shapes/breach gallery style:
//   - Proper 3D rounded/bevelled cubes (subdivided box corners pulled onto a bevel sphere, r = 0.045)
//     lit with the gallery's warm key light, cool fill light, and hemisphere sky bounce
//   - Gallery translucent right-angled wireframe membrane shader (Fresnel + crisp unit-square grid lines)
//   - Real WebGL-textured outer picture skin & textured interior leaf cubes inside the +2-cell glass room
// Uses real 104M MONET geometry baked from world-monet-104m-voronoi-flat (~77 KB JSON + ~15 KB WebP/room).
export const DEFAULTS = { room: 'windows', stage: 'wrap' }

type StageKey = 'cells' | 'wrap' | 'skin' | 'glass'

type ShrinkRoom = {
  id: number
  key: string
  short: string
  name: string
  note: string
  count: number
  g: number
  pieces: number
  bridges: number
  closeRadius: number
  ownCount: number
  hullCount: number
  tightFaceCount: number
  roomFaceCount: number
  mosaic: string
  own: [number, number, number, number][]
  added: [number, number, number][]
  tightFaces: [number, number, number, number][]
  roomFaces: [number, number, number, number][]
}

type ShrinkData = {
  bundle: string
  rooms: ShrinkRoom[]
}

const DIRS: [number, number, number][] = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
]

// Exact membrane.js faceQuad corners: [TL, TR, BR, BL] with UVs upright & unmirrored from outside
const FACE_QUADS: { pos: [number, number, number]; uv: [number, number] }[][] = DIRS.map((n) => {
  const up: [number, number, number] = n[1] === 0 ? [0, 1, 0] : [0, 0, -n[1]]
  const r: [number, number, number] = n[1] === 0 ? [n[2], 0, -n[0]] : [1, 0, 0]
  const corners: [number, number, number, number][] = [
    [-1, 1, 0, 0],  // TL
    [1, 1, 1, 0],   // TR
    [1, -1, 1, 1],  // BR
    [-1, -1, 0, 1], // BL
  ]
  return corners.map(([a, b, u, v]) => ({
    pos: [
      (n[0] + r[0] * a + up[0] * b) * 0.5,
      (n[1] + r[1] * a + up[1] * b) * 0.5,
      (n[2] + r[2] * a + up[2] * b) * 0.5,
    ],
    uv: [u, v],
  }))
})

const STAGES: { key: StageKey; label: string }[] = [
  { key: 'cells', label: '1. Occupied cells' },
  { key: 'wrap', label: '2. Close & bridge' },
  { key: 'skin', label: '3. Picture skin' },
  { key: 'glass', label: '4. Glass room' },
]

const fmt = (n: number) => n.toLocaleString('en-US')

function tileFor(x: number, y: number, z: number, dir: number): number {
  const h =
    Math.imul(x + 17, 73856093) ^
    Math.imul(y + 31, 19349663) ^
    Math.imul(z + 47, 83492791) ^
    Math.imul(dir + 3, 2654435761)
  return (h >>> 0) % 16
}

function hexToRgb01(hex: string, fb: [number, number, number]): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return fb
  const n = parseInt(m[1], 16)
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

// Build one proper 3D rounded/bevelled unit cube (subdivided 3x3 per face, corners pulled onto sphere of radius r)
// matching shapes.js line 65 (`cubeGeo` with smooth bevel normals!)
type RoundedCubeTemplate = {
  pos: Float32Array // N*3
  norm: Float32Array // N*3
  uv: Float32Array // N*2
  faceIdx: Uint8Array // N (which of 6 faces, for textured leaf cubes)
  vertCount: number
}

function makeRoundedCubeTemplate(segs = 3, r = 0.06): RoundedCubeTemplate {
  const posList: number[] = []
  const normList: number[] = []
  const uvList: number[] = []
  const faceList: number[] = []

  const clampR = (v: number) => Math.max(-0.5 + r, Math.min(0.5 - r, v))

  const pushVert = (vx: number, vy: number, vz: number, u: number, v: number, dir: number) => {
    const cx = clampR(vx)
    const cy = clampR(vy)
    const cz = clampR(vz)
    let dx = vx - cx
    let dy = vy - cy
    let dz = vz - cz
    const len = Math.hypot(dx, dy, dz)
    if (len > 1e-6) {
      dx /= len
      dy /= len
      dz /= len
      posList.push(cx + dx * r, cy + dy * r, cz + dz * r)
      normList.push(dx, dy, dz)
    } else {
      posList.push(vx, vy, vz)
      normList.push(DIRS[dir][0], DIRS[dir][1], DIRS[dir][2])
    }
    uvList.push(u, v)
    faceList.push(dir)
  }

  for (let d = 0; d < 6; d++) {
    const n = DIRS[d]
    const up: [number, number, number] = n[1] === 0 ? [0, 1, 0] : [0, 0, -n[1]]
    const right: [number, number, number] = n[1] === 0 ? [n[2], 0, -n[0]] : [1, 0, 0]
    const pt = (fu: number, fv: number): [number, number, number] => {
      const a = fu * 2 - 1
      const b = 1 - fv * 2
      return [
        (n[0] + right[0] * a + up[0] * b) * 0.5,
        (n[1] + right[1] * a + up[1] * b) * 0.5,
        (n[2] + right[2] * a + up[2] * b) * 0.5,
      ]
    }
    for (let j = 0; j < segs; j++) {
      for (let i = 0; i < segs; i++) {
        const u0 = i / segs
        const u1 = (i + 1) / segs
        const v0 = j / segs
        const v1 = (j + 1) / segs
        const p00 = pt(u0, v0)
        const p10 = pt(u1, v0)
        const p11 = pt(u1, v1)
        const p01 = pt(u0, v1)
        // CCW outward winding: (p00, p01, p11) and (p00, p11, p10)
        pushVert(p00[0], p00[1], p00[2], u0, v0, d)
        pushVert(p01[0], p01[1], p01[2], u0, v1, d)
        pushVert(p11[0], p11[1], p11[2], u1, v1, d)
        pushVert(p00[0], p00[1], p00[2], u0, v0, d)
        pushVert(p11[0], p11[1], p11[2], u1, v1, d)
        pushVert(p10[0], p10[1], p10[2], u1, v0, d)
      }
    }
  }

  return {
    pos: new Float32Array(posList),
    norm: new Float32Array(normList),
    uv: new Float32Array(uvList),
    faceIdx: new Uint8Array(faceList),
    vertCount: faceList.length,
  }
}

const ROUNDED_CUBE = makeRoundedCubeTemplate(3, 0.065)

// Pack all occupied leaf cubes for one room into a single GPU buffer:
//   [x, y, z, nx, ny, nz, u, v, full, tile] (10 floats per vertex)
function buildLeafCubesBuffer(room: ShrinkRoom, center: [number, number, number]): { data: Float32Array; count: number } {
  const nCubes = room.own.length
  const vc = ROUNDED_CUBE.vertCount
  const data = new Float32Array(nCubes * vc * 10)
  let ptr = 0
  const [cx0, cy0, cz0] = center

  for (let i = 0; i < nCubes; i++) {
    const [gx, gy, gz, fullByte] = room.own[i]
    const full = fullByte / 255
    // Gallery rule from shapes.js: edge = 0.56 + 0.36 * cbrt(full), bigger & paler with more images!
    const edge = 0.58 + 0.34 * Math.cbrt(Math.max(0.05, full))
    const px = gx + 0.5 - cx0
    const py = gy + 0.5 - cy0
    const pz = gz + 0.5 - cz0
    for (let v = 0; v < vc; v++) {
      const fDir = ROUNDED_CUBE.faceIdx[v]
      data[ptr++] = px + ROUNDED_CUBE.pos[v * 3] * edge
      data[ptr++] = py + ROUNDED_CUBE.pos[v * 3 + 1] * edge
      data[ptr++] = pz + ROUNDED_CUBE.pos[v * 3 + 2] * edge
      data[ptr++] = ROUNDED_CUBE.norm[v * 3]
      data[ptr++] = ROUNDED_CUBE.norm[v * 3 + 1]
      data[ptr++] = ROUNDED_CUBE.norm[v * 3 + 2]
      data[ptr++] = ROUNDED_CUBE.uv[v * 2]
      data[ptr++] = ROUNDED_CUBE.uv[v * 2 + 1]
      data[ptr++] = full
      data[ptr++] = tileFor(gx, gy, gz, fDir)
    }
  }
  return { data, count: nCubes * vc }
}

// Pack outward unit-square faces (tight skin or +2-cell glass room) into a GPU buffer:
//   [x, y, z, nx, ny, nz, u, v, tile] (9 floats per vertex)
function buildFacesBuffer(
  faces: [number, number, number, number][],
  center: [number, number, number],
): { data: Float32Array; count: number } {
  const data = new Float32Array(faces.length * 6 * 9)
  let ptr = 0
  const [cx0, cy0, cz0] = center
  const order = [0, 3, 2, 0, 2, 1] // CCW outward: TL, BL, BR, TL, BR, TR

  for (let i = 0; i < faces.length; i++) {
    const [gx, gy, gz, dir] = faces[i]
    const bx = gx + 0.5 - cx0
    const by = gy + 0.5 - cy0
    const bz = gz + 0.5 - cz0
    const [nx, ny, nz] = DIRS[dir]
    const quad = FACE_QUADS[dir]
    const tile = tileFor(gx, gy, gz, dir)
    for (let k = 0; k < 6; k++) {
      const c = quad[order[k]]
      data[ptr++] = bx + c.pos[0]
      data[ptr++] = by + c.pos[1]
      data[ptr++] = bz + c.pos[2]
      data[ptr++] = nx
      data[ptr++] = ny
      data[ptr++] = nz
      data[ptr++] = c.uv[0]
      data[ptr++] = c.uv[1]
      data[ptr++] = tile
    }
  }
  return { data, count: faces.length * 6 }
}

// Reference g^3 bounding box wireframe edges (shapes.js line 132)
function buildGridFrameLines(g: number, center: [number, number, number]): Float32Array {
  const x0 = -center[0], x1 = g - center[0]
  const y0 = -center[1], y1 = g - center[1]
  const z0 = -center[2], z1 = g - center[2]
  return new Float32Array([
    x0, y0, z0, x1, y0, z0,  x1, y0, z0, x1, y1, z0,  x1, y1, z0, x0, y1, z0,  x0, y1, z0, x0, y0, z0,
    x0, y0, z1, x1, y0, z1,  x1, y0, z1, x1, y1, z1,  x1, y1, z1, x0, y1, z1,  x0, y1, z1, x0, y0, z1,
    x0, y0, z0, x0, y0, z1,  x1, y0, z0, x1, y0, z1,  x1, y1, z0, x1, y1, z1,  x0, y1, z0, x0, y1, z1,
  ])
}

// Shader 1: Proper lit 3D rounded leaf cubes (supports matte cream/taupe gallery style OR textured real photos!)
const CUBE_VS = `
attribute vec3 aPos;
attribute vec3 aNorm;
attribute vec2 aUv;
attribute float aFull;
attribute float aTile;

uniform mat4 uProj;
uniform mat4 uView;

varying vec3 vNorm;
varying vec3 vViewPos;
varying vec2 vUv;
varying float vFull;
varying float vTile;

void main() {
  vec4 vp = uView * vec4(aPos, 1.0);
  vViewPos = vp.xyz;
  vNorm = aNorm;
  vUv = aUv;
  vFull = aFull;
  vTile = aTile;
  gl_Position = uProj * vp;
}
`

const CUBE_FS = `
precision mediump float;
uniform sampler2D uTex;
uniform float uUseTex;
uniform float uTexReady;
uniform vec3 uLoCol;
uniform vec3 uHiCol;
uniform vec3 uEyePos;

varying vec3 vNorm;
varying vec3 vViewPos;
varying vec2 vUv;
varying float vFull;
varying float vTile;

void main() {
  vec3 N = normalize(vNorm);
  // Exact Latent Hunt gallery lights (shapes.js lines 100-103):
  // Hemisphere (sky #cfdcff, ground #2a2118) + warm key (-3.2, 5.4, 4.2) + cool fill (4, 1.5, -3)
  vec3 Lkey = normalize(vec3(-0.43, 0.72, 0.55));
  vec3 Lfill = normalize(vec3(0.76, 0.28, -0.57));
  float hemi = N.y * 0.5 + 0.5;
  vec3 amb = mix(vec3(0.24, 0.20, 0.17), vec3(0.82, 0.87, 0.98), hemi) * 0.54;
  float diffKey = max(dot(N, Lkey), 0.0);
  float diffFill = max(dot(N, Lfill), 0.0);
  vec3 light = amb + vec3(1.0, 0.94, 0.85) * (diffKey * 0.88) + vec3(0.56, 0.66, 1.0) * (diffFill * 0.24);

  // Subtle matte bevel glint (roughness ~0.62)
  vec3 V = normalize(uEyePos);
  vec3 H = normalize(Lkey + V);
  float spec = pow(max(dot(N, H), 0.0), 22.0) * 0.14;

  vec3 baseCol = mix(uLoCol, uHiCol, sqrt(clamp(vFull, 0.0, 1.0)));
  if (uUseTex > 0.5 && uTexReady > 0.5) {
    float idx = floor(vTile + 0.5);
    float col = mod(idx, 4.0);
    float row = floor(idx / 4.0);
    // Inset slightly inside each 64px tile to avoid atlas bleed
    vec2 tileUv = (vec2(col, row) + clamp(vUv, 0.03, 0.97)) * 0.25;
    baseCol = texture2D(uTex, tileUv).rgb;
  }

  vec3 outCol = baseCol * light + vec3(1.0, 0.95, 0.88) * spec;
  // Gentle edge groove on textured cubes
  if (uUseTex > 0.5) {
    vec2 e = min(vUv, 1.0 - vUv);
    float bevel = 1.0 - smoothstep(0.0, 0.08, min(e.x, e.y));
    outCol = mix(outCol, outCol * 0.76, bevel * 0.45);
  }
  gl_FragColor = vec4(clamp(outCol, 0.0, 1.0), 1.0);
}
`

// Shader 2: Latent Hunt gallery shrink-wrap membrane & wireframe shader (`shapes.js` lines 72-81!)
// Also handles Stage 3's opaque real-photo tight picture skin (`uMode == 1`).
const WRAP_VS = `
attribute vec3 aPos;
attribute vec3 aNorm;
attribute vec2 aUv;
attribute float aTile;

uniform mat4 uProj;
uniform mat4 uView;
uniform mat3 uNormMat;

varying vec2 vUv;
varying vec3 vN;
varying vec3 vWorldN;
varying vec3 vV;
varying float vTile;

void main() {
  vUv = aUv;
  vWorldN = aNorm;
  vN = uNormMat * aNorm;
  vec4 vp = uView * vec4(aPos, 1.0);
  vV = -vp.xyz;
  vTile = aTile;
  gl_Position = uProj * vp;
}
`

const WRAP_FS = `
precision mediump float;
uniform sampler2D uTex;
uniform float uTexReady;
uniform float uMode; // 0 = gallery translucent wireframe wrap, 1 = opaque real-photo skin
uniform vec3 uColor;
uniform float uOpacity;
uniform float uIsDark;

varying vec2 vUv;
varying vec3 vN;
varying vec3 vWorldN;
varying vec3 vV;
varying float vTile;

void main() {
  vec2 e = min(vUv, 1.0 - vUv);
  float line = 1.0 - smoothstep(0.022, 0.062, min(e.x, e.y));

  if (uMode > 0.5) {
    // Stage 3: Tight outer picture skin — real room photos on every outward square with subtle gallery frame line
    vec3 N = normalize(vWorldN);
    vec3 Lkey = normalize(vec3(-0.43, 0.72, 0.55));
    vec3 Lfill = normalize(vec3(0.76, 0.28, -0.57));
    float l = 0.62 + 0.36 * max(dot(N, Lkey), 0.0) + 0.14 * max(dot(N, Lfill), 0.0);
    vec3 pic = uColor;
    if (uTexReady > 0.5) {
      float idx = floor(vTile + 0.5);
      float col = mod(idx, 4.0);
      float row = floor(idx / 4.0);
      vec2 tileUv = (vec2(col, row) + clamp(vUv, 0.025, 0.975)) * 0.25;
      pic = texture2D(uTex, tileUv).rgb;
    }
    vec3 framed = mix(pic * l, mix(pic * 0.6, uColor, 0.35), line * 0.65);
    gl_FragColor = vec4(clamp(framed, 0.0, 1.0), 1.0);
    return;
  }

  // Exact Latent Hunt gallery wireframe wrap (shapes.js lines 75-79):
  vec3 n = normalize(vN);
  float l = 0.62 + 0.38 * abs(dot(n, normalize(vec3(-0.4, 0.75, 0.52))));
  float fres = pow(1.0 - abs(dot(n, normalize(vV))), 2.0);
  vec3 pane = mix(uColor, vec3(uIsDark > 0.5 ? 1.0 : 0.92), 0.42) * l;
  vec3 wire = uColor * (uIsDark > 0.5 ? (1.08 + 0.25 * l) : (0.82 + 0.18 * l));
  vec3 c = mix(pane, wire, line);
  float a = clamp(uOpacity + 0.22 * fres * uOpacity, 0.0, 1.0);
  a = mix(a, clamp(uOpacity * 1.8 + 0.34, a, 1.0), line);
  gl_FragColor = vec4(c, a);
}
`

const LINE_VS = `
attribute vec3 aPos;
uniform mat4 uProj;
uniform mat4 uView;
void main() {
  gl_Position = uProj * uView * vec4(aPos, 1.0);
}
`

const LINE_FS = `
precision mediump float;
uniform vec4 uLineCol;
void main() {
  gl_FragColor = uLineCol;
}
`

function compile(gl: WebGLRenderingContext, type: number, src: string) {
  const sh = gl.createShader(type)!
  gl.shaderSource(sh, src)
  gl.compileShader(sh)
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(sh) || 'shader compile error')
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

function makeOrbitView(dist: number, yaw: number, pitch: number): {
  view: Float32Array
  normMat: Float32Array
  eye: [number, number, number]
} {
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

  const view = new Float32Array(16)
  view[0] = xx; view[4] = 0;  view[8] = xz;  view[12] = -(xx * ex + xz * ez)
  view[1] = yx; view[5] = yy; view[9] = yz;  view[13] = -(yx * ex + yy * ey + yz * ez)
  view[2] = zx; view[6] = zy; view[10] = zz; view[14] = -(zx * ex + zy * ey + zz * ez)
  view[15] = 1

  // Upper-left 3x3 of pure rotation view matrix is already orthonormal = normalMatrix
  const normMat = new Float32Array([
    xx, yx, zx,
    0,  yy, zy,
    xz, yz, zz,
  ])
  return { view, normMat, eye: [ex, ey, ez] }
}

type GpuRoomBuffers = {
  cubesBuf: WebGLBuffer
  cubesCount: number
  tightBuf: WebGLBuffer
  tightCount: number
  roomBuf: WebGLBuffer
  roomCount: number
  frameBuf: WebGLBuffer
  span: number
  tex: WebGLTexture | null
  texReady: boolean
}

export default function ShrinkWrap(props: FigureProps) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const onScreen = useOnScreen(wrapRef, '0px')
  const [data, setData] = useState<ShrinkData | null>(null)
  const [failed, setFailed] = useState('')
  const [roomKey, setRoomKey] = useState<string>(str(props.room, DEFAULTS.room))
  const [stage, setStage] = useState<StageKey>(str(props.stage, DEFAULTS.stage) as StageKey)
  const [playing, setPlaying] = useState(() => !reducedMotion())
  const canvasRef = useRef<HTMLCanvasElement>(null)

  const stateRef = useRef({
    yaw: 0.68,
    pitch: 0.38,
    zoom: 1,
    playing: !reducedMotion(),
    onScreen: false,
    stage: stage as StageKey,
    roomKey,
    drag: null as null | { x: number; y: number; yaw: number; pitch: number },
  })
  stateRef.current.playing = playing
  stateRef.current.onScreen = onScreen
  stateRef.current.stage = stage
  stateRef.current.roomKey = roomKey

  useEffect(() => {
    let dead = false
    fetch(`${`${import.meta.env.BASE_URL}essays/building-the-map/`}data/shrinkwrap.json`)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return r.json()
      })
      .then((d: ShrinkData) => {
        if (!dead) setData(d)
      })
      .catch((e) => {
        if (!dead) setFailed(String(e.message || e))
      })
    return () => {
      dead = true
    }
  }, [])

  useEffect(() => {
    if (!data || !canvasRef.current) return
    const cv = canvasRef.current
    const gl = cv.getContext('webgl', { alpha: false, antialias: true })
    if (!gl) {
      setFailed('WebGL unavailable')
      return
    }
    let dead = false
    let raf = 0

    // Compile 3 lightweight shaders
    const cubeProg = gl.createProgram()!
    const cvs = compile(gl, gl.VERTEX_SHADER, CUBE_VS)
    const cfs = compile(gl, gl.FRAGMENT_SHADER, CUBE_FS)
    gl.attachShader(cubeProg, cvs)
    gl.attachShader(cubeProg, cfs)
    gl.linkProgram(cubeProg)

    const wrapProg = gl.createProgram()!
    const wvs = compile(gl, gl.VERTEX_SHADER, WRAP_VS)
    const wfs = compile(gl, gl.FRAGMENT_SHADER, WRAP_FS)
    gl.attachShader(wrapProg, wvs)
    gl.attachShader(wrapProg, wfs)
    gl.linkProgram(wrapProg)

    const lineProg = gl.createProgram()!
    const lvs = compile(gl, gl.VERTEX_SHADER, LINE_VS)
    const lfs = compile(gl, gl.FRAGMENT_SHADER, LINE_FS)
    gl.attachShader(lineProg, lvs)
    gl.attachShader(lineProg, lfs)
    gl.linkProgram(lineProg)

    const cubeLoc = {
      aPos: gl.getAttribLocation(cubeProg, 'aPos'),
      aNorm: gl.getAttribLocation(cubeProg, 'aNorm'),
      aUv: gl.getAttribLocation(cubeProg, 'aUv'),
      aFull: gl.getAttribLocation(cubeProg, 'aFull'),
      aTile: gl.getAttribLocation(cubeProg, 'aTile'),
      uProj: gl.getUniformLocation(cubeProg, 'uProj'),
      uView: gl.getUniformLocation(cubeProg, 'uView'),
      uTex: gl.getUniformLocation(cubeProg, 'uTex'),
      uUseTex: gl.getUniformLocation(cubeProg, 'uUseTex'),
      uTexReady: gl.getUniformLocation(cubeProg, 'uTexReady'),
      uLoCol: gl.getUniformLocation(cubeProg, 'uLoCol'),
      uHiCol: gl.getUniformLocation(cubeProg, 'uHiCol'),
      uEyePos: gl.getUniformLocation(cubeProg, 'uEyePos'),
    }

    const wrapLoc = {
      aPos: gl.getAttribLocation(wrapProg, 'aPos'),
      aNorm: gl.getAttribLocation(wrapProg, 'aNorm'),
      aUv: gl.getAttribLocation(wrapProg, 'aUv'),
      aTile: gl.getAttribLocation(wrapProg, 'aTile'),
      uProj: gl.getUniformLocation(wrapProg, 'uProj'),
      uView: gl.getUniformLocation(wrapProg, 'uView'),
      uNormMat: gl.getUniformLocation(wrapProg, 'uNormMat'),
      uTex: gl.getUniformLocation(wrapProg, 'uTex'),
      uTexReady: gl.getUniformLocation(wrapProg, 'uTexReady'),
      uMode: gl.getUniformLocation(wrapProg, 'uMode'),
      uColor: gl.getUniformLocation(wrapProg, 'uColor'),
      uOpacity: gl.getUniformLocation(wrapProg, 'uOpacity'),
      uIsDark: gl.getUniformLocation(wrapProg, 'uIsDark'),
    }

    const lineLoc = {
      aPos: gl.getAttribLocation(lineProg, 'aPos'),
      uProj: gl.getUniformLocation(lineProg, 'uProj'),
      uView: gl.getUniformLocation(lineProg, 'uView'),
      uLineCol: gl.getUniformLocation(lineProg, 'uLineCol'),
    }

    const gpuCache: Record<string, GpuRoomBuffers> = {}

    const getGpuRoom = (rm: ShrinkRoom): GpuRoomBuffers => {
      let g = gpuCache[rm.key]
      if (g) return g

      let minX = Infinity, minY = Infinity, minZ = Infinity
      let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity
      for (const [x, y, z] of rm.own) {
        if (x < minX) minX = x; if (x > maxX) maxX = x
        if (y < minY) minY = y; if (y > maxY) maxY = y
        if (z < minZ) minZ = z; if (z > maxZ) maxZ = z
      }
      for (const [x, y, z] of rm.added) {
        if (x < minX) minX = x; if (x > maxX) maxX = x
        if (y < minY) minY = y; if (y > maxY) maxY = y
        if (z < minZ) minZ = z; if (z > maxZ) maxZ = z
      }
      const center: [number, number, number] = [
        (minX + maxX + 1) * 0.5,
        (minY + maxY + 1) * 0.5,
        (minZ + maxZ + 1) * 0.5,
      ]
      let maxR = 1
      for (const [x, y, z] of rm.own) {
        const d = Math.hypot(x + 0.5 - center[0], y + 0.5 - center[1], z + 0.5 - center[2])
        if (d > maxR) maxR = d
      }
      for (const [x, y, z] of rm.added) {
        const d = Math.hypot(x + 0.5 - center[0], y + 0.5 - center[1], z + 0.5 - center[2])
        if (d > maxR) maxR = d
      }

      const cubes = buildLeafCubesBuffer(rm, center)
      const cubesBuf = gl.createBuffer()!
      gl.bindBuffer(gl.ARRAY_BUFFER, cubesBuf)
      gl.bufferData(gl.ARRAY_BUFFER, cubes.data, gl.STATIC_DRAW)

      const tight = buildFacesBuffer(rm.tightFaces, center)
      const tightBuf = gl.createBuffer()!
      gl.bindBuffer(gl.ARRAY_BUFFER, tightBuf)
      gl.bufferData(gl.ARRAY_BUFFER, tight.data, gl.STATIC_DRAW)

      const roomF = buildFacesBuffer(rm.roomFaces, center)
      const roomBuf = gl.createBuffer()!
      gl.bindBuffer(gl.ARRAY_BUFFER, roomBuf)
      gl.bufferData(gl.ARRAY_BUFFER, roomF.data, gl.STATIC_DRAW)

      const frameLines = buildGridFrameLines(rm.g, center)
      const frameBuf = gl.createBuffer()!
      gl.bindBuffer(gl.ARRAY_BUFFER, frameBuf)
      gl.bufferData(gl.ARRAY_BUFFER, frameLines, gl.STATIC_DRAW)

      const entry: GpuRoomBuffers = {
        cubesBuf,
        cubesCount: cubes.count,
        tightBuf,
        tightCount: tight.count,
        roomBuf,
        roomCount: roomF.count,
        frameBuf,
        span: Math.max(rm.g * 0.55, maxR + 1.0),
        tex: null,
        texReady: false,
      }

      // Lazily load room's tiny 4x4 WebP mosaic into WebGL texture
      const img = new Image()
      img.decoding = 'async'
      img.onload = () => {
        if (dead) return
        const tex = gl.createTexture()!
        gl.bindTexture(gl.TEXTURE_2D, tex)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img)
        gl.generateMipmap(gl.TEXTURE_2D)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
        entry.tex = tex
        entry.texReady = true
      }
      img.src = `${`${import.meta.env.BASE_URL}essays/building-the-map/`}${rm.mosaic}`

      gpuCache[rm.key] = entry
      return entry
    }

    const readTheme = () => {
      const cs = getComputedStyle(document.documentElement)
      const isDark =
        document.documentElement.dataset.theme === 'dark' ||
        document.documentElement.classList.contains('dark') ||
        matchMedia('(prefers-color-scheme: dark)').matches
      const bg = hexToRgb01(cs.getPropertyValue('--fig-bg').trim() || (isDark ? '#1a1c28' : '#ffffff'), isDark ? [0.1, 0.11, 0.16] : [1, 1, 1])
      const wrapCol = hexToRgb01(cs.getPropertyValue('--set-3').trim() || '#0e7490', [0.05, 0.46, 0.56])
      const glassCol = isDark ? ([0.45, 0.78, 1.0] as [number, number, number]) : ([0.08, 0.45, 0.76] as [number, number, number])
      // Exact Latent Hunt gallery matte leaf palette (#8d7f6a -> #fbf1dc), slightly richer on light bg for crisp contrast
      const loCol: [number, number, number] = isDark ? [0.55, 0.50, 0.42] : [0.52, 0.42, 0.30]
      const hiCol: [number, number, number] = isDark ? [0.98, 0.94, 0.86] : [0.91, 0.82, 0.67]
      return { isDark, bg, wrapCol, glassCol, loCol, hiCol }
    }
    let theme = readTheme()
    const onTheme = () => {
      theme = readTheme()
    }
    const mq = matchMedia('(prefers-color-scheme: dark)')
    mq.addEventListener('change', onTheme)
    const mo = new MutationObserver(onTheme)
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] })

    const drawCubes = (
      g: GpuRoomBuffers,
      proj: Float32Array,
      view: Float32Array,
      eye: [number, number, number],
      useTex: boolean,
    ) => {
      gl.enable(gl.DEPTH_TEST)
      gl.depthMask(true)
      gl.disable(gl.BLEND)
      gl.enable(gl.CULL_FACE)
      gl.cullFace(gl.BACK)

      gl.useProgram(cubeProg)
      gl.bindBuffer(gl.ARRAY_BUFFER, g.cubesBuf)
      const s = 10 * 4
      gl.enableVertexAttribArray(cubeLoc.aPos)
      gl.vertexAttribPointer(cubeLoc.aPos, 3, gl.FLOAT, false, s, 0)
      gl.enableVertexAttribArray(cubeLoc.aNorm)
      gl.vertexAttribPointer(cubeLoc.aNorm, 3, gl.FLOAT, false, s, 12)
      gl.enableVertexAttribArray(cubeLoc.aUv)
      gl.vertexAttribPointer(cubeLoc.aUv, 2, gl.FLOAT, false, s, 24)
      gl.enableVertexAttribArray(cubeLoc.aFull)
      gl.vertexAttribPointer(cubeLoc.aFull, 1, gl.FLOAT, false, s, 32)
      gl.enableVertexAttribArray(cubeLoc.aTile)
      gl.vertexAttribPointer(cubeLoc.aTile, 1, gl.FLOAT, false, s, 36)

      if (g.tex) {
        gl.activeTexture(gl.TEXTURE0)
        gl.bindTexture(gl.TEXTURE_2D, g.tex)
      }
      gl.uniform1i(cubeLoc.uTex, 0)
      gl.uniform1f(cubeLoc.uUseTex, useTex ? 1.0 : 0.0)
      gl.uniform1f(cubeLoc.uTexReady, g.texReady ? 1.0 : 0.0)
      gl.uniform3f(cubeLoc.uLoCol, theme.loCol[0], theme.loCol[1], theme.loCol[2])
      gl.uniform3f(cubeLoc.uHiCol, theme.hiCol[0], theme.hiCol[1], theme.hiCol[2])
      gl.uniform3f(cubeLoc.uEyePos, eye[0], eye[1], eye[2])
      gl.uniformMatrix4fv(cubeLoc.uProj, false, proj)
      gl.uniformMatrix4fv(cubeLoc.uView, false, view)

      gl.drawArrays(gl.TRIANGLES, 0, g.cubesCount)

      gl.disableVertexAttribArray(cubeLoc.aPos)
      gl.disableVertexAttribArray(cubeLoc.aNorm)
      gl.disableVertexAttribArray(cubeLoc.aUv)
      gl.disableVertexAttribArray(cubeLoc.aFull)
      gl.disableVertexAttribArray(cubeLoc.aTile)
    }

    const drawWrapFaces = (
      buf: WebGLBuffer,
      count: number,
      g: GpuRoomBuffers,
      proj: Float32Array,
      view: Float32Array,
      normMat: Float32Array,
      opts: { opaqueSkin: boolean; color: [number, number, number]; opacity: number },
    ) => {
      gl.enable(gl.DEPTH_TEST)
      gl.useProgram(wrapProg)
      gl.bindBuffer(gl.ARRAY_BUFFER, buf)
      const s = 9 * 4
      gl.enableVertexAttribArray(wrapLoc.aPos)
      gl.vertexAttribPointer(wrapLoc.aPos, 3, gl.FLOAT, false, s, 0)
      gl.enableVertexAttribArray(wrapLoc.aNorm)
      gl.vertexAttribPointer(wrapLoc.aNorm, 3, gl.FLOAT, false, s, 12)
      gl.enableVertexAttribArray(wrapLoc.aUv)
      gl.vertexAttribPointer(wrapLoc.aUv, 2, gl.FLOAT, false, s, 24)
      gl.enableVertexAttribArray(wrapLoc.aTile)
      gl.vertexAttribPointer(wrapLoc.aTile, 1, gl.FLOAT, false, s, 32)

      if (g.tex) {
        gl.activeTexture(gl.TEXTURE0)
        gl.bindTexture(gl.TEXTURE_2D, g.tex)
      }
      gl.uniform1i(wrapLoc.uTex, 0)
      gl.uniform1f(wrapLoc.uTexReady, g.texReady ? 1.0 : 0.0)
      gl.uniform1f(wrapLoc.uMode, opts.opaqueSkin ? 1.0 : 0.0)
      gl.uniform3f(wrapLoc.uColor, opts.color[0], opts.color[1], opts.color[2])
      gl.uniform1f(wrapLoc.uOpacity, opts.opacity)
      gl.uniform1f(wrapLoc.uIsDark, theme.isDark ? 1.0 : 0.0)
      gl.uniformMatrix4fv(wrapLoc.uProj, false, proj)
      gl.uniformMatrix4fv(wrapLoc.uView, false, view)
      gl.uniformMatrix3fv(wrapLoc.uNormMat, false, normMat)

      if (opts.opaqueSkin) {
        gl.depthMask(true)
        gl.disable(gl.BLEND)
        gl.enable(gl.CULL_FACE)
        gl.cullFace(gl.BACK)
        gl.drawArrays(gl.TRIANGLES, 0, count)
      } else {
        // Gallery translucent wireframe membrane: DoubleSide, depthWrite off, polygonOffset to prevent z-fighting
        gl.depthMask(false)
        gl.enable(gl.BLEND)
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
        gl.enable(gl.POLYGON_OFFSET_FILL)
        gl.polygonOffset(-2, -2)
        // Draw back faces first, then front faces for clean glass depth ordering!
        gl.enable(gl.CULL_FACE)
        gl.cullFace(gl.FRONT)
        gl.drawArrays(gl.TRIANGLES, 0, count)
        gl.cullFace(gl.BACK)
        gl.drawArrays(gl.TRIANGLES, 0, count)
        gl.disable(gl.POLYGON_OFFSET_FILL)
        gl.depthMask(true)
        gl.disable(gl.BLEND)
      }

      gl.disableVertexAttribArray(wrapLoc.aPos)
      gl.disableVertexAttribArray(wrapLoc.aNorm)
      gl.disableVertexAttribArray(wrapLoc.aUv)
      gl.disableVertexAttribArray(wrapLoc.aTile)
    }

    const drawGridFrame = (g: GpuRoomBuffers, proj: Float32Array, view: Float32Array) => {
      gl.enable(gl.DEPTH_TEST)
      gl.depthMask(false)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
      gl.useProgram(lineProg)
      gl.bindBuffer(gl.ARRAY_BUFFER, g.frameBuf)
      gl.enableVertexAttribArray(lineLoc.aPos)
      gl.vertexAttribPointer(lineLoc.aPos, 3, gl.FLOAT, false, 0, 0)
      gl.uniformMatrix4fv(lineLoc.uProj, false, proj)
      gl.uniformMatrix4fv(lineLoc.uView, false, view)
      if (theme.isDark) gl.uniform4f(lineLoc.uLineCol, 0.96, 0.79, 0.55, 0.24)
      else gl.uniform4f(lineLoc.uLineCol, 0.45, 0.38, 0.30, 0.22)
      gl.drawArrays(gl.LINES, 0, 24)
      gl.disableVertexAttribArray(lineLoc.aPos)
      gl.depthMask(true)
      gl.disable(gl.BLEND)
    }

    let last = performance.now()
    const frame = (now: number) => {
      if (dead) return
      const dt = Math.max(0, Math.min(0.05, (now - last) / 1000))
      last = now

      const S = stateRef.current
      if (S.onScreen && S.playing && !S.drag) S.yaw += dt * 0.22

      const wantZoom = S.stage === 'glass' ? 1.42 : 1.0
      S.zoom += (wantZoom - S.zoom) * (1 - Math.exp(-dt * 5.2))

      const activeRoom = data.rooms.find((r) => r.key === S.roomKey) ?? data.rooms[0]
      const gBuf = getGpuRoom(activeRoom)

      const dpr = Math.min(2, devicePixelRatio || 1)
      const w = cv.clientWidth || 680
      const h = Math.round(Math.min(480, Math.max(350, w * 0.58)))
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
        cv.width = Math.round(w * dpr)
        cv.height = Math.round(h * dpr)
        cv.style.height = `${h}px`
      }

      gl.viewport(0, 0, cv.width, cv.height)
      gl.clearColor(theme.bg[0], theme.bg[1], theme.bg[2], 1.0)
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)

      // Gallery 32-degree perspective camera framed cleanly around the room
      const fovRad = (32 * Math.PI) / 180
      const aspect = w / h
      const dist = ((gBuf.span * 1.18 * S.zoom) / Math.tan(fovRad / 2)) / Math.min(1, aspect * 0.92)
      const proj = makePerspective(fovRad, aspect, 0.2, 200)
      const { view, normMat, eye } = makeOrbitView(dist, S.yaw, S.pitch)

      if (S.stage === 'cells') {
        // Stage 1: Proper bevelled 3D leaf cubes inside faint g^3 reference box
        drawCubes(gBuf, proj, view, eye, false)
        drawGridFrame(gBuf, proj, view)
      } else if (S.stage === 'wrap') {
        // Stage 2: Proper bevelled 3D leaf cubes INSIDE the gallery translucent wireframe shrink-wrap!
        drawCubes(gBuf, proj, view, eye, false)
        drawWrapFaces(gBuf.tightBuf, gBuf.tightCount, gBuf, proj, view, normMat, {
          opaqueSkin: false,
          color: theme.wrapCol,
          opacity: theme.isDark ? 0.16 : 0.14,
        })
      } else if (S.stage === 'skin') {
        // Stage 3: Tight outer picture skin dressed in real room photos
        drawWrapFaces(gBuf.tightBuf, gBuf.tightCount, gBuf, proj, view, normMat, {
          opaqueSkin: true,
          color: theme.wrapCol,
          opacity: 1.0,
        })
      } else {
        // Stage 4: Textured proper bevelled 3D leaf cubes INSIDE the +2-cell gallery glass room wireframe!
        drawCubes(gBuf, proj, view, eye, true)
        drawWrapFaces(gBuf.roomBuf, gBuf.roomCount, gBuf, proj, view, normMat, {
          opaqueSkin: false,
          color: theme.glassCol,
          opacity: theme.isDark ? 0.11 : 0.09,
        })
      }

      raf = requestAnimationFrame(frame)
    }

    raf = requestAnimationFrame(frame)
    return () => {
      dead = true
      cancelAnimationFrame(raf)
      mq.removeEventListener('change', onTheme)
      mo.disconnect()
      for (const k of Object.keys(gpuCache)) {
        const g = gpuCache[k]
        gl.deleteBuffer(g.cubesBuf)
        gl.deleteBuffer(g.tightBuf)
        gl.deleteBuffer(g.roomBuf)
        gl.deleteBuffer(g.frameBuf)
        if (g.tex) gl.deleteTexture(g.tex)
      }
      gl.deleteProgram(cubeProg)
      gl.deleteProgram(wrapProg)
      gl.deleteProgram(lineProg)
      gl.deleteShader(cvs)
      gl.deleteShader(cfs)
      gl.deleteShader(wvs)
      gl.deleteShader(wfs)
      gl.deleteShader(lvs)
      gl.deleteShader(lfs)
    }
  }, [data])

  const down = (e: React.PointerEvent) => {
    ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
    stateRef.current.drag = {
      x: e.clientX,
      y: e.clientY,
      yaw: stateRef.current.yaw,
      pitch: stateRef.current.pitch,
    }
  }
  const move = (e: React.PointerEvent) => {
    const d = stateRef.current.drag
    if (!d) return
    stateRef.current.yaw = d.yaw - (e.clientX - d.x) * 0.008
    stateRef.current.pitch = Math.max(-1.05, Math.min(1.05, d.pitch + (e.clientY - d.y) * 0.008))
  }
  const up = () => {
    stateRef.current.drag = null
  }

  const room = data?.rooms.find((r) => r.key === roomKey) ?? data?.rooms[0] ?? null
  if (failed) return <div className="arr-missing">Could not load room geometry ({failed}).</div>
  if (!data || !room) return <div className="arr-missing" ref={wrapRef}>Loading real 104M room geometry…</div>

  const addedCount = room.hullCount - room.ownCount
  const stageSay: Record<StageKey, { head: string; body: string }> = {
    cells: {
      head: `${fmt(room.ownCount)} occupied interior cells on a ${room.g}³ grid.`,
      body: `Each rounded cube is one occupied leaf cell inside “${room.name}” (${fmt(room.count)} images), bigger and paler where more images sit. Real rooms are bent and sometimes broken into separate pieces (${room.pieces} ${room.pieces === 1 ? 'piece' : 'pieces'} here), not neat spheres.`,
    },
    wrap: {
      head: `Closed and bridged shrink-wrap (${fmt(room.ownCount)} leaf cubes inside ${fmt(room.tightFaceCount)} outer wireframe squares).`,
      body:
        room.bridges > 0
          ? `A round-probe closing (radius ${room.closeRadius}) fills surface dents while keeping bends intact, and ${room.bridges} shortest one-cell ${room.bridges === 1 ? 'bridge ties' : 'bridges tie'} the ${room.pieces} pieces together into a single translucent wireframe shell (+${fmt(addedCount)} closing and bridge cells).`
          : `A round-probe closing (radius ${room.closeRadius}) fills surface dents and internal pockets (+${fmt(addedCount)} cells) while keeping the room’s bent silhouette intact, without convex-hull bloat.`,
    },
    skin: {
      head: `Tight outer skin: ${fmt(room.tightFaceCount)} exposed squares dressed in real room photos.`,
      body: `Flooding open space from outside discards every internal wall and keeps only the outward-facing unit squares. Each square shows a sampled thumbnail from this room, which is what you see flying across the map.`,
    },
    glass: {
      head: `Inside the glass room (+2 cells of air, ${fmt(room.roomFaceCount)} outer glass panes).`,
      body: `Breaching the picture skin puts you inside a translucent wireframe glass shell padded two cells beyond the closed shape. You fly freely among the room’s ${fmt(room.ownCount)} interior photo cubes while still seeing neighbouring rooms out through the walls.`,
    },
  }

  return (
    <div className="arr sw" ref={wrapRef}>
      <div className="arr-stage">
        <canvas
          ref={canvasRef}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          aria-label={`Interactive 3D shrink-wrap view of ${room.name}`}
        />
        <div className="arr-now">
          <b>{room.name}</b>
          <span>
            {fmt(room.count)} images · {room.g}³ grid · drag to orbit
          </span>
        </div>
      </div>

      <div className="sg-controls">
        <div className="sg-group">
          <button
            type="button"
            aria-pressed={!playing}
            onClick={() => setPlaying((p) => !p)}
          >
            {playing ? 'Pause' : 'Spin'}
          </button>
          {STAGES.map((st) => (
            <button
              type="button"
              key={st.key}
              aria-pressed={stage === st.key}
              onClick={() => setStage(st.key)}
            >
              {st.label}
            </button>
          ))}
        </div>
      </div>

      <div className="sg-controls sw-rooms">
        <div className="sg-group">
          {data.rooms.map((rm) => (
            <button
              type="button"
              key={rm.key}
              aria-pressed={rm.key === room.key}
              onClick={() => setRoomKey(rm.key)}
            >
              {rm.short}
              {rm.bridges > 0 ? ` (${rm.bridges} ${rm.bridges === 1 ? 'bridge' : 'bridges'})` : ''}
            </button>
          ))}
        </div>
      </div>

      <p className="sg-say">
        <b>{stageSay[stage].head}</b> {stageSay[stage].body}
      </p>
    </div>
  )
}
