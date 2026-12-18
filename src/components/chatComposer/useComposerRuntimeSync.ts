import { useEffect, useState } from 'react';
import type { EngineProfile } from '../../types/chat';
import {
  getActiveLocalRouteInfo,
  subscribeLocalRouteChange,
  type ResolvedLocalRouteInfo,
} from '../../services/llmClient';
import {
  getPearlThermalStatus,
  loadCacheCompressionPrefs,
  subscribeCacheStateChange,
  type CacheCompressionPrefs,
  type PearlThermalStatus,
} from '../../utils/cacheManager';

export function useComposerRuntimeSync(
  activeProfile: EngineProfile,
  conversationId: string | null,
) {
  const [activeLocalRoute, setActiveLocalRoute] = useState<ResolvedLocalRouteInfo | null>(() =>
    getActiveLocalRouteInfo(activeProfile.id)
  );
  const [workbenchContextEnabled, setWorkbenchContextEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('matrixel_workbench_context_enabled') === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const syncWorkbenchContext = () => {
      try {
        setWorkbenchContextEnabled(
          localStorage.getItem('matrixel_workbench_context_enabled') === 'true'
        );
      } catch {
        // Ignore storage errors
      }
    };
    window.addEventListener('matrixel-workbench-context-change', syncWorkbenchContext);
    window.addEventListener('storage', syncWorkbenchContext);
    return () => {
      window.removeEventListener('matrixel-workbench-context-change', syncWorkbenchContext);
      window.removeEventListener('storage', syncWorkbenchContext);
    };
  }, []);

  const [cachePrefs, setCachePrefs] = useState<CacheCompressionPrefs>(() => loadCacheCompressionPrefs());
  const [pearlStatus, setPearlStatus] = useState<PearlThermalStatus>(() => getPearlThermalStatus(conversationId, loadCacheCompressionPrefs(), Date.now(), { provider: activeProfile.provider, model: activeProfile.selectedModel }));
  useEffect(() => {
    const modelCtx = { provider: activeProfile.provider, model: activeProfile.selectedModel };
    const refresh = () => { const p = loadCacheCompressionPrefs(); setCachePrefs(p); setPearlStatus(getPearlThermalStatus(conversationId, p, Date.now(), modelCtx)); };
    refresh();
    const unsub = subscribeCacheStateChange(refresh);
    const tick = window.setInterval(() => {
      setPearlStatus((prev) => {
        const next = getPearlThermalStatus(conversationId, loadCacheCompressionPrefs(), Date.now(), modelCtx);
        return prev.litPearls === next.litPearls && prev.cachedPct === next.cachedPct && prev.hasEverWarmed === next.hasEverWarmed && Math.floor(prev.remainingSec / 10) === Math.floor(next.remainingSec / 10) ? prev : next;
      });
    }, 5000);
    return () => { unsub(); window.clearInterval(tick); };
  }, [conversationId, activeProfile.provider, activeProfile.selectedModel]);

  useEffect(() => {
    setActiveLocalRoute(getActiveLocalRouteInfo(activeProfile.id));
    return subscribeLocalRouteChange(() => {
      setActiveLocalRoute(getActiveLocalRouteInfo(activeProfile.id));
    });
  }, [activeProfile.id]);


  return {
    activeLocalRoute,
    workbenchContextEnabled,
    setWorkbenchContextEnabled,
    cachePrefs,
    pearlStatus,
  };
}
