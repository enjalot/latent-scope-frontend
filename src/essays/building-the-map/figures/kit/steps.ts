// The steps of the two recipes, declared once. The recipe diagrams, the
// inline chips in the prose and the tags on the detail figures all read from
// here, so a step has one icon, one colour and one name everywhere.
//
// Tone: `flow` (blue) is a step that decides where something sits on the map;
// `data` (green) is a step that turns the placed map into rooms. Inputs carry
// no tone.

export type Step = {
  id: string
  label: string // on the diagram tile
  short: string // in a sentence
  icon: string
  tone?: 'flow' | 'data'
  detail: string
}

const S = (s: Step) => s

export const STEPS: Record<string, Step> = {
  // ---- Building the map ---------------------------------------------------
  vectors: S({
    id: 'vectors',
    label: '104M image vectors',
    short: 'image vectors',
    icon: 'images',
    detail: 'Each image is encoded into a 768-dimensional visual vector, so similar pictures have similar vectors.',
  }),
  ladder: S({
    id: 'ladder',
    label: 'Fit the centroid ladder',
    short: 'centroid ladder',
    icon: 'ladder',
    tone: 'flow',
    detail:
      'Three streaming k-means passes summarise the corpus into 32k coarse, 260k medium and 1M fine centroids (roughly 100 images per fine centroid).',
  }),
  top: S({
    id: 'top',
    label: 'Lay out the coarse top',
    short: 'coarse layout',
    icon: 'layout',
    tone: 'flow',
    detail:
      'Only the 32,768 coarse centroids get a global 3D layout: 3D UMAP positions them directly in under a minute, with no neural network to train, setting the broad continents of the map.',
  }),
  chain: S({
    id: 'chain',
    label: 'Chain finer tiers',
    short: 'chaining',
    icon: 'chain',
    tone: 'flow',
    detail:
      'Each 260k centroid is placed in a safe local neighbourhood around its 15 nearest 32k parents, then each 1M centroid under its 15 nearest 260k parents.',
  }),
  place: S({
    id: 'place',
    label: 'Place every image',
    short: 'local placement',
    icon: 'place',
    tone: 'flow',
    detail:
      'Each of the 104M images finds its 15 nearest fine centroids and settles inside its #1 centroid’s local frame: independent, parallel and seam-free.',
  }),
  lookup: S({
    id: 'lookup',
    label: 'Place a new image',
    short: 'client lookup',
    icon: 'lookup',
    tone: 'flow',
    detail:
      'A CPU client shortlists 50 fine centroids from an 80 MB compressed index, fetches those 50 vectors, reranks to 15 and runs the same local frame.',
  }),
  rooms: S({
    id: 'rooms',
    label: 'Cut rooms',
    short: 'rooms',
    icon: 'rooms',
    tone: 'data',
    detail:
      'Mass-weighted 3D clustering cuts the 1M placed fine centroids into about 1,800 balanced rooms. Every image inherits the room of its #1 centroid.',
  }),
  spread: S({
    id: 'spread',
    label: 'Spread apart',
    short: 'spacing',
    icon: 'spread',
    tone: 'data',
    detail: 'Rooms move apart rigidly until no outer shells overlap. No image changes its map coordinate.',
  }),
  name: S({
    id: 'name',
    label: 'Name',
    short: 'naming',
    icon: 'name',
    tone: 'data',
    detail:
      'A small vision-language model sees a 12-image contact sheet and the names of the 5 nearest rooms, and returns a name that tells this room apart.',
  }),
  wrap: S({
    id: 'wrap',
    label: 'Shrink-wrap',
    short: 'shrink-wrap',
    icon: 'wrap',
    tone: 'data',
    detail:
      'Each room’s occupied interior cells are closed, bridged and skinned into one enterable shape with a picture skin and a glass wall.',
  }),

  // ---- Growing the map ----------------------------------------------------
  batch: S({
    id: 'batch',
    label: 'A batch of new images',
    short: 'new batch',
    icon: 'images',
    detail: 'Already turned into vectors by the same encoder as the map.',
  }),
  novelty: S({
    id: 'novelty',
    label: 'Like anything on the map?',
    short: 'novelty test',
    icon: 'novelty',
    tone: 'flow',
    detail:
      'Candidate centroids are fitted across the batch (about 1 per 64 images). One counts as new only if at least 30 images are closer to it than to any existing centroid, by an average margin of at least 0.033 in cosine similarity.',
  }),
  newcentroids: S({
    id: 'newcentroids',
    label: 'Add new centroids',
    short: 'new centroids',
    icon: 'newcentroid',
    tone: 'flow',
    detail: 'About one fine centroid per 64 images, appended to the table. No existing centroid changes.',
  }),
  dock: S({
    id: 'dock',
    label: 'Dock inside or seed an island',
    short: 'dock or island',
    icon: 'island',
    tone: 'flow',
    detail:
      'Coarse anchor centroids (about 1 per 32 fine centroids) compare their distance to the existing map against their own spacing. Near-novel batches dock beside their 15 nearest existing anchors; far-novel batches pair beside a matching earlier island or claim a fresh one on the outskirts.',
  }),
}

export const step = (id: string): Step | undefined => (Object.hasOwn(STEPS, id) ? STEPS[id] : undefined)
