import type { FigureProps } from './registry'
import { useFigureHighlight } from '../../runtime/store'
import RecipeFlow, { type FlowSpec } from './kit/RecipeFlow'

const SPEC: FlowSpec = {
  layout: 'split',
  headCols: 4,
  ariaLabel:
    'Two-cadence projection for growing datasets. Start from an initial UMAP with --save, then embed new rows. Daily appends run --transform-from so existing points stay pixel-identical. Periodic refits run AlignedUMAP with --align and lock back onto the published frame with --register-to and --save.',
  head: [
    { tile: { id: 'initial', step: 'initial', badge: '.pkl' }, col: 2 },
    { tile: { id: 'append', step: 'append' }, col: 3 },
  ],
  panels: [
    {
      id: 'daily',
      label: 'Daily appends (pixel-stable)',
      tone: 'data',
      cols: 2,
      rows: [
        [
          { id: 'transform', step: 'transform' },
          { id: 'stable', step: 'stable' },
        ],
      ],
    },
    {
      id: 'refit',
      label: 'Periodic refit (frame-locked)',
      tone: 'flow',
      cols: 2,
      rows: [
        [
          { id: 'align', step: 'align' },
          { id: 'register', step: 'register', badge: 'new .pkl' },
        ],
      ],
    },
  ],
  edges: [
    { from: 'initial', to: 'append' },
    { from: 'append', to: 'transform', label: 'daily' },
    { from: 'transform', to: 'stable' },
    { from: 'append', to: 'align', label: 'periodically', dashed: true },
    { from: 'align', to: 'register' },
  ],
}

export default function GrowingMapDiagram({ figureId }: FigureProps) {
  const { activePart } = useFigureHighlight(figureId)
  return (
    <RecipeFlow
      spec={SPEC}
      highlightPart={activePart ?? null}
      say={
        <>
          <b>One saved frame, two cadences.</b> Daily appends take the green branch, copying prior coordinates verbatim
          and projecting only new rows through the saved reducer. Periodic refits take the blue branch, letting{' '}
          <code>AlignedUMAP</code> absorb new structure while similarity registration locks the map onto the published
          orientation.
        </>
      }
    />
  )
}
