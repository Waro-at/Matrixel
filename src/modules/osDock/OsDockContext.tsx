import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  defaultOsDesktopGridEngine,
  type OsDesktopGridDims,
  type OsDesktopGridRect,
} from './OsDesktopGridEngine';
import {
  clampPosRatio,
  computeDirectionalPanelStep,
  computePocketCount,
  nextExpandedSize,
  normalizeDockZoneId,
  packZonePanelsWithNeighborShrink,
  type OsDockCompassDir,
  type OsDockDepthStep,
  type OsDockExpandedSize,
  type OsDockPanelRegistration,
  type OsDockPersistedLayout,
  type OsDockZoneDimensions,
  type OsDockZoneId,
} from './osDockTypes';

const STORAGE_KEY = 'matrixel.os.dock.layout.v1';

const ALL_ZONES: OsDockZoneId[] = ['center-bottom', 'center-top', 'center-left', 'center-right'];

function loadPersistedDockLayout(): OsDockPersistedLayout {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      const normalized: OsDockPersistedLayout = {};
      for (const [key, item] of Object.entries(parsed as Record<string, unknown>)) {
        if (item && typeof item === 'object') {
          const rec = item as Record<string, unknown>;
          const d = rec.depthStep;
          const depthStep: OsDockDepthStep | undefined = d === 1 || d === 2 || d === 3 ? d : undefined;
          const s = rec.pocketSpan;
          const pocketSpan = typeof s === 'number' && Number.isFinite(s) && s >= 1 ? Math.round(s) : undefined;
          normalized[key] = {
            zone: normalizeDockZoneId(rec.zone),
            posRatio: clampPosRatio(rec.posRatio, 0.5),
            collapsed: Boolean(rec.collapsed),
            expandedSize: rec.expandedSize === 'large' ? 'large' : rec.expandedSize === 'wide' ? 'wide' : 'half',
            pocketSpan,
            depthStep,
          };
        }
      }
      return normalized;
    }
  } catch {
    // ignore storage errors
  }
  return {};
}

function savePersistedDockLayout(panels: Record<string, OsDockPanelRegistration>): void {
  if (typeof window === 'undefined') return;
  try {
    const out: OsDockPersistedLayout = {};
    for (const [id, p] of Object.entries(panels)) {
      out[id] = {
        zone: p.zone,
        posRatio: clampPosRatio(p.posRatio, 0.5),
        collapsed: p.collapsed,
        expandedSize: p.expandedSize,
        pocketSpan: p.pocketSpan,
        depthStep: p.depthStep,
      };
    }
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(out));
  } catch {
    // ignore quota errors
  }
}

export interface OpenDockPanelOptions {
  id: string;
  title: string;
  badge?: string;
  icon?: string;
  iconId?: OsDockPanelRegistration['iconId'];
  defaultZone?: OsDockZoneId;
  defaultPosRatio?: number;
  minWidthPx?: number;
  minHeightPx?: number;
}

export interface OsDockContextValue {
  panels: Record<string, OsDockPanelRegistration>;
  availableZones: Record<OsDockZoneId, boolean>;
  zoneDims: Record<OsDockZoneId, OsDockZoneDimensions>;
  stageGrid: OsDesktopGridDims;
  reportStageDimensions: (widthPx: number, heightPx: number) => void;
  placePanelGridRect: (id: string, rect: OsDesktopGridRect) => void;
  stepPanelGridEdge: (id: string, dir: OsDockCompassDir, mode: 'grow' | 'shrink') => void;
  collapsePanelToZone: (id: string, zone: OsDockZoneId) => void;
  togglePanelMaximize: (id: string) => void;
  isPhoneSimpleMode: boolean;
  draggingPanelId: string | null;
  setDraggingPanelId: (id: string | null) => void;
  resolveEffectiveZone: (preferredZone: OsDockZoneId) => OsDockZoneId;
  openPanel: (opts: OpenDockPanelOptions) => void;
  closePanel: (id: string) => void;
  toggleCollapse: (id: string, forceCollapsed?: boolean) => void;
  toggleExpandedSize: (id: string) => void;
  stepPanelDirection: (id: string, dir: OsDockCompassDir) => void;
  dockToZone: (id: string, zone: OsDockZoneId, posRatio?: number) => void;
  updatePanelMeta: (id: string, patch: { title?: string; badge?: string }) => void;
  reportZoneDimensions: (zone: OsDockZoneId, dims: OsDockZoneDimensions) => void;
}

const OsDockContext = createContext<OsDockContextValue | null>(null);

export interface OsDockProviderProps {
  availableZones: Record<OsDockZoneId, boolean>;
  children: React.ReactNode;
}

export const OsDockProvider: React.FC<OsDockProviderProps> = ({ availableZones, children }) => {
  const [persistedInit] = useState<OsDockPersistedLayout>(() => loadPersistedDockLayout());
  const [panels, setPanels] = useState<Record<string, OsDockPanelRegistration>>({});
  const [draggingPanelId, setDraggingPanelId] = useState<string | null>(null);
  const [isPhoneSimpleMode, setIsPhoneSimpleMode] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [stageGrid, setStageGrid] = useState<OsDesktopGridDims>(() =>
    defaultOsDesktopGridEngine.computeGridDims(
      typeof window !== 'undefined' ? window.innerWidth * 0.78 : 1200,
      typeof window !== 'undefined' ? window.innerHeight * 0.8 : 760
    )
  );
  const [zoneDims, setZoneDims] = useState<Record<OsDockZoneId, OsDockZoneDimensions>>({
    'center-bottom': { widthPx: 960, heightPx: 600 },
    'center-top': { widthPx: 960, heightPx: 600 },
    'center-left': { widthPx: 460, heightPx: 640 },
    'center-right': { widthPx: 460, heightPx: 640 },
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setIsPhoneSimpleMode(window.innerWidth < 768);
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const STYLE_ID = 'mx-osdock-grabbing-cursor';
    if (!draggingPanelId) {
      document.getElementById(STYLE_ID)?.remove();
      return;
    }
    let styleEl = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = STYLE_ID;
      styleEl.textContent =
        '*, *::before, *::after { cursor: grabbing !important; user-select: none !important; }';
      document.head.appendChild(styleEl);
    }
    return () => {
      document.getElementById(STYLE_ID)?.remove();
    };
  }, [draggingPanelId]);

  const resolveEffectiveZone = useCallback(
    (preferred: OsDockZoneId): OsDockZoneId => (availableZones[preferred] ? preferred : 'center-bottom'),
    [availableZones]
  );

  const enforceZoneCapacity = useCallback(
    (
      nextMap: Record<string, OsDockPanelRegistration>,
      targetEffectiveZone: OsDockZoneId,
      prioritizedId: string,
      currentDims: Record<OsDockZoneId, OsDockZoneDimensions>
    ): Record<string, OsDockPanelRegistration> => {
      if (isPhoneSimpleMode) {
        const updated = { ...nextMap };
        for (const p of Object.values(updated)) {
          if (p.id !== prioritizedId && !p.collapsed) {
            updated[p.id] = { ...p, collapsed: true };
          }
        }
        return updated;
      }

      const pocketCount = computePocketCount(targetEffectiveZone, currentDims[targetEffectiveZone]);
      return packZonePanelsWithNeighborShrink(
        nextMap,
        targetEffectiveZone,
        pocketCount,
        resolveEffectiveZone,
        prioritizedId
      ).nextMap;
    },
    [isPhoneSimpleMode, resolveEffectiveZone]
  );

  useEffect(() => {
    if (isPhoneSimpleMode) return;
    setPanels((prev) => {
      let mutated = false;
      let working = { ...prev };
      for (const z of ALL_ZONES) {
        if (!availableZones[z]) continue;
        const pocketCount = computePocketCount(z, zoneDims[z]);
        const res = packZonePanelsWithNeighborShrink(working, z, pocketCount, resolveEffectiveZone);
        if (res.mutated) {
          working = res.nextMap;
          mutated = true;
        }
      }
      if (mutated) savePersistedDockLayout(working);
      return mutated ? working : prev;
    });
  }, [availableZones, isPhoneSimpleMode, resolveEffectiveZone, zoneDims]);

  const reportZoneDimensions = useCallback((zone: OsDockZoneId, dims: OsDockZoneDimensions) => {
    setZoneDims((prev) => {
      const cur = prev[zone];
      if (cur && Math.abs(cur.widthPx - dims.widthPx) < 8 && Math.abs(cur.heightPx - dims.heightPx) < 8) {
        return prev;
      }
      return { ...prev, [zone]: dims };
    });
  }, []);

  const openPanel = useCallback(
    (opts: OpenDockPanelOptions) => {
      setPanels((prev) => {
        const saved = persistedInit[opts.id];
        const existing = prev[opts.id];
        const preferredZone: OsDockZoneId = normalizeDockZoneId(
          existing?.zone || saved?.zone || opts.defaultZone || 'center-bottom'
        );
        const posRatio = clampPosRatio(existing?.posRatio ?? saved?.posRatio ?? opts.defaultPosRatio, 0.5);
        const expandedSize: OsDockExpandedSize = existing?.expandedSize || saved?.expandedSize || 'half';
        const nextItem: OsDockPanelRegistration = {
          id: opts.id,
          title: opts.title,
          badge: opts.badge ?? existing?.badge,
          icon: opts.icon ?? existing?.icon,
          iconId: opts.iconId ?? existing?.iconId,
          zone: preferredZone,
          posRatio,
          collapsed: false,
          expandedSize,
          pocketSpan: existing?.pocketSpan ?? saved?.pocketSpan,
          depthStep: existing?.depthStep ?? saved?.depthStep,
          gridRect: existing?.gridRect ?? saved?.gridRect ?? defaultOsDesktopGridEngine.defaultRectForZone(preferredZone, stageGrid),
          minWidthPx: opts.minWidthPx ?? existing?.minWidthPx ?? 420,
          minHeightPx: opts.minHeightPx ?? existing?.minHeightPx ?? 230,
          lastOpenedAt: Date.now(),
        };
        const { nextMap: merged } = defaultOsDesktopGridEngine.resolveCollisions({ ...prev, [opts.id]: nextItem }, stageGrid, opts.id);
        savePersistedDockLayout(merged);
        return merged;
      });
    },
    [persistedInit, stageGrid]
  );

  const closePanel = useCallback((id: string) => {
    setPanels((prev) => {
      if (!prev[id]) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }, []);

  const toggleCollapse = useCallback(
    (id: string, forceCollapsed?: boolean) => {
      setPanels((prev) => {
        const target = prev[id];
        if (!target) return prev;
        const nextCollapsed =
          typeof forceCollapsed === 'boolean' ? forceCollapsed : !target.collapsed;
        const updatedItem: OsDockPanelRegistration = {
          ...target,
          collapsed: nextCollapsed,
          lastOpenedAt: nextCollapsed ? target.lastOpenedAt : Date.now(),
        };
        let merged: Record<string, OsDockPanelRegistration> = { ...prev, [id]: updatedItem };
        if (!nextCollapsed) {
          merged = defaultOsDesktopGridEngine.resolveCollisions(merged, stageGrid, id).nextMap;
        }
        savePersistedDockLayout(merged);
        return merged;
      });
    },
    [stageGrid]
  );

  const toggleExpandedSize = useCallback(
    (id: string) => {
      setPanels((prev) => {
        const target = prev[id];
        if (!target) return prev;
        const effZone = resolveEffectiveZone(target.zone);
        const pocketCount = computePocketCount(effZone, zoneDims[effZone]);
        const nextSize = nextExpandedSize(target.expandedSize, pocketCount);
        const nextDepth: OsDockDepthStep =
          nextSize === 'large' ? 3 : nextSize === 'wide' ? 2 : 1;
        const nextSpan =
          nextSize === 'large' ? pocketCount : nextSize === 'wide' ? Math.min(2, pocketCount) : 1;
        const updatedItem: OsDockPanelRegistration = {
          ...target,
          expandedSize: nextSize,
          depthStep: nextDepth,
          pocketSpan: nextSpan,
          lastOpenedAt: Date.now(),
        };
        const merged = enforceZoneCapacity({ ...prev, [id]: updatedItem }, effZone, id, zoneDims);
        savePersistedDockLayout(merged);
        return merged;
      });
    },
    [enforceZoneCapacity, resolveEffectiveZone, zoneDims]
  );

  const stepPanelDirection = useCallback(
    (id: string, dir: OsDockCompassDir) => {
      setPanels((prev) => {
        const target = prev[id];
        if (!target) return prev;
        const effZone = resolveEffectiveZone(target.zone);
        const pocketCount = computePocketCount(effZone, zoneDims[effZone]);
        const updatedItem: OsDockPanelRegistration = {
          ...computeDirectionalPanelStep(target, effZone, pocketCount, dir),
          lastOpenedAt: Date.now(),
        };
        const merged = enforceZoneCapacity({ ...prev, [id]: updatedItem }, effZone, id, zoneDims);
        savePersistedDockLayout(merged);
        return merged;
      });
    },
    [enforceZoneCapacity, resolveEffectiveZone, zoneDims]
  );

  const dockToZone = useCallback(
    (id: string, zone: OsDockZoneId, posRatio?: number) => {
      setPanels((prev) => {
        const target = prev[id];
        if (!target) return prev;
        const nextRatio =
          typeof posRatio === 'number' ? clampPosRatio(posRatio, 0.5) : target.posRatio;
        const updatedItem: OsDockPanelRegistration = {
          ...target,
          zone,
          posRatio: nextRatio,
          collapsed: false,
          lastOpenedAt: Date.now(),
        };
        const effZone = resolveEffectiveZone(zone);
        const merged = enforceZoneCapacity({ ...prev, [id]: updatedItem }, effZone, id, zoneDims);
        savePersistedDockLayout(merged);
        return merged;
      });
    },
    [enforceZoneCapacity, resolveEffectiveZone, zoneDims]
  );

  const updatePanelMeta = useCallback((id: string, patch: { title?: string; badge?: string }) => {
    setPanels((prev) => {
      const target = prev[id];
      if (!target) return prev;
      if (
        (patch.title === undefined || patch.title === target.title) &&
        (patch.badge === undefined || patch.badge === target.badge)
      ) {
        return prev;
      }
      return {
        ...prev,
        [id]: {
          ...target,
          title: patch.title ?? target.title,
          badge: patch.badge !== undefined ? patch.badge : target.badge,
        },
      };
    });
  }, []);

  const reportStageDimensions = useCallback((widthPx: number, heightPx: number) => {
    const nextGrid = defaultOsDesktopGridEngine.computeGridDims(widthPx, heightPx);
    setStageGrid((prev) => {
      if (prev.cols === nextGrid.cols && prev.rows === nextGrid.rows && Math.abs(prev.widthPx - nextGrid.widthPx) < 16 && Math.abs(prev.heightPx - nextGrid.heightPx) < 16) {
        return prev;
      }
      return nextGrid;
    });
    setPanels((prev) => {
      const { nextMap, mutated } = defaultOsDesktopGridEngine.resolveCollisions(prev, nextGrid);
      if (!mutated) return prev;
      return nextMap;
    });
  }, []);

  const placePanelGridRect = useCallback(
    (id: string, rect: OsDesktopGridRect) => {
      setPanels((prev) => {
        const target = prev[id];
        if (!target) return prev;
        const clamped = defaultOsDesktopGridEngine.clampRect(rect, stageGrid);
        const updatedItem: OsDockPanelRegistration = {
          ...target,
          collapsed: false,
          gridRect: clamped,
          zone: defaultOsDesktopGridEngine.inferZoneFromRect(clamped, stageGrid),
          lastOpenedAt: Date.now(),
        };
        const { nextMap } = defaultOsDesktopGridEngine.resolveCollisions(
          { ...prev, [id]: updatedItem },
          stageGrid,
          id
        );
        savePersistedDockLayout(nextMap);
        return nextMap;
      });
    },
    [stageGrid]
  );

  const stepPanelGridEdge = useCallback(
    (id: string, dir: OsDockCompassDir, mode: 'grow' | 'shrink') => {
      setPanels((prev) => {
        const target = prev[id];
        if (!target) return prev;
        const curRect =
          target.gridRect || defaultOsDesktopGridEngine.defaultRectForZone(target.zone, stageGrid);
        const nextRect = defaultOsDesktopGridEngine.stepEdge(curRect, dir, mode, stageGrid);
        if (!nextRect) {
          const wallZone = defaultOsDesktopGridEngine.zoneForDirection(dir);
          const collapsedMap = { ...prev, [id]: { ...target, collapsed: true, zone: wallZone } };
          savePersistedDockLayout(collapsedMap);
          return collapsedMap;
        }
        const updatedItem: OsDockPanelRegistration = {
          ...target,
          collapsed: false,
          gridRect: nextRect,
          zone: defaultOsDesktopGridEngine.inferZoneFromRect(nextRect, stageGrid),
          lastOpenedAt: Date.now(),
        };
        const { nextMap } = defaultOsDesktopGridEngine.resolveCollisions(
          { ...prev, [id]: updatedItem },
          stageGrid,
          id
        );
        savePersistedDockLayout(nextMap);
        return nextMap;
      });
    },
    [stageGrid]
  );

  const collapsePanelToZone = useCallback((id: string, zone: OsDockZoneId) => {
    setPanels((prev) => {
      const target = prev[id];
      if (!target) return prev;
      const collapsedMap = { ...prev, [id]: { ...target, collapsed: true, zone } };
      savePersistedDockLayout(collapsedMap);
      return collapsedMap;
    });
  }, []);

  const togglePanelMaximize = useCallback(
    (id: string) => {
      setPanels((prev) => {
        const target = prev[id];
        if (!target) return prev;
        const current = defaultOsDesktopGridEngine.clampRect(
          target.gridRect || defaultOsDesktopGridEngine.defaultRectForZone(target.zone, stageGrid),
          stageGrid
        );
        const isAlreadyFull =
          current.col === 0 &&
          current.row === 0 &&
          current.colSpan >= stageGrid.cols &&
          current.rowSpan >= stageGrid.rows;

        if (isAlreadyFull) {
          const restoreRect = defaultOsDesktopGridEngine.clampRect(
            target.prevGridRect || defaultOsDesktopGridEngine.defaultRectForZone(target.zone, stageGrid),
            stageGrid
          );
          const restored: OsDockPanelRegistration = {
            ...target,
            collapsed: false,
            gridRect: restoreRect,
            prevGridRect: undefined,
            zone: defaultOsDesktopGridEngine.inferZoneFromRect(restoreRect, stageGrid),
            lastOpenedAt: Date.now(),
          };
          const { nextMap } = defaultOsDesktopGridEngine.resolveCollisions(
            { ...prev, [id]: restored },
            stageGrid,
            id
          );
          savePersistedDockLayout(nextMap);
          return nextMap;
        }

        const fullRect: OsDesktopGridRect = {
          col: 0,
          row: 0,
          colSpan: stageGrid.cols,
          rowSpan: stageGrid.rows,
        };
        const maximized: OsDockPanelRegistration = {
          ...target,
          collapsed: false,
          prevGridRect: current,
          gridRect: fullRect,
          lastOpenedAt: Date.now(),
        };
        const { nextMap } = defaultOsDesktopGridEngine.resolveCollisions(
          { ...prev, [id]: maximized },
          stageGrid,
          id
        );
        savePersistedDockLayout(nextMap);
        return nextMap;
      });
    },
    [stageGrid]
  );

  const value = useMemo<OsDockContextValue>(
    () => ({
      panels,
      availableZones,
      zoneDims,
      stageGrid,
      reportStageDimensions,
      placePanelGridRect,
      stepPanelGridEdge,
      collapsePanelToZone,
      togglePanelMaximize,
      isPhoneSimpleMode,
      draggingPanelId,
      setDraggingPanelId,
      resolveEffectiveZone,
      openPanel,
      closePanel,
      toggleCollapse,
      toggleExpandedSize,
      stepPanelDirection,
      dockToZone,
      updatePanelMeta,
      reportZoneDimensions,
    }),
    [
      availableZones,
      closePanel,
      dockToZone,
      draggingPanelId,
      isPhoneSimpleMode,
      openPanel,
      panels,
      reportZoneDimensions,
      resolveEffectiveZone,
      stepPanelDirection,
      toggleCollapse,
      toggleExpandedSize,
      updatePanelMeta,
      zoneDims,
    ]
  );

  return <OsDockContext.Provider value={value}>{children}</OsDockContext.Provider>;
};

export function useOsDock(): OsDockContextValue {
  const ctx = useContext(OsDockContext);
  if (!ctx) {
    throw new Error('useOsDock must be used inside <OsDockProvider>');
  }
  return ctx;
}