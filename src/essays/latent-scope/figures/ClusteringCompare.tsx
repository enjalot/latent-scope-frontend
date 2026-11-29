import { useMemo, useRef, useState } from 'react'
import type { FigureProps } from './registry'
import {
  CLUSTER_COLORS,
  Centroid,
  Dot,
  Legend,
  NOISE,
  makeRng,
  pxScale,
  useBoxWidth,
  type V2,
} from './kit/marks'
import { num, str } from '../../runtime/lib/params'
import './kit/kit.css'
import './ClusteringCompare.css'

export const DEFAULTS = { method: 'hdbscan', minClusterSize: 16, minSamples: 5, k: 6 }
export const PARAM_HINTS = {
  minClusterSize: { min: 6, max: 40, step: 2 },
  minSamples: { min: 1, max: 6, step: 1 },
  k: { min: 3, max: 8, step: 1 },
}

type Method = 'hdbscan' | 'evoc' | 'kmeans'

const W = 440
const H = 310

// Synthetic 2D multi-density point cloud:
// 3 tight clusters (~22–26 pts), 1 curved arc (~28 pts), 1 broad sparse cluster (~36 pts), and 18 scattered noise points.
function buildCloud(): V2[] {
  const r = makeRng(4207)
  const gauss = () =>
    Math.sqrt(-2 * Math.log(1 - r() + 1e-9)) * Math.cos(Math.PI * 2 * r())
  const pts: V2[] = []

  const addBlob = (cx: number, cy: number, sx: number, sy: number, n: number) => {
    for (let i = 0; i < n; i++) {
      pts.push([cx + gauss() * sx, cy + gauss() * sy])
    }
  }

  // Three compact dense clusters
  addBlob(106, 92, 13, 12, 24)
  addBlob(192, 198, 12, 13, 22)
  addBlob(92, 232, 13, 12, 22)

  // Curved crescent cluster
  for (let i = 0; i < 28; i++) {
    const a = -0.35 + (i / 27) * 2.15 + (r() - 0.5) * 0.08
    const rad = 52 + (r() - 0.5) * 11
    pts.push([316 + Math.cos(a) * rad, 114 + Math.sin(a) * rad])
  }

  // Broad, looser-density cluster
  addBlob(328, 234, 34, 24, 38)

  // Background scattered outliers
  for (let i = 0; i < 18; i++) {
    pts.push([28 + r() * (W - 56), 24 + r() * (H - 48)])
  }

  return pts
}

const CLOUD = buildCloud()

// ---- Exact pairwise distances & mutual-reachability MST --------------------
function pairwiseDist(pts: V2[]): Float64Array {
  const n = pts.length
  const d = new Float64Array(n * n)
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const dist = Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1])
      d[i * n + j] = dist
      d[j * n + i] = dist
    }
  }
  return d
}

const DIST = pairwiseDist(CLOUD)

type MstEdge = { u: number; v: number; w: number }

function mutualReachabilityMst(n: number, minSamples: number): MstEdge[] {
  const core = new Float64Array(n)
  const k = Math.max(1, Math.min(n - 1, minSamples))
  const row = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) row[j] = DIST[i * n + j]
    row.sort()
    core[i] = row[k]
  }

  // Prim's algorithm on mutual reachability distance
  const inTree = new Uint8Array(n)
  const minW = new Float64Array(n).fill(Infinity)
  const parent = new Int32Array(n).fill(-1)
  minW[0] = 0
  const edges: MstEdge[] = []

  for (let step = 0; step < n; step++) {
    let u = -1
    let best = Infinity
    for (let i = 0; i < n; i++) {
      if (!inTree[i] && minW[i] < best) {
        best = minW[i]
        u = i
      }
    }
    inTree[u] = 1
    if (parent[u] !== -1) {
      edges.push({ u: parent[u], v: u, w: best })
    }
    for (let v = 0; v < n; v++) {
      if (inTree[v]) continue
      const mr = Math.max(core[u], core[v], DIST[u * n + v])
      if (mr < minW[v]) {
        minW[v] = mr
        parent[v] = u
      }
    }
  }
  edges.sort((a, b) => a.w - b.w)
  return edges
}

// Single-linkage hierarchy → condensed tree → HDBSCAN EOM extraction
function runHdbscan(n: number, mst: MstEdge[], minClusterSize: number): { labels: number[]; nClusters: number; nNoise: number } {
  // Build binary merge dendrogram (0..n-1 leaves, n..2n-2 internal nodes)
  const uf = new Int32Array(2 * n)
  for (let i = 0; i < 2 * n; i++) uf[i] = i
  const find = (x: number): number => {
    while (uf[x] !== x) {
      uf[x] = uf[uf[x]]
      x = uf[x]
    }
    return x
  }

  const left = new Int32Array(2 * n).fill(-1)
  const right = new Int32Array(2 * n).fill(-1)
  const size = new Int32Array(2 * n).fill(1)
  const mergeDist = new Float64Array(2 * n)

  let nextId = n
  for (const e of mst) {
    const a = find(e.u)
    const b = find(e.v)
    if (a === b) continue
    const id = nextId++
    left[id] = a
    right[id] = b
    size[id] = size[a] + size[b]
    mergeDist[id] = e.w
    uf[a] = id
    uf[b] = id
  }
  const root = nextId - 1

  const leavesOf = (node: number): number[] => {
    const out: number[] = []
    const stack = [node]
    while (stack.length) {
      const cur = stack.pop()!
      if (cur < n) out.push(cur)
      else {
        stack.push(left[cur], right[cur])
      }
    }
    return out
  }

  // Condense tree top-down
  type CNode = {
    id: number
    birthLambda: number
    stability: number
    children: number[]
    points: number[]
  }
  const cnodes: CNode[] = []
  const buildCondensed = (node: number, birthLambda: number): number => {
    const cid = cnodes.length
    cnodes.push({ id: cid, birthLambda, stability: 0, children: [], points: [] })

    // Walk down until a real split occurs (both sides >= minClusterSize) or we run out
    let cur = node
    while (cur >= n) {
      const lam = 1 / Math.max(mergeDist[cur], 1e-4)
      const a = left[cur]
      const b = right[cur]
      const bigA = size[a] >= minClusterSize
      const bigB = size[b] >= minClusterSize
      if (bigA && bigB) {
        // Real split: both children become new condensed clusters
        cnodes[cid].stability += size[cur] * Math.max(0, lam - birthLambda)
        const ca = buildCondensed(a, lam)
        const cb = buildCondensed(b, lam)
        cnodes[cid].children.push(ca, cb)
        return cid
      } else if (bigA && !bigB) {
        // b falls out as noise/points of this cluster
        const fell = leavesOf(b)
        cnodes[cid].stability += fell.length * Math.max(0, lam - birthLambda)
        cnodes[cid].points.push(...fell)
        cur = a
      } else if (!bigA && bigB) {
        const fell = leavesOf(a)
        cnodes[cid].stability += fell.length * Math.max(0, lam - birthLambda)
        cnodes[cid].points.push(...fell)
        cur = b
      } else {
        // Both smaller than minClusterSize: cluster dies here
        const fell = leavesOf(cur)
        cnodes[cid].stability += fell.length * Math.max(0, lam - birthLambda)
        cnodes[cid].points.push(...fell)
        return cid
      }
    }
    cnodes[cid].points.push(cur)
    return cid
  }

  if (n < minClusterSize) {
    return { labels: new Array(n).fill(-1), nClusters: 0, nNoise: n }
  }
  buildCondensed(root, 0)

  // Bottom-up EOM selection (root cannot be selected if it has children unless no split exists)
  const selected = new Set<number>()
  const bestStab = new Float64Array(cnodes.length)
  for (let i = cnodes.length - 1; i >= 0; i--) {
    const cn = cnodes[i]
    if (cn.children.length === 0) {
      bestStab[i] = cn.stability
      if (i > 0) selected.add(i)
    } else {
      const childSum = cn.children.reduce((acc, c) => acc + bestStab[c], 0)
      if (i > 0 && cn.stability > childSum) {
        bestStab[i] = cn.stability
        selected.add(i)
        // Deselect descendants
        const stack = [...cn.children]
        while (stack.length) {
          const c = stack.pop()!
          selected.delete(c)
          stack.push(...cnodes[c].children)
        }
      } else {
        bestStab[i] = childSum
      }
    }
  }

  // If no splits survived (minClusterSize collapsed everything into root), mark 1 or 0 clusters
  const labels = new Array<number>(n).fill(-1)
  const chosen = [...selected].sort((a, b) => a - b)
  const collectSubtree = (cid: number, out: number[]) => {
    out.push(...cnodes[cid].points)
    for (const c of cnodes[cid].children) collectSubtree(c, out)
  }
  chosen.forEach((cid, k) => {
    const pts: number[] = []
    collectSubtree(cid, pts)
    for (const p of pts) labels[p] = k
  })

  const nNoise = labels.filter((l) => l === -1).length
  return { labels, nClusters: chosen.length, nNoise }
}

// ---- Exact Lloyd's KMeans on the 2D cloud ----------------------------------
function runKMeans(pts: V2[], k: number): { labels: number[]; centers: V2[] } {
  const n = pts.length
  // Deterministic farthest-point / k-means++ style seeds
  const r = makeRng(100 + k * 37)
  const centers: V2[] = [[...pts[Math.floor(r() * n)]]]
  while (centers.length < k) {
    let bestIdx = 0
    let bestD = -1
    for (let i = 0; i < n; i++) {
      let minD = Infinity
      for (const c of centers) {
        const d = Math.hypot(pts[i][0] - c[0], pts[i][1] - c[1])
        if (d < minD) minD = d
      }
      if (minD > bestD) {
        bestD = minD
        bestIdx = i
      }
    }
    centers.push([...pts[bestIdx]])
  }

  const labels = new Array<number>(n).fill(0)
  for (let iter = 0; iter < 25; iter++) {
    let changed = false
    for (let i = 0; i < n; i++) {
      let best = 0
      let bd = Infinity
      for (let c = 0; c < k; c++) {
        const d = Math.hypot(pts[i][0] - centers[c][0], pts[i][1] - centers[c][1])
        if (d < bd) {
          bd = d
          best = c
        }
      }
      if (labels[i] !== best) {
        labels[i] = best
        changed = true
      }
    }
    if (!changed) break
    const sx = new Float64Array(k)
    const sy = new Float64Array(k)
    const cnt = new Int32Array(k)
    for (let i = 0; i < n; i++) {
      sx[labels[i]] += pts[i][0]
      sy[labels[i]] += pts[i][1]
      cnt[labels[i]]++
    }
    for (let c = 0; c < k; c++) {
      if (cnt[c] > 0) centers[c] = [sx[c] / cnt[c], sy[c] / cnt[c]]
    }
  }
  return { labels, centers }
}

const SWEEP_SIZES = Array.from({ length: 18 }, (_, i) => 6 + i * 2) // 6..40

export default function ClusteringCompare(props: FigureProps) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const boxW = useBoxWidth(wrapRef, 716)

  const initMethod = str(props.method, DEFAULTS.method) as Method
  const [method, setMethod] = useState<Method>(
    initMethod === 'hdbscan' || initMethod === 'evoc' || initMethod === 'kmeans' ? initMethod : 'hdbscan',
  )
  const [minClusterSize, setMinClusterSize] = useState(() =>
    Math.max(6, Math.min(40, Math.round(num(props.minClusterSize, DEFAULTS.minClusterSize) / 2) * 2)),
  )
  const [minSamples, setMinSamples] = useState<number>(() =>
    num(props.minSamples, DEFAULTS.minSamples) <= 2 ? 1 : 5,
  )
  const [k, setK] = useState(() => Math.max(3, Math.min(8, Math.round(num(props.k, DEFAULTS.k)))))

  const mst1 = useMemo(() => mutualReachabilityMst(CLOUD.length, 1), [])
  const mst3 = useMemo(() => mutualReachabilityMst(CLOUD.length, 3), [])
  const mst5 = useMemo(() => mutualReachabilityMst(CLOUD.length, 5), [])

  const activeMst = minSamples === 1 ? mst1 : mst5

  const sweepCurve = useMemo(
    () =>
      SWEEP_SIZES.map((s) => {
        const res = runHdbscan(CLOUD.length, activeMst, s)
        return { size: s, nClusters: res.nClusters, noisePct: Math.round((res.nNoise / CLOUD.length) * 100) }
      }),
    [activeMst],
  )

  const result = useMemo(() => {
    if (method === 'kmeans') {
      const km = runKMeans(CLOUD, k)
      return { labels: km.labels, nClusters: k, nNoise: 0, centers: km.centers }
    }
    if (method === 'evoc') {
      // Multi-density hierarchy cut at balanced persistence (2D illustration of EVoC's variable-density cut)
      const ev = runHdbscan(CLOUD.length, mst3, 12)
      return { ...ev, centers: [] as V2[] }
    }
    const hd = runHdbscan(CLOUD.length, activeMst, minClusterSize)
    return { ...hd, centers: [] as V2[] }
  }, [method, k, mst3, activeMst, minClusterSize])

  const px = pxScale(W, boxW < 640 ? boxW : boxW * 0.62)
  const maxSweepC = Math.max(6, ...sweepCurve.map((d) => d.nClusters))

  const colorOf = (label: number) =>
    label < 0 ? NOISE : CLUSTER_COLORS[label % CLUSTER_COLORS.length]

  return (
    <div className="sg ls-cl" ref={wrapRef}>
      <Legend
        items={[
          { mark: 'dot', color: CLUSTER_COLORS[0], label: 'assigned to a cluster' },
          { mark: 'dot', color: NOISE, label: 'unassigned noise (-1)' },
          ...(method === 'kmeans' ? [{ mark: 'centroid' as const, color: 'var(--text)', label: 'KMeans centroid' }] : []),
        ]}
      />

      <div className="ls-cl-grid">
        <svg
          className="sg-svg"
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`Synthetic 2D multi-density cloud clustered with ${method}: ${result.nClusters} clusters and ${result.nNoise} noise points`}
        >
          {CLOUD.map((p, i) => {
            const lbl = result.labels[i]
            return (
              <Dot
                key={i}
                x={p[0]}
                y={p[1]}
                r={lbl < 0 ? 3 : 4}
                color={colorOf(lbl)}
                opacity={lbl < 0 ? 0.55 : 0.92}
              />
            )
          })}
          {result.centers.map((c, i) => (
            <Centroid key={i} x={c[0]} y={c[1]} r={6} color="var(--text)" strong />
          ))}
          <text className="kit-svg-sub kit-halo" x={12} y={H - 10} style={{ fontSize: px(13) }}>
            {result.nClusters} clusters · {result.nNoise} noise ({Math.round((result.nNoise / CLOUD.length) * 100)}%)
          </text>
        </svg>

        <div className="ls-cl-side">
          <p className="ls-cl-side-title">
            {method === 'hdbscan'
              ? 'HDBSCAN cliff: clusters vs min_cluster_size'
              : method === 'kmeans'
                ? 'KMeans: full coverage, no noise'
                : 'Density hierarchy (EVoC style)'}
          </p>
          <svg
            className="sg-svg ls-cl-curve"
            viewBox="0 0 260 170"
            role="img"
            aria-label="Number of HDBSCAN clusters found as min_cluster_size sweeps from 6 to 40"
          >
            {/* Grid lines */}
            {[0, 2, 4, 6].map((v) => {
              const y = 136 - (v / maxSweepC) * 112
              return (
                <g key={v}>
                  <line x1={34} y1={y} x2={244} y2={y} stroke="var(--border)" strokeWidth={1} />
                  <text className="kit-svg-sub" x={28} y={y + 4} textAnchor="end" style={{ fontSize: 13 }}>
                    {v}
                  </text>
                </g>
              )
            })}
            {/* Step curve */}
            <path
              fill="none"
              stroke="var(--dg-flow)"
              strokeWidth={2}
              d={sweepCurve
                .map((d, i) => {
                  const x = 36 + ((d.size - 6) / 34) * 204
                  const y = 136 - (d.nClusters / maxSweepC) * 112
                  return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`
                })
                .join(' ')}
            />
            {method === 'hdbscan' && (() => {
              const cur = sweepCurve.find((d) => d.size === minClusterSize) ?? sweepCurve[0]
              const x = 36 + ((cur.size - 6) / 34) * 204
              const y = 136 - (cur.nClusters / maxSweepC) * 112
              return (
                <g>
                  <line x1={x} y1={20} x2={x} y2={136} stroke="var(--accent)" strokeDasharray="3 3" strokeWidth={1.3} />
                  <circle cx={x} cy={y} r={5} fill="var(--accent)" stroke="var(--fig-bg)" strokeWidth={1.5} />
                </g>
              )
            })()}
            <text className="kit-svg-sub" x={36} y={158} style={{ fontSize: 13 }}>
              6
            </text>
            <text className="kit-svg-sub" x={138} y={158} textAnchor="middle" style={{ fontSize: 13 }}>
              min_cluster_size
            </text>
            <text className="kit-svg-sub" x={240} y={158} textAnchor="end" style={{ fontSize: 13 }}>
              40
            </text>
          </svg>
          <p className="ls-cl-note">
            {method === 'hdbscan'
              ? `At min_samples = ${minSamples}, sweeping min_cluster_size from 6 to 40 drops abruptly once it passes the size of the smaller dense groups.`
              : method === 'kmeans'
                ? 'KMeans splits the curved arc into linear Voronoi halves and pulls all 18 outliers into the nearest centroid.'
                : 'In Latent Scope, EVoC runs this density hierarchy directly in high-dimensional embedding space, avoiding 2D UMAP distortion.'}
          </p>
        </div>
      </div>

      <div className="sg-controls">
        <div className="sg-group">
          <span className="sg-group-label">Method</span>
          {(
            [
              ['hdbscan', 'HDBSCAN'],
              ['evoc', 'EVoC (hierarchy)'],
              ['kmeans', 'KMeans'],
            ] as [Method, string][]
          ).map(([id, label]) => (
            <button key={id} type="button" aria-pressed={method === id} onClick={() => setMethod(id)}>
              {label}
            </button>
          ))}
        </div>

        {method === 'hdbscan' && (
          <>
            <label className="sg-slider-wrap">
              min_cluster_size
              <input
                type="range"
                min={6}
                max={40}
                step={2}
                value={minClusterSize}
                onChange={(e) => setMinClusterSize(Number(e.target.value))}
              />
              <span className="sg-slider-val">{minClusterSize}</span>
            </label>
            <div className="sg-group">
              <span className="sg-group-label">min_samples</span>
              {[5, 1].map((ms) => (
                <button key={ms} type="button" aria-pressed={minSamples === ms} onClick={() => setMinSamples(ms)}>
                  {ms}
                </button>
              ))}
            </div>
          </>
        )}

        {method === 'kmeans' && (
          <div className="sg-group">
            <span className="sg-group-label">k</span>
            {[4, 5, 6, 7].map((kv) => (
              <button key={kv} type="button" aria-pressed={k === kv} onClick={() => setK(kv)}>
                {kv}
              </button>
            ))}
          </div>
        )}
      </div>

      <p className="sg-say">
        {method === 'hdbscan' ? (
          <>
            <b>HDBSCAN (min_cluster_size = {minClusterSize}, min_samples = {minSamples}).</b> Finds {result.nClusters}{' '}
            variable-density cluster{result.nClusters === 1 ? '' : 's'} and leaves {result.nNoise} points as noise.
            Drag the slider past 24 to watch the smaller clusters drop off a cliff, or switch <code>min_samples</code>{' '}
            to <code>1</code> to recover border points without collapsing the partition.
          </>
        ) : method === 'kmeans' ? (
          <>
            <b>KMeans (k = {k}).</b> Partitions all {CLOUD.length} points with zero noise. Every scattered outlier is
            forced into a cluster, and curved or variable-density shapes are sliced along straight Voronoi boundaries.
          </>
        ) : (
          <>
            <b>EVoC-style density hierarchy.</b> Separates the three compact cores, the curved arc, and the broader
            sparse cluster ({result.nClusters} clusters, {result.nNoise} noise points) on this synthetic 2D cloud. In
            Latent Scope, EVoC is the default because it builds this hierarchy directly in high-dimensional embedding
            space.
          </>
        )}
      </p>
    </div>
  )
}
