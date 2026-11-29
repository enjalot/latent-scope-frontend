import type { FigureProps } from './registry'
import RecipeFlow, { type FlowSpec } from './kit/RecipeFlow'

// A local update, as the campaign's final recipe runs it (frozen-settings-r5.json).
// Steps the build recipe already has keep their icon: placing an image, chaining
// fine centroids, cutting rooms, spreading them, naming them.
const SPEC: FlowSpec = {
  layout: 'split',
  ariaLabel:
    'A local update. A batch of new images is tested against the map. Familiar images are placed among existing centroids and join existing rooms. Unfamiliar images get new centroids, which dock inside or seed an island, clear overlaps and chain fine centroids, then are cut into new rooms, eased apart and given pictures and names.',
  head: [
    { tile: { id: 'batch', step: 'batch' }, col: 2 },
    { tile: { id: 'test', step: 'novelty' }, col: 3 },
  ],
  panels: [
    {
      id: 'kept',
      label: 'Nothing here moves',
      cols: 2,
      rows: [
        [
          {
            id: 'join',
            step: 'place',
            label: 'Place among existing centroids',
            detail: 'The same lookup that placed every image already on the map.',
          },
          {
            id: 'rooms',
            step: 'rooms',
            label: 'Join existing rooms',
            detail:
              'Their images, positions, pictures and names are untouched. If familiar arrivals double a fine centroid cell’s size, that cell splits locally without moving existing images.',
          },
        ],
      ],
    },
    {
      id: 'made',
      label: 'Made for this batch',
      tone: 'flow',
      cols: 3,
      rows: [
        [
          { id: 'centroids', step: 'newcentroids' },
          { id: 'place', step: 'dock' },
          {
            id: 'push',
            step: 'chain',
            label: 'Clear overlaps, chain fine centroids',
            detail:
              'Any coarse anchor overlapping an existing room moves out to 1.2 times that room’s radius; the fine centroids then chain locally around those coarse anchors.',
          },
        ],
        [
          {
            id: 'newrooms',
            step: 'rooms',
            label: 'Cut new rooms',
            detail:
              'Target about 10,000 images per room, splitting oversized groups and folding tiny fragments into their nearest new neighbour.',
          },
          {
            id: 'ease',
            step: 'spread',
            label: 'Ease overlaps apart',
            detail: 'In the spread-out room layout, a home spring holds existing rooms near their starting place.',
          },
          {
            id: 'finish',
            step: 'name',
            label: 'Pictures and names',
            detail: 'Only rooms that were made or split are redrawn and named.',
          },
        ],
      ],
    },
  ],
  edges: [
    { from: 'batch', to: 'test' },
    { from: 'test', to: 'join', label: 'familiar' },
    { from: 'join', to: 'rooms' },
    { from: 'test', to: 'centroids', label: 'unfamiliar' },
    { from: 'centroids', to: 'place' },
    { from: 'place', to: 'push' },
    { from: 'push', to: 'newrooms' },
    { from: 'newrooms', to: 'ease' },
    { from: 'ease', to: 'finish' },
  ],
}

export default function StepsDiagram(_: FigureProps) {
  return (
    <RecipeFlow
      spec={SPEC}
      say={
        <>
          <b>One test, two branches.</b> Familiar images take the left branch, which is ordinary appending and moves
          nothing. Only images the map has nothing like take the right branch, which reuses the build recipe’s own
          steps on a small scale.
        </>
      }
    />
  )
}
