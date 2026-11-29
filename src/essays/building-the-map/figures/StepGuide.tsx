import { useEffect, useMemo, useRef, useState } from 'react'
import type { FigureProps } from './registry'
import { bool, num } from '../../runtime/lib/params'
import { reducedMotion, useOnScreen } from './lib/useOnScreen'
import { Centroid, Dot, Legend, OLD, joined } from './kit/marks'
import './arrivals.css'
import './step-guide.css'

// Illustrative visual guides interleaved with "The steps of an update".
// Designed to build intuition without asking the reader to decode synthetic math:
//   - StepNovelty: high-D vector space is shown as an unsorted coloured cloud (positions arbitrary),
//     paired with the four intuitive candidate outcomes (kept vs too familiar vs too few).
//   - StepPlace:   2-D UMAP map space illustrating coarse anchor placement, pushing out of an occupied
//     room, and fanning out fine centroids locally.
//   - StepAssign:  2-D UMAP map space illustrating arriving images landing in existing vs new rooms,
//     and how majority-side placement prevents borderline images from stretching across the gap.

type BatchKind = 'mixed' | 'familiar' | 'new' | 'stragglers'
type GroupId = 'engravings' | 'cells' | 'familiar' | 'stragglers'
type V2 = [number, number]

const MAP_W = 680
const MAP_H = 380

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

function useBoxWidth(ref: React.RefObject<HTMLDivElement>, fallback = MAP_W) {
  const [w, setW] = useState(fallback)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver((entries) => {
      const cw = entries[0]?.contentRect.width
      if (cw && cw > 0) setW(cw)
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref])
  return w
}

// Colour is the arriving collection, as on the arrivals map: engravings amber, microscopy purple.
// An arrival that joins an existing room is a pale tint of its collection.
const ENGRAVINGS = 'var(--set-0)'
const CELLS = 'var(--set-1)'
const GROUP_COLOR: Record<GroupId, string> = {
  engravings: ENGRAVINGS,
  cells: CELLS,
  familiar: ENGRAVINGS,
  stragglers: 'var(--text-2)',
}

// ---------------------------------------------------------------------------
// 1. StepNovelty — Visual illustration of incoming batch groups checking against the map
// ---------------------------------------------------------------------------

type ScenarioDef = {
  id: GroupId
  title: string
  verdict: 'kept' | 'appended'
  why: string
  detail: string
  // Visual cluster geometry in a 240 x 66 mini-diagram:
  // incoming dots cluster around candidate diamond `cand`, checking distance to nearest existing map centroid `exist`.
  cand: V2
  exist: V2
  dots: V2[]
  showGapBrace: boolean
}

function makeClusterDots(center: V2, count: number, spreadX: number, spreadY: number, seed: number): V2[] {
  const r = makeRng(seed)
  const out: V2[] = []
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + r() * 0.6
    const rad = Math.sqrt((i + 0.5) / count) * (0.75 + r() * 0.3)
    out.push([center[0] + Math.cos(a) * spreadX * rad, center[1] + Math.sin(a) * spreadY * rad])
  }
  return out
}

const SCENARIOS: ScenarioDef[] = [
  {
    id: 'familiar',
    title: 'Familiar engravings',
    verdict: 'appended',
    why: 'Already covered by an existing centroid',
    detail:
      'Engravings of churches or ships cluster right on top of a centroid the map already has. The candidate offers almost no improvement, so these images are appended to the existing room.',
    cand: [132, 33],
    exist: [145, 33],
    dots: makeClusterDots([136, 33], 18, 22, 17, 101),
    showGapBrace: false,
  },
  {
    id: 'engravings',
    title: 'Unfamiliar engravings (near-novel)',
    verdict: 'kept',
    why: 'Real group, clearly closer to its own centroid',
    detail:
      'Engravings form a sizable cluster that sits noticeably closer to its own candidate centroid than to the nearest existing photo centroid, clearing the improvement margin.',
    cand: [72, 33],
    exist: [176, 33],
    dots: makeClusterDots([72, 33], 18, 22, 17, 202),
    showGapBrace: true,
  },
  {
    id: 'cells',
    title: 'Microscopy cells (far-novel)',
    verdict: 'kept',
    why: 'Real group, far from anything on the map',
    detail:
      'Microscopy images form a tight cluster with no close existing centroid anywhere on the map. Their candidate wins by a wide margin and becomes a new centroid.',
    cand: [46, 33],
    exist: [198, 33],
    dots: makeClusterDots([46, 33], 18, 20, 16, 303),
    showGapBrace: true,
  },
  {
    id: 'stragglers',
    title: 'Lone stragglers',
    verdict: 'appended',
    why: 'Far from the map, but too few images',
    detail:
      'A handful of odd images sit far from existing centroids, but never gather enough images around one candidate to earn a new room, so they fall back to the nearest existing room.',
    cand: [62, 33],
    exist: [194, 33],
    dots: [
      [44, 24],
      [62, 41],
      [78, 27],
    ],
    showGapBrace: true,
  },
]

export function StepNovelty() {
  const [selected, setSelected] = useState<GroupId | null>(null)
  const activeScenario = SCENARIOS.find((s) => s.id === selected) ?? null

  return (
    <div className="sg">
      <Legend
        items={[
          { mark: 'dot', color: ENGRAVINGS, label: 'arriving image' },
          { mark: 'centroid', color: ENGRAVINGS, label: 'candidate centroid, kept' },
          { mark: 'centroid', color: ENGRAVINGS, dashed: true, label: 'not kept' },
          { mark: 'centroid', color: OLD, label: 'nearest existing centroid' },
          { mark: 'room', label: 'what the map already covers' },
        ]}
      />

      <div className="sg-novelty-list">
        {SCENARIOS.map((sc) => {
          const col = GROUP_COLOR[sc.id]
          const kept = sc.verdict === 'kept'
          const isFocused = selected === sc.id
          const isDimmed = selected !== null && !isFocused
          return (
            <button
              key={sc.id}
              type="button"
              className="sg-scen-row"
              data-kept={kept}
              data-active={isFocused}
              data-dimmed={isDimmed}
              onClick={() => setSelected((cur) => (cur === sc.id ? null : sc.id))}
            >
              <svg
                className="sg-scen-svg"
                viewBox="0 0 240 66"
                role="img"
                aria-label={`${sc.title}: ${sc.why}`}
              >
                {/* Existing map region around nearest existing centroid */}
                <circle className="sg-room" cx={sc.exist[0]} cy={sc.exist[1]} r={24} />
                {/* Existing map context dots */}
                <circle cx={sc.exist[0] - 10} cy={sc.exist[1] - 9} r={2} className="sg-old-pt" />
                <circle cx={sc.exist[0] + 11} cy={sc.exist[1] - 7} r={2} className="sg-old-pt" />
                <circle cx={sc.exist[0] - 8} cy={sc.exist[1] + 11} r={2} className="sg-old-pt" />
                <circle cx={sc.exist[0] + 9} cy={sc.exist[1] + 9} r={2} className="sg-old-pt" />
                <circle cx={sc.exist[0] + 2} cy={sc.exist[1] - 13} r={2} className="sg-old-pt" />

                {/* Check line comparing candidate centroid against nearest existing map centroid */}
                {sc.showGapBrace && (
                  <line
                    x1={sc.cand[0] + 10}
                    y1={sc.cand[1]}
                    x2={sc.exist[0] - 8}
                    y2={sc.exist[1]}
                    stroke={kept ? col : 'var(--text-2)'}
                    strokeWidth={1.4}
                    strokeDasharray="3 3"
                    opacity={0.7}
                  />
                )}

                {/* Incoming group outline when kept */}
                {kept && (
                  <circle
                    cx={sc.cand[0]}
                    cy={sc.cand[1]}
                    r={24}
                    fill={col}
                    fillOpacity={0.09}
                    stroke={col}
                    strokeWidth={1.5}
                  />
                )}

                {/* Arriving image dots clustered together */}
                {sc.dots.map(([dx, dy], i) =>
                  sc.id === 'familiar' ? (
                    <Dot key={i} x={dx} y={dy} r={3.2} color={joined(col)} ring={col} />
                  ) : (
                    <Dot key={i} x={dx} y={dy} r={3.2} color={col} />
                  ),
                )}

                {/* Nearest existing centroid, then the candidate centroid on top */}
                <Centroid x={sc.exist[0]} y={sc.exist[1]} r={6} color={OLD} />
                <Centroid x={sc.cand[0]} y={sc.cand[1]} r={6.5} color={col} dashed={!kept} strong={kept} />
              </svg>

              <div className="sg-scen-info">
                <div className="sg-outcome-head">
                  <span className="sg-outcome-name">
                    <i
                      className="sg-swatch"
                      style={sc.id === 'familiar' ? { background: joined(col), boxShadow: `0 0 0 1px ${col}` } : { background: col }}
                    />
                    {sc.title}
                  </span>
                  <span className="sg-verdict" data-kept={kept}>
                    {kept ? 'Keep as new' : 'Append to existing'}
                  </span>
                </div>
                <div className="sg-outcome-why">{sc.why}</div>
              </div>
            </button>
          )
        })}
      </div>

      <p className="sg-say">
        {activeScenario ? (
          <>
            <b>{activeScenario.title}.</b> {activeScenario.detail}
          </>
        ) : (
          <>
            <b>Two rules decide every group.</b> A candidate centroid is kept only when a real cluster of images gathers
            around it and sits noticeably closer to it than to any existing centroid on the map. Tap any row to focus on
            that case.
          </>
        )}
      </p>
    </div>
  )
}

// ---------------------------------------------------------------------------
// 2 & 3. Shared illustrative 2-D UMAP map for StepPlace and StepAssign
// ---------------------------------------------------------------------------
const EXISTING_ROOMS: { id: number; label: string; map: V2; rad: number }[] = [
  { id: 0, label: 'Churches', map: [148, 128], rad: 56 },
  { id: 1, label: 'Ships', map: [300, 92], rad: 50 },
  { id: 2, label: 'Portraits', map: [182, 290], rad: 56 },
  { id: 3, label: 'Maps', map: [465, 266], rad: 54 },
  { id: 4, label: 'Landscapes', map: [558, 114], rad: 50 },
]

// Illustrative anchor geometry:
//   - Engravings anchor starts inside Churches (drawn toward Churches + Ships), then pushes out to 1.2x radius.
//   - Microscopy anchor starts in open space between Ships, Maps, and Landscapes.
const ANCHORS = [
  {
    id: 'engravings' as const,
    label: 'New: engravings',
    color: 'var(--set-0)',
    marker: 'url(#sg-arr-0)',
    nearRooms: [0, 1, 2],
    start: [176, 146] as V2, // clearly inside Churches
    pushed: [228, 190] as V2, // pushed cleanly out past Churches' boundary
    pushedOut: true,
    fineOffsets: [
      [-18, -10],
      [19, -8],
      [2, 18],
    ] as V2[],
  },
  {
    id: 'cells' as const,
    label: 'New: microscopy',
    color: 'var(--set-1)',
    marker: 'url(#sg-arr-1)',
    nearRooms: [1, 3, 4],
    start: [448, 150] as V2, // lands in open space
    pushed: [448, 150] as V2,
    pushedOut: false,
    fineOffsets: [
      [-17, 10],
      [18, 9],
      [0, -18],
    ] as V2[],
  },
]

function buildStaticMapDecor() {
  const r = makeRng(2026)
  const oldPts: V2[] = []
  const oldCens: V2[] = []
  for (const rm of EXISTING_ROOMS) {
    let n = 0
    while (n < 26) {
      const dx = gauss(r) * rm.rad * 0.42
      const dy = gauss(r) * rm.rad * 0.42
      if (Math.hypot(dx, dy) < rm.rad * 0.86) {
        oldPts.push([rm.map[0] + dx, rm.map[1] + dy])
        n++
      }
    }
    ;[0.3, 2.4, 4.5].forEach((a) => {
      oldCens.push([rm.map[0] + Math.cos(a + rm.id * 0.5) * rm.rad * 0.42, rm.map[1] + Math.sin(a + rm.id * 0.5) * rm.rad * 0.42])
    })
  }
  return { oldPts, oldCens }
}

const MAP_DECOR = buildStaticMapDecor()

// ---------------------------------------------------------------------------
// 2. StepPlace — Illustrative coarse anchors → push out → chain fine centroids
// ---------------------------------------------------------------------------
export const PLACE_DEFAULTS = { stage: 0, pace: 2.6, autoplay: true }
export const PLACE_HINTS = { stage: { min: 0, max: 2, step: 1 }, pace: { min: 1.2, max: 5.0, step: 0.2 } }
const PLACE_STAGES = ['1. Start near similar rooms', '2. Push out of occupied room', '3. Fan out fine centroids']

export function StepPlace(props: FigureProps) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const onScreen = useOnScreen(wrapRef, '0px')
  const boxW = useBoxWidth(wrapRef, MAP_W)
  const pace = num(props.pace, PLACE_DEFAULTS.pace)
  const initStage = Math.round(Math.min(2, Math.max(0, num(props.stage, PLACE_DEFAULTS.stage))))
  const [stage, setStage] = useState(initStage)
  const [playing, setPlaying] = useState(() => !reducedMotion() && bool(props.autoplay, PLACE_DEFAULTS.autoplay))

  const [t, setT] = useState(initStage)
  const tRef = useRef(initStage)
  useEffect(() => {
    if (reducedMotion()) {
      tRef.current = stage
      setT(stage)
      return
    }
    if (!onScreen) return
    let raf = 0
    let last = performance.now()
    const tick = (now: number) => {
      const dt = Math.max(0, Math.min(0.05, (now - last) / 1000))
      last = now
      const d = stage - tRef.current
      if (Math.abs(d) > 0.002) {
        tRef.current += Math.sign(d) * Math.min(Math.abs(d), dt * 1.7)
        setT(tRef.current)
        raf = requestAnimationFrame(tick)
      } else if (tRef.current !== stage) {
        tRef.current = stage
        setT(stage)
      }
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [stage, onScreen])

  // Never advance animation while off-screen
  useEffect(() => {
    if (!playing || !onScreen || reducedMotion()) return
    const id = setInterval(() => setStage((s) => (s >= 2 ? 0 : s + 1)), pace * 1000)
    return () => clearInterval(id)
  }, [playing, onScreen, pace])

  const pushFrac = Math.max(0, Math.min(1, t))
  const pushEase = pushFrac * pushFrac * (3 - 2 * pushFrac)
  const chainFrac = Math.max(0, Math.min(1, t - 1))
  const chainEase = chainFrac * chainFrac * (3 - 2 * chainFrac)
  const labelSize = Math.min(22, Math.max(13, 13 * (MAP_W / Math.max(260, boxW))))

  const say = [
    <>
      <b>Start near similar rooms.</b> Each coarse anchor begins at the average position of the existing rooms it
      resembles most (dashed lines). The engravings anchor drops right inside the Churches room.
    </>,
    <>
      <b>Push out of occupied rooms.</b> Any coarse anchor that lands inside an existing room moves radially outward
      past that room’s edge, clearing it without disturbing existing images.
    </>,
    <>
      <b>Fan out fine centroids.</b> Each fine new centroid (small diamonds) is placed locally around its coarse
      anchor, keeping the new collection’s own internal structure intact.
    </>,
  ][stage]

  return (
    <div className="sg" ref={wrapRef}>
      <Legend
        items={[
          { mark: 'room', label: 'existing room' },
          { mark: 'centroid', color: OLD, label: 'existing centroid' },
          { mark: 'centroid', tier: 'coarse', color: ENGRAVINGS, label: 'new coarse anchor' },
          { mark: 'centroid', tier: 'fine', color: ENGRAVINGS, label: 'new fine centroid' },
          { mark: 'link', color: ENGRAVINGS, dashed: true, label: 'rooms it resembles most' },
        ]}
      />
      <svg
        className="sg-svg"
        viewBox={`0 0 ${MAP_W} ${MAP_H}`}
        role="img"
        aria-label="Illustration on a 2D map showing coarse anchors placed beside similar rooms, pushed out of an occupied room, and surrounded by chained fine centroids"
      >
        <defs>
          <marker id="sg-arr-0" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--set-0)" />
          </marker>
          <marker id="sg-arr-1" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--set-1)" />
          </marker>
        </defs>

        {EXISTING_ROOMS.map((rm) => (
          <g key={rm.id}>
            <circle className="sg-room" cx={rm.map[0]} cy={rm.map[1]} r={rm.rad} />
            <text
              className="sg-map-label"
              x={rm.map[0]}
              y={rm.map[1] - rm.rad - 7}
              textAnchor="middle"
              style={{ fontSize: `${labelSize}px` }}
            >
              {rm.label}
            </text>
          </g>
        ))}
        {MAP_DECOR.oldPts.map((p, i) => (
          <circle key={i} className="sg-old-pt" cx={p[0]} cy={p[1]} r={2.3} />
        ))}
        {MAP_DECOR.oldCens.map((c, i) => (
          <Centroid key={i} x={c[0]} y={c[1]} r={4.2} color={OLD} />
        ))}

        {/* Similarity links */}
        {ANCHORS.map((a) => (
          <g key={`lnk-${a.id}`} opacity={Math.max(0.18, 0.75 - chainEase * 0.55)}>
            {a.nearRooms.map((rid) => (
              <line
                key={rid}
                className="sg-link"
                x1={a.start[0]}
                y1={a.start[1]}
                x2={EXISTING_ROOMS[rid].map[0]}
                y2={EXISTING_ROOMS[rid].map[1]}
                stroke={a.color}
              />
            ))}
          </g>
        ))}

        {/* Push arrow for engravings anchor */}
        {pushEase > 0.05 &&
          ANCHORS.filter((a) => a.pushedOut).map((a) => {
            const cx = a.start[0] + (a.pushed[0] - a.start[0]) * pushEase
            const cy = a.start[1] + (a.pushed[1] - a.start[1]) * pushEase
            return (
              <g key={`push-${a.id}`}>
                <circle cx={a.start[0]} cy={a.start[1]} r={5} fill="none" stroke={a.color} strokeDasharray="2 2" opacity={0.7} />
                <line className="sg-arrow" x1={a.start[0]} y1={a.start[1]} x2={cx} y2={cy} stroke={a.color} markerEnd={a.marker} />
              </g>
            )
          })}

        {/* Chained fine centroids */}
        {chainEase > 0.02 &&
          ANCHORS.map((a) => (
            <g key={`fine-${a.id}`} opacity={chainEase}>
              {a.fineOffsets.map(([dx, dy], i) => {
                const fx = a.pushed[0] + dx * chainEase
                const fy = a.pushed[1] + dy * chainEase
                return (
                  <g key={i}>
                    <line x1={a.pushed[0]} y1={a.pushed[1]} x2={fx} y2={fy} stroke={a.color} strokeWidth={1.2} opacity={0.6} />
                    <Centroid x={fx} y={fy} r={4.6} color={a.color} />
                  </g>
                )
              })}
            </g>
          ))}

        {/* Coarse anchor diamonds */}
        {ANCHORS.map((a) => {
          const ax = a.start[0] + (a.pushed[0] - a.start[0]) * pushEase
          const ay = a.start[1] + (a.pushed[1] - a.start[1]) * pushEase
          return (
            <Centroid key={`anc-${a.id}`} x={ax} y={ay} r={9} color={a.color} strong />
          )
        })}
      </svg>

      <div className="sg-controls">
        <button type="button" onClick={() => setPlaying((p) => !p)}>
          {playing ? 'Pause' : 'Play'}
        </button>
        <div className="sg-group">
          {PLACE_STAGES.map((label, i) => (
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
      </div>

      <p className="sg-say">{say}</p>
    </div>
  )
}

// ---------------------------------------------------------------------------
// 3. StepAssign — Illustrative majority-side vs blended image placement
// ---------------------------------------------------------------------------
export const ASSIGN_DEFAULTS = { majoritySide: true }

function buildAssignIllustration(batch: BatchKind) {
  const r = makeRng(7711)
  type Pt = {
    id: number
    group: GroupId
    posMaj: V2
    posBlend: V2
    borderline: boolean
    joins: boolean // ends in a room the map already had
    pullFrom: V2 // existing room center for tug-of-war line
    pullTo: V2 // new room center for tug-of-war line
  }
  const pts: Pt[] = []

  // Familiar arrivals drop neatly inside existing rooms
  if (batch !== 'new') {
    const nFam = batch === 'familiar' ? 48 : 26
    for (let i = 0; i < nFam; i++) {
      const rm = EXISTING_ROOMS[i % EXISTING_ROOMS.length]
      const a = r() * Math.PI * 2
      const rad = Math.sqrt(r()) * rm.rad * 0.62
      const p: V2 = [rm.map[0] + Math.cos(a) * rad, rm.map[1] + Math.sin(a) * rad]
      pts.push({ id: pts.length, group: 'familiar', posMaj: p, posBlend: p, borderline: false, joins: true, pullFrom: p, pullTo: p })
    }
  }

  if (batch !== 'familiar') {
    const engCenter = ANCHORS[0].pushed
    const cellCenter = ANCHORS[1].pushed
    const churchCenter = EXISTING_ROOMS[0].map

    // Core engravings inside the new amber room
    for (let i = 0; i < 18; i++) {
      const a = r() * Math.PI * 2
      const rad = Math.sqrt(r()) * 24
      const p: V2 = [engCenter[0] + Math.cos(a) * rad, engCenter[1] + Math.sin(a) * rad]
      pts.push({ id: pts.length, group: 'engravings', posMaj: p, posBlend: p, borderline: false, joins: false, pullFrom: p, pullTo: p })
    }

    // 6 borderline church engravings: when majority-side is OFF, averaging Churches + new room
    // drags them right into the empty gap between the two rooms; when ON, each commits to its majority side.
    const borderlineSpecs: { toNew: boolean; t: number; offset: number }[] = [
      { toNew: true, t: 0.56, offset: -11 },
      { toNew: true, t: 0.62, offset: 4 },
      { toNew: true, t: 0.58, offset: 14 },
      { toNew: false, t: 0.46, offset: -9 },
      { toNew: false, t: 0.42, offset: 6 },
      { toNew: false, t: 0.48, offset: 15 },
    ]
    const dx = engCenter[0] - churchCenter[0]
    const dy = engCenter[1] - churchCenter[1]
    const len = Math.hypot(dx, dy)
    const nx = -dy / len
    const ny = dx / len
    borderlineSpecs.forEach((b) => {
      const blend: V2 = [churchCenter[0] + dx * b.t + nx * b.offset, churchCenter[1] + dy * b.t + ny * b.offset]
      const homeCenter = b.toNew ? engCenter : churchCenter
      const maj: V2 = [
        homeCenter[0] + (b.toNew ? -10 : 14) + nx * (b.offset * 0.55),
        homeCenter[1] + (b.toNew ? -8 : 10) + ny * (b.offset * 0.55),
      ]
      pts.push({
        id: pts.length,
        group: 'engravings',
        posMaj: maj,
        posBlend: blend,
        borderline: true,
        joins: !b.toNew,
        pullFrom: churchCenter,
        pullTo: engCenter,
      })
    })

    // Core microscopy inside the new purple room
    for (let i = 0; i < 20; i++) {
      const a = r() * Math.PI * 2
      const rad = Math.sqrt(r()) * 22
      const p: V2 = [cellCenter[0] + Math.cos(a) * rad, cellCenter[1] + Math.sin(a) * rad]
      pts.push({ id: pts.length, group: 'cells', posMaj: p, posBlend: p, borderline: false, joins: false, pullFrom: p, pullTo: p })
    }

    // 3 lone stragglers appended to nearest existing rooms
    ;[
      [EXISTING_ROOMS[1].map[0] + 22, EXISTING_ROOMS[1].map[1] + 18],
      [EXISTING_ROOMS[2].map[0] + 26, EXISTING_ROOMS[2].map[1] - 18],
      [EXISTING_ROOMS[3].map[0] - 24, EXISTING_ROOMS[3].map[1] + 14],
    ].forEach(([sx, sy]) => {
      const p: V2 = [sx, sy]
      pts.push({ id: pts.length, group: 'familiar', posMaj: p, posBlend: p, borderline: false, joins: true, pullFrom: p, pullTo: p })
    })
  }

  return { pts, hasNew: batch !== 'familiar' }
}

export function StepAssign(props: FigureProps) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const boxW = useBoxWidth(wrapRef, MAP_W)
  const [majoritySide, setMajoritySide] = useState(bool(props.majoritySide, ASSIGN_DEFAULTS.majoritySide))
  const data = useMemo(() => buildAssignIllustration('mixed'), [])
  const labelSize = Math.min(22, Math.max(13, 13 * (MAP_W / Math.max(260, boxW))))

  const [mFrac, setMFrac] = useState(majoritySide ? 1 : 0)
  const mRef = useRef(majoritySide ? 1 : 0)
  useEffect(() => {
    const target = majoritySide ? 1 : 0
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      mRef.current = target
      setMFrac(target)
      return
    }
    let raf = 0
    let last = performance.now()
    const tick = (now: number) => {
      const dt = Math.max(0, Math.min(0.05, (now - last) / 1000))
      last = now
      const d = target - mRef.current
      if (Math.abs(d) > 0.004) {
        mRef.current += Math.sign(d) * Math.min(Math.abs(d), dt * 3.0)
        setMFrac(mRef.current)
        raf = requestAnimationFrame(tick)
      } else if (mRef.current !== target) {
        mRef.current = target
        setMFrac(target)
      }
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [majoritySide])

  const ease = mFrac * mFrac * (3 - 2 * mFrac)

  return (
    <div className="sg" ref={wrapRef}>
      <Legend
        items={[
          { mark: 'dot', color: OLD, label: 'already on the map' },
          { mark: 'dot', color: ENGRAVINGS, label: 'arrival in a new room' },
          { mark: 'dot', color: joined(ENGRAVINGS), ring: ENGRAVINGS, label: 'arrival that joined an existing room' },
          { mark: 'room', label: 'existing room' },
          { mark: 'room', color: ENGRAVINGS, label: 'new room' },
        ]}
      />
      <svg
        className="sg-svg"
        viewBox={`0 0 ${MAP_W} ${MAP_H}`}
        role="img"
        aria-label="Illustration of arriving images landing in existing and new rooms, comparing majority-side placement against blending old and new centroids"
      >
        {EXISTING_ROOMS.map((rm) => (
          <g key={rm.id}>
            <circle className="sg-room" cx={rm.map[0]} cy={rm.map[1]} r={rm.rad} />
            <text
              className="sg-map-label"
              x={rm.map[0]}
              y={rm.map[1] - rm.rad - 7}
              textAnchor="middle"
              style={{ fontSize: `${labelSize}px` }}
            >
              {rm.label}
            </text>
          </g>
        ))}

        {data.hasNew &&
          ANCHORS.map((a) => (
            <g key={`nr-${a.id}`}>
              <circle className="sg-room-new" cx={a.pushed[0]} cy={a.pushed[1]} r={34} fill={a.color} stroke={a.color} />
              <text
                className="sg-map-label-new"
                x={a.id === 'engravings' ? a.pushed[0] + 40 : a.pushed[0]}
                y={a.id === 'engravings' ? a.pushed[1] + 5 : a.pushed[1] - 34 - 8}
                textAnchor={a.id === 'engravings' ? 'start' : 'middle'}
                fill={a.color}
                style={{ fontSize: `${labelSize}px` }}
              >
                {a.label}
              </text>
            </g>
          ))}

        {MAP_DECOR.oldPts.map((p, i) => (
          <circle key={i} className="sg-old-pt" cx={p[0]} cy={p[1]} r={2.2} />
        ))}

        {/* Tug-of-war lines when blending both sides */}
        {ease < 0.9 &&
          data.pts.map((p) => {
            if (!p.borderline) return null
            const x = p.posBlend[0] + (p.posMaj[0] - p.posBlend[0]) * ease
            const y = p.posBlend[1] + (p.posMaj[1] - p.posBlend[1]) * ease
            return (
              <g key={`tug-${p.id}`} opacity={(1 - ease) * 0.75}>
                <line x1={x} y1={y} x2={p.pullFrom[0]} y2={p.pullFrom[1]} stroke="var(--map-old)" strokeWidth={1.1} strokeDasharray="2 3" />
                <line x1={x} y1={y} x2={p.pullTo[0]} y2={p.pullTo[1]} stroke="var(--set-0)" strokeWidth={1.1} strokeDasharray="2 3" />
              </g>
            )
          })}

        {data.pts.map((p) => {
          const x = p.posBlend[0] + (p.posMaj[0] - p.posBlend[0]) * ease
          const y = p.posBlend[1] + (p.posMaj[1] - p.posBlend[1]) * ease
          const col = GROUP_COLOR[p.group]
          const outline = p.borderline && ease < 0.85
          // A borderline image is only "joined" once it has committed to the existing side.
          const pale = p.joins && (!p.borderline || ease > 0.5)
          return (
            <circle
              key={`arr-${p.id}`}
              cx={x}
              cy={y}
              r={p.borderline ? 4 : 3.3}
              fill={pale ? joined(col) : col}
              stroke={outline ? 'var(--text)' : pale ? col : 'none'}
              strokeWidth={outline ? 1.3 : pale ? 1 : 0}
            />
          )
        })}
      </svg>

      <div className="sg-controls">
        <div className="sg-group">
          <span className="sg-group-label">borderline images</span>
          <button type="button" aria-pressed={majoritySide} onClick={() => setMajoritySide(true)}>
            Majority-side (on)
          </button>
          <button type="button" aria-pressed={!majoritySide} onClick={() => setMajoritySide(false)}>
            Blend both sides (off)
          </button>
        </div>
      </div>

      <p className="sg-say">
        {majoritySide ? (
          <>
            <b>Majority-side on.</b> Borderline church engravings commit to whichever side holds most of their matches,
            so each image lands cleanly inside a room instead of hanging in the gap between them.
          </>
        ) : (
          <>
            <b>Blending both sides.</b> Averaging matches from both the old Churches room and the new engravings room
            pulls borderline images (outlined in black) into the empty gap between them.
          </>
        )}
      </p>
    </div>
  )
}
