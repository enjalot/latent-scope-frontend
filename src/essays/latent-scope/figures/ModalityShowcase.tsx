import { useState } from 'react'
import type { FigureProps } from './registry'
import { str } from '../../runtime/lib/params'
import './kit/kit.css'
import './ModalityShowcase.css'

export const DEFAULTS = { mode: 'images' }

type Modality = {
  id: string
  tab: string
  dataset: string
  image: string
  alt: string
  summary: string
  pipeline: string
}

const MODALITIES: Modality[] = [
  {
    id: 'images',
    tab: 'Image sprite atlas',
    dataset: 'marqo-ge-sample · 20,000 CLIP images',
    image: 'modalities/images.webp',
    alt: 'Latent Scope Explore view on 20,000 CLIP-embedded product images showing zoomed-in thumbnail sprite atlas and hover preview for Cluster 18: Books and eBooks',
    summary:
      'Image datasets embed with CLIP-style vision encoders and pack representative thumbnails into a zoomable sprite atlas. Zoomed out it reads as a density heatmap; zoomed in, real thumbnails fill every neighborhood.',
    pipeline: 'ls-embed (CLIP) → ls-umap → ls-sprite-atlas',
  },
  {
    id: 'text',
    tab: 'Dense text',
    dataset: 'dadabase · 52,751 jokes (all-MiniLM-L6-v2)',
    image: 'steps/explore.webp',
    alt: 'Latent Scope Explore view on 52,751 dad jokes showing indexed rows on the left and a 2D WebGL scatter plot with cluster hulls on the right',
    summary:
      'Standard text columns embed one vector per row with local sentence-transformers or hosted APIs, pairing a fast WebGL scatter plot and cluster hulls directly with the indexed row table and LanceDB search.',
    pipeline: 'ls-embed (sentence-transformers) → ls-umap → ls-cluster → ls-label',
  },
  {
    id: 'tokens',
    tab: 'ColBERT tokens + SAE',
    dataset: 'dadabase · 1,773,749 individual tokens (jina-colbert-v2)',
    image: 'modalities/tokens.webp',
    alt: 'Latent Scope token-level Explore view showing individual highlighted tokens inside each joke, Sparse Autoencoder feature bars, and 1.77 million token points',
    summary:
      'Late-interaction models produce one vector per token rather than per document. Each token lands as its own point on the map, highlighted in context inside its parent row alongside Sparse Autoencoder feature activations.',
    pipeline: 'ls-embed (ColBERT) → ls-sae → ls-umap → ls-scope',
  },
  {
    id: 'compare',
    tab: 'Compare two scopes',
    dataset: 'dadabase · MiniLM [384d] vs Nomic [768d]',
    image: 'modalities/compare.webp',
    alt: 'Latent Scope Compare view placing MiniLM and Nomic UMAP projections side by side with relative displacement drift highlighted across both maps',
    summary:
      'Because every embedding and projection shares the same ls_index, Compare puts two scopes side by side, scores how much each point moved relative to its neighbors, and synchronizes lasso selections across both maps.',
    pipeline: 'ls-serve → /datasets/<id>/compare/',
  },
]

export default function ModalityShowcase(props: FigureProps) {
  const init = str(props.mode, DEFAULTS.mode)
  const [mode, setMode] = useState(
    MODALITIES.some((m) => m.id === init) ? init : MODALITIES[0].id,
  )
  const active = MODALITIES.find((m) => m.id === mode) ?? MODALITIES[0]
  const src = `${`${import.meta.env.BASE_URL}essays/latent-scope/`}media/${active.image}`

  return (
    <div className="sg ls-mod">
      <div className="sg-controls ls-mod-tabs" role="tablist" aria-label="Latent Scope modalities">
        <div className="sg-group">
          {MODALITIES.map((m) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={m.id === active.id}
              aria-pressed={m.id === active.id}
              onClick={() => setMode(m.id)}
            >
              {m.tab}
            </button>
          ))}
        </div>
      </div>

      <div className="ls-mod-frame" role="tabpanel">
        <img src={src} alt={active.alt} className="ls-mod-img" loading="lazy" />
        <div className="ls-mod-meta">
          <span className="ls-mod-ds">{active.dataset}</span>
          <code className="ls-mod-pipe">{active.pipeline}</code>
        </div>
      </div>

      <p className="sg-say">
        <b>{active.tab}.</b> {active.summary}
      </p>
    </div>
  )
}
