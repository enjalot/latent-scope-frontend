import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, useLocation } from 'react-router-dom';
import ReactGA from 'react-ga4';
import Home from './pages/Home';
import Nav from './components/Nav';
import essays from './essays/manifest';
import './App.css';

import 'react-element-forge/dist/style.css';
import './latentscope--brand-theme.scss';

const env = import.meta.env;
const GA_ENABLED =
  import.meta.env.PROD &&
  typeof window !== 'undefined' &&
  window.location.hostname === 'latent.estate';

if (GA_ENABLED) {
  ReactGA.initialize('G-W8EM95KSJZ');
}

const FullScreenExplore = lazy(() => import('./pages/FullScreenExplore'));
const essayComponents = Object.fromEntries(essays.map((e) => [e.slug, lazy(e.load)]));

function AppShell() {
  const location = useLocation();
  const isScopeRoute = location.pathname.startsWith('/scope/');

  useEffect(() => {
    if (!GA_ENABLED) return;
    // Wait one frame so route components update document.title before sending the hit.
    const id = requestAnimationFrame(() => {
      ReactGA.send({
        hitType: 'pageview',
        page: location.pathname + location.search,
        title: document.title,
      });
    });
    return () => cancelAnimationFrame(id);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (location.hash) {
      const target = document.getElementById(location.hash.slice(1));
      if (target) {
        target.scrollIntoView({ behavior: 'smooth' });
        return;
      }
    }
    window.scrollTo(0, 0);
  }, [location.pathname, location.hash]);

  return (
    <>
      <Nav compact={isScopeRoute} />
      <div className={isScopeRoute ? 'page page--app' : 'page page--doc'}>
        <Suspense fallback={<div className="route-loading" />}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/scope/:user/:dataset/:scope" element={<FullScreenExplore />} />

            {essays.map((essay) => {
              const EssayComponent = essayComponents[essay.slug];
              return (
                <Route key={essay.slug} path={`/essays/${essay.slug}`}>
                  <Route index element={<EssayComponent />} />
                  {(essay.kind === 'moonshine' || essay.kind === 'moonshine-series') && (
                    <Route path=":article" element={<EssayComponent />} />
                  )}
                </Route>
              );
            })}
          </Routes>
        </Suspense>
      </div>
    </>
  );
}

function App() {
  return (
    <Router basename={env.BASE_NAME}>
      <AppShell />
    </Router>
  );
}

export default App;
