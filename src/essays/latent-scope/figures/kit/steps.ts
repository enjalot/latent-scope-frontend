// The stages of Latent Scope's core pipeline and growing-map workflow,
// declared once. The recipe diagrams, the walkthrough tabs, the inline chips
// in prose, and figure titles all read from here so every stage keeps one
// icon, one colour family, and one name throughout the article.
//
// Tone: `flow` (blue) is a compute/setup stage that produces flat-file
// representations or refits coordinates; `data` (green) is a published
// scope, interactive surface, or pixel-stable incremental append.

export type Step = {
  id: string
  label: string // on the diagram tile
  short: string // in prose
  icon: string
  tone?: 'flow' | 'data'
  detail: string
}

const S = (s: Step) => s

export const STEPS: Record<string, Step> = {
  // ---- Core 6-stage pipeline ----------------------------------------------
  ingest: S({
    id: 'ingest',
    label: 'Ingest',
    short: 'ingest',
    icon: 'ingest',
    tone: 'flow',
    detail:
      'ls-ingest normalizes CSV, Parquet, JSONL, XLSX, or an image folder into input.parquet and meta.json with automatic column typing and numeric/category extents.',
  }),
  embed: S({
    id: 'embed',
    label: 'Embed',
    short: 'embed',
    icon: 'embed',
    tone: 'flow',
    detail:
      'ls-embed encodes text (local HuggingFace models, APIs, or ColBERT multi-vector tokens) or images (CLIP) into LanceDB tables (lancedb/emb-embedding-NNN.lance, plus tok-embedding-NNN.lance for ColBERT) with metadata in embeddings/embedding-NNN.json.',
  }),
  umap: S({
    id: 'umap',
    label: 'Project (UMAP)',
    short: 'UMAP projection',
    icon: 'umap',
    tone: 'flow',
    detail:
      'ls-umap reduces high-dimensional vectors to 2D coordinates in umaps/umap-NNN.parquet, supporting cuML GPU acceleration, --save reducers, and AlignedUMAP registration.',
  }),
  cluster: S({
    id: 'cluster',
    label: 'Cluster',
    short: 'clustering',
    icon: 'cluster',
    tone: 'flow',
    detail:
      'ls-cluster partitions points via EVoC (default), HDBSCAN, KMeans, or GMM on either the 2D UMAP or the high-dimensional embedding space.',
  }),
  label: S({
    id: 'label',
    label: 'Label (LLM)',
    short: 'LLM labeling',
    icon: 'label',
    tone: 'flow',
    detail:
      'ls-label samples representative items from each cluster and asks a local or hosted LLM for short, discriminative topic titles.',
  }),
  scope: S({
    id: 'scope',
    label: 'Scope',
    short: 'scope',
    icon: 'scope',
    tone: 'data',
    detail:
      'ls-scope binds an embedding, projection, clustering, and labels into scopes/scopes-NNN.parquet plus a LanceDB nearest-neighbor index.',
  }),
  explore: S({
    id: 'explore',
    label: 'Explore',
    short: 'Explore',
    icon: 'explore',
    tone: 'data',
    detail:
      'ls-serve opens a WebGL 2D scatter map or zoomable image sprite atlas tightly coupled to the raw rows, with color-by, cluster hulls, SAE features, and lasso filtering.',
  }),
  compare: S({
    id: 'compare',
    label: 'Compare',
    short: 'Compare',
    icon: 'compare',
    tone: 'data',
    detail:
      'Compare puts two finished scopes side by side with synchronized lasso selection so you can see how a region in one model scatters in another.',
  }),

  // ---- Keeping a growing map stable ---------------------------------------
  initial: S({
    id: 'initial',
    label: 'Initial UMAP (--save)',
    short: 'saved reducer',
    icon: 'save',
    tone: 'flow',
    detail:
      'Fits umap-001 on CPU umap-learn and pickles the reducer to umap-001.pkl so future rows can be projected into the exact same coordinate frame.',
  }),
  append: S({
    id: 'append',
    label: 'New rows embedded',
    short: 'new rows',
    icon: 'append',
    detail:
      'Append newly arrived rows to input.parquet and embed them into the same embedding ID before projecting.',
  }),
  transform: S({
    id: 'transform',
    label: '--transform-from',
    short: 'daily transform',
    icon: 'transform',
    tone: 'data',
    detail:
      'Copies all existing coordinates verbatim and transforms only new rows through the saved reducer into the published [-1, 1] frame.',
  }),
  stable: S({
    id: 'stable',
    label: 'Existing points hold still',
    short: 'pixel-stable map',
    icon: 'explore',
    tone: 'data',
    detail:
      'Every previously published point stays pixel-identical on screen, preserving spatial memory across daily appends.',
  }),
  align: S({
    id: 'align',
    label: 'AlignedUMAP (--align)',
    short: 'AlignedUMAP',
    icon: 'align',
    tone: 'flow',
    detail:
      'Periodically refits across old and current embedding windows so accumulated new structure gets a proper neighborhood layout.',
  }),
  register: S({
    id: 'register',
    label: '--register-to + --save',
    short: 'frame registration',
    icon: 'register',
    tone: 'flow',
    detail:
      'Fits a least-squares 2D similarity transform on the shared prefix so the refit never rotates, flips, or drifts away from the published frame, and saves the new reducer.',
  }),
}

export const step = (id: string): Step | undefined =>
  Object.hasOwn(STEPS, id) ? STEPS[id] : undefined
