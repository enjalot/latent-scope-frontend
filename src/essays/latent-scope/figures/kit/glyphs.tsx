import type { ReactNode } from 'react'
import { registerGlyphs } from '../../../runtime/diagram/glyphs'

// Step icons for Latent Scope, in Moonshine's glyph grammar: a 24-unit box
// centred on 0,0, outlines in the tone over a pale wash of it, inner detail
// as lines with no fill.
const line = 'mn-dg-glyph-line'
const solid = { fill: 'currentColor' }

export const LS_GLYPHS: Record<string, ReactNode> = {
  // Ingest: tabular rows normalized into input.parquet
  ingest: (
    <g>
      <rect x={-9} y={-8.5} width={18} height={17} rx={2.5} />
      <path className={line} d="M-9,-3 H9 M-9,2.5 H9 M-2.5,-3 V8.5" />
    </g>
  ),
  // Embed: row encoded into a high-dimensional vector of numbers
  embed: (
    <g>
      <rect x={-9.5} y={-7.5} width={19} height={15} rx={2.5} />
      <path className={line} d="M-5.5,4 V-1.5 M-1.8,4 V-4.5 M1.9,4 V0.5 M5.6,4 V-3.2" />
    </g>
  ),
  // Project (UMAP): high-D vectors laid out on 2D/3D axes
  umap: (
    <g>
      <path className={line} d="M-9.5,-9.5 V9 H10" />
      <circle cx={-3.5} cy={-3.5} r={2.3} />
      <circle cx={4.8} cy={-1.2} r={2.3} />
      <circle cx={-1.2} cy={3.8} r={2.3} />
    </g>
  ),
  // Cluster: points partitioned into semantic regions
  cluster: (
    <g>
      <polygon points="-8.5,-7 1,-8.5 8.5,-2 6.5,7.5 -4.5,8.5 -9,1" />
      <path className={line} d="M1,-8.5 L-0.5,0.5 L8.5,-2 M-0.5,0.5 L-4.5,8.5 M-9,1 L-0.5,0.5" />
    </g>
  ),
  // Label (LLM): concise title tag summarizing a cluster
  label: (
    <g>
      <path d="M-9,-9 H0.5 L9.5,0 L0.5,9 L-9,-0.5 Z" />
      <circle className={line} cx={-4.6} cy={-4.6} r={1.6} />
    </g>
  ),
  // Scope: bound lens combining vectors, map, clusters, and labels
  scope: (
    <g>
      <circle cx={0} cy={0} r={8.5} />
      <path className={line} d="M0,-10.5 V-6 M0,6 V10.5 M-10.5,0 H-6 M6,0 H10.5" />
      <circle cx={0} cy={0} r={2.2} style={solid} />
    </g>
  ),
  // Explore: scatter map with an interactive selection loop
  explore: (
    <g>
      <circle cx={-2} cy={-2} r={6.8} />
      <path className={line} d="M3,3 L9.2,9.2" />
      <circle cx={-4} cy={-3.2} r={1.3} style={solid} />
      <circle cx={-0.6} cy={-4.2} r={1.3} style={solid} />
      <circle cx={-1.8} cy={-0.2} r={1.3} style={solid} />
    </g>
  ),
  // Compare: two linked maps side by side
  compare: (
    <g>
      <rect x={-10} y={-7.5} width={8} height={15} rx={2} />
      <rect x={2} y={-7.5} width={8} height={15} rx={2} />
      <path className={line} d="M-2,0 H2 M-6.5,-2.5 H-5.5 M5.5,2 H6.5" />
    </g>
  ),
  // Saved reducer: anchor checkpoint on disk
  save: (
    <g>
      <rect x={-8.5} y={-8.5} width={17} height={17} rx={2.5} />
      <path className={line} d="M-5,-8.5 V-2.5 H5 V-8.5 M-4.5,8.5 V2.5 H4.5 V8.5" />
    </g>
  ),
  // Append new rows
  append: (
    <g>
      <rect x={-9} y={-6} width={13} height={14} rx={2} />
      <path className={line} d="M-6,-1.5 H1 M-6,3 H1 M7,-9.5 V-3.5 M4,-6.5 H10" />
    </g>
  ),
  // Transform-from: project new rows through a saved reducer without moving existing points
  transform: (
    <g>
      <circle cx={-3.5} cy={1.5} r={6.5} />
      <path className={line} d="M2.5,-4.5 L8.8,-8.8 M5.5,-9.2 L9,-9 L8.6,-5.5" />
      <circle cx={-5.2} cy={0.2} r={1.4} style={solid} />
      <circle cx={-1.6} cy={3} r={1.4} style={solid} />
    </g>
  ),
  // AlignedUMAP: two temporal snapshots bridged by alignment links
  align: (
    <g>
      <rect x={-9.5} y={-8} width={7.5} height={16} rx={2} />
      <rect x={2} y={-8} width={7.5} height={16} rx={2} />
      <path className={line} d="M-2,-3.5 H2 M-2,0 H2 M-2,3.5 H2" />
    </g>
  ),
  // Register-to: locked coordinate frame brackets
  register: (
    <g>
      <rect x={-5.5} y={-5.5} width={11} height={11} rx={2} />
      <path
        className={line}
        d="M-9.5,-5 V-9.5 H-5 M5,-9.5 H9.5 V-5 M9.5,5 V9.5 H5 M-5,9.5 H-9.5 V5"
      />
    </g>
  ),
}

let registered = false
export function ensureLsGlyphs() {
  if (registered) return
  registerGlyphs(LS_GLYPHS)
  registered = true
}

ensureLsGlyphs()
