// Shared geometry & binary parser for simplified 5x5x5 3D cluster-shape worlds
// baked by scripts/bake_worlds.py (`world-104m.bin`, `world-r6.bin`).

export type WorldCluster = {
  id: number
  n: number
  p: [number, number, number]
  raw?: [number, number, number]
  r: number
  c: [number, number, number]
  g?: number
  name: string
  nb?: number[]
}

export type FeaturedCluster = {
  idx: number
  id: number
  short: string
  group?: number
  name: string
  n: number
  note: string
  strip: string
}

export type WorldData = {
  kind: '104m' | 'r6'
  title: string
  subtitle: string
  totalImages: number
  totalRooms: number
  originalRooms?: number
  newRooms?: number
  grid: number
  groups?: { key: string; label: string; mode: string }[]
  featured: FeaturedCluster[]
  clusters: WorldCluster[]
}

export type ParsedVoxels = {
  nClusters: number
  offsets: Uint32Array
  codes: Uint8Array
}

const DIRS: [number, number, number][] = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
]

// 2 triangles (6 vertices) per outward face of a unit cube centered at origin, CCW winding
const FACE_VERTS: [number, number, number][][] = DIRS.map(([nx, ny, nz]) => {
  const up: [number, number, number] = ny === 0 ? [0, 1, 0] : [0, 0, -ny]
  const r: [number, number, number] = ny === 0 ? [nz, 0, -nx] : [1, 0, 0]
  const c = (a: number, b: number): [number, number, number] => [
    (nx + r[0] * a + up[0] * b) * 0.5,
    (ny + r[1] * a + up[1] * b) * 0.5,
    (nz + r[2] * a + up[2] * b) * 0.5,
  ]
  const tl = c(-1, 1)
  const tr = c(1, 1)
  const br = c(1, -1)
  const bl = c(-1, -1)
  return [tl, bl, br, tl, br, tr]
})

export function parseVoxelBin(buf: ArrayBuffer): ParsedVoxels {
  const u32 = new Uint32Array(buf, 0, 1)
  const nClusters = u32[0]
  const offsets = new Uint32Array(buf, 4, nClusters + 1)
  const codes = new Uint8Array(buf, 4 + (nClusters + 1) * 4)
  return { nClusters, offsets, codes }
}

export type PackedMesh = {
  // Interleaved per vertex (7 floats):
  //   static world: [wx, wy, wz, nx, ny, nz, clusterIdx]
  data: Float32Array
  vertexCount: number
}

// Builds one single static GPU vertex buffer containing ONLY the exposed outward faces
// of every cluster's simplified 5x5x5 voxel shape.
export function buildStaticWorldMesh(world: WorldData, vox: ParsedVoxels): PackedMesh {
  const G = world.grid || 5
  const occ = new Uint8Array(G * G * G)
  const half = (G - 1) * 0.5
  // 104M PRISM positions have generous spacing; R6 rooms sit tighter so use a crisper voxel scale to show gaps & interior docks
  const invG = (world.kind === 'r6' ? 1.48 : 2.65) / G

  // Pass 1: count exposed faces so we allocate exact Float32Array once
  let totalFaces = 0
  for (let i = 0; i < world.clusters.length; i++) {
    const a = vox.offsets[i]
    const b = vox.offsets[i + 1]
    occ.fill(0)
    for (let k = a; k < b; k++) occ[vox.codes[k]] = 1
    for (let k = a; k < b; k++) {
      const code = vox.codes[k]
      const x = code % G
      const y = ((code / G) | 0) % G
      const z = (code / (G * G)) | 0
      for (let d = 0; d < 6; d++) {
        const nx = x + DIRS[d][0]
        const ny = y + DIRS[d][1]
        const nz = z + DIRS[d][2]
        if (nx < 0 || ny < 0 || nz < 0 || nx >= G || ny >= G || nz >= G || !occ[nx + G * (ny + G * nz)]) {
          totalFaces++
        }
      }
    }
  }

  const vertexCount = totalFaces * 6
  const data = new Float32Array(vertexCount * 7)
  let ptr = 0

  // Pass 2: emit vertices
  for (let i = 0; i < world.clusters.length; i++) {
    const cl = world.clusters[i]
    const [px, py, pz] = cl.p
    const cellSz = cl.r * invG
    const a = vox.offsets[i]
    const b = vox.offsets[i + 1]
    occ.fill(0)
    for (let k = a; k < b; k++) occ[vox.codes[k]] = 1
    for (let k = a; k < b; k++) {
      const code = vox.codes[k]
      const x = code % G
      const y = ((code / G) | 0) % G
      const z = (code / (G * G)) | 0
      const cx = px + (x - half) * cellSz
      const cy = py + (y - half) * cellSz
      const cz = pz + (z - half) * cellSz
      for (let d = 0; d < 6; d++) {
        const nx = x + DIRS[d][0]
        const ny = y + DIRS[d][1]
        const nz = z + DIRS[d][2]
        if (nx < 0 || ny < 0 || nz < 0 || nx >= G || ny >= G || nz >= G || !occ[nx + G * (ny + G * nz)]) {
          const [fnx, fny, fnz] = DIRS[d]
          const fv = FACE_VERTS[d]
          for (let v = 0; v < 6; v++) {
            data[ptr++] = cx + fv[v][0] * cellSz
            data[ptr++] = cy + fv[v][1] * cellSz
            data[ptr++] = cz + fv[v][2] * cellSz
            data[ptr++] = fnx
            data[ptr++] = fny
            data[ptr++] = fnz
            data[ptr++] = i
          }
        }
      }
    }
  }

  return { data, vertexCount }
}

// Builds a morphable GPU vertex buffer for CloudToRooms where every vertex stores:
//   [localX, localY, localZ, nx, ny, nz, clusterIdx]
// so the vertex shader can smoothly interpolate cluster centers between raw map pos and PRISM pos,
// and scale voxel shapes from 0 -> 1 cleanly!
export function buildMorphWorldMesh(world: WorldData, vox: ParsedVoxels): PackedMesh {
  const G = world.grid || 5
  const occ = new Uint8Array(G * G * G)
  const half = (G - 1) * 0.5
  const invG = 2.0 / G

  let totalFaces = 0
  for (let i = 0; i < world.clusters.length; i++) {
    const a = vox.offsets[i]
    const b = vox.offsets[i + 1]
    occ.fill(0)
    for (let k = a; k < b; k++) occ[vox.codes[k]] = 1
    for (let k = a; k < b; k++) {
      const code = vox.codes[k]
      const x = code % G
      const y = ((code / G) | 0) % G
      const z = (code / (G * G)) | 0
      for (let d = 0; d < 6; d++) {
        const nx = x + DIRS[d][0]
        const ny = y + DIRS[d][1]
        const nz = z + DIRS[d][2]
        if (nx < 0 || ny < 0 || nz < 0 || nx >= G || ny >= G || nz >= G || !occ[nx + G * (ny + G * nz)]) {
          totalFaces++
        }
      }
    }
  }

  const vertexCount = totalFaces * 6
  const data = new Float32Array(vertexCount * 7)
  let ptr = 0

  for (let i = 0; i < world.clusters.length; i++) {
    const cl = world.clusters[i]
    const cellSz = cl.r * invG
    const a = vox.offsets[i]
    const b = vox.offsets[i + 1]
    occ.fill(0)
    for (let k = a; k < b; k++) occ[vox.codes[k]] = 1
    for (let k = a; k < b; k++) {
      const code = vox.codes[k]
      const x = code % G
      const y = ((code / G) | 0) % G
      const z = (code / (G * G)) | 0
      const lx = (x - half) * cellSz
      const ly = (y - half) * cellSz
      const lz = (z - half) * cellSz
      for (let d = 0; d < 6; d++) {
        const nx = x + DIRS[d][0]
        const ny = y + DIRS[d][1]
        const nz = z + DIRS[d][2]
        if (nx < 0 || ny < 0 || nz < 0 || nx >= G || ny >= G || nz >= G || !occ[nx + G * (ny + G * nz)]) {
          const [fnx, fny, fnz] = DIRS[d]
          const fv = FACE_VERTS[d]
          for (let v = 0; v < 6; v++) {
            data[ptr++] = lx + fv[v][0] * cellSz
            data[ptr++] = ly + fv[v][1] * cellSz
            data[ptr++] = lz + fv[v][2] * cellSz
            data[ptr++] = fnx
            data[ptr++] = fny
            data[ptr++] = fnz
            data[ptr++] = i
          }
        }
      }
    }
  }

  return { data, vertexCount }
}

// Simple cache so WorldHero (104m) and CloudToRooms share a single network fetch
const WORLD_CACHE = new Map<string, Promise<{ world: WorldData; vox: ParsedVoxels }>>()

export function loadBakedWorld(baseUrl: string, name: 'world-104m' | 'world-r6') {
  const key = `${baseUrl}${name}`
  let p = WORLD_CACHE.get(key)
  if (!p) {
    p = Promise.all([
      fetch(`${baseUrl}data/${name}.json`).then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return r.json() as Promise<WorldData>
      }),
      fetch(`${baseUrl}data/${name}.bin`).then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return r.arrayBuffer()
      }),
    ]).then(([world, buf]) => ({ world, vox: parseVoxelBin(buf) }))
    WORLD_CACHE.set(key, p)
  }
  return p
}
