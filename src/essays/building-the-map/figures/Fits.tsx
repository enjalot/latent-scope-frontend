import { useEffect, useState } from 'react'
import type { FigureProps } from './registry'
import { str } from '../../runtime/lib/params'
import './arrivals.css'

// Arriving images beside what the map already held in the same place.
// Data: public/data/fits.json and public/media/fits/*.webp, baked by scripts/bake.py. Each strip is one image file:
// the top row is six arriving images, the bottom row six images the room (or the nearest existing room) already had.
// Supports two modes via markdown attributes:
//   - inline (`keys=churches,ships,...`): compact switcher for only the examples discussed in the adjacent paragraph.
//   - full (default, no `keys`): grouped explorer of all baked examples from the seven-collection run.
export const DEFAULTS = { show: 'churches', keys: '' }

type Fit = {
  key: string
  kind: 'joined' | 'beside'
  set: string
  setName: string
  image: string
  arrived: number
  room: string
  roomImages: number
  newRoom?: string
}

const ORDER = ['bl250k', 'rxrx1', 'nct_crc', 'rxrx3', 'prelinger', 'gz2', 'nih_cxr']
const LABEL: Record<string, string> = {
  churches: 'churches',
  ships: 'sailing ships',
  maps: 'maps',
  cravats: 'portraits',
  warfilm: 'war footage',
  farm: 'farm machinery',
  swirls: 'tissue slides',
  townscapes: 'townscapes',
  xrays: 'chest X-rays',
  initials: 'initial letters',
  planets: 'galaxies (joined)',
  galaxies: 'galaxies (new room)',
  cells: 'cells (RxRx1)',
  cells3: 'cells (RxRx3)',
}
const fmt = (n: number) => n.toLocaleString('en-US')

export default function Fits(props: FigureProps) {
  const keysRaw = str(props.keys, DEFAULTS.keys).trim()
  const subset = keysRaw ? keysRaw.split(',').map((k) => k.trim()).filter(Boolean) : []
  const initialShow = str(props.show, subset[0] || DEFAULTS.show)
  const [fits, setFits] = useState<Fit[]>([])
  const [key, setKey] = useState(initialShow)

  useEffect(() => {
    fetch(`${`${import.meta.env.BASE_URL}essays/building-the-map/`}data/fits.json`)
      .then((r) => r.json())
      .then(setFits)
      .catch(() => setFits([]))
  }, [])

  const visible = subset.length ? subset.map((k) => fits.find((x) => x.key === k)).filter((x): x is Fit => Boolean(x)) : fits
  const f = visible.find((x) => x.key === key) || visible[0]
  if (!f) return <div className="fits" style={{ minHeight: subset.length ? 240 : 300 }} />

  const col = `var(--set-${ORDER.indexOf(f.set)})`
  const url = `${`${import.meta.env.BASE_URL}essays/building-the-map/`}${f.image}`
  const isInline = subset.length > 0

  const group = (kind: Fit['kind'], title: string) => (
    <>
      <span>{title}</span>
      {visible
        .filter((x) => x.kind === kind)
        .map((x) => (
          <button type="button" key={x.key} aria-pressed={x.key === f.key} onClick={() => setKey(x.key)}>
            {LABEL[x.key] || x.key}
          </button>
        ))}
    </>
  )

  return (
    <div className="fits">
      {isInline ? (
        visible.length > 1 && (
          <div className="fits-pick fits-pick-inline">
            {visible.map((x) => (
              <button type="button" key={x.key} aria-pressed={x.key === f.key} onClick={() => setKey(x.key)}>
                {LABEL[x.key] || x.key}
              </button>
            ))}
          </div>
        )
      ) : (
        <div className="fits-pick">
          {group('joined', 'Joined a room that existed')}
          {group('beside', 'Got a new room')}
        </div>
      )}
      <div className="fits-row">
        <p>
          <i style={{ background: col }} />
          Arrived: {fmt(f.arrived)}{' '}
          {f.setName
            .toLowerCase()
            .replace('british library', 'British Library')
            .replace('prelinger', 'Prelinger')
            .replace('rxrx', 'RxRx')
            .replace('galaxy zoo', 'Galaxy Zoo')}{' '}
          <small>{f.kind === 'joined' ? `placed in “${f.room}”` : `in a new room, later named “${f.newRoom}”`}</small>
        </p>
        <div
          className="fits-strip"
          role="img"
          aria-label={`Six arriving images: ${f.setName}`}
          style={{ backgroundImage: `url(${url})`, backgroundPosition: '0 0' }}
        />
      </div>
      <div className="fits-row">
        <p>
          <i style={{ background: 'var(--map-old)' }} />
          {f.kind === 'joined' ? 'Already in that room' : 'The nearest room that existed'}: “{f.room}”{' '}
          <small>{fmt(f.roomImages)} images</small>
        </p>
        <div
          className="fits-strip"
          role="img"
          aria-label={`Six images already on the map: ${f.room}`}
          style={{ backgroundImage: `url(${url})`, backgroundPosition: '0 100%' }}
        />
      </div>
    </div>
  )
}
