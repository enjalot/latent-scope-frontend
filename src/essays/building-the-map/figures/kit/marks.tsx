import { useEffect, useState, type ReactNode, type RefObject } from 'react'
import '../arrivals.css'
import './kit.css'

// The marks every illustration in this article draws with.
//   dot      an image
//   diamond  a centroid; a larger diamond is a coarser tier
//   outline  a room
// Colour says which pictures: a hue per kind of picture (or per arriving
// collection), grey for what is already on the map.

export type V2 = [number, number]

// Kinds of picture in the Part I illustrations.
export const KIND = ['var(--set-3)', 'var(--set-2)', 'var(--set-0)', 'var(--set-4)']
export const OLD = 'var(--map-old)'
// An arrival that joined an existing room: a pale tint of its collection, as on the arrivals map.
export const joined = (c: string) => `color-mix(in srgb, ${c} 42%, var(--map-joined-mix))`

export const TIER_R = { coarse: 7.5, medium: 5, fine: 3.2 } as const
export type Tier = keyof typeof TIER_R

export const diamondPath = (x: number, y: number, r: number) =>
  `M${x},${y - r}L${x + r},${y}L${x},${y + r}L${x - r},${y}Z`

type CentroidProps = {
  x: number
  y: number
  tier?: Tier
  r?: number
  color?: string
  opacity?: number
  dashed?: boolean // a candidate that is not kept
  strong?: boolean
}

export function Centroid({ x, y, tier = 'fine', r, color = 'var(--text)', opacity = 1, dashed, strong }: CentroidProps) {
  const rad = r ?? TIER_R[tier]
  return (
    <path
      className="kit-centroid"
      vectorEffect="non-scaling-stroke"
      d={diamondPath(x, y, rad)}
      stroke={color}
      fill={`color-mix(in srgb, ${color} 16%, var(--fig-bg))`}
      strokeWidth={strong ? 2.4 : Math.max(1.2, Math.min(2, rad * 0.3))}
      strokeDasharray={dashed ? '2.5 2' : undefined}
      opacity={opacity}
    />
  )
}

export function Dot({ x, y, r = 2.8, color = OLD, opacity = 1, ring }: { x: number; y: number; r?: number; color?: string; opacity?: number; ring?: string }) {
  return <circle cx={x} cy={y} r={r} fill={color} opacity={opacity} stroke={ring} strokeWidth={ring ? 1 : 0} />
}

// ---- Legend: built from the same marks, so it cannot drift -----------------
export type LegendItem = {
  mark: 'dot' | 'centroid' | 'room' | 'ball' | 'link' | 'ghost'
  label: ReactNode
  color?: string
  tier?: Tier
  dashed?: boolean
  ring?: string
  flat?: boolean
}

function LegendMark({ item }: { item: LegendItem }) {
  const c = item.color ?? 'var(--text-2)'
  return (
    <svg className="kit-legend-mark" viewBox="-10 -10 20 20" width={18} height={18} aria-hidden>
      {item.mark === 'dot' && <Dot x={0} y={0} r={4} color={c} ring={item.ring} />}
      {item.mark === 'centroid' && <Centroid x={0} y={0} r={item.tier ? TIER_R[item.tier] : 5.5} color={c} dashed={item.dashed} />}
      {item.mark === 'room' && <circle className="kit-room" cx={0} cy={0} r={8} style={item.color ? { stroke: c, fill: c } : undefined} />}
      {item.mark === 'ghost' && <circle className="sg-ghost" cx={0} cy={0} r={8} />}
      {item.mark === 'ball' && <circle className="kit-ball" cx={0} cy={0} r={8} stroke={c} fill={c} />}
      {item.mark === 'link' && <line className="kit-link" x1={-9} y1={item.flat ? 0 : 5} x2={9} y2={item.flat ? 0 : -5} stroke={c} strokeDasharray={item.dashed ? '3 3' : undefined} />}
    </svg>
  )
}

export function Legend({ items }: { items: LegendItem[] }) {
  return (
    <div className="kit-legend">
      {items.map((it, i) => (
        <span key={i}>
          <LegendMark item={it} />
          {it.label}
        </span>
      ))}
    </div>
  )
}

// ---- Small shared helpers ---------------------------------------------------
export function makeRng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

export function useBoxWidth(ref: RefObject<HTMLElement | null>, fallback: number) {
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

// Text inside a scaled SVG: `px(13)` is the font size in viewBox units that
// renders at 13 CSS px or larger whatever the figure's width.
export const pxScale = (viewW: number, boxW: number) => (n: number) => n * Math.max(1, viewW / Math.max(1, boxW))
