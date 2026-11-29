import { useState } from 'react'
import type { FigureProps } from './registry'
import { Glyph } from '../../runtime/diagram/glyphs'
import { ensureLsGlyphs } from './kit/glyphs'
import { STEPS } from './kit/steps'
import { str } from '../../runtime/lib/params'
import './kit/kit.css'
import './StageExplorer.css'

ensureLsGlyphs()

export const DEFAULTS = { stage: 'ingest' }

type Stage = {
  id: string
  stepKey: string
  step: string
  title: string
  summary: string
  command: string
  outputs: string[]
  tip: string
  image: string
  imageAlt: string
  imageCaption: string
}

const STAGES: Stage[] = [
  {
    id: 'ingest',
    stepKey: 'ingest',
    step: '01',
    title: 'Ingest',
    summary:
      'Normalize tabular files (CSV, Parquet, JSON, JSONL, XLSX) or a directory of images into a single indexed table and detect column types automatically.',
    command: 'ls-ingest dadabase --path jokes.parquet --text_column joke',
    outputs: ['input.parquet', 'meta.json'],
    tip: 'Numeric min/max extents and low-cardinality categories (≤100 values) are computed here to power color-by and filters later.',
    image: 'steps/ingest.webp',
    imageAlt: 'Latent Scope home screen showing file upload for creating a new dataset and the local dataset gallery',
    imageCaption: 'Home & dataset ingest view in ls-serve: drop a local file or pull a scoped dataset from Hugging Face.',
  },
  {
    id: 'embed',
    stepKey: 'embed',
    step: '02',
    title: 'Embed',
    summary:
      'Encode each row (or token, or image) into high-dimensional vectors stored in LanceDB using local HuggingFace models, CLIP, ColBERT, or hosted APIs.',
    command: 'ls-embed dadabase joke huggingface-sentence-transformers___all-MiniLM-L6-v2',
    outputs: ['lancedb/emb-embedding-002.lance', 'embeddings/embedding-002.json'],
    tip: 'Vectors default to LanceDB in 1.0 (legacy .h5 files remain readable and migrate automatically on rerun). Run ls-list-models to see local and API providers.',
    image: 'steps/embed.webp',
    imageAlt: 'Latent Scope Setup step 1 showing text column selection, embedding model picker, and row preview table for dadabase',
    imageCaption: 'Setup step 1 on dadabase (52,751 jokes): choose a text column and model while inspecting indexed rows on the right.',
  },
  {
    id: 'umap',
    stepKey: 'umap',
    step: '03',
    title: 'Project',
    summary:
      'Reduce high-dimensional vectors to 2D coordinates normalized to [-1, 1], with optional cuML GPU acceleration or saved CPU reducers for streaming appends.',
    command: 'ls-umap dadabase embedding-002 25 0.1 --save',
    outputs: [
      'umaps/umap-004.parquet',
      'umaps/umap-004.png',
      'umaps/umap-004.json',
      'umaps/umap-004.pkl',
    ],
    tip: 'Attach --name and --description so runs show up cleanly in the experiment gallery rather than as bare IDs.',
    image: 'steps/umap.webp',
    imageAlt: 'Latent Scope Setup step 2 showing UMAP parameters, Align and Save toggles, and the 2D projected point cloud preview',
    imageCaption: 'Setup step 2: tune neighbors and min_dist, toggle Align UMAP or Save UMAP model, and preview the 2D projection.',
  },
  {
    id: 'cluster',
    stepKey: 'cluster',
    step: '04',
    title: 'Cluster',
    summary:
      'Group nearby items into semantic regions using EVoC (default), HDBSCAN, KMeans, or GMM — either directly in high-dimensional embedding space or on the 2D UMAP projection.',
    command: 'ls-cluster dadabase umap-004 25 5 0.0 --method evoc --cluster_on embedding',
    outputs: ['clusters/cluster-006.parquet', 'clusters/cluster-006-labels-default.parquet', 'clusters/cluster-006.json'],
    tip: 'Noise stays honest by default in an "Unclustered" bucket (pass --assign-noise to reassign to nearest centroids). With HDBSCAN, sweep min_cluster_size in small steps to avoid cliff collapses.',
    image: 'steps/cluster.webp',
    imageAlt: 'Latent Scope Setup step 3 showing EVoC clustering controls and cluster hulls drawn over the 2D scatter plot',
    imageCaption: 'Setup step 3: pick a clustering algorithm and space (embeddings vs UMAP) and inspect the resulting cluster hulls.',
  },
  {
    id: 'label',
    stepKey: 'label',
    step: '05',
    title: 'Label',
    summary:
      'Sample representative items from each cluster and ask a local or hosted LLM (or fast CPU top-words) to generate concise, discriminative titles for the map.',
    command:
      'ls-label dadabase joke cluster-006 ollama-qwen2.5:7b-instruct-q4_K_M 10 "Short topic labels"',
    outputs: ['clusters/cluster-006-labels-001.parquet', 'clusters/cluster-006-labels-001.json'],
    tip: 'Provide a short context string describing your corpus so labels avoid repeating the obvious domain name on every cluster.',
    image: 'steps/label.webp',
    imageAlt: 'Latent Scope Setup step 4 showing chat model controls and generated cluster titles with item counts',
    imageCaption: 'Setup step 4: sampled jokes from each cluster summarized into short topic labels with item counts.',
  },
  {
    id: 'scope',
    stepKey: 'scope',
    step: '06',
    title: 'Scope',
    summary:
      'Bind your chosen embedding, projection, clustering, and labels into a self-contained Scope with a LanceDB index, then explore or compare in the browser.',
    command:
      'ls-scope dadabase embedding-002 umap-004 cluster-006 cluster-006-labels-001 "Dadabase MiniLM" "Overview"\nls-serve',
    outputs: ['scopes/scopes-004.parquet', 'scopes/scopes-004.json', 'lancedb/'],
    tip: 'In Compare mode, lasso selections stay synchronized across two scopes so you can see how a region in one model scatters in another.',
    image: 'steps/scope.webp',
    imageAlt: 'Latent Scope Setup step 5 showing bound embedding, SAE, UMAP, cluster, and label metadata with links to Explore and Export',
    imageCaption: 'Setup step 5: every chosen artifact is locked into scopes-004 with one-click links to Explore, Export, and Plot.',
  },
]

export default function StageExplorer(props: FigureProps) {
  const initial = str(props.stage, DEFAULTS.stage)
  const initialIdx = Math.max(
    0,
    STAGES.findIndex((s) => s.id === initial),
  )
  const [idx, setIdx] = useState(initialIdx)
  const stage = STAGES[idx]
  const stepMeta = STEPS[stage.stepKey]
  const imgUrl = `${`${import.meta.env.BASE_URL}essays/latent-scope/`}media/${stage.image}`

  return (
    <div className="ls-walkthrough">
      <div className="ls-stage-tabs" role="tablist" aria-label="Latent Scope pipeline stages">
        {STAGES.map((s, i) => {
          const meta = STEPS[s.stepKey]
          return (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={i === idx}
              className={`ls-stage-tab${i === idx ? ' is-active' : ''}`}
              onClick={() => setIdx(i)}
            >
              <span className="ls-stage-icon">
                <Glyph name={meta.icon} size={20} tone={meta.tone} />
              </span>
              <span className="ls-stage-meta">
                <span className="ls-stage-num">{s.step}</span>
                <span className="ls-stage-name">{s.title}</span>
              </span>
            </button>
          )
        })}
      </div>

      <div className="ls-stage-panel" role="tabpanel">
        <div className="ls-stage-shot-wrap">
          <img
            src={imgUrl}
            alt={stage.imageAlt}
            className="ls-stage-shot"
            loading="lazy"
          />
          <div className="ls-stage-shot-bar">
            <span className="ls-stage-shot-badge">
              <Glyph name={stepMeta.icon} size={15} tone={stepMeta.tone} />
              Stage {stage.step}: {stage.title}
            </span>
            <span className="ls-stage-shot-cap">{stage.imageCaption}</span>
          </div>
        </div>

        <p className="ls-stage-summary">{stage.summary}</p>

        <div className="ls-stage-block">
          <div className="ls-stage-label">CLI command</div>
          <pre className="ls-stage-code">
            <code>{stage.command}</code>
          </pre>
        </div>

        <div className="ls-stage-grid">
          <div className="ls-stage-block">
            <div className="ls-stage-label">Flat files written</div>
            <div className="ls-stage-files">
              {stage.outputs.map((f) => (
                <code key={f} className="ls-file-pill">
                  {f}
                </code>
              ))}
            </div>
          </div>
          <div className="ls-stage-block">
            <div className="ls-stage-label">Practical note</div>
            <p className="ls-stage-tip">{stage.tip}</p>
          </div>
        </div>
      </div>
    </div>
  )
}
