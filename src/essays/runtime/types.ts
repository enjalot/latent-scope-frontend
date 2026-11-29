import type { ComponentType } from 'react';
import type { BakedDiagram } from './diagram/spec';

// The shape each parsed markdown article takes (frontmatter + body).
export type ArticleData = {
  title: string;
  description?: string;
  series?: string;
  order?: number;
  tags?: string[];
  body: string;
  slug: string;
};

// Props every block figure receives from <Figure>.
export type FigureProps = {
  figureId: string;
} & Record<string, unknown>;

export type ParamHint = {
  min?: number;
  max?: number;
  step?: number;
};

export type FigureEntry = {
  component: ComponentType<FigureProps>;
  height?: number;
  wide?: boolean;
  full?: boolean;
  defaults?: Record<string, number | boolean | string>;
  paramHints?: Record<string, ParamHint>;
};

export type FigureRegistry = Record<string, FigureEntry>;
export type InlineFigureRegistry = Record<string, ComponentType<Record<string, unknown>>>;

// Author-owned diagram/figure layout baked from content/figures/*.json.
export type BakedFigure = BakedDiagram & {
  layout?: Record<string, { x: number; y: number }>;
  viewport?: { x: number; y: number; zoom: number };
};
