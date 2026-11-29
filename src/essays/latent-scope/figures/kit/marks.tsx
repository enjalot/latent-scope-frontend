import { useEffect, useState, type ReactNode, type RefObject } from 'react'
import './kit.css'

export type V2 = [number, number]

export const CLUSTER_COLORS = [
  'var(--ls-c0)',
  'var(--ls-c1)',
  'var(--ls-c2)',
  'var(--ls-c3)',
  'var(--ls-c4)',
]
export const OLD = 'var(--ls-old)'
export const NOISE = 'var(--ls-noise)'

export const diamondPath = (x: number, y: number, r: number) =>
  `M${x},${y - r}L${x + r},${y}L${x},${y + r}L${x - r},${y}Z`

export function Centroid({
  x,
  y,
  r = 5.5,
  color = 'var(--text)',
  opacity = 1,
  dashed,
  strong,
}: {
  x: number
  y: number
  r?: number
  color?: string
  opacity?: number
  dashed?: boolean
  strong?: boolean
}) {
  return (
    <path
      className="kit-centroid"
      vectorEffect="non-scaling-stroke"
      d={diamondPath(x, y, r)}
      stroke={color}
      fill={`color-mix(in srgb, ${color} 16%, var(--fig-bg))`}
      strokeWidth={strong ? 2.2 : 1.5}
      strokeDasharray={dashed ? '2.5 2' : undefined}
      opacity={opacity}
    />
  )
}

export function Dot({
  x,
  y,
  r = 3,
  color = OLD,
  opacity = 1,
  ring,
}: {
  x: number
  y: number
  r?: number
  color?: string
  opacity?: number
  ring?: string
}) {
  return (
    <circle
      cx={x}
      cy={y}
      r={r}
      fill={color}
      opacity={opacity}
      stroke={ring}
      strokeWidth={ring ? 1.2 : 0}
    />
  )
}

export type LegendItem = {
  mark: 'dot' | 'centroid' | 'region' | 'link' | 'cross'
  label: ReactNode
  color?: string
  dashed?: boolean
  ring?: string
}

function LegendMark({ item }: { item: LegendItem }) {
  const c = item.color ?? 'var(--text-2)'
  return (
    <svg className="kit-legend-mark" viewBox="-10 -10 20 20" width={18} height={18} aria-hidden>
      {item.mark === 'dot' && <Dot x={0} y={0} r={4} color={c} ring={item.ring} />}
      {item.mark === 'centroid' && <Centroid x={0} y={0} r={5.5} color={c} dashed={item.dashed} />}
      {item.mark === 'region' && (
        <circle
          className="kit-region"
          cx={0}
          cy={0}
          r={7.5}
          stroke={c}
          fill={c}
          strokeDasharray={item.dashed ? '3 2.5' : undefined}
        />
      )}
      {item.mark === 'link' && (
        <line
          className="kit-link"
          x1={-9}
          y1={4}
          x2={9}
          y2={-4}
          stroke={c}
          strokeDasharray={item.dashed ? '3 3' : undefined}
        />
      )}
      {item.mark === 'cross' && (
        <path
          d="M-3.5,-3.5L3.5,3.5M3.5,-3.5L-3.5,3.5"
          stroke={c}
          strokeWidth={1.6}
          strokeLinecap="round"
        />
      )}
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

export const pxScale = (viewW: number, boxW: number) => (n: number) =>
  n * Math.max(1, viewW / Math.max(1, boxW))
