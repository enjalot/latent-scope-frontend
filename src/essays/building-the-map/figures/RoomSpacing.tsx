import { useEffect, useMemo, useRef, useState } from 'react'
import type { FigureProps } from './registry'
import { bool, num } from '../../runtime/lib/params'
import { reducedMotion, useOnScreen } from './lib/useOnScreen'
import './arrivals.css'
import './step-guide.css'
import { Legend } from './kit/marks'

// Dedicated 2-D UMAP cluster-spacing figure for Section "What stays the same when the map grows".
// Runs the exact `space_rooms` overlap-removal + home-spring algorithm:
//   - Raw map positions: 22 existing UMAP clusters sit densely packed.
//   - Spread-out layout (before arrivals): each room's radius is padded (scale * gap) and rooms nudge apart.
//   - After new rooms arrive: 2 near-novel rooms dock inside beside existing clusters (held steady by home spring),
//     while 3 far-novel rooms seed around the outer outskirts without disturbing the interior.
export const DEFAULTS = {
  stage: 0, // starts at 0 and animates through 0 -> 1 -> 2 only once scrolled into view
  homeSpring: true,
  scale: 1.45,
  gap: 1.25,
}
export const PARAM_HINTS = {
  stage: { min: 0, max: 2, step: 1 },
  scale: { min: 1.1, max: 1.8, step: 0.05 },
  gap: { min: 1.0, max: 1.5, step: 0.05 },
}

const W = 720
const H = 410
type V2 = [number, number]

function makeRng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

function gauss(r: () => number) {
  return Math.sqrt(-2 * Math.log(1 - r() + 1e-9)) * Math.cos(6.2831853 * r())
}

// Exact 2-D port of `space_rooms_gpu` (r3_c4_whole_recipe.py:143-195)
function spaceRooms2D(
  init: V2[],
  radii: number[],
  opts: {
    scale: number
    gap: number
    fixedMask?: boolean[]
    springWeight: number
    homeTargets?: V2[]
    maxIter?: number
  },
): V2[] {
  const n = init.length
  const pos: V2[] = init.map((p) => [p[0], p[1]])
  const orig: V2[] = (opts.homeTargets ?? init).map((p) => [p[0], p[1]])
  const rad = radii.map((r) => r * opts.scale)
  const fm = opts.fixedMask ?? new Array<boolean>(n).fill(false)
  const spr = opts.springWeight
  const alpha = spr > 0 ? 1 / (1 + 4 * spr) : 0.5
  const maxIter = opts.maxIter ?? 280

  for (let it = 0; it < maxIter; it++) {
    const sx = new Float64Array(n)
    const sy = new Float64Array(n)
    let anyOverlap = false

    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const dx = pos[i][0] - pos[j][0]
        const dy = pos[i][1] - pos[j][1]
        const dist = Math.hypot(dx, dy)
        const minD = (rad[i] + rad[j]) * opts.gap
        const ov = minD - dist
        if (ov <= 0) continue
        anyOverlap = true
        const sd = Math.max(dist, 1e-6)
        const wij = spr > 0 ? (fm[i] && !fm[j] ? alpha : !fm[i] && fm[j] ? 1 - alpha : 0.5) : 0.5
        const wji = 1 - wij
        const ux = dx / sd
        const uy = dy / sd
        sx[i] += ux * ov * wij
        sy[i] += uy * ov * wij
        sx[j] -= ux * ov * wji
        sy[j] -= uy * ov * wji
      }
    }
    if (!anyOverlap) break

    for (let i = 0; i < n; i++) {
      const cap = Math.max(rad[i], 1e-4) * 0.5
      const step = Math.hypot(sx[i], sy[i])
      const sh = step > cap ? cap / step : 1
      pos[i][0] += sx[i] * sh
      pos[i][1] += sy[i] * sh
      if (spr > 0 && fm[i]) {
        pos[i][0] += spr * 0.25 * (orig[i][0] - pos[i][0])
        pos[i][1] += spr * 0.25 * (orig[i][1] - pos[i][1])
      }
    }
  }
  return pos
}

type ClusterDef = {
  id: number
  isNew: boolean
  isOutskirt: boolean
  colorVar: string
  raw: V2
  rad: number
  dots: V2[] // local offsets relative to cluster centre
}

function buildSpacingSim(scale: number, gap: number) {
  const r = makeRng(4207)

  // 22 existing UMAP clusters arranged organically in a tight manifold cloud near canvas centre
  const rawExisting: [number, number, number][] = [
    [220, 140, 16], [262, 118, 15], [308, 114, 17], [352, 126, 15], [398, 118, 16],
    [445, 134, 15], [486, 160, 16], [202, 186, 17], [248, 176, 16], [292, 166, 18],
    [336, 174, 17], [380, 170, 16], [428, 182, 17], [476, 206, 15], [218, 232, 15],
    [264, 224, 17], [312, 220, 18], [358, 226, 16], [404, 234, 17], [452, 248, 16],
    [284, 268, 15], [340, 272, 16],
  ]

  // 5 new arriving rooms:
  //   - 2 near-novel rooms dock INSIDE beside related existing rooms (testing the home spring!)
  //   - 3 far-novel rooms seed cleanly OUTSIDE on the coastal outskirts (NW, NE, SW)
  const rawNew: [number, number, number, string, boolean][] = [
    [298, 154, 16, 'var(--set-0)', false], // near-novel interior dock (e.g. engravings)
    [372, 200, 15, 'var(--set-4)', false], // near-novel interior dock (e.g. vintage film)
    [108, 96,  16, 'var(--set-5)', true],  // far-novel coastal island NW (e.g. galaxies)
    [575, 102, 16, 'var(--set-2)', true],  // far-novel coastal island NE (e.g. histology)
    [138, 308, 17, 'var(--set-1)', true],  // far-novel coastal island SW (e.g. microscopy)
  ]

  const makeDots = (rad: number, count: number): V2[] => {
    const out: V2[] = []
    while (out.length < count) {
      const dx = gauss(r) * rad * 0.44
      const dy = gauss(r) * rad * 0.44
      if (Math.hypot(dx, dy) < rad * 0.88) out.push([dx, dy])
    }
    return out
  }

  const clusters: ClusterDef[] = [
    ...rawExisting.map(([x, y, rad], i) => ({
      id: i,
      isNew: false,
      isOutskirt: false,
      colorVar: 'var(--map-old)',
      raw: [x, y] as V2,
      rad,
      dots: makeDots(rad, 16),
    })),
    ...rawNew.map(([x, y, rad, colorVar, isOutskirt], i) => ({
      id: rawExisting.length + i,
      isNew: true,
      isOutskirt,
      colorVar,
      raw: [x, y] as V2,
      rad,
      dots: makeDots(rad, 18),
    })),
  ]

  const nOld = rawExisting.length
  const oldRaw = clusters.slice(0, nOld).map((c) => c.raw)
  const oldRad = clusters.slice(0, nOld).map((c) => c.rad)

  // Stage 1: Spread-out layout of existing rooms BEFORE any arrivals (becomes Round-0 "home")
  const homeOld = spaceRooms2D(oldRaw, oldRad, { scale, gap, springWeight: 0, maxIter: 260 })

  // Place interior new rooms relative to their nearest existing rooms' spread-out home positions;
  // place far-novel outskirt islands cleanly beyond the spread-out map rim!
  const homeCenter: V2 = [
    homeOld.reduce((s, p) => s + p[0], 0) / nOld,
    homeOld.reduce((s, p) => s + p[1], 0) / nOld,
  ]
  const rawCenter: V2 = [
    oldRaw.reduce((s, p) => s + p[0], 0) / nOld,
    oldRaw.reduce((s, p) => s + p[1], 0) / nOld,
  ]
  const homeMaxR = Math.max(...homeOld.map((p, idx) => Math.hypot(p[0] - homeCenter[0], p[1] - homeCenter[1]) + oldRad[idx] * scale))
  const newStart: V2[] = clusters.slice(nOld).map((nc) => {
    if (nc.isOutskirt) {
      const dx = nc.raw[0] - rawCenter[0]
      const dy = nc.raw[1] - rawCenter[1]
      const len = Math.hypot(dx, dy) || 1
      const rOut = homeMaxR + nc.rad * scale * 2.1
      return [homeCenter[0] + (dx / len) * rOut, homeCenter[1] + (dy / len) * rOut] as V2
    }
    const nearest = oldRaw
      .map((p, idx) => ({ idx, d: Math.hypot(p[0] - nc.raw[0], p[1] - nc.raw[1]) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 3)
    const w = nearest.map((x) => 1 / Math.max(4, x.d))
    const ws = w.reduce((a, b) => a + b, 0)
    const shiftX = nearest.reduce((acc, x, k) => acc + (homeOld[x.idx][0] - oldRaw[x.idx][0]) * w[k], 0) / ws
    const shiftY = nearest.reduce((acc, x, k) => acc + (homeOld[x.idx][1] - oldRaw[x.idx][1]) * w[k], 0) / ws
    return [nc.raw[0] + shiftX, nc.raw[1] + shiftY] as V2
  })

  const allInit = [...homeOld, ...newStart]
  const allRad = clusters.map((c) => c.rad)
  const fixedMask = clusters.map((c) => !c.isNew)

  // Stage 2A: After arrivals WITH home spring (springWeight = 1.0)
  const afterSpring = spaceRooms2D(allInit, allRad, {
    scale,
    gap,
    fixedMask,
    springWeight: 1.0,
    homeTargets: allInit,
    maxIter: 300,
  })

  // Stage 2B: After arrivals WITHOUT spring (springWeight = 0.0, free drift)
  const afterFree = spaceRooms2D(allInit, allRad, {
    scale,
    gap,
    fixedMask,
    springWeight: 0.0,
    homeTargets: allInit,
    maxIter: 300,
  })

  // Fit all coordinates cleanly inside [pad, W-pad] x [pad, H-pad] using one shared transform
  const allPts = [...oldRaw, ...homeOld, ...afterSpring, ...afterFree]
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
  for (const [x, y] of allPts) {
    if (x < minX) minX = x
    if (x > maxX) maxX = x
    if (y < minY) minY = y
    if (y > maxY) maxY = y
  }
  const pad = 42
  const spanX = Math.max(1, maxX - minX)
  const spanY = Math.max(1, maxY - minY)
  const k = Math.min((W - 2 * pad) / spanX, (H - 2 * pad) / spanY)
  const ox = (W - spanX * k) / 2 - minX * k
  const oy = (H - spanY * k) / 2 - minY * k
  const tx = (p: V2): V2 => [p[0] * k + ox, p[1] * k + oy]

  const statsFor = (layout: V2[]) => {
    const disps = homeOld
      .map((h, i) => Math.hypot(layout[i][0] - h[0], layout[i][1] - h[1]) / oldRad[i])
      .sort((a, b) => a - b)
    const p50 = disps[Math.floor(disps.length * 0.5)] ?? 0
    const p95 = disps[Math.min(disps.length - 1, Math.floor(disps.length * 0.95))] ?? 0
    const max = disps[disps.length - 1] ?? 0
    return { p50, p95, max }
  }

  return {
    nOld,
    k,
    clusters: clusters.map((c, i) => ({
      ...c,
      rDraw: c.rad * k,
      dotsDraw: c.dots.map(([dx, dy]): V2 => [dx * k, dy * k]),
      posRaw: tx(c.raw),
      posHome: tx(allInit[i]),
      posSpring: tx(afterSpring[i]),
      posFree: tx(afterFree[i]),
    })),
    statsSpring: statsFor(afterSpring),
    statsFree: statsFor(afterFree),
  }
}

const STAGES = ['1. Raw map positions', '2. Spread-out layout', '3. After new rooms arrive']

export default function RoomSpacing(props: FigureProps) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const onScreen = useOnScreen(wrapRef, '0px')
  const scale = num(props.scale, DEFAULTS.scale)
  const gap = num(props.gap, DEFAULTS.gap)
  const initStage = Math.round(Math.min(2, Math.max(0, num(props.stage, DEFAULTS.stage))))
  const [stage, setStage] = useState(initStage)
  const [playing, setPlaying] = useState(() => !reducedMotion())
  const [homeSpring, setHomeSpring] = useState(bool(props.homeSpring, DEFAULTS.homeSpring))

  const sim = useMemo(() => buildSpacingSim(scale, gap), [scale, gap])

  // Smooth animation for stage (0..2) and spring toggle (0=free, 1=spring) — only ticks while in view
  const [stVal, setStVal] = useState(initStage)
  const [spVal, setSpVal] = useState(homeSpring ? 1 : 0)
  const animRef = useRef({ st: initStage, sp: homeSpring ? 1 : 0 })

  useEffect(() => {
    const targetSt = stage
    const targetSp = homeSpring ? 1 : 0
    if (reducedMotion()) {
      animRef.current = { st: targetSt, sp: targetSp }
      setStVal(targetSt)
      setSpVal(targetSp)
      return
    }
    if (!onScreen) return
    let raf = 0
    let last = performance.now()
    const tick = (now: number) => {
      const dt = Math.max(0, Math.min(0.05, (now - last) / 1000))
      last = now
      const a = animRef.current
      const dSt = targetSt - a.st
      const dSp = targetSp - a.sp
      if (Math.abs(dSt) > 0.003 || Math.abs(dSp) > 0.003) {
        a.st += Math.sign(dSt) * Math.min(Math.abs(dSt), dt * 2.0)
        a.sp += Math.sign(dSp) * Math.min(Math.abs(dSp), dt * 2.6)
        setStVal(a.st)
        setSpVal(a.sp)
        raf = requestAnimationFrame(tick)
      } else {
        a.st = targetSt
        a.sp = targetSp
        setStVal(targetSt)
        setSpVal(targetSp)
      }
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [stage, homeSpring, onScreen])

  // Auto-advance 0 -> 1 -> 2 only once the figure scrolls into view, then settle on stage 2
  useEffect(() => {
    if (!playing || !onScreen || reducedMotion()) return
    if (stage >= 2) {
      setPlaying(false)
      return
    }
    const id = setTimeout(() => setStage((s) => Math.min(2, s + 1)), 2200)
    return () => clearTimeout(id)
  }, [playing, onScreen, stage])

  const smooth = (u: number) => {
    const x = Math.max(0, Math.min(1, u))
    return x * x * (3 - 2 * x)
  }

  const spreadEase = smooth(stVal) // 0 -> 1: raw -> spread home
  const arriveEase = smooth(stVal - 1) // 0 -> 1: home -> after arrivals
  const spEase = smooth(spVal) // 0 = free drift, 1 = home spring

  const posOf = (c: (typeof sim.clusters)[0]): V2 => {
    const afterX = c.posFree[0] + (c.posSpring[0] - c.posFree[0]) * spEase
    const afterY = c.posFree[1] + (c.posSpring[1] - c.posFree[1]) * spEase
    if (c.isNew) {
      return [
        c.posHome[0] + (afterX - c.posHome[0]) * arriveEase,
        c.posHome[1] + (afterY - c.posHome[1]) * arriveEase,
      ]
    }
    const baseX = c.posRaw[0] + (c.posHome[0] - c.posRaw[0]) * spreadEase
    const baseY = c.posRaw[1] + (c.posHome[1] - c.posRaw[1]) * spreadEase
    return [baseX + (afterX - c.posHome[0]) * arriveEase, baseY + (afterY - c.posHome[1]) * arriveEase]
  }

  return (
    <div className="sg" ref={wrapRef}>
      <Legend
        items={[
          { mark: 'room', label: 'existing room' },
          { mark: 'ghost', label: 'its original home position' },
          { mark: 'room', color: 'var(--set-0)', label: 'new room, in its collection’s colour (2 dock inside, 3 seed islands on the rim)' },
        ]}
      />
      <svg
        className="sg-svg"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="2D UMAP layout of 22 existing rooms showing overlap removal as 2 near-novel rooms dock inside and 3 far-novel rooms seed around the outskirts"
      >
        {/* Ghost rings at each existing room's Round-0 home when arrivals are present */}
        {arriveEase > 0.05 &&
          sim.clusters.slice(0, sim.nOld).map((c) => {
            const [cx, cy] = posOf(c)
            const shiftPx = Math.hypot(cx - c.posHome[0], cy - c.posHome[1])
            return (
              <g key={`gh-${c.id}`} opacity={arriveEase}>
                <circle className="sg-ghost" cx={c.posHome[0]} cy={c.posHome[1]} r={c.rDraw} />
                {shiftPx > 2 && (
                  <line className="sg-tether" x1={c.posHome[0]} y1={c.posHome[1]} x2={cx} y2={cy} />
                )}
              </g>
            )
          })}

        {/* Existing rooms + their internal 2D UMAP point clouds */}
        {sim.clusters.slice(0, sim.nOld).map((c) => {
          const [cx, cy] = posOf(c)
          return (
            <g key={`old-${c.id}`} transform={`translate(${cx.toFixed(1)},${cy.toFixed(1)})`}>
              <circle className="sg-room" cx={0} cy={0} r={c.rDraw} />
              {c.dotsDraw.map(([dx, dy], j) => (
                <circle key={j} className="sg-old-pt" cx={dx} cy={dy} r={2} />
              ))}
            </g>
          )
        })}

        {/* Arriving new rooms */}
        {arriveEase > 0.02 &&
          sim.clusters.slice(sim.nOld).map((c) => {
            const [cx, cy] = posOf(c)
            return (
              <g
                key={`new-${c.id}`}
                transform={`translate(${cx.toFixed(1)},${cy.toFixed(1)})`}
                opacity={arriveEase}
              >
                <circle
                  className="sg-room-new"
                  cx={0}
                  cy={0}
                  r={c.rDraw}
                  fill={c.colorVar}
                  stroke={c.colorVar}
                />
                {c.dotsDraw.map(([dx, dy], j) => (
                  <circle key={j} cx={dx} cy={dy} r={2.2} fill={c.colorVar} fillOpacity={0.85} />
                ))}
              </g>
            )
          })}
      </svg>

      <div className="sg-controls">
        <button
          type="button"
          onClick={() => {
            if (playing) {
              setPlaying(false)
            } else {
              if (stage >= 2) setStage(0)
              setPlaying(true)
            }
          }}
        >
          {playing ? 'Pause' : 'Play'}
        </button>
        <div className="sg-group">
          {STAGES.map((label, i) => (
            <button
              type="button"
              key={label}
              aria-pressed={stage === i}
              onClick={() => {
                setPlaying(false)
                setStage(i)
              }}
            >
              {label}
            </button>
          ))}
        </div>
        {stage === 2 && (
          <div className="sg-group">
            <span className="sg-group-label">spring</span>
            <button type="button" aria-pressed={homeSpring} onClick={() => setHomeSpring(true)}>
              Home spring (on)
            </button>
            <button type="button" aria-pressed={!homeSpring} onClick={() => setHomeSpring(false)}>
              No spring (drift)
            </button>
          </div>
        )}
      </div>

      <p className="sg-say">
        {stage === 0 ? (
          <>
            <b>Raw map positions.</b> Clusters sit tight against one another, too close to fly between cleanly.
          </>
        ) : stage === 1 ? (
          <>
            <b>Spread-out layout before arrivals.</b> Each room’s radius is padded for breathing room and overlapping rooms
            are nudged apart; these positions become every existing room’s home.
          </>
        ) : homeSpring ? (
          <>
            <b>Home spring on.</b> Far-novel rooms settle around the outer rim with zero disruption, while the two
            near-novel rooms nudge into interior gaps as the home spring keeps nearby existing rooms tethered close to
            their dashed home rings.
          </>
        ) : (
          <>
            <b>No spring.</b> Even with far-novel rooms out on the rim, removing the restoring spring lets the two
            interior arrivals shove nearby existing rooms noticeably away from their dashed home rings.
          </>
        )}
      </p>
    </div>
  )
}
