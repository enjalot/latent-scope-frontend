# Essays

Long-form interactive articles published on `latent.estate` under `/essays/<slug>`.
Two kinds live here:

- **Moonshine essays** — articles authored in a moonshine "still" project
  (markdown prose + React figures + `DiagramFigure` diagrams) and either
  authored directly in-repo or imported via `scripts/import-moonshine.mjs`.
- **Legacy essays** — hand-written JSX pages (`nav-by-sim.jsx`, `touch-tokens.jsx`)
  that use the components in `src/components/Essays/`.

Every essay is registered in `manifest.jsx` and lazy-loaded: its code downloads
only when its route is visited. `App.jsx` builds the routes from the manifest
and `pages/Home.jsx` renders the Articles section from it.

## Layout

```
src/essays/
  manifest.jsx          article registry (slug, title, badge, kind, load())
  runtime/              upgraded moonshine read-path runtime (TypeScript)
    components/         Article, Figure (wide/full/title), DiagramFigure, Term, ...
    diagram/            Dragology + ELK diagram engine & build-time baker
    drag/               DragRenderer wrapper + each() helper
    rehype-tables.ts    GFM table scrolling & numeric column alignment
  <slug>/               one directory per moonshine essay
    index.tsx           routable component: content + registry + runtime
    content/*.md        article markdown (frontmatter + directives)
    content/figures/    optional author-arranged diagram JSON layouts
    figures/            React figures, local CSS, and registry.ts

public/essays/<slug>/
  data/                 JSON & binary fixtures fetched by figures
  media/                images / mosaics / strips referenced by figures or markdown
```

## Importing / re-syncing a moonshine article

```sh
node scripts/import-moonshine.mjs /path/to/moonshine-project --slug <slug>
```

The script:
- copies `content/*.md` → `src/essays/<slug>/content/` (and any used `content/figures/*.json`)
- copies referenced figures + local `.ts`/`.tsx`/`.css` helpers into `src/essays/<slug>/figures/`
- rewrites template imports (`./DiagramFigure`, `./diagram/*`, `./drag/*`, `./lib/data`, `./lib/params`, `../components/*`, `../store`) to `src/essays/runtime/`
- scopes direct `import.meta.env.BASE_URL` fetches in figures to `${import.meta.env.BASE_URL}essays/<slug>/`
- copies `public/data/**` → `public/essays/<slug>/data/` and `public/media/**` → `public/essays/<slug>/media/`
- creates `index.tsx` if missing (existing `index.tsx` files are preserved)

## Build-time baking

`vite.config.js` registers two Moonshine build plugins:
- `vite-plugin-moonshine-icons.js` — scans `src/essays/` for `tabler:<name>` icons and bundles only the icons used into `virtual:moonshine-icons`.
- `vite-plugin-moonshine-layouts.js` — during `npm run production` (`vite build`), runs `src/essays/runtime/diagram/bake.ts` in Node to lay out every `DiagramFigure` across all essays with ELK and bake coordinates into `virtual:moonshine-layouts`.
