import { useEffect, useState } from 'react'
import type { FigureProps } from './registry'
import { str } from '../../runtime/lib/params'
import './arrivals.css'

// Adjacent room contact-sheet triplets (3 immediate 3D neighbours per example) from the real
// 104M MONET world (`world-monet-104m-voronoi-flat`). Demonstrates contrastive naming: visually
// similar rooms sitting right beside each other receive distinct, concrete names.
export const DEFAULTS = { show: 'cars', keys: '' }

type NeighborGroup = {
  key: string
  label: string
  image: string
  note: string
  rooms: { id: number; name: string; count: number }[]
}

const fmt = (n: number) => n.toLocaleString('en-US')
const ROW_COLORS = ['var(--set-0)', 'var(--set-3)', 'var(--set-1)']
const ROW_LABELS = ['Room A', 'Neighbour B', 'Neighbour C']

export default function NeighborRooms(props: FigureProps) {
  const keysRaw = str(props.keys, DEFAULTS.keys).trim()
  const subset = keysRaw ? keysRaw.split(',').map((k) => k.trim()).filter(Boolean) : []
  const initialShow = str(props.show, subset[0] || DEFAULTS.show)
  const [groups, setGroups] = useState<NeighborGroup[]>([])
  const [key, setKey] = useState(initialShow)

  useEffect(() => {
    fetch(`${`${import.meta.env.BASE_URL}essays/building-the-map/`}data/neighbors.json`)
      .then((r) => r.json())
      .then(setGroups)
      .catch(() => setGroups([]))
  }, [])

  const visible = subset.length
    ? subset.map((k) => groups.find((x) => x.key === k)).filter((x): x is NeighborGroup => Boolean(x))
    : groups
  const g = visible.find((x) => x.key === key) || visible[0]
  if (!g) return <div className="fits" style={{ minHeight: 380 }} />

  const url = `${`${import.meta.env.BASE_URL}essays/building-the-map/`}${g.image}`
  const nRows = g.rooms.length
  return (
    <div className="fits">
      {visible.length > 1 && (
        <div className="fits-pick fits-pick-inline">
          {visible.map((x) => (
            <button type="button" key={x.key} aria-pressed={x.key === g.key} onClick={() => setKey(x.key)}>
              {x.label}
            </button>
          ))}
        </div>
      )}
      {g.rooms.map((rm, idx) => {
        const yPct = nRows > 1 ? (idx / (nRows - 1)) * 100 : 0
        return (
          <div className="fits-row" key={rm.id}>
            <p>
              <i style={{ background: ROW_COLORS[idx % ROW_COLORS.length] }} />
              {ROW_LABELS[idx] ?? `Neighbour ${idx + 1}`}: “{rm.name}” <small>{fmt(rm.count)} images</small>
            </p>
            <div
              className="fits-strip"
              role="img"
              aria-label={`Six images from ${rm.name}`}
              style={{
                backgroundImage: `url(${url})`,
                backgroundSize: `100% ${nRows * 100}%`,
                backgroundPosition: `0 ${yPct}%`,
              }}
            />
          </div>
        )
      })}
      <p className="sg-say" style={{ minHeight: 'auto', marginTop: 6 }}>
        {g.note}
      </p>
    </div>
  )
}
