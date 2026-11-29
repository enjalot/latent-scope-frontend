// Registry of every article published on latent.estate. App.jsx builds
// routes from this list (each entry is lazy-loaded so an article's code
// only downloads when visited) and Home.jsx renders the Articles section
// from it.

const essays = [
  {
    slug: 'building-the-map',
    title: 'Latent Basemap: Building and growing a map of 100 million images',
    description:
      'Latent Basemap is a technique for building large scale dimensionality reduction maps, we introduce it by mapping 104 million images from the MONET dataset.',
    date: '2026-11-26',
    kind: 'moonshine',
    featured: true,
    image: '/essays/building-the-map/media/shrinkwrap/prague.webp',
    load: () => import('./building-the-map'),
  },
  {
    slug: 'latent-scope',
    title: 'Latent Scope: Finding Structure in Unstructured Data',
    description:
      'A guide to the open-source Latent Scope workflow — ingesting text or images, embedding, projecting with UMAP, clustering, labeling with LLMs, and exploring annotated scopes.',
    date: '2026-11-27',
    kind: 'moonshine',
    image: '/essays/latent-scope/media/header.webp',
    load: () => import('./latent-scope'),
  },
  {
    slug: 'nav-by-sim',
    title: 'Navigating by Similarity',
    description: 'High-dimensional wayfinding with Sparse Autoencoders.',
    date: '2025-03-17',
    kind: 'legacy',
    image: '/navbysim/navbysim.png',
    load: () => import('./nav-by-sim'),
  },
  {
    slug: 'anisotropy',
    title: 'Anisotropy: the shape of an embedding cloud',
    description:
      'Why random pairs of embeddings can look suspiciously similar, and what that does to every cosine, neighbor graph, and 2D map we compute.',
    date: '2026-07-03',
    kind: 'moonshine',
    hidden: true,
    load: () => import('./anisotropy'),
  },
  {
    slug: 'dim-reduction',
    title: 'What Dimensionality Reduction Preserves',
    description:
      'A ten-part tour of dimensionality reduction methods, organized by what they try to preserve: PCA, t-SNE, UMAP, PHATE, Mapper, self-organizing maps, hyperbolic embeddings, and beyond.',
    date: '2026-07-03',
    kind: 'moonshine-series',
    hidden: true,
    load: () => import('./dim-reduction'),
  },
  {
    slug: 'touch-tokens',
    title: 'Touch Tokens',
    description: 'Feeling out the building blocks of embeddings.',
    date: '2025-03-18',
    kind: 'legacy',
    hidden: true,
    load: () => import('./touch-tokens'),
  },
];

export default essays;
