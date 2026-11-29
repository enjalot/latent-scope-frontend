import { useEffect } from 'react';
import { useParams } from 'react-router-dom';
import MobileExplore from './MobileExplore';
import DesktopExplore from './DesktopExplore';
import { ScopeProvider } from '../contexts/ScopeContext';
import { FilterProvider } from '../contexts/FilterContext';
import { useSmallScreen } from '../hooks/useSmallScreen';
import scopes from '../lib/scopes.js';

function scopeTitleFor(user, dataset, scope) {
  const fullId = `${user}/${dataset}/${scope}`;
  for (const s of scopes) {
    if (s.id === fullId) return s.label;
    const v = s.variants?.find((item) => item.id === fullId);
    if (v) return `${s.label} (${v.label})`;
  }
  return `${dataset} / ${scope}`;
}

function FullScreenExplore() {
  const isSmallScreen = useSmallScreen();
  const { user, dataset, scope } = useParams();

  useEffect(() => {
    const label = scopeTitleFor(user, dataset, scope);
    document.title = `${label} — Latent Scope | Latent Estate`;
  }, [user, dataset, scope]);

  return (
    <ScopeProvider>
      <FilterProvider>{isSmallScreen ? <MobileExplore /> : <DesktopExplore />}</FilterProvider>
    </ScopeProvider>
  );
}

export default FullScreenExplore;
