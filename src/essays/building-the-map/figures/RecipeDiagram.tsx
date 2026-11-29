import type { FigureProps } from './registry'
import RecipeFlow, { type FlowSpec } from './kit/RecipeFlow'

// The build recipe, one tile per step. Names, icons and tones come from
// kit/steps.ts, the same record the prose chips and the detail figures use.
const SPEC: FlowSpec = {
  layout: 'stack',
  ariaLabel:
    'The build recipe. Give every image a place: image vectors, fit the centroid ladder, lay out the coarse top, chain finer tiers, place every image. Then turn the cloud into rooms: cut rooms, spread apart, name, shrink-wrap.',
  panels: [
    {
      id: 'coords',
      label: 'Give every image a place',
      tone: 'flow',
      cols: 5,
      rows: [
        [
          { id: 'vectors', step: 'vectors' },
          { id: 'ladder', step: 'ladder' },
          { id: 'top', step: 'top', badge: '32k' },
          { id: 'chain', step: 'chain', badge: '1M' },
          { id: 'place', step: 'place', badge: '104M' },
        ],
      ],
    },
    {
      id: 'world',
      label: 'Turn the cloud into rooms',
      tone: 'data',
      cols: 4,
      rows: [
        [
          { id: 'rooms', step: 'rooms', badge: '1,790' },
          { id: 'spread', step: 'spread' },
          { id: 'name', step: 'name' },
          { id: 'wrap', step: 'wrap' },
        ],
      ],
    },
  ],
  edges: [
    { from: 'vectors', to: 'ladder' },
    { from: 'ladder', to: 'top' },
    { from: 'top', to: 'chain' },
    { from: 'chain', to: 'place' },
    { from: 'place', to: 'rooms' },
    { from: 'rooms', to: 'spread' },
    { from: 'spread', to: 'name' },
    { from: 'name', to: 'wrap' },
  ],
}

export default function RecipeDiagram(_: FigureProps) {
  return (
    <RecipeFlow
      spec={SPEC}
      say={
        <>
          <b>Nine steps, two halves.</b> The blue steps decide where things sit: only the 32k coarse top ever runs a
          global 3D UMAP layout (in under a minute, with no neural network to train), and every finer tier and every
          image is placed locally from its 15 nearest anchors. The green steps turn the placed cloud into rooms without
          moving any image.
        </>
      }
    />
  )
}
