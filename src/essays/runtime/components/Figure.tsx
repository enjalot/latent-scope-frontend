import { Children, isValidElement, useEffect, useRef, type ReactNode } from 'react';
import { useEssay } from '../EssayContext';
import { useArticleStore, useFigureHighlight } from '../store';
import LazyIsland from './LazyIsland';

type Props = {
  id?: string;
  caption?: string;
  children?: React.ReactNode;
  node?: unknown;
  [key: string]: unknown;
};

// A leading heading (h1-h6) inside :::figure renders above the figure canvas
// as its title; everything after it renders as the caption below.
function splitTitle(children: ReactNode): {
  title: ReactNode | null;
  rest: ReactNode | null;
} {
  const kids = Children.toArray(children).filter(
    (k) => !(typeof k === 'string' && k.trim() === '')
  );
  const first = kids[0];
  const tag = isValidElement(first)
    ? typeof first.type === 'string'
      ? first.type
      : ((first.props as { node?: { tagName?: string } }).node?.tagName ?? '')
    : '';
  if (/^h[1-6]$/.test(tag)) {
    return { title: first, rest: kids.length > 1 ? kids.slice(1) : null };
  }
  return { title: null, rest: kids.length > 0 ? kids : null };
}

export default function Figure({ id, caption, children, node: _node, ...rest }: Props) {
  const { figures } = useEssay();
  const { hovered, pinned } = useFigureHighlight(id);
  const pinnedRef = useArticleStore((s) => s.pinnedTermRef);
  const ref = useRef<HTMLElement>(null);
  const entry = id ? figures[id] : null;

  useEffect(() => {
    if (pinned && ref.current) {
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      ref.current.scrollIntoView({
        behavior: reduce ? 'auto' : 'smooth',
        block: 'center',
      });
    }
  }, [pinned, pinnedRef]);

  if (!id) {
    return (
      <div className="figure figure-missing">
        <p>
          Figure directive is missing an <code>id</code>. Write{' '}
          <code>:::figure{'{id=name}'}</code> with the id of a registered figure.
        </p>
      </div>
    );
  }

  if (!entry) {
    return (
      <figure id={id} className="figure figure-missing">
        <p>
          No figure registered for <code>{id}</code>. Add it to this essay&apos;s{' '}
          <code>figures/registry.ts</code>.
        </p>
        {children && <figcaption className="figure-caption">{children}</figcaption>}
      </figure>
    );
  }

  const Component = entry.component;
  const attrs = rest as Record<string, string>;
  const wideAttr = attrs.wide;
  const wide = wideAttr === undefined ? Boolean(entry.wide) : wideAttr !== 'false';
  const fullAttr = attrs.full;
  const full = fullAttr === undefined ? Boolean(entry.full) : fullAttr !== 'false';

  const cls = [
    'figure',
    full ? 'figure-full' : wide && 'figure-wide',
    pinned ? 'figure-pinned' : hovered ? 'figure-hovered' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const { title: figTitle, rest: captionContent } = splitTitle(children);

  return (
    <figure ref={ref} id={id} className={cls}>
      {figTitle && <div className="figure-title">{figTitle}</div>}
      <LazyIsland height={entry.height}>
        <Component figureId={id} {...attrs} />
      </LazyIsland>
      {(caption || captionContent) && (
        <figcaption className="figure-caption">{caption ?? captionContent}</figcaption>
      )}
    </figure>
  );
}
