import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import scopes from '../lib/scopes.js';
import essays from '../essays/manifest';

import styles from './Home.module.css';

const WORLDS = [
  {
    title: '100M MONET World (3D)',
    description: 'Fly through 103.6 million web images organized into 1,790 navigable 3D rooms.',
    href: 'https://enjalot.github.io/latent-space/',
    image: '/worlds/monet-104m-3d.webp',
  },
  {
    title: '1M British Library World (2D)',
    description: '1.08 million historic book illustrations laid out as a zoomable 2D hexagon atlas.',
    href: 'https://enjalot.github.io/latent-space/hexmap/#map=bl1m',
    image: '/worlds/bl-1m-2d.webp',
  },
];

const PROJECTS = [
  {
    name: 'latent-basemap',
    description:
      'Parametric UMAP and hierarchical centroid-ladder recipes for turning 100M+ embeddings into stable, navigable 2D and 3D global coordinate frames.',
    image: '/projects/latent-basemap.webp',
    repoUrl: 'https://github.com/enjalot/latent-basemap',
  },
  {
    name: 'latent-taxonomy',
    description:
      'LLM-assisted feature labeling pipeline and interactive explorer for inspecting tens of thousands of Sparse Autoencoder features across text embeddings.',
    image: '/projects/latent-taxonomy.webp',
    repoUrl: 'https://github.com/enjalot/latent-taxonomy',
    liveUrl: 'https://enjalot.github.io/latent-taxonomy/',
    liveLabel: 'Explorer',
  },
  {
    name: 'latent-scope',
    description:
      'Local-first open-source workflow for ingesting, embedding, projecting, clustering, labeling, and interactively exploring text and image datasets.',
    image: '/projects/latent-scope.webp',
    repoUrl: 'https://github.com/enjalot/latent-scope',
    internalUrl: '/essays/latent-scope',
    internalLabel: 'Guide',
  },
  {
    name: 'latent-space',
    description:
      'WebGL 3D world and 2D hexagon map viewers built for navigating 100M+ image and document collections at interactive frame rates in the browser.',
    image: '/projects/latent-space.webp',
    liveUrl: 'https://enjalot.github.io/latent-space/',
    liveLabel: 'Launch 3D',
    secondaryUrl: 'https://enjalot.github.io/latent-space/hexmap/',
    secondaryLabel: '2D Hexmap',
  },
];

function formatDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m) return iso;
  return new Date(Date.UTC(y, m - 1, d || 1)).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

function Home() {
  useEffect(() => {
    document.title = 'Latent Estate — Interactive Essays & Embedding Maps';
  }, []);

  const visibleEssays = essays.filter((e) => !e.hidden);
  const featured = visibleEssays.find((e) => e.featured) ?? visibleEssays[0];
  const restEssays = visibleEssays.filter((e) => e.slug !== featured?.slug);

  return (
    <div className={styles.page}>
      <div className={styles.container}>
        <header className={styles.hero}>
          <p className={styles.kicker}>Latent Estate</p>
          <h1 className={styles.heroTitle}>
            Interactive essays and explorable maps of embedding spaces.
          </h1>
          <p className={styles.heroLede}>
            Visual explanations of embedding geometry, sparse autoencoders, and large-scale 3D
            basemaps — alongside live worlds and datasets explored with{' '}
            <Link to="/essays/latent-scope">Latent Scope</Link>.
          </p>
        </header>

        <section className={styles.section} aria-label="Latent Space Worlds">
          <div className={styles.worldsGrid}>
            {WORLDS.map((world) => (
              <a
                key={world.title}
                href={world.href}
                target="_blank"
                rel="noreferrer"
                className={styles.worldCard}
              >
                <img src={world.image} alt={world.title} className={styles.worldImg} />
                <div className={styles.worldOverlay}>
                  <div className={styles.worldTitleRow}>
                    <h2 className={styles.worldTitle}>{world.title}</h2>
                    <span className={styles.worldArrow} aria-hidden="true">
                      ↗
                    </span>
                  </div>
                  <p className={styles.worldDesc}>{world.description}</p>
                </div>
              </a>
            ))}
          </div>
        </section>

        <section id="articles" className={styles.section}>
          <div className={styles.sectionHeader}>
            <div>
              <h2>Articles</h2>
              <p className={styles.sectionSubtitle}>
                Long-form visual explainers with live interactive figures
              </p>
            </div>
          </div>

          {featured && (
            <Link to={`/essays/${featured.slug}`} className={styles.featuredCard}>
              <div className={styles.featuredBody}>
                <h3 className={styles.featuredTitle}>{featured.title}</h3>
                <p className={styles.featuredDesc}>{featured.description}</p>
                <div className={styles.cardBottom}>
                  {featured.date && (
                    <span className={styles.date}>{formatDate(featured.date)}</span>
                  )}
                  <span className={styles.readMore}>Read article →</span>
                </div>
              </div>
              {featured.image && (
                <div className={styles.featuredMedia}>
                  <img src={featured.image} alt={featured.title} loading="lazy" />
                </div>
              )}
            </Link>
          )}

          <div className={styles.articleGrid}>
            {restEssays.map((essay) => (
              <Link to={`/essays/${essay.slug}`} className={styles.articleCard} key={essay.slug}>
                {essay.image && (
                  <div className={styles.articleThumb}>
                    <img src={essay.image} alt={essay.title} loading="lazy" />
                  </div>
                )}
                <div className={styles.articleCardBody}>
                  <h3 className={styles.articleTitle}>{essay.title}</h3>
                  <p className={styles.articleDesc}>{essay.description}</p>
                  <div className={styles.cardBottom}>
                    {essay.date && <span className={styles.date}>{formatDate(essay.date)}</span>}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>

        <section id="scopes" className={styles.section}>
          <div className={styles.sectionHeader}>
            <div>
              <h2>Scope Gallery</h2>
              <p className={styles.sectionSubtitle}>
                Interactive maps built with{' '}
                <Link to="/essays/latent-scope">Latent Scope</Link> — pan, zoom, search neighbors,
                and inspect clusters in the browser.
              </p>
            </div>
            <a
              href="https://github.com/enjalot/latent-scope"
              target="_blank"
              rel="noreferrer"
              className={styles.headerLink}
            >
              pip install latentscope →
            </a>
          </div>

          <div className={styles.scopeGrid}>
            {scopes.map((scope) => (
              <article className={styles.scopeCard} key={scope.id}>
                <Link to={`/scope/${scope.id}`} className={styles.scopeThumbLink}>
                  <img
                    src={
                      scope.image ||
                      `https://storage.googleapis.com/fun-data/latent-scope/demos/${scope.id}.png`
                    }
                    alt={scope.label}
                    loading="lazy"
                  />
                  {scope.tag && <span className={styles.scopeTag}>{scope.tag}</span>}
                </Link>
                <div className={styles.scopeBody}>
                  <h3 className={styles.scopeTitle}>
                    <Link to={`/scope/${scope.id}`}>{scope.label}</Link>
                  </h3>
                  <p className={styles.scopeDesc}>{scope.description}</p>

                  {scope.variants?.length > 0 && (
                    <div className={styles.variantRow}>
                      {scope.variants.map((v) => (
                        <Link key={v.id} to={`/scope/${v.id}`} className={styles.variantPill}>
                          {v.label}
                        </Link>
                      ))}
                    </div>
                  )}

                  <div className={styles.scopeFooter}>
                    <Link to={`/scope/${scope.id}`} className={styles.scopeOpen}>
                      Explore →
                    </Link>
                    {scope.dataUrl && (
                      <a
                        className={styles.dataUrl}
                        href={scope.dataUrl}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Dataset
                      </a>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section id="projects" className={styles.section}>
          <div className={styles.sectionHeader}>
            <div>
              <h2>Projects</h2>
              <p className={styles.sectionSubtitle}>
                Open-source tools, models, and viewers across the latent-verse
              </p>
            </div>
          </div>

          <div className={styles.projectGrid}>
            {PROJECTS.map((project) => (
              <article className={styles.projectCard} key={project.name}>
                <div className={styles.projectThumb}>
                  <img src={project.image} alt={project.name} loading="lazy" />
                </div>
                <div className={styles.projectBody}>
                  <h3 className={styles.projectTitle}>{project.name}</h3>
                  <p className={styles.projectDesc}>{project.description}</p>
                  <div className={styles.projectLinks}>
                    {project.repoUrl && (
                      <a href={project.repoUrl} target="_blank" rel="noreferrer">
                        GitHub ↗
                      </a>
                    )}
                    {project.internalUrl && (
                      <Link to={project.internalUrl}>{project.internalLabel} →</Link>
                    )}
                    {project.liveUrl && (
                      <a href={project.liveUrl} target="_blank" rel="noreferrer">
                        {project.liveLabel} ↗
                      </a>
                    )}
                    {project.secondaryUrl && (
                      <a href={project.secondaryUrl} target="_blank" rel="noreferrer">
                        {project.secondaryLabel} ↗
                      </a>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>

        <footer className={styles.footer}>
          <p>
            <strong>Latent Estate</strong> is curated by{' '}
            <a href="https://github.com/enjalot" target="_blank" rel="noreferrer">
              Ian Johnson (enjalot)
            </a>{' '}
            and{' '}
            <a href="https://latentui.com" target="_blank" rel="noreferrer">
              Latent Interfaces
            </a>
            . Scopes are served as static Parquet &amp; LanceDB exports with nearest-neighbor search
            on Modal.
          </p>
          <div className={styles.footerLinks}>
            <Link to="/essays/latent-scope">Latent Scope Guide</Link>
            <a
              href="https://github.com/enjalot/latent-scope"
              target="_blank"
              rel="noreferrer"
            >
              Latent Scope GitHub
            </a>
            <a
              href="https://github.com/enjalot/latent-scope-frontend"
              target="_blank"
              rel="noreferrer"
            >
              Site Source
            </a>
            <a href="https://discord.gg/x7NvpnM4pY" target="_blank" rel="noreferrer">
              Discord Community
            </a>
          </div>
        </footer>
      </div>
    </div>
  );
}

export default Home;
