import type { ReactNode } from 'react'
import { registerGlyphs } from '../../../runtime/diagram/glyphs'

// Step icons for this article, in Moonshine's glyph grammar: a 24-unit box
// centred on 0,0, outlines in the tone over a pale wash of it, inner detail
// as lines with no fill. A diamond is always a centroid and a round dot is
// always an image, the same marks the illustrations use (see marks.tsx).
const line = 'mn-dg-glyph-line'
const solid = { fill: 'currentColor' }

const dm = (x: number, y: number, r: number) => `M${x},${y - r} L${x + r},${y} L${x},${y + r} L${x - r},${y} Z`

export const MAP_GLYPHS: Record<string, ReactNode> = {
  // A collection of images (stacked pictures)
  images: (
    <g>
      <rect x={-9} y={-8.5} width={14} height={13} rx={2} />
      <rect x={-5} y={-4.5} width={14} height={13} rx={2} />
      <path className={line} d="M-3,5.5 L0.5,1.5 L3,4 L5,2.5 L7,5.5" />
    </g>
  ),
  // The centroid ladder: one, two, three diamonds, coarse to fine
  ladder: (
    <g>
      <path d={dm(0, -6.6, 3.4)} />
      <path d={dm(-4.2, 0.8, 2.6) + dm(4.2, 0.8, 2.6)} />
      <path d={dm(-7.2, 7.4, 2) + dm(0, 7.4, 2) + dm(7.2, 7.4, 2)} />
    </g>
  ),
  // Global layout of the coarse top: centroids given coordinates
  layout: (
    <g>
      <path className={line} d="M-9.5,-10 V9 H10" />
      <path d={dm(-3.5, -4.5, 2.7) + dm(4.5, -1, 2.7) + dm(-2, 3.5, 2.7)} />
    </g>
  ),
  // Chaining: a child placed from several parents on the tier above
  chain: (
    <g>
      <path className={line} d="M-6.2,-3.8 L-1.4,3.6 M0,-3.6 V3 M6.2,-3.8 L1.4,3.6" />
      <path d={dm(-7.2, -6.4, 2.7) + dm(0, -6.4, 2.7) + dm(7.2, -6.4, 2.7)} />
      <path d={dm(0, 6.2, 3.2)} />
    </g>
  ),
  // Placing an image inside its nearest centroid's safe ball
  place: (
    <g>
      <circle cx={0} cy={0} r={9.3} />
      <path className={line} d={dm(-1.2, 1.2, 3)} />
      <circle cx={4.4} cy={-4} r={1.9} style={solid} />
    </g>
  ),
  // Placing a brand-new image from a compact index
  lookup: (
    <g>
      <rect x={-9.5} y={-8} width={11} height={16} rx={2} />
      <path className={line} d="M-6.5,-3.8 H-1.5 M-6.5,0 H-1.5 M-6.5,3.8 H-3.5 M3.5,0 H10 M7.4,-2.6 L10,0 L7.4,2.6" />
    </g>
  ),
  // Rooms cut from the map
  rooms: (
    <g>
      <polygon points="-8.5,-7 1,-8.5 8.5,-2 6.5,7.5 -4.5,8.5 -9,1" />
      <path className={line} d="M1,-8.5 L-0.5,0.5 L8.5,-2 M-0.5,0.5 L-4.5,8.5 M-9,1 L-0.5,0.5" />
    </g>
  ),
  // Rooms eased apart
  spread: (
    <g>
      <circle cx={-4.3} cy={0} r={3.5} />
      <circle cx={4.3} cy={0} r={3.5} />
      <path className={line} d="M-9.4,-2.4 L-11.4,0 L-9.4,2.4 M9.4,-2.4 L11.4,0 L9.4,2.4" />
    </g>
  ),
  // Naming a room
  name: (
    <g>
      <path d="M-9,-9 H0.5 L9.5,0 L0.5,9 L-9,-0.5 Z" />
      <circle className={line} cx={-4.6} cy={-4.6} r={1.6} />
    </g>
  ),
  // Shrink-wrapped cells
  wrap: (
    <g>
      <path d="M-8.5,-8.5 H0 V0 H8.5 V8.5 H-8.5 Z" />
      <path className={line} d="M-8.5,0 H0 V8.5" />
    </g>
  ),
  // The novelty test: is a candidate centroid clear of what the map has?
  novelty: (
    <g>
      <circle cx={-4.6} cy={0} r={5.6} />
      <path className={line} d={dm(-4.6, 0, 2.3)} />
      <path d={dm(7.8, 0, 2.8)} />
      <path className={line} d="M1.6,-2.4 V2.4 M4.2,-2.4 V2.4" />
    </g>
  ),
  // A centroid added to the table
  newcentroid: (
    <g>
      <path d={dm(-2, 2, 6.4)} />
      <path className={line} d="M7.2,-10.2 V-4.2 M4.2,-7.2 H10.2" />
    </g>
  ),
  // Docking beside the map, or seeding an island off its coast
  island: (
    <g>
      <circle cx={-3} cy={2.6} r={6.6} />
      <circle cx={7.4} cy={-6.6} r={3} />
    </g>
  ),
}

let registered = false
export function ensureMapGlyphs() {
  if (registered) return
  registerGlyphs(MAP_GLYPHS)
  registered = true
}

ensureMapGlyphs()
