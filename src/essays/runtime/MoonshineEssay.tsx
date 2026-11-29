import { Navigate, useParams } from 'react-router-dom';
import 'katex/dist/katex.min.css';
import './styles/tokens.scss';
import './styles/article.scss';

import { EssayProvider } from './EssayContext';
import Article from './components/Article';
import SeriesIndex from './components/SeriesIndex';
import type {
  ArticleData,
  BakedFigure,
  FigureRegistry,
  InlineFigureRegistry,
} from './types';

type Props = {
  slug: string;
  articles: ArticleData[];
  figures: FigureRegistry;
  inlineFigures?: InlineFigureRegistry;
  bakedFigures?: BakedFigure[];
};

export default function MoonshineEssay({
  slug,
  articles,
  figures,
  inlineFigures = {},
  bakedFigures,
}: Props) {
  const { article: articleSlug } = useParams();
  const basePath = `/essays/${slug}`;
  const assetBase = `${import.meta.env.BASE_URL}essays/${slug}/`;
  const fixtureBase = `${assetBase}data`;

  const value = {
    slug,
    figures,
    inlineFigures,
    assetBase,
    fixtureBase,
    basePath,
    bakedFigures,
  };

  let content: React.ReactNode;
  if (articleSlug) {
    const article = articles.find((a) => a.slug === articleSlug);
    content = article ? (
      <Article article={article} all={articles} />
    ) : (
      <Navigate to={basePath} replace />
    );
  } else if (articles.length === 1) {
    content = <Article article={articles[0]} all={articles} />;
  } else {
    content = <SeriesIndex articles={articles} />;
  }

  return (
    <EssayProvider value={value}>
      <div className="mn-article-root">{content}</div>
    </EssayProvider>
  );
}
