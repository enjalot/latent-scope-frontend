import { useEffect, useRef, useState } from 'react'
import type { FigureProps } from './registry'
import { num, bool } from '../../runtime/lib/params'
import './arrivals.css'

// The real map, and seven collections arriving on it one after another.
// Data: public/data/map.{json,bin}, baked by scripts/bake.py from the local-surgery campaign's saved state
// (round 5, forward sequence, seed 0): a 70,000-image sample of the 19.3M originals and up to 7,000 images of each
// arriving collection, at the positions the method gave them. Nothing here is simulated except the flight itself:
// each point starts off to one side and travels to where it was placed.
export const DEFAULTS = {
  seconds: 7,      // how long one collection takes to arrive
  hold: 2.2,       // pause after each, seconds
  spin: 0.05,      // slow turn of the map, radians per second
  dot: 2.2,        // point size, CSS px
  autoplay: true,
}
export const PARAM_HINTS = { seconds: { min: 2, max: 20, step: 0.5 }, hold: { min: 0, max: 6, step: 0.2 }, spin: { min: 0, max: 0.3, step: 0.01 }, dot: { min: 1, max: 5, step: 0.1 } }

type SetInfo = { key: string; name: string; images: number; joined: number; joinedRooms: number; newRooms: number; inNew: number; sample: number; centre: number[]; reach: number }
type Meta = { original: { images: number; rooms: number; sample: number }; sets: SetInfo[] }

const VERT = `
attribute vec3 aTo, aFrom; attribute vec3 aInfo;            // aInfo: set (-1 = original), delay 0..1, joined 0|1
uniform mat4 uMat; uniform float uStep, uT, uSize; uniform vec3 uCol[8]; uniform vec3 uOld, uPale;
varying vec4 vCol;
void main(){
  float s = aInfo.x; vec3 p = aTo; float a = 1.; float size = uSize;
  if (s < -.5) { vCol = vec4(uOld, .68); size = uSize * .92; }
  else {
    vec3 c = uCol[int(s + .5)]; if (aInfo.z > .5) c = mix(c, uPale, .55);
    float t = s < uStep - .5 ? 1. : (s < uStep + .5 ? clamp((uT * 1.55 - aInfo.y) / .55, 0., 1.) : -1.);
    if (t < 0.) { a = 0.; } else { float e = t * t * (3. - 2. * t); vec3 bow = cross(normalize(aTo - aFrom + 1e-4), vec3(.3, 1., .2)) * sin(e * 3.14159) * .12;
      p = mix(aFrom, aTo, e) + bow; a = min(1., t * 8.); size = uSize * (1. + 1.4 * (1. - e)); }
    vCol = vec4(c, a);
  }
  gl_Position = uMat * vec4(p, 1.); gl_PointSize = size; if (a <= 0.) gl_Position = vec4(2., 2., 2., 1.);
}`
const FRAG = `precision mediump float; varying vec4 vCol;
void main(){ vec2 d = gl_PointCoord - .5; float r = dot(d, d); if (r > .25) discard; gl_FragColor = vec4(vCol.rgb, vCol.a * smoothstep(.25, .12, r)); }`

const rgb = (css: string): [number, number, number] => {
  const s = css.trim()
  const hex6 = s.match(/^#?([0-9a-f]{6})$/i)
  if (hex6) { const n = parseInt(hex6[1], 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255] }
  const hex3 = s.match(/^#?([0-9a-f]{3})$/i)
  if (hex3) { const h = hex3[1]; return [parseInt(h[0] + h[0], 16) / 255, parseInt(h[1] + h[1], 16) / 255, parseInt(h[2] + h[2], 16) / 255] }
  const m = s.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i)
  if (m) return [+m[1] / 255, +m[2] / 255, +m[3] / 255]
  return [0.45, 0.45, 0.52]
}
const fmt = (n: number) => n.toLocaleString('en-US')

export default function ArrivalsMap(props: FigureProps) {
  const seconds = num(props.seconds, DEFAULTS.seconds), hold = num(props.hold, DEFAULTS.hold), spin = num(props.spin, DEFAULTS.spin), dot = num(props.dot, DEFAULTS.dot), autoplay = bool(props.autoplay, DEFAULTS.autoplay)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [meta, setMeta] = useState<Meta | null>(null), [failed, setFailed] = useState(''), [step, setStep] = useState(0), [playing, setPlaying] = useState(autoplay)
  const live = useRef({ step: 0, t: 1, playing: autoplay, yaw: 0.6, drag: null as null | { x: number; yaw: number }, lastTouch: 0 })
  const cfg = useRef({ seconds, hold, spin, dot }); cfg.current = { seconds, hold, spin, dot }

  useEffect(() => {
    let dead = false, raf = 0
    const base = `${import.meta.env.BASE_URL}essays/building-the-map/`
    Promise.all([fetch(`${base}data/map.json`).then(r => r.json()), fetch(`${base}data/map.bin`).then(r => r.arrayBuffer())]).then(([m, buf]: [Meta, ArrayBuffer]) => {
      if (dead || !canvas.current) return
      setMeta(m)
      const nOld = m.original.sample, nNew = m.sets.reduce((a, s) => a + s.sample, 0), n = nOld + nNew
      const xyz = new Int16Array(buf, 0, n * 3), joined = new Uint8Array(buf, n * 6, nNew)
      const to = new Float32Array(n * 3), from = new Float32Array(n * 3), info = new Float32Array(n * 3)
      for (let i = 0; i < n * 3; i++) to[i] = xyz[i] / 32767
      for (let i = 0; i < nOld; i++) info[i * 3] = -1
      // every collection streams in from the same place, off to one side of the map: a thin ribbon, the first images at its head
      let k = nOld, seed = 7; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296)
      m.sets.forEach((s, si) => { for (let j = 0; j < s.sample; j++, k++) {
        const d = j / s.sample, a = rnd() * 6.283, r = 0.03 * Math.sqrt(rnd())
        from[k * 3] = 1.75 + d * 0.5 + Math.cos(a) * r; from[k * 3 + 1] = 1.05 + d * 0.25 + Math.sin(a) * r; from[k * 3 + 2] = 0.35 + (rnd() - 0.5) * 0.06
        info[k * 3] = si; info[k * 3 + 1] = d * 0.62; info[k * 3 + 2] = joined[k - nOld]
      } })
      // Opaque WebGL canvas cleared to --fig-bg avoids Safari's premultipliedAlpha:false compositing washout on grey points
      const gl = canvas.current.getContext('webgl', { antialias: true, alpha: false })
      if (!gl) { setFailed('This figure needs WebGL, which this browser has turned off.'); return }
      const sh = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader'); return s }
      const prog = gl.createProgram()!; gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(prog); gl.useProgram(prog)
      for (const [name, arr] of [['aTo', to], ['aFrom', from], ['aInfo', info]] as const) { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW); const loc = gl.getAttribLocation(prog, name); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0) }
      const U = (name: string) => gl.getUniformLocation(prog, name)
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.DEPTH_TEST)
      let bgCol: [number, number, number] = [1, 1, 1]
      const colours = () => { const cs = getComputedStyle(document.documentElement); const cols = new Float32Array(24); for (let i = 0; i < 7; i++) cols.set(rgb(cs.getPropertyValue(`--set-${i}`)), i * 3)
        gl.uniform3fv(U('uCol[0]'), cols); gl.uniform3fv(U('uOld'), rgb(cs.getPropertyValue('--map-old'))); gl.uniform3fv(U('uPale'), rgb(cs.getPropertyValue('--map-joined-mix')))
        bgCol = rgb(cs.getPropertyValue('--fig-bg')) }
      colours(); const mq = matchMedia('(prefers-color-scheme: dark)'); mq.addEventListener('change', colours)
      // where the camera looks: the whole map before anything arrives, then toward each collection's new rooms
      const eye = { c: [0, 0, 0], d: 2.7 }
      let last = performance.now()
      const frame = (now: number) => {
        if (dead) return
        const dt = Math.max(0, Math.min(0.05, (now - last) / 1000)); last = now
        const L = live.current, C = cfg.current, cv = canvas.current!
        if (L.playing && !document.hidden) {
          if (L.step === 0) { L.t += dt / Math.max(0.5, C.hold); if (L.t >= 1) { L.step = 1; L.t = 0; setStep(1) } }
          else { L.t += dt / C.seconds; if (L.t >= 1 + C.hold / C.seconds) { if (L.step >= m.sets.length) { L.step = 0; L.t = 0; setStep(0) } else { L.step++; L.t = 0; setStep(L.step) } } }
        }
        if (!L.drag) L.yaw += dt * C.spin
        const s = L.step > 0 ? m.sets[L.step - 1] : null, want = s ? { c: s.centre.map(v => v * 0.55), d: Math.max(1.5, Math.min(2.4, s.reach * 3.4 + 1.1)) } : { c: [0, 0, 0], d: 2.7 }
        const ease = 1 - Math.exp(-dt * 1.6); for (let i = 0; i < 3; i++) eye.c[i] += (want.c[i] - eye.c[i]) * ease; eye.d += (want.d - eye.d) * ease
        const dpr = Math.min(2, devicePixelRatio || 1), w = cv.clientWidth, h = Math.round(Math.min(560, Math.max(300, w * 0.62)))
        if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); cv.style.height = `${h}px` }
        gl.viewport(0, 0, cv.width, cv.height); gl.clearColor(bgCol[0], bgCol[1], bgCol[2], 1); gl.clear(gl.COLOR_BUFFER_BIT)
        // view: orbit around eye.c at distance eye.d, tilted 20 degrees; then a 40-degree perspective
        const cy = Math.cos(L.yaw), sy = Math.sin(L.yaw), tilt = 0.35, ct = Math.cos(tilt), st = Math.sin(tilt), f = 1 / Math.tan(0.35), asp = w / h, near = 0.1, far = 12
        const R = [cy, 0, -sy, sy * st, ct, cy * st, sy * ct, -st, cy * ct]            // rows: right, up, back
        const T = [-(R[0] * eye.c[0] + R[1] * eye.c[1] + R[2] * eye.c[2]), -(R[3] * eye.c[0] + R[4] * eye.c[1] + R[5] * eye.c[2]), -(R[6] * eye.c[0] + R[7] * eye.c[1] + R[8] * eye.c[2]) - eye.d]
        const A = (far + near) / (near - far), B = 2 * far * near / (near - far)
        const M = new Float32Array([f / asp * R[0], f * R[3], A * R[6], -R[6], f / asp * R[1], f * R[4], A * R[7], -R[7], f / asp * R[2], f * R[5], A * R[8], -R[8], f / asp * T[0], f * T[1], A * T[2] + B, -T[2]])
        gl.uniformMatrix4fv(U('uMat'), false, M); gl.uniform1f(U('uStep'), L.step - 1); gl.uniform1f(U('uT'), L.step === 0 ? 0 : Math.min(1, L.t)); gl.uniform1f(U('uSize'), C.dot * dpr)
        gl.drawArrays(gl.POINTS, 0, n)
        raf = requestAnimationFrame(frame)
      }
      raf = requestAnimationFrame(frame)
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) { live.current.playing = false; live.current.step = m.sets.length; live.current.t = 1; setPlaying(false); setStep(m.sets.length) }
    }).catch(e => setFailed(String(e.message || e)))
    return () => { dead = true; cancelAnimationFrame(raf) }
  }, [])

  const go = (k: number) => { const L = live.current; L.step = k; L.t = 0; L.playing = false; setStep(k); setPlaying(false) }
  const toggle = () => { const L = live.current; L.playing = !L.playing; if (L.playing && L.step >= (meta?.sets.length ?? 7) && L.t >= 1) { L.step = 0; L.t = 0; setStep(0) } setPlaying(L.playing) }
  // drag sideways to turn the map; an up-down swipe is left to the page
  const down = (e: React.PointerEvent) => { live.current.drag = { x: e.clientX, yaw: live.current.yaw } }
  const move = (e: React.PointerEvent) => { const d = live.current.drag; if (d) live.current.yaw = d.yaw + (e.clientX - d.x) * 0.006 }
  const up = () => { live.current.drag = null }

  if (failed) return <div className="arr"><div className="arr-missing">The map could not be drawn: {failed}</div></div>
  const s = meta && step > 0 ? meta.sets[step - 1] : null
  return (
    <div className="arr">
      <div className="arr-stage">
        <canvas ref={canvas} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={up} onPointerCancel={up} aria-label="The map in three dimensions, with new collections arriving on it" />
        <div className="arr-now">
          {!meta ? <b>loading the map…</b> : !s ? <><b>The map before anything arrives</b><span>{fmt(meta.original.images)} images in {fmt(meta.original.rooms)} rooms ({fmt(meta.original.sample)} drawn)</span></>
            : <><b style={{ color: `var(--set-${step - 1})` }}>{step}. {s.name}</b><span>{fmt(s.images)} images: {fmt(s.inNew)} form {s.newRooms} new rooms, {fmt(s.joined)} join {fmt(s.joinedRooms)} room{s.joinedRooms === 1 ? '' : 's'} that existed</span></>}
        </div>
        <div className="arr-legend"><span><i style={{ background: 'var(--map-old)' }} />already on the map</span>{s && <><span><i style={{ background: `var(--set-${step - 1})` }} />in a new room</span><span><i style={{ background: `color-mix(in srgb, var(--set-${step - 1}) 45%, var(--map-joined-mix))`, boxShadow: '0 0 0 1px var(--border)' }} />joined an existing room</span></>}</div>
      </div>
      <div className="arr-bar">
        <button type="button" className="arr-play" onClick={toggle}>{playing ? 'Pause' : 'Play'}</button>
        <button type="button" aria-pressed={step === 0} onClick={() => go(0)}>before</button>
        {meta?.sets.map((x, i) => <button type="button" key={x.key} aria-pressed={step === i + 1} onClick={() => { go(i + 1); live.current.playing = true; setPlaying(true) }}><i style={{ background: `var(--set-${i})` }} />{x.name}</button>)}
      </div>
    </div>
  )
}
