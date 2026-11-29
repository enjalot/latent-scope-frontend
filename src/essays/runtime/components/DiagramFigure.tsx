import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { scale, translate, type Draggable } from 'dragology';
import prebuiltLayouts from 'virtual:moonshine-layouts';
import DragRenderer from '../drag/Renderer';
import { useFigureHighlight } from '../store';
import { getBakedFigure, useOptionalEssay } from '../EssayContext';
import { collector } from '../diagram/collect';
import { narrowSpec, place, type Layout, type Placement } from '../diagram/layout';
import { frameFor } from '../diagram/geometry';
import { drawDiagram } from '../diagram/draw';
import { useFontEpoch } from '../diagram/text';
import { specHash, type BakedDiagram, type Box, type DiagramSpec } from '../diagram/spec';

export type { DiagramSpec } from '../diagram/spec';

const LABEL_PX = 15;
const MIN_LABEL_PX = 13;
const MIN_ZOOM = MIN_LABEL_PX / LABEL_PX;

export type DiagramNode = { id: string; label: string; position: { x: number; y: number } };
export type DiagramEdge = {
  id?: string;
  source: string;
  target: string;
  animated?: boolean;
  type?: string;
  label?: string;
};

type Props = {
  figureId: string;
  spec?: DiagramSpec;
  nodes?: DiagramNode[];
  edges?: DiagramEdge[];
  height?: number;
  authored?: boolean;
};

const EMPTY_SPEC: DiagramSpec = { nodes: [], edges: [] };

function prebuilt(
  slug: string | undefined,
  figureId: string,
  spec: DiagramSpec,
  which: 'wide' | 'narrow'
): Layout | null {
  const key = slug ? `${slug}:${figureId}` : figureId;
  const p = prebuiltLayouts[key] ?? prebuiltLayouts[figureId];
  return p && p.from === specHash(spec) ? (p[which] ?? null) : null;
}

export default function DiagramFigure({
  figureId,
  spec: specProp,
  nodes: legacyNodes,
  edges: legacyEdges,
  authored,
}: Props) {
  const essay = useOptionalEssay();
  const slug = essay?.slug;
  const { activePart } = useFigureHighlight(figureId);
  const saved = getBakedFigure(essay?.bakedFigures, figureId);

  const legacy = useMemo(
    () => (specProp || !legacyNodes ? null : fromLegacy(legacyNodes, legacyEdges ?? [])),
    [specProp, legacyNodes, legacyEdges]
  );
  const codeSpec = specProp ?? legacy?.spec;
  const spec = (authored ? saved?.spec : (saved?.spec ?? codeSpec)) ?? EMPTY_SPEC;
  const baked = useMemo<BakedDiagram | null>(
    () =>
      legacy
        ? { figure: figureId, ...saved, nodes: { ...legacy.positions, ...saved?.nodes } }
        : saved,
    [legacy, saved, figureId]
  );

  // Build-time SSR bake collects each diagram's spec.
  if (import.meta.env.SSR) collector.current?.({ figureId, spec, baked });

  const [placement, setPlacement] = useState<Placement | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    void place(spec, baked, prebuilt(slug, figureId, spec, 'wide')).then(
      (p) => live && setPlacement(p)
    );
    return () => {
      live = false;
    };
  }, [slug, spec, baked, figureId]);

  const empty = spec.nodes.length === 0;

  return (
    <div className="mn-diagram" ref={boxRef}>
      {empty ? null : placement ? (
        <ReaderSvg
          slug={slug}
          figureId={figureId}
          spec={spec}
          placement={placement}
          baked={baked}
          activePart={activePart}
        />
      ) : (
        <div className="mn-diagram-loading" />
      )}
    </div>
  );
}

type View = { spec: DiagramSpec; placement: Placement; baked: BakedDiagram | null; frame: Box };
type ReaderState = { layout: 'wide' | 'narrow' };

function ReaderSvg({
  slug,
  figureId,
  spec,
  placement,
  baked,
  activePart,
}: {
  slug?: string;
  figureId: string;
  spec: DiagramSpec;
  placement: Placement;
  baked: BakedDiagram | null;
  activePart?: string | null;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const uid = useId().replace(/:/g, '');
  const [hover, setHover] = useState<string | null>(null);
  const fonts = useFontEpoch();

  const wide = useMemo<View>(
    () => ({ spec, placement, baked, frame: frameFor(spec, placement, baked) }),
    [spec, placement, baked]
  );
  const needsNarrow = width > 0 && width / wide.frame.w < MIN_ZOOM;
  const narrow = useNarrowView(slug, figureId, spec, baked, needsNarrow);

  const fit = (v: View) => Math.min(1, width / v.frame.w);
  let view = wide;
  if (needsNarrow && narrow && fit(narrow) > fit(wide)) view = narrow;
  const zoom = width ? Math.max(MIN_ZOOM, fit(view)) : 1;
  const scrolls = width > 0 && view.frame.w * zoom > width + 0.5;
  const frame = view.frame;
  const inner = Math.max(width, Math.ceil(frame.w * zoom));
  const ox = Math.max(0, (inner - frame.w * zoom) / 2);

  const state = useMemo<ReaderState>(
    () => ({ layout: view === wide ? 'wide' : 'narrow' }),
    [view, wide]
  );
  const draggable = useCallback<Draggable<ReaderState>>(
    ({ state }) => {
      const v = state.layout === 'narrow' && narrow ? narrow : wide;
      const z = width ? Math.max(MIN_ZOOM, Math.min(1, width / v.frame.w)) : 1;
      const placed = { nodes: v.placement.nodes, groups: v.placement.groups };
      return (
        <g
          transform={
            translate(Math.max(0, (inner - v.frame.w * z) / 2), 0) +
            scale(z) +
            translate(-v.frame.x, -v.frame.y)
          }
        >
          {drawDiagram(
            { uid, active: activePart, down: v.spec.direction === 'DOWN' },
            v.spec,
            placed,
            v.baked,
            (n) =>
              n.detail
                ? {
                    tabIndex: 0,
                    'aria-label': `${n.label}: ${n.detail}`,
                    onPointerEnter: () => setHover(n.id),
                    onPointerLeave: () => setHover((h) => (h === n.id ? null : h)),
                    onFocus: () => setHover(n.id),
                    onBlur: () => setHover((h) => (h === n.id ? null : h)),
                  }
                : undefined
          )}
        </g>
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [wide, narrow, width, inner, uid, activePart, fonts]
  );

  const tip = hover ? view.spec.nodes.find((n) => n.id === hover) : undefined;
  const tipBox = tip ? view.placement.nodes[tip.id] : undefined;

  return (
    <div
      ref={ref}
      className={`mn-diagram-scroll${scrolls ? ' is-scrolling' : ''}`}
      tabIndex={scrolls ? 0 : undefined}
    >
      <div
        className="mn-diagram-flow"
        style={{ height: Math.ceil(frame.h * zoom), width: inner || '100%' }}
        role="img"
        aria-label={spec.nodes.map((n) => n.label).join(', ')}
        data-label-px={(LABEL_PX * zoom).toFixed(2)}
        data-layout={view === wide ? 'wide' : 'narrow'}
      >
        {width > 0 && (
          <DragRenderer
            draggable={draggable}
            state={state}
            width={inner}
            height={Math.ceil(frame.h * zoom)}
          />
        )}
        {tip?.detail && tipBox && (
          <span
            className="mn-dg-detail"
            role="tooltip"
            style={{
              left: ox + (tipBox.x + tipBox.w / 2 - frame.x) * zoom,
              top: (tipBox.y + tipBox.h - frame.y) * zoom + 8,
            }}
          >
            {tip.detail}
          </span>
        )}
      </div>
      {scrolls && (
        <p className="mn-diagram-scroll-hint">scroll sideways for the rest of the diagram →</p>
      )}
    </div>
  );
}

function useNarrowView(
  slug: string | undefined,
  figureId: string,
  spec: DiagramSpec,
  baked: BakedDiagram | null,
  wanted: boolean
): View | null {
  const [view, setView] = useState<View | null>(null);
  const auto = !baked?.narrow;
  const blocked = auto && Boolean(baked?.annotations?.length);
  useEffect(() => {
    if (!wanted || blocked) return;
    let live = true;
    const s = narrowSpec(spec);
    const b: BakedDiagram = { figure: baked?.figure ?? '', ...(baked?.narrow ?? {}) };
    void place(s, b, prebuilt(slug, figureId, spec, 'narrow')).then(
      (p) => live && setView({ spec: s, placement: p, baked: b, frame: frameFor(s, p, b) })
    );
    return () => {
      live = false;
    };
  }, [slug, wanted, blocked, auto, spec, baked, figureId]);
  return wanted && !blocked ? view : null;
}

function fromLegacy(nodes: DiagramNode[], edges: DiagramEdge[]) {
  const spec: DiagramSpec = {
    nodes: nodes.map((n) => ({ id: n.id, label: n.label })),
    edges: edges.map((e) => ({
      id: e.id,
      from: e.source,
      to: e.target,
      animated: e.animated,
      label: e.label,
    })),
  };
  const positions: Record<string, Box> = {};
  for (const n of nodes) positions[n.id] = { x: n.position.x, y: n.position.y, w: 0, h: 0 };
  return { spec, positions };
}
