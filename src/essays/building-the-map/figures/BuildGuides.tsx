import { useMemo, useRef, useState } from 'react'
import type { FigureProps } from './registry'
import { Glyph } from '../../runtime/diagram/glyphs'
import { str } from '../../runtime/lib/params'
import { Centroid, Dot, KIND, Legend, OLD, makeRng, pxScale, useBoxWidth, type V2 } from './kit/marks'
import { STEPS } from './kit/steps'
import './step-guide.css'
import './build-guides.css'

// Conceptual illustrations for Part I ("Building the map"). All four draw with
// the marks in kit/marks.tsx: a dot is an image, a diamond is a centroid (a
// larger diamond is a coarser tier), and colour is the kind of picture.
//   1. ScaleTradeoff  — one projector vs local tiles vs the centroid ladder
//   2. CentroidLadder — the three tiers and the images, as stacked maps
//   3. LocalFrame     — snap vs naive average vs a local frame, vector space beside the map
//   4. ClientLookup   — 1M -> 50 -> 15 -> a coordinate

// ---------------------------------------------------------------------------
// 1. ScaleTradeoff
// ---------------------------------------------------------------------------
// Three kinds of picture (hue), each with three finer sub-kinds (shade). A good
// map keeps hues apart (continents) AND shades apart (close neighbours).
const shade = (c: string, k: number) =>
  k === 0 ? c : k === 1 ? `color-mix(in srgb, ${c} 45%, var(--fig-bg))` : `color-mix(in srgb, ${c} 60%, var(--text))`

type TPt = { p: V2; hue: number; sub: number }

const CONTINENTS: V2[] = [
  [58, 46],
  [164, 50],
  [110, 110],
]

function tradeoffPoints(mode: 'projector' | 'tiles' | 'ladder'): TPt[] {
  const r = makeRng(77)
  const out: TPt[] = []
  CONTINENTS.forEach((c, hue) => {
    for (let sub = 0; sub < 3; sub++) {
      const a0 = (sub / 3) * Math.PI * 2 + hue * 0.9
      const sc: V2 = [c[0] + Math.cos(a0) * 15, c[1] + Math.sin(a0) * 13]
      for (let i = 0; i < 9; i++) {
        const a = r() * Math.PI * 2
        const rad = Math.sqrt(r())
        let p: V2
        if (mode === 'projector') {
          // Right continent, but the sub-kinds are stirred together inside it.
          p = [c[0] + Math.cos(a) * rad * 27, c[1] + Math.sin(a) * rad * 23]
        } else {
          p = [sc[0] + Math.cos(a) * rad * 8.5, sc[1] + Math.sin(a) * rad * 7.5]
          // The third continent straddles a tile seam: each half is laid out on its own.
          if (mode === 'tiles' && hue === 2) p = p[0] < 110 ? [p[0] - 11, p[1] + 7] : [p[0] + 11, p[1] - 9]
        }
        out.push({ p, hue, sub })
      }
    }
  })
  return out
}

const TRADEOFF_PANELS = [
  {
    key: 'projector' as const,
    title: 'One neural projector',
    score: [true, false, true],
    note: 'Close neighbours blur together as the collection grows toward 100M.',
  },
  {
    key: 'tiles' as const,
    title: 'Independent local tiles',
    score: [true, true, false],
    note: 'Hard seams split groups in half and jump when you zoom across them.',
  },
  {
    key: 'ladder' as const,
    title: 'Centroid ladder',
    score: [true, true, true],
    note: 'UMAP lays out 32k anchors in under a minute; no neural training, no seams.',
  },
]
const CRITERIA = ['Broad continents', 'Close neighbours', 'No seams']

function Verdict({ ok }: { ok: boolean }) {
  return (
    <svg className="bg-verdict" viewBox="-8 -8 16 16" width={16} height={16} aria-hidden>
      {ok ? (
        <>
          <circle r={7} fill="var(--text)" />
          <path d="M-3.4,0.2L-1,2.7L3.6,-2.5" fill="none" stroke="var(--fig-bg)" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
        </>
      ) : (
        <>
          <circle r={6.3} fill="none" stroke="var(--text-2)" strokeWidth={1.4} />
          <path d="M-2.6,-2.6L2.6,2.6M2.6,-2.6L-2.6,2.6" fill="none" stroke="var(--text-2)" strokeWidth={1.5} strokeLinecap="round" />
        </>
      )}
    </svg>
  )
}

export function ScaleTradeoff() {
  const pts = useMemo(() => TRADEOFF_PANELS.map((p) => tradeoffPoints(p.key)), [])
  return (
    <div className="sg">
      <Legend
        items={[
          { mark: 'dot', color: KIND[0], label: 'an image; hue is its kind of picture' },
          { mark: 'dot', color: shade(KIND[0], 1), ring: KIND[0], label: 'shade is a finer sub-kind' },
          { mark: 'link', dashed: true, flat: true, label: 'tile seam' },
        ]}
      />
      <div className="bg-tri">
        {TRADEOFF_PANELS.map((p, pi) => (
          <div className="bg-card" key={p.key}>
            <p className="bg-card-title">{p.title}</p>
            <svg
              className="bg-mini-svg"
              viewBox="0 0 220 156"
              role="img"
              aria-label={`${p.title}: ${CRITERIA.map((c, i) => `${c} ${p.score[i] ? 'kept' : 'lost'}`).join(', ')}`}
            >
              {p.key === 'tiles' && (
                <g className="bg-seam">
                  <line x1={110} y1={6} x2={110} y2={150} />
                  <line x1={6} y1={80} x2={214} y2={80} />
                </g>
              )}
              {pts[pi].map((pt, i) => (
                <Dot key={i} x={pt.p[0]} y={pt.p[1]} r={3} color={shade(KIND[pt.hue], pt.sub)} />
              ))}
            </svg>
            <ul className="bg-score">
              {CRITERIA.map((c, i) => (
                <li key={c} data-ok={p.score[i]}>
                  <Verdict ok={p.score[i]} />
                  {c}
                </li>
              ))}
            </ul>
            <p className="bg-card-note">{p.note}</p>
          </div>
        ))}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// 2. CentroidLadder — the same map at four resolutions, stacked
// ---------------------------------------------------------------------------
export const LADDER_DEFAULTS = { tier: 'fine' }
type TierKey = 'coarse' | 'medium' | 'fine' | 'images'
const TIER_ORDER: TierKey[] = ['coarse', 'medium', 'fine', 'images']

const TIER_INFO: Record<TierKey, { button: string; name: string; how: string; step: string; say: string }> = {
  coarse: {
    button: '1. Coarse (32k)',
    name: '32k coarse centroids',
    how: '3D UMAP in under a minute',
    step: 'top',
    say: 'Only this coarse top ever gets a global 3D layout: 3D UMAP positions all 32,000 centroids directly in under a minute with no neural network to train, setting the broad continents of the map.',
  },
  medium: {
    button: '2. Medium (260k)',
    name: '260k medium centroids',
    how: 'each among its 15 nearest coarse',
    step: 'chain',
    say: 'Each medium centroid takes a position locally around its 15 nearest coarse centroids, splitting continents into distinct visual regions.',
  },
  fine: {
    button: '3. Fine (1M)',
    name: '1M fine centroids',
    how: 'each among its 15 nearest medium',
    step: 'chain',
    say: 'Each fine centroid chains under its 15 nearest medium centroids, giving roughly one fine centroid for every 100 images across the whole corpus.',
  },
  images: {
    button: '4. All 104M images',
    name: '104M images',
    how: 'each inside its nearest fine cell',
    step: 'place',
    say: 'Every image places independently inside its nearest fine centroid’s local neighbourhood. No global optimisation ever runs over 104 million rows.',
  },
}

// Every mark lives in plane coordinates (PLANE_W x PLANE_D, isotropic). Each rung draws the same
// plane through one affine transform, so diamonds and dots lie flat on its surface.
const PLANE_W = 412
const PLANE_D = 230

type LPt = { p: V2; hue: number; parents: number[]; weights: number[] }

function buildLadder() {
  const r = makeRng(404)
  const inside = (p: V2): V2 => [Math.max(14, Math.min(PLANE_W - 14, p[0])), Math.max(12, Math.min(PLANE_D - 12, p[1]))]
  const jitter = (c: V2, rad: number): V2 => {
    const a = r() * Math.PI * 2
    const d = Math.sqrt(r()) * rad
    return inside([c[0] + Math.cos(a) * d, c[1] + Math.sin(a) * d])
  }
  // Only the coarse top is laid out freely: a few centroids per kind of picture, spread over the map.
  const seeds: [number, number, number][] = [
    [26, 30, 0], [112, 22, 0], [70, 104, 0],
    [204, 34, 1], [300, 20, 1], [236, 112, 1],
    [388, 60, 2], [384, 204, 2], [316, 136, 2],
    [24, 204, 3], [128, 208, 3], [232, 206, 3],
  ]
  const coarse: LPt[] = seeds.map(([x, y, hue]) => ({ p: [x, y], hue, parents: [], weights: [] }))
  // Everything below sits at the weighted average of its three nearest centroids one tier up.
  // Each child aims at its own spot on the map (a jittered grid, so every tier covers the map evenly),
  // weights its three nearest parents by closeness, and lands at their average.
  const child = (target: V2, pool: LPt[]): LPt => {
    const near = pool
      .map((q, i) => ({ i, d: Math.hypot(q.p[0] - target[0], q.p[1] - target[1]) }))
      .sort((x, y) => x.d - y.d)
      .slice(0, 3)
    const raw = near.map((n) => 1 / Math.pow(n.d + 3, 1.5))
    const sum = raw.reduce((x, y) => x + y, 0)
    const weights = raw.map((w) => w / sum)
    const p: V2 = [0, 0]
    near.forEach((n, k) => {
      p[0] += weights[k] * pool[n.i].p[0]
      p[1] += weights[k] * pool[n.i].p[1]
    })
    return { p, hue: pool[near[0].i].hue, parents: near.map((n) => n.i), weights }
  }
  // `inset` keeps targets inside the tier above, so children do not pile up along its outline.
  const fill = (pool: LPt[], nx: number, ny: number, inset: number) => {
    const out: LPt[] = []
    for (let gy = 0; gy < ny; gy++)
      for (let gx = 0; gx < nx; gx++) {
        const cw = (PLANE_W - inset * 2) / nx
        const ch = (PLANE_D - inset * 1.3) / ny
        out.push(child([inset + (gx + 0.15 + r() * 0.7) * cw, inset * 0.65 + (gy + 0.15 + r() * 0.7) * ch], pool))
      }
    return out
  }
  const medium = fill(coarse, 7, 4, 34)
  const fine = fill(medium, 13, 7, 62)
  const images = fill(fine, 30, 16, 80)
  return [coarse, medium, fine, images]
}

const LADDER = buildLadder()
type Sel = { t: number; i: number }

// The example traced by default is one image and its own ancestors, so stepping through the
// rungs follows a single family. A reader's pick is carried the same way.
const LADDER_EXAMPLE: Sel = { t: 3, i: 255 }

// The same family seen at another rung: up through the heaviest parent (listed first),
// or down to a child that this mark leads.
function atRung(sel: Sel, rung: number): Sel {
  let { t, i } = sel
  while (t > rung) {
    i = LADDER[t][i].parents[0]
    t--
  }
  while (t < rung) {
    const below = LADDER[t + 1]
    let next = below.findIndex((q) => q.parents[0] === i)
    if (next < 0) next = below.findIndex((q) => q.parents.includes(i))
    if (next < 0) break
    i = next
    t++
  }
  return { t, i }
}

// The selected mark's lineage: its three parents, their parents, up to the coarse top.
function lineage(sel: Sel) {
  const nodes: Set<number>[] = [new Set(), new Set(), new Set(), new Set()]
  const links: { t: number; child: number; parent: number; w: number; gen: number }[] = []
  nodes[sel.t].add(sel.i)
  for (let t = sel.t; t >= 1; t--) {
    for (const i of nodes[t]) {
      const c = LADDER[t][i]
      c.parents.forEach((pi, k) => {
        nodes[t - 1].add(pi)
        links.push({ t, child: i, parent: pi, w: c.weights[k], gen: sel.t - t })
      })
    }
  }
  return { nodes, links }
}

export function CentroidLadder(props: FigureProps) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const boxW = useBoxWidth(wrapRef, 716)
  const narrow = boxW < 540
  const [tier, setTier] = useState<TierKey>(() => {
    const t = str(props.tier, LADDER_DEFAULTS.tier) as TierKey
    return TIER_ORDER.includes(t) ? t : 'fine'
  })
  const idx = TIER_ORDER.indexOf(tier)
  const [picked, setPicked] = useState<Sel | null>(null)
  const [hover, setHover] = useState<Sel | null>(null)
  const sel: Sel = hover && hover.t <= idx ? hover : atRung(picked ?? LADDER_EXAMPLE, idx)
  const line = useMemo(() => lineage(sel), [sel.t, sel.i])

  // Four copies of the plane, seen at a slant, top to bottom.
  const G = narrow
    ? { W: 360, labelH: 54, px: 8, PW: 296, SK: 48, PH: 74, gap: 12 }
    : { W: 716, labelH: 0, px: 232, PW: 412, SK: 64, PH: 84, gap: 26 }
  const pitch = G.labelH + G.PH + G.gap
  const H = pitch * 4 - G.gap + 8
  const px = pxScale(G.W, boxW)
  const planeY = (t: number) => 4 + t * pitch + G.labelH
  // Plane coordinates -> figure: scale across, squash in depth, shear toward the top edge.
  const sx = G.PW / PLANE_W
  const sy = G.PH / PLANE_D
  const sh = -G.SK / PLANE_D
  const matrix = (t: number) => `matrix(${sx} 0 ${sh} ${sy} ${G.px + G.SK} ${planeY(t)})`
  const project = (t: number, p: V2): V2 => [G.px + G.SK + p[0] * sx + p[1] * sh, planeY(t) + p[1] * sy]
  const sizes = [11, 7.4, 4.4]
  const dotR = 2.8

  // Pick the nearest mark on whichever revealed plane the pointer is over.
  const pick = (e: React.PointerEvent): Sel | null => {
    const svg = svgRef.current
    const ctm = svg?.getScreenCTM()
    if (!svg || !ctm) return null
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse())
    for (let t = idx; t >= 0; t--) {
      const v = (pt.y - planeY(t)) / sy
      const u = (pt.x - G.px - G.SK - v * sh) / sx
      if (u < -8 || u > PLANE_W + 8 || v < -8 || v > PLANE_D + 8) continue
      let best = -1
      let bd = Infinity
      LADDER[t].forEach((q, i) => {
        const d = Math.hypot(q.p[0] - u, q.p[1] - v)
        if (d < bd) {
          bd = d
          best = i
        }
      })
      return best >= 0 ? { t, i: best } : null
    }
    return null
  }

  const selName = ['coarse centroid', 'medium centroid', 'fine centroid', 'image'][sel.t]

  return (
    <div className="sg" ref={wrapRef}>
      <Legend
        items={[
          { mark: 'centroid', tier: 'coarse', color: KIND[0], label: 'centroid (larger is a coarser tier)' },
          { mark: 'dot', color: KIND[0], label: 'image' },
          { mark: 'link', color: 'var(--text)', label: 'lineage: sits at the weighted average of 3 centroids one tier up (15 in the real build); thicker is more weight' },
        ]}
      />
      <svg
        ref={svgRef}
        className="sg-svg bg-ladder"
        viewBox={`0 0 ${G.W} ${H}`}
        role="img"
        aria-label={`The centroid ladder drawn as four stacked maps, coarse on top, shown down to ${TIER_INFO[tier].name}. One ${selName} is traced up through the centroids it was placed from.`}
        onPointerMove={(e) => e.pointerType === 'mouse' && setHover(pick(e))}
        onPointerLeave={() => setHover(null)}
        onClick={(e) => {
          const s = pick(e as unknown as React.PointerEvent)
          if (s) setPicked(s)
        }}
      >
        {TIER_ORDER.map((k, t) => (
          <g key={k} transform={matrix(t)} opacity={t <= idx ? 1 : 0.38}>
            <rect className="bg-plane" width={PLANE_W} height={PLANE_D} data-active={t === idx} />
          </g>
        ))}

        {/* Lineage links, drawn between planes */}
        {line.links.map((l) => {
          const c = project(l.t, LADDER[l.t][l.child].p)
          const p = project(l.t - 1, LADDER[l.t - 1][l.parent].p)
          return (
            <line
              key={`${l.t}-${l.child}-${l.parent}`}
              className="bg-lineage"
              x1={c[0]}
              y1={c[1]}
              x2={p[0]}
              y2={p[1]}
              strokeWidth={0.7 + l.w * 2.6}
              opacity={[0.95, 0.5, 0.3][l.gen] ?? 0.3}
            />
          )
        })}

        {/* Marks, flat on each revealed plane */}
        {LADDER.map((pts, t) => {
          if (t > idx) return null
          return (
            <g key={t} transform={matrix(t)} className="bg-flat">
              {pts.map((q, i) => {
                const on = line.nodes[t].has(i)
                const isSel = sel.t === t && sel.i === i
                const col = KIND[q.hue]
                if (t === 3)
                  return <Dot key={i} x={q.p[0]} y={q.p[1]} r={isSel ? dotR * 2 : dotR} color={col} opacity={on ? 1 : 0.6} ring={isSel ? 'var(--text)' : undefined} />
                return (
                  <g key={i} opacity={on || t > sel.t ? 1 : 0.5}>
                    <Centroid x={q.p[0]} y={q.p[1]} r={sizes[t] * (isSel ? 1.25 : 1)} color={isSel ? 'var(--text)' : col} strong={on} />
                    {isSel && <Dot x={q.p[0]} y={q.p[1]} r={sizes[t] * 0.3} color={col} />}
                  </g>
                )
              })}
            </g>
          )
        })}
        {/* Rung labels last, with a halo, so a link never hides a name */}
        {TIER_ORDER.map((k, t) => {
          const info = TIER_INFO[k]
          const st = STEPS[info.step]
          const ly = narrow ? planeY(t) - G.labelH + 4 : planeY(t) + G.PH / 2 - px(20)
          const lx = narrow ? G.px : 10
          const ts = px(30)
          return (
            <g key={k} opacity={t <= idx ? 1 : 0.38} transform={`translate(${lx},${ly})`}>
              <rect className="bg-rung-tile" width={ts} height={ts} rx={ts * 0.23} />
              <g transform={`translate(${ts * 0.17},${ts * 0.17})`}>
                <Glyph name={st.icon} size={ts * 0.66} tone={st.tone} />
              </g>
              <text className="kit-svg-label bg-halo" x={ts + px(9)} y={px(12)} style={{ fontSize: px(15) }}>
                {info.name}
              </text>
              <text className="kit-svg-sub bg-halo" x={ts + px(9)} y={px(29)} style={{ fontSize: px(13) }}>
                {info.how}
              </text>
            </g>
          )
        })}
      </svg>

      <div className="sg-controls">
        <div className="sg-group">
          {TIER_ORDER.map((k) => (
            <button type="button" key={k} aria-pressed={tier === k} onClick={() => setTier(k)}>
              {TIER_INFO[k].button}
            </button>
          ))}
        </div>
      </div>

      <p className="sg-say">
        <b>{TIER_INFO[tier].name}.</b> {TIER_INFO[tier].say}{' '}
        <span className="bg-hint">
          Tracing one {selName}
          {sel.t > 0 ? ' up to the coarse top' : ''}. Click any centroid or image to trace another.
        </span>
      </p>
    </div>
  )
}

// ---------------------------------------------------------------------------
// 3. LocalFrame — where an image sits in vector space, and where it lands on the map
// ---------------------------------------------------------------------------
export const FRAME_DEFAULTS = { mode: 'local' }
type FrameMode = 'snap' | 'average' | 'local'

const FW = 320
const FH = 250
const FC: V2 = [160, 126]

function buildFrame() {
  const r = makeRng(882)
  const deg = Math.PI / 180
  // Neighbouring centroids #2..#6, as offsets from #1 in vector space.
  const nbrVec: V2[] = [
    [66, -18],
    [100, 58],
    [104, 150],
    [94, 214],
    [102, 288],
  ].map(([d, a]) => [Math.cos(a * deg) * d, Math.sin(a * deg) * d] as V2)
  // How this neighbourhood of the map is turned and stretched relative to vector space.
  const th = 27 * deg
  const sx = 1.14
  const sy = 0.76
  const A = (v: V2): V2 => [Math.cos(th) * sx * v[0] - Math.sin(th) * sy * v[1], Math.sin(th) * sx * v[0] + Math.cos(th) * sy * v[1]]
  const nbrMap = nbrVec.map((v) => {
    const m = A(v)
    return [m[0] + (r() - 0.5) * 8, m[1] + (r() - 0.5) * 8] as V2
  })
  // Two of the nearest centroids in vector space sit far across the map. That is ordinary on a
  // 3D layout of a high-dimensional space, and it is what breaks a naive average.
  nbrMap[3] = [126, -86]
  nbrMap[4] = [128, 64]
  const gap = Math.min(...nbrMap.map((m) => Math.hypot(m[0], m[1])))
  const nearest = nbrMap.findIndex((m) => Math.hypot(m[0], m[1]) === gap)
  const safeR = 0.45 * gap

  const images = Array.from({ length: 18 }, (_, i) => {
    const kind = i % 3
    const a = (kind * 120 + 20 + (r() - 0.5) * 80) * deg
    const rad = 11 + r() * 19
    const vec: V2 = [Math.cos(a) * rad, Math.sin(a) * rad]
    // Naive average: weight every centroid's map position by closeness in vector space.
    const anchors: { v: V2; m: V2 }[] = [{ v: [0, 0], m: [0, 0] }, ...nbrVec.map((v, j) => ({ v, m: nbrMap[j] }))]
    let wsum = 0
    const avg: V2 = [0, 0]
    for (const an of anchors) {
      const w = 1 / (Math.hypot(vec[0] - an.v[0], vec[1] - an.v[1]) + 60)
      wsum += w
      avg[0] += w * an.m[0]
      avg[1] += w * an.m[1]
    }
    avg[0] /= wsum
    avg[1] /= wsum
    // Local frame: carry the offset through the frame, then compress it into the safe ball.
    const m = A(vec)
    const len = Math.hypot(m[0], m[1])
    const R = safeR * 0.95
    const k = (R * (1 - Math.exp(-len / R))) / len
    const local: V2 = [m[0] * k, m[1] * k]
    return { id: i, kind, vec, snap: [0, 0] as V2, average: avg, local }
  })
  const axes: [V2, V2] = [
    [26, 0],
    [0, -26],
  ]
  return { nbrVec, nbrMap, nearest, safeR, images, axes, axesMap: axes.map(A) as [V2, V2] }
}

const FRAME = buildFrame()

function FrameAxes({ axes }: { axes: [V2, V2] }) {
  return (
    <g className="bg-axes">
      {axes.map((a, i) => {
        const len = Math.hypot(a[0], a[1])
        const ux = a[0] / len
        const uy = a[1] / len
        const tip: V2 = [FC[0] + a[0], FC[1] + a[1]]
        const b: V2 = [tip[0] - ux * 5, tip[1] - uy * 5]
        return (
          <g key={i}>
            <line x1={FC[0]} y1={FC[1]} x2={b[0]} y2={b[1]} />
            <path d={`M${tip[0]},${tip[1]}L${b[0] - uy * 3},${b[1] + ux * 3}L${b[0] + uy * 3},${b[1] - ux * 3}Z`} />
          </g>
        )
      })}
    </g>
  )
}

export function LocalFrame(props: FigureProps) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const boxW = useBoxWidth(wrapRef, 716)
  const panelW = boxW < 640 ? boxW : (boxW - 12) / 2
  const px = pxScale(FW, panelW)
  const [mode, setMode] = useState<FrameMode>(() => {
    const m = str(props.mode, FRAME_DEFAULTS.mode) as FrameMode
    return m === 'snap' || m === 'average' || m === 'local' ? m : 'local'
  })

  const say: Record<FrameMode, { head: string; body: string }> = {
    snap: {
      head: 'Snap to the nearest centroid (#1).',
      body: 'Every image in the cell collapses onto one point. You can tell which cell an image belongs to, but the order the images had around #1 is gone.',
    },
    average: {
      head: 'Naive average of 15 centroids.',
      body: 'Two of the nearest centroids, #5 and #6, sit close in vector space but far across the map. Averaging map positions lets them drag every image to the edge of #1’s cell and past it, squashing the three kinds together.',
    },
    local: {
      head: 'Local frame, inside 0.45 × the gap.',
      body: 'The nearest centroids show how this patch of the map is turned and stretched (the two arrows). Each image’s offset from #1 goes through that frame, so the three kinds keep their places around #1, then it is compressed into a safe ball just under half the gap to the nearest centroid.',
    },
  }

  const nbrLabel = (p: V2, i: number) => {
    const len = Math.hypot(p[0], p[1])
    return (
      <text
        className="kit-svg-sub"
        x={FC[0] + p[0] + (p[0] / len) * px(13)}
        y={FC[1] + p[1] + (p[1] / len) * px(13) + px(4.5)}
        textAnchor="middle"
        style={{ fontSize: px(13) }}
      >
        #{i + 2}
      </text>
    )
  }

  return (
    <div className="sg" ref={wrapRef}>
      <Legend
        items={[
          { mark: 'dot', color: KIND[0], label: 'image whose nearest centroid is #1; hue is its kind of picture' },
          { mark: 'centroid', label: 'fine centroid' },
          { mark: 'ball', color: 'var(--text-2)', label: 'safe ball, 0.45 × the gap to the nearest centroid' },
        ]}
      />
      <div className="kit-panels">
        <figure className="kit-panel">
          <p className="kit-panel-title">
            In vector space <span>where the images really are</span>
          </p>
          <svg className="sg-svg" viewBox={`0 0 ${FW} ${FH}`} role="img" aria-label="Eighteen images of three kinds around centroid #1 in vector space, with five neighbouring centroids">
            {FRAME.nbrVec.map((p, i) => (
              <line key={i} className="bg-nbr-link" x1={FC[0]} y1={FC[1]} x2={FC[0] + p[0]} y2={FC[1] + p[1]} />
            ))}
            {FRAME.nbrVec.map((p, i) => (
              <g key={i}>
                <Centroid x={FC[0] + p[0]} y={FC[1] + p[1]} r={4.6} color="var(--text-2)" />
                {nbrLabel(p, i)}
              </g>
            ))}
            {FRAME.images.map((im) => (
              <Dot key={im.id} x={FC[0] + im.vec[0]} y={FC[1] + im.vec[1]} r={3.6} color={KIND[im.kind]} />
            ))}
            <FrameAxes axes={FRAME.axes} />
            <Centroid x={FC[0]} y={FC[1]} r={6.4} color="var(--text)" strong />
            <text className="kit-svg-label bg-halo" x={FC[0] - px(9)} y={FC[1] - px(8)} textAnchor="end" style={{ fontSize: px(13) }}>
              #1
            </text>
          </svg>
        </figure>

        <figure className="kit-panel">
          <p className="kit-panel-title">
            On the map <span>where each rule puts them</span>
          </p>
          <svg className="sg-svg" viewBox={`0 0 ${FW} ${FH}`} role="img" aria-label={`The same images placed on the map by: ${say[mode].head}`}>
            {FRAME.nbrMap.map((p, i) => (
              <line key={i} className="bg-nbr-link" x1={FC[0]} y1={FC[1]} x2={FC[0] + p[0]} y2={FC[1] + p[1]} data-gap={i === FRAME.nearest} />
            ))}
            <circle className="kit-ball" cx={FC[0]} cy={FC[1]} r={FRAME.safeR} stroke="var(--text-2)" fill="var(--text-2)" opacity={mode === 'local' ? 1 : 0.55} />
            {FRAME.nbrMap.map((p, i) => (
              <g key={i}>
                <Centroid x={FC[0] + p[0]} y={FC[1] + p[1]} r={4.6} color="var(--text-2)" />
                {nbrLabel(p, i)}
              </g>
            ))}
            {mode === 'average' &&
              FRAME.images.map((im) => (
                <line
                  key={im.id}
                  className="bg-yank"
                  x1={FC[0] + im.local[0]}
                  y1={FC[1] + im.local[1]}
                  x2={FC[0] + im.average[0]}
                  y2={FC[1] + im.average[1]}
                  stroke={KIND[im.kind]}
                />
              ))}
            {FRAME.images.map((im) => {
              const p = im[mode]
              return (
                <circle
                  key={im.id}
                  className="bg-moving"
                  r={3.6}
                  fill={KIND[im.kind]}
                  style={{ transform: `translate(${FC[0] + p[0]}px, ${FC[1] + p[1]}px)` }}
                />
              )
            })}
            {mode === 'local' && <FrameAxes axes={FRAME.axesMap} />}
            <Centroid x={FC[0]} y={FC[1]} r={6.4} color="var(--text)" strong />
            <text className="kit-svg-label bg-halo" x={FC[0] - px(9)} y={FC[1] - px(8)} textAnchor="end" style={{ fontSize: px(13) }}>
              #1
            </text>
          </svg>
        </figure>
      </div>

      <div className="sg-controls">
        <div className="sg-group">
          {(
            [
              ['snap', 'Snap to #1'],
              ['average', 'Naive average'],
              ['local', 'Local frame (ours)'],
            ] as [FrameMode, string][]
          ).map(([k, label]) => (
            <button type="button" key={k} aria-pressed={mode === k} onClick={() => setMode(k)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <p className="sg-say bg-say-tall">
        <b>{say[mode].head}</b> {say[mode].body}
      </p>
    </div>
  )
}

// ---------------------------------------------------------------------------
// 4. ClientLookup — a funnel: 1M -> 50 -> 15 -> one coordinate
// ---------------------------------------------------------------------------
const LW = 220
const LH = 132
const LC: V2 = [110, 66]
const NEW = KIND[2]

function buildLookup() {
  const r = makeRng(5150)
  // Card 1: the whole index, as a jittered field. The query sits off-centre.
  const q: V2 = [138, 58]
  const field: { p: V2; d: number; short: boolean }[] = []
  for (let gy = 0; gy < 11; gy++) {
    for (let gx = 0; gx < 21; gx++) {
      const p: V2 = [10 + gx * 10 + (r() - 0.5) * 6, 11 + gy * 11 + (r() - 0.5) * 6]
      // A compressed index ranks approximately, so the shortlist is a little ragged.
      field.push({ p, d: Math.hypot(p[0] - q[0], p[1] - q[1]) * (0.82 + r() * 0.36), short: false })
    }
  }
  ;[...field].sort((a, b) => a.d - b.d).slice(0, 50).forEach((f) => (f.short = true))

  // Cards 2 and 3: the 50 candidates around the query, then the exact nearest 15.
  const cand: { o: V2; d: number; top: boolean }[] = []
  while (cand.length < 50) {
    const a = r() * Math.PI * 2
    const rad = 9 + Math.sqrt(r()) * 50
    const o: V2 = [Math.cos(a) * rad * 1.85, Math.sin(a) * rad]
    if (Math.abs(o[0]) > 100 || Math.abs(o[1]) > 56) continue
    if (cand.some((c) => Math.hypot(c.o[0] - o[0], c.o[1] - o[1]) < 9)) continue
    cand.push({ o, d: Math.hypot(o[0] / 1.85, o[1]), top: false })
  }
  const sorted = [...cand].sort((a, b) => a.d - b.d)
  sorted.slice(0, 15).forEach((c) => (c.top = true))
  // Card 3 zooms in on those 15; #1 is the nearest, with its safe ball.
  const maxD = sorted[14].d
  const zoom = 50 / maxD
  const raw = sorted.slice(0, 15).map((c) => [(c.o[0] / 1.85) * zoom * 1.7, c.o[1] * zoom] as V2)
  // Recentre on #1 and give its cell room to be read: nothing closer than 40 units.
  const top15 = raw.map((p, i) => {
    if (i === 0) return [0, 0] as V2
    const d: V2 = [p[0] - raw[0][0], p[1] - raw[0][1]]
    const len = Math.hypot(d[0], d[1])
    const k = Math.max(1, 40 / len) * Math.min(1, 92 / Math.abs(d[0] || 1), 54 / Math.abs(d[1] || 1))
    return [d[0] * k, d[1] * k] as V2
  })
  const gap = Math.min(...top15.slice(1).map((p) => Math.hypot(p[0], p[1])))
  return { q, field, cand, top15, safeR: 0.45 * gap }
}

const LOOKUP = buildLookup()

export function ClientLookup() {
  const L = LOOKUP
  const first = L.top15[0]
  const placed: V2 = [LC[0] + first[0] + L.safeR * 0.5, LC[1] + first[1] - L.safeR * 0.36]
  const steps = [
    {
      funnel: '1M → 50',
      title: 'Shortlist on the CPU',
      detail: 'Scan a compressed index of all 1M fine centroids (about 80 MB, already on the client) for 50 likely matches.',
      aria: 'A field of fine centroids with the 50 shortlisted ones nearest the new image marked',
      svg: (
        <>
          {L.field.map((f, i) => (
            <Centroid key={i} x={f.p[0]} y={f.p[1]} r={f.short ? 2.7 : 2} color={f.short ? 'var(--text)' : OLD} opacity={f.short ? 1 : 0.42} />
          ))}
          <Dot x={L.q[0]} y={L.q[1]} r={4.4} color={NEW} ring="var(--fig-bg)" />
        </>
      ),
    },
    {
      funnel: '50 → 15',
      title: 'Fetch and rerank',
      detail: 'Fetch only those 50 full vectors in one byte-range request (tens of kilobytes) and keep the exact 15 nearest.',
      aria: 'The 50 candidates, with the exact 15 nearest the new image marked',
      svg: (
        <>
          {L.cand.map((c, i) => (
            <Centroid key={i} x={LC[0] + c.o[0]} y={LC[1] + c.o[1]} r={c.top ? 4 : 3.2} color={c.top ? 'var(--text)' : OLD} opacity={c.top ? 1 : 0.5} />
          ))}
          <Dot x={LC[0]} y={LC[1]} r={4.4} color={NEW} ring="var(--fig-bg)" />
        </>
      ),
    },
    {
      funnel: '15 → x, y, z',
      title: 'Local frame',
      detail: 'The same rule that placed every other image puts this one inside #1’s safe ball. No GPU, and nothing else moves.',
      aria: 'The 15 nearest centroids, with the new image placed inside the safe ball of the nearest one',
      svg: (
        <>
          {L.top15.slice(1).map((p, i) => (
            <line key={i} className="bg-nbr-link" x1={LC[0] + first[0]} y1={LC[1] + first[1]} x2={LC[0] + p[0]} y2={LC[1] + p[1]} />
          ))}
          <circle className="kit-ball" cx={LC[0] + first[0]} cy={LC[1] + first[1]} r={L.safeR} stroke="var(--text-2)" fill="var(--text-2)" />
          {L.top15.map((p, i) => (
            <Centroid key={i} x={LC[0] + p[0]} y={LC[1] + p[1]} r={i === 0 ? 5.6 : 4} color={i === 0 ? 'var(--text)' : 'var(--text-2)'} strong={i === 0} />
          ))}
          <Dot x={placed[0]} y={placed[1]} r={4.4} color={NEW} ring="var(--fig-bg)" />
        </>
      ),
    },
  ]

  return (
    <div className="sg">
      <Legend
        items={[
          { mark: 'dot', color: NEW, label: 'the new image' },
          { mark: 'centroid', color: OLD, label: 'fine centroid' },
          { mark: 'centroid', color: 'var(--text)', label: 'kept at this step' },
          { mark: 'ball', color: 'var(--text-2)', label: 'safe ball of #1' },
        ]}
      />
      <div className="bg-lookup">
        {steps.map((s, i) => (
          <div className="bg-lookup-step" key={s.title}>
            <svg className="bg-mini-svg" viewBox={`0 0 ${LW} ${LH}`} role="img" aria-label={s.aria}>
              {s.svg}
            </svg>
            <div className="bg-lookup-head">
              <span className="bg-lookup-num">{i + 1}</span>
              <span className="bg-lookup-title">{s.title}</span>
              <span className="bg-lookup-badge">{s.funnel}</span>
            </div>
            <p className="bg-lookup-detail">{s.detail}</p>
          </div>
        ))}
      </div>
    </div>
  )
}
