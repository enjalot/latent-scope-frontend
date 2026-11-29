import { useMemo, useRef, useState } from 'react'
import type { FigureProps } from './registry'
import {
  CLUSTER_COLORS,
  Legend,
  OLD,
  makeRng,
  pxScale,
  useBoxWidth,
  type V2,
} from './kit/marks'
import { str } from '../../runtime/lib/params'
import './kit/kit.css'
import './MapStability.css'

export const DEFAULTS = { mode: 'transform' }

type Mode = 'transform' | 'register' | 'scratch'

const W = 680
const H = 340

type Pt = {
  id: number
  isNew: boolean
  isEmerging: boolean
  base: V2
  transform: V2
  register: V2
  scratch: V2
}

type Landmark = {
  label: string
  base: V2
  rad: number
}

const LANDMARKS: Landmark[] = [
  { label: 'Wordplay', base: [158, 110], rad: 54 },
  { label: 'Animals', base: [344, 88], rad: 48 },
  { label: 'Food & Drink', base: [524, 118], rad: 52 },
  { label: 'Work & Office', base: [192, 248], rad: 52 },
  { label: 'Science & Tech', base: [478, 250], rad: 50 },
]

// Closed-form 2D similarity Procrustes: maps src -> tgt minimizing sum ||s R src + t - tgt||^2
function fitSimilarity2D(src: V2[], tgt: V2[]): (p: V2) => V2 {
  const n = src.length
  let mx = 0
  let my = 0
  let tx = 0
  let ty = 0
  for (let i = 0; i < n; i++) {
    mx += src[i][0]
    my += src[i][1]
    tx += tgt[i][0]
    ty += tgt[i][1]
  }
  mx /= n
  my /= n
  tx /= n
  ty /= n

  let a = 0
  let b = 0
  let denom = 0
  for (let i = 0; i < n; i++) {
    const sx = src[i][0] - mx
    const sy = src[i][1] - my
    const dx = tgt[i][0] - tx
    const dy = tgt[i][1] - ty
    a += sx * dx + sy * dy
    b += sx * dy - sy * dx
    denom += sx * sx + sy * sy
  }
  const s = Math.hypot(a, b) / Math.max(denom, 1e-9)
  const cos = a / Math.max(Math.hypot(a, b), 1e-9)
  const sin = b / Math.max(Math.hypot(a, b), 1e-9)

  return (p: V2): V2 => {
    const x = p[0] - mx
    const y = p[1] - my
    return [tx + s * (cos * x - sin * y), ty + s * (sin * x + cos * y)]
  }
}

function buildStabilityScene() {
  const r = makeRng(9091)
  const gauss = () =>
    Math.sqrt(-2 * Math.log(1 - r() + 1e-9)) * Math.cos(Math.PI * 2 * r())

  const rawOld: V2[] = []
  LANDMARKS.forEach((lm) => {
    let count = 0
    while (count < 28) {
      const dx = gauss() * lm.rad * 0.44
      const dy = gauss() * lm.rad * 0.44
      if (Math.hypot(dx, dy) < lm.rad * 0.88) {
        rawOld.push([lm.base[0] + dx, lm.base[1] + dy])
        count++
      }
    }
  })

  // Unconstrained fresh UMAP refit: rotated ~114 deg, mirrored, slightly rescaled + local jitter
  const cx = W / 2
  const cy = H / 2
  const ang = (114 * Math.PI) / 180
  const ca = Math.cos(ang)
  const sa = Math.sin(ang)
  const scratchTransform = (p: V2, jitter: number): V2 => {
    const x = (p[0] - cx) * 0.82
    const y = -(p[1] - cy) * 0.88 // reflection!
    const rx = ca * x - sa * y
    const ry = sa * x + ca * y
    return [
      Math.max(36, Math.min(W - 36, cx + rx * 0.92 + gauss() * jitter)),
      Math.max(30, Math.min(H - 30, cy + ry * 0.72 + gauss() * jitter)),
    ]
  }

  // AlignedUMAP refit (before registration): slight rotation (18 deg) + local relaxation around emerging cluster
  const emergingCenter: V2 = [342, 206]
  const aAng = (18 * Math.PI) / 180
  const aca = Math.cos(aAng)
  const asa = Math.sin(aAng)
  const preReg = (p: V2, jitter: number): V2 => {
    // Gentle push away from emerging cluster center
    const dx = p[0] - emergingCenter[0]
    const dy = p[1] - emergingCenter[1]
    const d = Math.hypot(dx, dy)
    const push = d < 95 && d > 1 ? ((95 - d) / 95) * 9 : 0
    const px = p[0] + (dx / Math.max(d, 1)) * push + gauss() * jitter
    const py = p[1] + (dy / Math.max(d, 1)) * push + gauss() * jitter
    const x = (px - cx) * 1.04
    const y = (py - cy) * 1.04
    return [cx + aca * x - asa * y + 12, cy + asa * x + aca * y - 8]
  }

  const alignedOldRaw = rawOld.map((p) => preReg(p, 3.8))
  // Honest least-squares similarity registration on the shared prefix
  const simFit = fitSimilarity2D(alignedOldRaw, rawOld)

  const pts: Pt[] = rawOld.map((p, i) => ({
    id: i,
    isNew: false,
    isEmerging: false,
    base: p,
    transform: p, // verbatim copy: 0.00 drift!
    register: simFit(alignedOldRaw[i]),
    scratch: scratchTransform(p, 11),
  }))

  // 25 familiar daily arrivals joining existing landmarks
  for (let i = 0; i < 25; i++) {
    const lm = LANDMARKS[i % LANDMARKS.length]
    const a = r() * Math.PI * 2
    const rad = Math.sqrt(r()) * lm.rad * 0.65
    const base: V2 = [lm.base[0] + Math.cos(a) * rad, lm.base[1] + Math.sin(a) * rad]
    const pre = preReg(base, 4.5)
    pts.push({
      id: pts.length,
      isNew: true,
      isEmerging: false,
      base,
      transform: base,
      register: simFit(pre),
      scratch: scratchTransform(base, 11),
    })
  }

  // 20 rows from an emerging new topic: compressed slightly under frozen transform, opens cleanly on aligned refit
  for (let i = 0; i < 20; i++) {
    const a = r() * Math.PI * 2
    const rad = Math.sqrt(r())
    const tight: V2 = [emergingCenter[0] + Math.cos(a) * rad * 15, emergingCenter[1] + Math.sin(a) * rad * 13]
    const opened: V2 = [emergingCenter[0] + Math.cos(a) * rad * 34, emergingCenter[1] + Math.sin(a) * rad * 28]
    const pre = preReg(opened, 2)
    pts.push({
      id: pts.length,
      isNew: true,
      isEmerging: true,
      base: tight,
      transform: tight,
      register: simFit(pre),
      scratch: scratchTransform(opened, 10),
    })
  }

  const medianDrift = (mode: Mode) => {
    const oldPts = pts.filter((p) => !p.isNew)
    const ds = oldPts
      .map((p) => Math.hypot(p[mode][0] - p.base[0], p[mode][1] - p.base[1]))
      .sort((a, b) => a - b)
    return ds[Math.floor(ds.length / 2)]
  }

  return {
    pts,
    drifts: {
      transform: medianDrift('transform'),
      register: medianDrift('register'),
      scratch: medianDrift('scratch'),
    },
  }
}

const SCENE = buildStabilityScene()

export default function MapStability(props: FigureProps) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const boxW = useBoxWidth(wrapRef, W)
  const init = str(props.mode, DEFAULTS.mode) as Mode
  const [mode, setMode] = useState<Mode>(
    init === 'transform' || init === 'register' || init === 'scratch' ? init : 'transform',
  )

  const px = pxScale(W, boxW)
  const driftPx = SCENE.drifts[mode]

  const say: Record<Mode, { head: string; body: string }> = {
    transform: {
      head: 'Daily --transform-from (0.0 px median drift).',
      body: 'Existing points are copied verbatim from umap-001 so every published landmark stays pixel-identical. New rows project through the saved reducer; familiar rows drop into existing clusters, while an emerging topic stays slightly tight until the next refit.',
    },
    register: {
      head: `Periodic --align --register-to (${driftPx.toFixed(1)} px median drift).`,
      body: 'AlignedUMAP lets the emerging topic open up into its own neighborhood, then a least-squares 2D similarity transform on the shared prefix locks rotation, scale, and reflection back onto the published frame.',
    },
    scratch: {
      head: `Refit from scratch (${driftPx.toFixed(0)} px median drift).`,
      body: 'Running fresh UMAP without alignment or registration rotates, mirrors, and reshuffles the map. Faint trails show existing points jumping across the canvas, breaking every reader’s spatial memory.',
    },
  }

  return (
    <div className="sg ls-stab" ref={wrapRef}>
      <Legend
        items={[
          { mark: 'dot', color: OLD, label: 'existing published row' },
          { mark: 'dot', color: CLUSTER_COLORS[1], label: 'new row (familiar)' },
          { mark: 'dot', color: CLUSTER_COLORS[2], label: 'new row (emerging topic)' },
          { mark: 'region', color: OLD, dashed: true, label: 'published landmark frame' },
        ]}
      />

      <svg
        className="sg-svg"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Comparison of map coordinate stability under ${mode}: median existing-point drift is ${driftPx.toFixed(1)} pixels`}
      >
        {/* Published landmark reference outlines */}
        {LANDMARKS.map((lm) => (
          <g key={lm.label}>
            <circle
              className="kit-region"
              cx={lm.base[0]}
              cy={lm.base[1]}
              r={lm.rad}
              stroke={OLD}
              fill={OLD}
              strokeDasharray="4 3"
            />
            <text
              className="kit-svg-sub kit-halo"
              x={lm.base[0]}
              y={lm.base[1] - lm.rad - 6}
              textAnchor="middle"
              style={{ fontSize: px(13) }}
            >
              {lm.label}
            </text>
          </g>
        ))}

        {/* Emerging topic outline when aligned refit opens it */}
        {mode === 'register' && (
          <g>
            <circle
              className="kit-region"
              cx={342}
              cy={206}
              r={38}
              stroke={CLUSTER_COLORS[2]}
              fill={CLUSTER_COLORS[2]}
            />
            <text
              className="kit-svg-label kit-halo"
              x={342}
              y={206 + 38 + 15}
              textAnchor="middle"
              style={{ fontSize: px(13), fill: CLUSTER_COLORS[2] }}
            >
              Emerging topic
            </text>
          </g>
        )}

        {/* Drift trails for existing points when they move */}
        {mode !== 'transform' &&
          SCENE.pts
            .filter((p, i) => !p.isNew && i % 3 === 0)
            .map((p) => {
              const dst = p[mode]
              return (
                <line
                  key={`tr-${p.id}`}
                  className="ls-stab-trail"
                  x1={p.base[0]}
                  y1={p.base[1]}
                  x2={dst[0]}
                  y2={dst[1]}
                />
              )
            })}

        {/* Animated points */}
        {SCENE.pts.map((p) => {
          const dst = p[mode]
          const col = p.isEmerging ? CLUSTER_COLORS[2] : p.isNew ? CLUSTER_COLORS[1] : OLD
          return (
            <circle
              key={p.id}
              className="ls-stab-pt"
              r={p.isNew ? 3.8 : 2.9}
              fill={col}
              opacity={p.isNew ? 0.95 : 0.65}
              style={{ transform: `translate(${dst[0]}px, ${dst[1]}px)` }}
            />
          )
        })}

        <text className="kit-svg-sub kit-halo" x={12} y={H - 10} style={{ fontSize: px(13) }}>
          median existing-point drift: {driftPx.toFixed(1)} px
        </text>
      </svg>

      <div className="sg-controls">
        <div className="sg-group">
          <span className="sg-group-label">Update strategy</span>
          {(
            [
              ['transform', 'Daily --transform-from'],
              ['register', 'Periodic --align --register-to'],
              ['scratch', 'Refit from scratch'],
            ] as [Mode, string][]
          ).map(([id, label]) => (
            <button key={id} type="button" aria-pressed={mode === id} onClick={() => setMode(id)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <p className="sg-say">
        <b>{say[mode].head}</b> {say[mode].body}
      </p>
    </div>
  )
}
