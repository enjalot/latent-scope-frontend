import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Glyph } from '../../../runtime/diagram/glyphs'
import { ensureLsGlyphs } from './glyphs'
import { STEPS } from './steps'
import { useBoxWidth } from './marks'
import './kit.css'
import './recipe-flow.css'

ensureLsGlyphs()

export type FlowTile = {
  id: string
  step: string // key into STEPS: icon, tone, default label and detail
  label?: string
  detail?: string
  badge?: string
}

export type FlowPanel = {
  id: string
  label: string
  tone?: 'flow' | 'data'
  cols: number
  rows: FlowTile[][]
}

export type FlowEdge = { from: string; to: string; label?: string; dashed?: boolean }

export type FlowSpec = {
  head?: { tile: FlowTile; col: number }[]
  headCols?: number
  panels: FlowPanel[]
  layout: 'stack' | 'split'
  edges: FlowEdge[]
  ariaLabel: string
}

const NARROW = 560
const toneVar = (t?: string) =>
  t === 'flow' ? 'var(--dg-flow)' : t === 'data' ? 'var(--dg-data)' : 'var(--text-2)'

type Seg = {
  d: string
  head: string
  color: string
  dashed?: boolean
  label?: { x: number; y: number; text: string }
}

function arrowHead(x: number, y: number, dir: 'right' | 'down') {
  const s = 5
  return dir === 'right'
    ? `M${x},${y}L${x - s * 1.6},${y - s}L${x - s * 1.6},${y + s}Z`
    : `M${x},${y}L${x - s},${y - s * 1.6}L${x + s},${y - s * 1.6}Z`
}

export default function RecipeFlow({
  spec,
  say,
  highlightPart,
}: {
  spec: FlowSpec
  say: React.ReactNode
  highlightPart?: string | null
}) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const cells = useRef(new Map<string, HTMLElement>())
  const boxW = useBoxWidth(wrapRef, 716)
  const narrow = boxW < NARROW
  const [segs, setSegs] = useState<Seg[]>([])
  const [size, setSize] = useState<[number, number]>([0, 0])
  const [active, setActive] = useState<string | null>(null)
  const [pinned, setPinned] = useState<string | null>(null)
  const [tick, setTick] = useState(0)

  const tiles = new Map<string, FlowTile>()
  for (const h of spec.head ?? []) tiles.set(h.tile.id, h.tile)
  for (const p of spec.panels) for (const r of p.rows) for (const t of r) tiles.set(t.id, t)

  useEffect(() => {
    let live = true
    void document.fonts?.ready.then(() => live && setTick((n) => n + 1))
    return () => {
      live = false
    }
  }, [])

  useLayoutEffect(() => {
    const root = wrapRef.current
    if (!root) return
    const base = root.getBoundingClientRect()
    const rect = (el: Element) => {
      const r = el.getBoundingClientRect()
      return {
        l: r.left - base.left,
        r: r.right - base.left,
        t: r.top - base.top,
        b: r.bottom - base.top,
        cx: (r.left + r.right) / 2 - base.left,
        cy: (r.top + r.bottom) / 2 - base.top,
      }
    }
    const out: Seg[] = []
    const skips = (top: number, bottom: number, from: string, to: string) => {
      for (const [id, el] of cells.current) {
        if (id === from || id === to) continue
        const sq = el.querySelector('.rf-tile')
        if (!sq) continue
        const r = rect(sq)
        if (r.cy > top && r.cy < bottom) return true
      }
      return false
    }
    for (const e of spec.edges) {
      const a = cells.current.get(e.from)
      const b = cells.current.get(e.to)
      const aSq = a?.querySelector('.rf-tile')
      const bSq = b?.querySelector('.rf-tile')
      if (!a || !b || !aSq || !bSq) continue
      const A = rect(aSq)
      const B = rect(bSq)
      const Ac = rect(a)
      const color = toneVar(STEPS[tiles.get(e.to)?.step ?? '']?.tone)
      if (Math.abs(A.cy - B.cy) < 4) {
        const x2 = B.l - 4
        out.push({
          d: `M${A.r + 4},${A.cy}H${x2 - 6}`,
          head: arrowHead(x2, B.cy, 'right'),
          color,
          dashed: e.dashed,
          label: e.label ? { x: (A.r + B.l) / 2, y: A.cy - 10, text: e.label } : undefined,
        })
      } else if (narrow && skips(A.b, B.t, e.from, e.to)) {
        const gx = Math.min(A.l, B.l) - 11
        const r = 6
        const x2 = B.l - 4
        out.push({
          d: `M${A.l - 4},${A.cy}H${gx + r}Q${gx},${A.cy} ${gx},${A.cy + r}V${B.cy - r}Q${gx},${B.cy} ${gx + r},${B.cy}H${x2 - 6}`,
          head: arrowHead(x2, B.cy, 'right'),
          color,
          dashed: e.dashed,
          label: e.label ? { x: B.l, y: B.t - 12, text: e.label } : undefined,
        })
      } else if (narrow || Math.abs(A.cx - B.cx) < 12) {
        const y1 = narrow ? A.b + 4 : Ac.b + 3
        const y2 = B.t - 4
        out.push({
          d: `M${B.cx},${y1}V${y2 - 6}`,
          head: arrowHead(B.cx, y2, 'down'),
          color,
          dashed: e.dashed,
          label: e.label
            ? { x: B.cx + 9, y: Math.min(y1 + 20, (y1 + y2) / 2 + 4), text: e.label }
            : undefined,
        })
      } else {
        const y1 = Ac.b + 3
        const y2 = B.t - 4
        const mid = y1 + 12
        const r = 7
        const s = B.cx > A.cx ? 1 : -1
        out.push({
          d: `M${A.cx},${y1}V${mid - r}Q${A.cx},${mid} ${A.cx + s * r},${mid}H${B.cx - s * r}Q${B.cx},${mid} ${B.cx},${mid + r}V${y2 - 6}`,
          head: arrowHead(B.cx, y2, 'down'),
          color,
          dashed: e.dashed,
          label: e.label ? { x: B.cx + 9, y: mid + 19, text: e.label } : undefined,
        })
      }
    }
    setSegs(out)
    setSize([base.width, base.height])
  }, [spec, boxW, narrow, tick])

  const shown = pinned ?? active ?? (highlightPart && tiles.has(highlightPart) ? highlightPart : null)
  const shownTile = shown ? tiles.get(shown) : undefined
  const shownStep = shownTile ? STEPS[shownTile.step] : undefined

  const cell = (t: FlowTile, style?: React.CSSProperties) => {
    const s = STEPS[t.step]
    const isOn = shown === t.id
    return (
      <button
        type="button"
        key={t.id}
        className="rf-cell"
        style={style}
        data-on={isOn}
        aria-pressed={pinned === t.id}
        ref={(el) => {
          if (el) cells.current.set(t.id, el)
          else cells.current.delete(t.id)
        }}
        onPointerEnter={(e) => e.pointerType === 'mouse' && setActive(t.id)}
        onPointerLeave={() => setActive(null)}
        onFocus={() => setActive(t.id)}
        onBlur={() => setActive(null)}
        onClick={() => setPinned((p) => (p === t.id ? null : t.id))}
      >
        <span className="rf-tile">
          <Glyph name={s.icon} size={32} tone={s.tone} />
          {t.badge && <span className="rf-badge">{t.badge}</span>}
        </span>
        <span className="rf-label">{t.label ?? s.label}</span>
      </button>
    )
  }

  const headCols = spec.headCols ?? 4

  return (
    <div className="rf-wrap">
      <div
        className="rf"
        ref={wrapRef}
        data-narrow={narrow}
        data-layout={spec.layout}
        role="group"
        aria-label={spec.ariaLabel}
      >
        {spec.head && (
          <div className="rf-row rf-head" style={{ ['--cols' as string]: headCols }}>
            {spec.head.map((h) => cell(h.tile, narrow ? undefined : { gridColumnStart: h.col }))}
          </div>
        )}
        <div
          className="rf-panels"
          style={
            spec.layout === 'split' && !narrow
              ? { gridTemplateColumns: spec.panels.map((p) => `${p.cols}fr`).join(' ') }
              : undefined
          }
        >
          {spec.panels.map((p) => (
            <section className="rf-panel" key={p.id} data-tone={p.tone}>
              <h4 className="rf-panel-label">{p.label}</h4>
              {p.rows.map((row, i) => (
                <div
                  className="rf-row"
                  key={i}
                  style={{ ['--cols' as string]: p.cols }}
                >
                  {row.map((t) => cell(t))}
                </div>
              ))}
            </section>
          ))}
        </div>
        <svg
          className="rf-links"
          width={size[0]}
          height={size[1]}
          viewBox={`0 0 ${size[0]} ${size[1]}`}
          aria-hidden
        >
          {segs.map((s, i) => (
            <g key={i} style={{ color: s.color }}>
              <path
                className="rf-link"
                d={s.d}
                strokeDasharray={s.dashed ? '4 4' : undefined}
              />
              <path className="rf-arrowhead" d={s.head} />
              {s.label && (
                <text className="rf-link-label" x={s.label.x} y={s.label.y}>
                  {s.label.text}
                </text>
              )}
            </g>
          ))}
        </svg>
      </div>
      <p className="sg-say rf-say" aria-live="polite">
        {shownTile && shownStep ? (
          <>
            <span className="rf-say-glyph">
              <Glyph name={shownStep.icon} size={18} tone={shownStep.tone} />
            </span>
            <b>{shownTile.label ?? shownStep.label}.</b> {shownTile.detail ?? shownStep.detail}
          </>
        ) : (
          say
        )}
      </p>
    </div>
  )
}
