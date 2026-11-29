import { useState } from 'react'
import type { FigureProps } from './registry'
import { Glyph } from '../../runtime/diagram/glyphs'
import { ensureLsGlyphs } from './kit/glyphs'
import { CLUSTER_COLORS } from './kit/marks'
import { num } from '../../runtime/lib/params'
import './kit/kit.css'
import './IndexArchitecture.css'

ensureLsGlyphs()

export const DEFAULTS = { row: 1 }
export const PARAM_HINTS = { row: { min: 0, max: 4, step: 1 } }

type RowSample = {
  lsIndex: number
  text: string
  branchA: {
    vec: string
    xy: [number, number]
    cluster: number
    label: string
    colorIdx: number
  }
  branchB: {
    vec: string
    xy: [number, number]
    cluster: number
    label: string
    colorIdx: number
  }
}

// Real rows sampled directly from /data/latent-scope/dadabase:
//   input.parquet, lancedb/emb-embedding-002.lance, embeddings/embedding-001.h5 (legacy),
//   umaps/umap-004.parquet, umaps/umap-001.parquet,
//   clusters/cluster-006.parquet (+ labels-001), clusters/cluster-001.parquet (+ labels-001).
const ROWS: RowSample[] = [
  {
    lsIndex: 1,
    text: 'What item of clothing does an asthmatic person hate the most? Pants.',
    branchA: { vec: '[0.00, 0.09, …]', xy: [-0.17, 0.09], cluster: 375, label: 'Dad Jokes Wordplay', colorIdx: 0 },
    branchB: { vec: '[0.02, 0.06, …]', xy: [0.3, -0.17], cluster: 295, label: 'Humorous Puns and Jokes', colorIdx: 0 },
  },
  {
    lsIndex: 5,
    text: 'What do dentists call their x-rays? Tooth pics!',
    branchA: { vec: '[-0.03, 0.01, …]', xy: [-0.61, -0.13], cluster: 191, label: 'Dad Jokes Dental', colorIdx: 1 },
    branchB: { vec: '[0.10, 0.07, …]', xy: [0.39, -0.54], cluster: 117, label: 'Dental Jokes', colorIdx: 1 },
  },
  {
    lsIndex: 9,
    text: "Why did the mermaid blush? She saw the ocean's bottom.",
    branchA: { vec: '[0.01, 0.05, …]', xy: [0.3, -0.05], cluster: 149, label: 'Fishing Boat Wordplay', colorIdx: 2 },
    branchB: { vec: '[0.08, 0.07, …]', xy: [-0.03, 0.42], cluster: 103, label: 'Fish and Sea Puns', colorIdx: 2 },
  },
  {
    lsIndex: 10,
    text: "I haven't seen many advent calendars this year. Their days are numbered.",
    branchA: { vec: '[0.00, -0.03, …]', xy: [-0.53, -0.32], cluster: 153, label: 'Numbers And Dates Jokes', colorIdx: 3 },
    branchB: { vec: '[-0.01, 0.04, …]', xy: [0.06, -0.4], cluster: 167, label: 'Date and Calendar Jokes', colorIdx: 3 },
  },
  {
    lsIndex: 11,
    text: "Why is the Moscow subway so busy? Everybody's Russian.",
    branchA: { vec: '[0.07, -0.04, …]', xy: [0.16, -0.16], cluster: 239, label: 'Russian Humor', colorIdx: 4 },
    branchB: { vec: '[-0.01, 0.09, …]', xy: [0.29, 0.27], cluster: 246, label: 'Political and Cultural Jokes', colorIdx: 4 },
  },
]

export default function IndexArchitecture(props: FigureProps) {
  const initRow = Math.min(ROWS.length - 1, Math.max(0, Math.round(num(props.row, DEFAULTS.row))))
  const [selected, setSelected] = useState(initRow)
  const [branch, setBranch] = useState<'A' | 'B'>('A')

  const isA = branch === 'A'
  const active = ROWS[selected]
  const activeBranch = isA ? active.branchA : active.branchB

  const embedFile = isA ? 'emb-embedding-002.lance' : 'embedding-001.h5'
  const embedSub = isA ? 'LanceDB · MiniLM (384d)' : 'legacy HDF5 · Nomic (768d)'
  const umapFile = isA ? 'umap-004.parquet' : 'umap-001.parquet'
  const clusterFile = isA ? 'cluster-006.parquet' : 'cluster-001.parquet'
  const clusterSub = isA ? 'HDBSCAN · 468 clusters' : 'HDBSCAN · 309 clusters'

  return (
    <div className="sg ls-idx">
      <div className="ls-idx-bar">
        <div className="sg-group">
          <span className="sg-group-label">Active branch</span>
          <button type="button" aria-pressed={isA} onClick={() => setBranch('A')}>
            scopes-004 (MiniLM · LanceDB)
          </button>
          <button type="button" aria-pressed={!isA} onClick={() => setBranch('B')}>
            scopes-001 (Nomic · legacy h5)
          </button>
        </div>
        <span className="ls-idx-hint">Click any row to trace its ls_index across files</span>
      </div>

      <div className="ls-idx-files">
        <div className="ls-idx-col ls-idx-col-source">
          <div className="ls-idx-col-head">
            <Glyph name="ingest" size={16} tone="flow" />
            <div>
              <div className="ls-idx-fname">input.parquet</div>
              <div className="ls-idx-fsub">shared source of truth</div>
            </div>
          </div>
          <div className="ls-idx-rows">
            {ROWS.map((r, i) => (
              <button
                key={r.lsIndex}
                type="button"
                className="ls-idx-row"
                data-active={i === selected}
                onClick={() => setSelected(i)}
              >
                <span className="ls-idx-num">{r.lsIndex}</span>
                <span className="ls-idx-text">{r.text}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="ls-idx-col">
          <div className="ls-idx-col-head">
            <Glyph name="embed" size={16} tone="flow" />
            <div>
              <div className="ls-idx-fname">{embedFile}</div>
              <div className="ls-idx-fsub">{embedSub}</div>
            </div>
          </div>
          <div className="ls-idx-rows">
            {ROWS.map((r, i) => {
              const b = isA ? r.branchA : r.branchB
              return (
                <button
                  key={r.lsIndex}
                  type="button"
                  className="ls-idx-row ls-idx-mono"
                  data-active={i === selected}
                  onClick={() => setSelected(i)}
                >
                  <span className="ls-idx-num">{r.lsIndex}</span>
                  <span className="ls-idx-val">{b.vec}</span>
                </button>
              )
            })}
          </div>
        </div>

        <div className="ls-idx-col">
          <div className="ls-idx-col-head">
            <Glyph name="umap" size={16} tone="flow" />
            <div>
              <div className="ls-idx-fname">{umapFile}</div>
              <div className="ls-idx-fsub">normalized [-1, 1]</div>
            </div>
          </div>
          <div className="ls-idx-rows">
            {ROWS.map((r, i) => {
              const b = isA ? r.branchA : r.branchB
              return (
                <button
                  key={r.lsIndex}
                  type="button"
                  className="ls-idx-row ls-idx-mono"
                  data-active={i === selected}
                  onClick={() => setSelected(i)}
                >
                  <span className="ls-idx-num">{r.lsIndex}</span>
                  <span className="ls-idx-val">
                    ({b.xy[0].toFixed(2)}, {b.xy[1].toFixed(2)})
                  </span>
                </button>
              )
            })}
          </div>
        </div>

        <div className="ls-idx-col">
          <div className="ls-idx-col-head">
            <Glyph name="cluster" size={16} tone="flow" />
            <div>
              <div className="ls-idx-fname">{clusterFile}</div>
              <div className="ls-idx-fsub">{clusterSub}</div>
            </div>
          </div>
          <div className="ls-idx-rows">
            {ROWS.map((r, i) => {
              const b = isA ? r.branchA : r.branchB
              const col = CLUSTER_COLORS[b.colorIdx]
              return (
                <button
                  key={r.lsIndex}
                  type="button"
                  className="ls-idx-row"
                  data-active={i === selected}
                  onClick={() => setSelected(i)}
                >
                  <span className="ls-idx-num">{r.lsIndex}</span>
                  <span className="ls-idx-dot" style={{ background: col }} />
                  <span className="ls-idx-val">
                    #{b.cluster} {b.label}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      </div>

      <p className="sg-say">
        <b>Row ls_index = {active.lsIndex}.</b> Switching between <code>scopes-004</code> (1.0 LanceDB vector table)
        and <code>scopes-001</code> (legacy HDF5) never touches <code>input.parquet</code>. Every table aligns strictly
        by <code>ls_index</code>, placing this joke at{' '}
        <code>
          ({activeBranch.xy[0].toFixed(2)}, {activeBranch.xy[1].toFixed(2)})
        </code>{' '}
        in cluster <b>#{activeBranch.cluster} ({activeBranch.label})</b>.
      </p>
    </div>
  )
}
