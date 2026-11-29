import type { FigureProps } from './registry'
import { useFigureHighlight } from '../../runtime/store'
import RecipeFlow, { type FlowSpec } from './kit/RecipeFlow'

const SPEC: FlowSpec = {
  layout: 'stack',
  ariaLabel:
    'The Latent Scope pipeline in two halves. Setup pipeline (flat files): Ingest, Embed, Project (UMAP), Cluster, Label (LLM). Interactive surface: Scope, Explore, Compare.',
  panels: [
    {
      id: 'prep',
      label: 'Setup pipeline (flat files)',
      tone: 'flow',
      cols: 5,
      rows: [
        [
          { id: 'ingest', step: 'ingest', badge: 'parquet' },
          { id: 'embed', step: 'embed', badge: '.lance' },
          { id: 'umap', step: 'umap', badge: '2D' },
          { id: 'cluster', step: 'cluster', badge: 'EVoC' },
          { id: 'label', step: 'label', badge: 'LLM' },
        ],
      ],
    },
    {
      id: 'ui',
      label: 'Interactive surface',
      tone: 'data',
      cols: 3,
      rows: [
        [
          { id: 'scope', step: 'scope', badge: 'LanceDB' },
          { id: 'explore', step: 'explore' },
          { id: 'compare', step: 'compare' },
        ],
      ],
    },
  ],
  edges: [
    { from: 'ingest', to: 'embed' },
    { from: 'embed', to: 'umap' },
    { from: 'umap', to: 'cluster' },
    { from: 'cluster', to: 'label' },
    { from: 'label', to: 'scope' },
    { from: 'scope', to: 'explore' },
    { from: 'explore', to: 'compare' },
  ],
}

export default function PipelineDiagram({ figureId }: FigureProps) {
  const { activePart } = useFigureHighlight(figureId)
  return (
    <RecipeFlow
      spec={SPEC}
      highlightPart={activePart ?? null}
      say={
        <>
          <b>Eight steps, two halves.</b> The blue steps write numbered flat files (<code>embedding-001</code>,{' '}
          <code>umap-001</code>, <code>cluster-001</code>) with companion JSON metadata so experiments branch without
          overwriting one another. The green steps bind a chosen combination into a searchable Scope for interactive
          exploration and side-by-side comparison.
        </>
      }
    />
  )
}
