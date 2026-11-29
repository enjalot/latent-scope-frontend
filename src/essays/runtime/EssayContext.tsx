import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import type { BakedFigure, FigureRegistry, InlineFigureRegistry } from './types';

export type EssayContextValue = {
  // Essay slug (route segment under /essays/).
  slug: string;
  // Block figure registry: id → component entry.
  figures: FigureRegistry;
  // Inline figure registry for :inline-viz{kind=...}.
  inlineFigures: InlineFigureRegistry;
  // Base URL for all public assets of this essay, WITH trailing slash,
  // e.g. `${import.meta.env.BASE_URL}essays/building-the-map/`.
  assetBase: string;
  // Base URL prefix for useFixture() fetches, WITHOUT trailing slash,
  // e.g. `${import.meta.env.BASE_URL}essays/anisotropy/data`.
  fixtureBase: string;
  // Route path prefix for article links within the essay, e.g.
  // `/essays/anisotropy`. Series articles link to `${basePath}/${slug}`.
  basePath: string;
  // Optional author-arranged figure layouts (content/figures/*.json).
  bakedFigures?: BakedFigure[];
};

const EssayContext = createContext<EssayContextValue | null>(null);

export function EssayProvider({
  value,
  children,
}: {
  value: EssayContextValue;
  children?: ReactNode;
}) {
  return <EssayContext.Provider value={value}>{children}</EssayContext.Provider>;
}

export function useEssay(): EssayContextValue {
  const ctx = useContext(EssayContext);
  if (!ctx) {
    throw new Error('useEssay must be used inside an <EssayProvider> (see MoonshineEssay)');
  }
  return ctx;
}

export function useOptionalEssay(): EssayContextValue | null {
  return useContext(EssayContext);
}

export function useAssetUrl(relPath: string): string {
  const { assetBase } = useEssay();
  return `${assetBase}${relPath.replace(/^\/+/, '')}`;
}

export function getBakedFigure(
  baked: BakedFigure[] | undefined,
  figureId: string
): BakedFigure | null {
  return baked?.find((d) => d.figure === figureId) ?? null;
}
