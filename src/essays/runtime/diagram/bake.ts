import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { EssayProvider } from '../EssayContext';
import type { BakedFigure, FigureRegistry } from '../types';
import { collector, type Seen } from './collect';
import { arranged, elkLayout, narrowSpec, type Layout } from './layout';
import { approxTextWidth } from './metrics';
import { specHash, type BakedDiagram, type DiagramSpec } from './spec';
import { setTextMeasure } from './text';

export type Prebuilt = { from: string; wide?: Layout; narrow?: Layout };

const round = (l: Layout): Layout => {
  const r = (boxes: Layout['nodes']) =>
    Object.fromEntries(
      Object.entries(boxes).map(([k, b]) => [
        k,
        {
          x: Math.round(b.x),
          y: Math.round(b.y),
          w: Math.round(b.w),
          h: Math.round(b.h),
        },
      ])
    );
  return { nodes: r(l.nodes), groups: r(l.groups) };
};

// Discover every Moonshine essay's figure registry and optional baked
// content/figures/*.json layouts across src/essays/<slug>/.
const registries = import.meta.glob<{ figures?: FigureRegistry }>('../../*/figures/registry.ts', {
  eager: true,
});
const bakedJsonModules = import.meta.glob<{ default?: BakedFigure }>(
  '../../*/content/figures/*.json',
  { eager: true }
);

function slugFromPath(p: string): string {
  const m = p.match(/^\.\.\/\.\.\/([^/]+)\//);
  return m ? m[1] : '';
}

export async function bakeLayouts(): Promise<{
  layouts: Record<string, Prebuilt>;
  unchecked: string[];
}> {
  setTextMeasure(approxTextWidth);
  const seen = new Map<string, { slug: string } & Seen>();
  const unchecked: string[] = [];

  // Group baked JSON files by essay slug.
  const bakedBySlug = new Map<string, BakedFigure[]>();
  for (const [file, mod] of Object.entries(bakedJsonModules)) {
    const slug = slugFromPath(file);
    const data = mod.default;
    if (!slug || !data) continue;
    const list = bakedBySlug.get(slug) ?? [];
    list.push(data);
    bakedBySlug.set(slug, list);
  }

  for (const [file, mod] of Object.entries(registries)) {
    const slug = slugFromPath(file);
    const figures = mod.figures ?? {};
    const bakedFigures = bakedBySlug.get(slug);
    const ctx = {
      slug,
      figures,
      inlineFigures: {},
      assetBase: `/essays/${slug}/`,
      fixtureBase: `/essays/${slug}/data`,
      basePath: `/essays/${slug}`,
      bakedFigures,
    };

    collector.current = (s) => seen.set(`${slug}:${s.figureId}`, { slug, ...s });
    try {
      for (const [id, entry] of Object.entries(figures)) {
        try {
          renderToString(
            createElement(
              EssayProvider,
              { value: ctx },
              createElement(entry.component, { figureId: id })
            )
          );
        } catch {
          unchecked.push(`${slug}:${id}`);
        }
      }
    } finally {
      collector.current = null;
    }

    for (const d of (bakedFigures ?? []) as (BakedDiagram & { spec?: DiagramSpec })[]) {
      const key = `${slug}:${d.figure}`;
      if (d.spec && !seen.has(key) && !figures[d.figure]) {
        seen.set(key, { slug, figureId: d.figure, spec: d.spec, baked: d });
      }
    }
  }

  const layouts: Record<string, Prebuilt> = {};
  for (const [key, { spec, baked }] of seen.entries()) {
    if (!spec.nodes.length) continue;
    const out: Prebuilt = { from: specHash(spec) };
    if (!arranged(spec, baked)) out.wide = round(await elkLayout(spec));
    const wantsNarrow = baked?.narrow
      ? !arranged(spec, baked.narrow)
      : !baked?.annotations?.length;
    if (wantsNarrow) out.narrow = round(await elkLayout(narrowSpec(spec)));
    if (out.wide || out.narrow) layouts[key] = out;
  }

  setTextMeasure(null);
  return { layouts, unchecked };
}
