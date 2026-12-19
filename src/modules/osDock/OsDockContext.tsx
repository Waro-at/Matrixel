import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  defaultOsDesktopGridEngine,
  type OsDesktopGridDims,
  type OsDesktopGridRect,
} from './OsDesktopGridEngine';
import {
  defaultOsDockLayoutSpeicher,
  type OsDockColumnWidths,
} from './OsDockLayoutSpeicher';
import type { OsActiveDragFeedback } from './OsFensterZonenPhysik';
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
  type OsDockRealmId,
  type OsDockZoneDimensions,
  type OsDockZoneId,
} from './osDockTypes';

const ALL_ZONES: OsDockZoneId[] = ['center-bottom', 'center-top', 'center-left', 'center-right'];

export interface OpenDockPanelOptions {
  id: string;
  title: string;
  badge?: string;
  icon?: string;
  iconId?: OsDockPanelRegistration['iconId'];
  defaultZone?: OsDockZoneId;
  defaultRealm?: OsDockRealmId;
  defaultPosRatio?: number;
  minWidthPx?: number;
  minHeightPx?: number;
  toggleIfOpen?: boolean;
}

export interface OsDockContextValue {
  panels: Record<string, OsDockPanelRegistration>;
  availableZones: Record<OsDockZoneId, boolean>;
  zoneDims: Record<OsDockZoneId, OsDockZoneDimensions>;
  stageGrid: OsDesktopGridDims;
  stageElRef: React.MutableRefObject<HTMLDivElement | null>;
  columnWidths: OsDockColumnWidths;
  setColumnWidth: (side: 'left' | 'right', widthPx: number) => void;
  activeDragFeedback: OsActiveDragFeedback | null;
  setActiveDragFeedback: (fb: OsActiveDragFeedback | null) => void;
  reportStageDimensions: (widthPx: number, heightPx: number) => void;
  placePanelGridRect: (id: string, rect: OsDesktopGridRect) => void;
  setPanelRealm: (id: string, targetRealm: OsDockRealmId, optionalRect?: OsDesktopGridRect) => void;
  stepPanelGridEdge: (id: string, dir: OsDockCompassDir, mode: 'grow' | 'shrink') => void;
  collapsePanelToZone: (id: string, zone: OsDockZoneId) => void;
  togglePanelMaximize: (id: string) => void;
  isPhoneSimpleMode: boolean;
  draggingPanelId: string | null;
  setDraggingPanelId: (id: string | null) => void;
  resolveEffectiveZone: (preferredZone: OsDockZoneId) => OsDockZoneId;
  getSavedPanelRealm: (id: string, fallbackRealm?: OsDockRealmId) => OsDockRealmId;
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
  const stageElRef = useRef<HTMLDivElement | null>(null);
  const [panels, setPanels] = useState<Record<string, OsDockPanelRegistration>>({});
  const [draggingPanelId, setDraggingPanelId] = useState<string | null>(null);
  const [activeDragFeedback, setActiveDragFeedback] = useState<OsActiveDragFeedback | null>(null);
  const [columnWidths, setColumnWidths] = useState<OsDockColumnWidths>(() =>
    defaultOsDockLayoutSpeicher.ladeSpaltenBreiten()
  );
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

  const setColumnWidth = useCallback((side: 'left' | 'right', widthPx: number) => {
    const clamped = defaultOsDockLayoutSpeicher.klemmeSpaltenBreite(widthPx);
    setColumnWidths((prev) => {
      const next = side === 'left' ? { ...prev, leftPx: clamped } : { ...prev, rightPx: clamped };
      defaultOsDockLayoutSpeicher.speichereSpaltenBreiten(next);
      return next;
    });
  }, []);

  const resolveEffectiveZone = useCallback(
    (preferred: OsDockZoneId): OsDockZoneId => (availableZones[preferred] ? preferred : 'center-bottom'),
    [availableZones]
  );

  const getSavedPanelRealm = useCallback(
    (id: string, fallbackRealm: OsDockRealmId = 'grid'): OsDockRealmId => {
      const live = panels[id]?.realm;
      if (live) return live;
      const saved = defaultOsDockLayoutSpeicher.ladeLayout()[id];
      return saved?.realm ?? fallbackRealm;
    },
    [panels]
  );

  const resolveGridCollisionsOnly = useCallback(
    (map: Record<string, OsDockPanelRegistration>, prioritizedId?: string) => {
      const gridOnly: Record<string, OsDockPanelRegistration> = {};
      const nonGrid: Record<string, OsDockPanelRegistration> = {};
      for (const [k, p] of Object.entries(map)) {
        if ((p.realm ?? 'grid') === 'grid') {
          gridOnly[k] = p;
        } else {
          nonGrid[k] = p;
        }
      }
      const { nextMap, mutated } = defaultOsDesktopGridEngine.resolveCollisions(
        gridOnly,
        stageGrid,
        prioritizedId
      );
      return { nextMap: { ...nonGrid, ...nextMap }, mutated };
    },
    [stageGrid]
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
      if (mutated) defaultOsDockLayoutSpeicher.speichereLayout(working);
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
        const savedMap = defaultOsDockLayoutSpeicher.ladeLayout();
        const saved = savedMap[opts.id];
        const existing = prev[opts.id];
        if (opts.toggleIfOpen && existing && !existing.collapsed) {
          const collapsedMap = {
            ...prev,
            [opts.id]: { ...existing, collapsed: true },
          };
          defaultOsDockLayoutSpeicher.speichereLayout(collapsedMap);
          return collapsedMap;
        }
        const preferredZone: OsDockZoneId = normalizeDockZoneId(
          existing?.zone || saved?.zone || opts.defaultZone || 'center-bottom'
        );
        const preferredRealm: OsDockRealmId =
          existing?.realm || saved?.realm || opts.defaultRealm || 'grid';
        const posRatio = clampPosRatio(existing?.posRatio ?? saved?.posRatio ?? opts.defaultPosRatio, 0.5);
        const expandedSize: OsDockExpandedSize = existing?.expandedSize || saved?.expandedSize || 'half';
        const nextItem: OsDockPanelRegistration = {
          id: opts.id,
          title: opts.title,
          badge: opts.badge ?? existing?.badge,
          icon: opts.icon ?? existing?.icon,
          iconId: opts.iconId ?? existing?.iconId,
          zone: preferredZone,
          realm: preferredRealm,
          prevRealm: existing?.prevRealm ?? saved?.prevRealm,
          posRatio,
          collapsed: false,
          expandedSize,
          pocketSpan: existing?.pocketSpan ?? saved?.pocketSpan,
          depthStep: existing?.depthStep ?? saved?.depthStep,
          gridRect:
            existing?.gridRect ??
            saved?.gridRect ??
            defaultOsDesktopGridEngine.defaultRectForZone(preferredZone, stageGrid),
          prevGridRect: existing?.prevGridRect ?? saved?.prevGridRect,
          minWidthPx: opts.minWidthPx ?? existing?.minWidthPx ?? 420,
          minHeightPx: opts.minHeightPx ?? existing?.minHeightPx ?? 230,
          lastOpenedAt: Date.now(),
        };
        const merged =
          preferredRealm === 'grid'
            ? resolveGridCollisionsOnly({ ...prev, [opts.id]: nextItem }, opts.id).nextMap
            : { ...prev, [opts.id]: nextItem };
        defaultOsDockLayoutSpeicher.speichereLayout(merged);
        return merged;
      });
    },
    [resolveGridCollisionsOnly, stageGrid]
  );

  const closePanel = useCallback((id: string) => {
    setPanels((prev) => {
      if (!prev[id]) return prev;
      defaultOsDockLayoutSpeicher.speichereLayout(prev);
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
        if (!nextCollapsed && (updatedItem.realm ?? 'grid') === 'grid') {
          merged = resolveGridCollisionsOnly(merged, id).nextMap;
        }
        defaultOsDockLayoutSpeicher.speichereLayout(merged);
        return merged;
      });
    },
    [resolveGridCollisionsOnly]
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
        defaultOsDockLayoutSpeicher.speichereLayout(merged);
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
        defaultOsDockLayoutSpeicher.speichereLayout(merged);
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
          realm: 'grid',
          posRatio: nextRatio,
          collapsed: false,
          lastOpenedAt: Date.now(),
        };
        const effZone = resolveEffectiveZone(zone);
        const merged = enforceZoneCapacity({ ...prev, [id]: updatedItem }, effZone, id, zoneDims);
        defaultOsDockLayoutSpeicher.speichereLayout(merged);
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
      if (
        prev.cols === nextGrid.cols &&
        prev.rows === nextGrid.rows &&
        Math.abs(prev.widthPx - nextGrid.widthPx) < 16 &&
        Math.abs(prev.heightPx - nextGrid.heightPx) < 16
      ) {
        return prev;
      }
      return nextGrid;
    });
    setPanels((prev) => {
      const gridOnly: Record<string, OsDockPanelRegistration> = {};
      const nonGrid: Record<string, OsDockPanelRegistration> = {};
      for (const [k, p] of Object.entries(prev)) {
        if ((p.realm ?? 'grid') === 'grid') gridOnly[k] = p;
        else nonGrid[k] = p;
      }
      const { nextMap, mutated } = defaultOsDesktopGridEngine.resolveCollisions(gridOnly, nextGrid);
      if (!mutated) return prev;
      return { ...nonGrid, ...nextMap };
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
          realm: 'grid',
          collapsed: false,
          gridRect: clamped,
          zone: defaultOsDesktopGridEngine.inferZoneFromRect(clamped, stageGrid),
          lastOpenedAt: Date.now(),
        };
        const { nextMap } = resolveGridCollisionsOnly({ ...prev, [id]: updatedItem }, id);
        defaultOsDockLayoutSpeicher.speichereLayout(nextMap);
        return nextMap;
      });
    },
    [resolveGridCollisionsOnly, stageGrid]
  );

  const revealDesktopForRealm = useCallback((realm: OsDockRealmId) => {
    if (typeof window === 'undefined') return;
    if (realm === 'full-stage') {
      window.dispatchEvent(
        new CustomEvent('matrixel:open-backdrop-stage', {
          detail: { stage: 'desktop', forceOpen: true, collapseChat: true },
        })
      );
    } else if (realm === 'grid') {
      window.dispatchEvent(
        new CustomEvent('matrixel:open-backdrop-stage', {
          detail: { stage: 'desktop', forceOpen: true },
        })
      );
    }
  }, []);

  const setPanelRealm = useCallback(
    (id: string, targetRealm: OsDockRealmId, optionalRect?: OsDesktopGridRect) => {
      revealDesktopForRealm(targetRealm);
      setPanels((prev) => {
        const target = prev[id];
        if (!target) return prev;
        const curRealm = target.realm ?? 'grid';
        const nextZone: OsDockZoneId =
          targetRealm === 'left-column'
            ? 'center-left'
            : targetRealm === 'right-column'
            ? 'center-right'
            : targetRealm === 'full-stage'
            ? 'center-top'
            : target.zone;
        const nextRect = optionalRect
          ? defaultOsDesktopGridEngine.clampRect(optionalRect, stageGrid)
          : target.gridRect ?? defaultOsDesktopGridEngine.defaultRectForZone(nextZone, stageGrid);
        const updatedItem: OsDockPanelRegistration = {
          ...target,
          realm: targetRealm,
          prevRealm: curRealm !== targetRealm ? curRealm : target.prevRealm,
          zone: nextZone,
          gridRect: nextRect,
          collapsed: false,
          lastOpenedAt: Date.now(),
        };
        const merged =
          targetRealm === 'grid'
            ? resolveGridCollisionsOnly({ ...prev, [id]: updatedItem }, id).nextMap
            : { ...prev, [id]: updatedItem };
        defaultOsDockLayoutSpeicher.speichereLayout(merged);
        return merged;
      });
    },
    [revealDesktopForRealm, resolveGridCollisionsOnly, stageGrid]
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
          defaultOsDockLayoutSpeicher.speichereLayout(collapsedMap);
          return collapsedMap;
        }
        const updatedItem: OsDockPanelRegistration = {
          ...target,
          realm: 'grid',
          collapsed: false,
          gridRect: nextRect,
          zone: defaultOsDesktopGridEngine.inferZoneFromRect(nextRect, stageGrid),
          lastOpenedAt: Date.now(),
        };
        const { nextMap } = resolveGridCollisionsOnly({ ...prev, [id]: updatedItem }, id);
        defaultOsDockLayoutSpeicher.speichereLayout(nextMap);
        return nextMap;
      });
    },
    [resolveGridCollisionsOnly, stageGrid]
  );

  const collapsePanelToZone = useCallback((id: string, zone: OsDockZoneId) => {
    setPanels((prev) => {
      const target = prev[id];
      if (!target) return prev;
      const collapsedMap = { ...prev, [id]: { ...target, collapsed: true, zone } };
      defaultOsDockLayoutSpeicher.speichereLayout(collapsedMap);
      return collapsedMap;
    });
  }, []);

  const togglePanelMaximize = useCallback(
    (id: string) => {
      setPanels((prev) => {
        const target = prev[id];
        if (!target) return prev;
        const curRealm = target.realm ?? 'grid';
        if (curRealm === 'full-stage') {
          const backRealm: OsDockRealmId =
            target.prevRealm && target.prevRealm !== 'full-stage' ? target.prevRealm : 'grid';
          const restoreRect = defaultOsDesktopGridEngine.clampRect(
            target.prevGridRect || target.gridRect || defaultOsDesktopGridEngine.defaultRectForZone(target.zone, stageGrid),
            stageGrid
          );
          const restored: OsDockPanelRegistration = {
            ...target,
            realm: backRealm,
            prevRealm: undefined,
            collapsed: false,
            gridRect: restoreRect,
            prevGridRect: undefined,
            lastOpenedAt: Date.now(),
          };
          const merged =
            backRealm === 'grid'
              ? resolveGridCollisionsOnly({ ...prev, [id]: restored }, id).nextMap
              : { ...prev, [id]: restored };
          defaultOsDockLayoutSpeicher.speichereLayout(merged);
          return merged;
        }

        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('matrixel:open-backdrop-stage', {
              detail: { stage: 'desktop', forceOpen: true, collapseChat: true },
            })
          );
        }
        const maximized: OsDockPanelRegistration = {
          ...target,
          realm: 'full-stage',
          prevRealm: curRealm,
          prevGridRect: target.gridRect,
          collapsed: false,
          lastOpenedAt: Date.now(),
        };
        const nextMap = { ...prev, [id]: maximized };
        defaultOsDockLayoutSpeicher.speichereLayout(nextMap);
        return nextMap;
      });
    },
    [resolveGridCollisionsOnly, stageGrid]
  );

  const value = useMemo<OsDockContextValue>(
    () => ({
      panels,
      availableZones,
      zoneDims,
      stageGrid,
      stageElRef,
      columnWidths,
      setColumnWidth,
      activeDragFeedback,
      setActiveDragFeedback,
      reportStageDimensions,
      placePanelGridRect,
      setPanelRealm,
      stepPanelGridEdge,
      collapsePanelToZone,
      togglePanelMaximize,
      isPhoneSimpleMode,
      draggingPanelId,
      setDraggingPanelId,
      resolveEffectiveZone,
      getSavedPanelRealm,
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
      activeDragFeedback,
      availableZones,
      closePanel,
      collapsePanelToZone,
      columnWidths,
      dockToZone,
      draggingPanelId,
      getSavedPanelRealm,
      isPhoneSimpleMode,
      openPanel,
      panels,
      placePanelGridRect,
      reportStageDimensions,
      reportZoneDimensions,
      resolveEffectiveZone,
      setColumnWidth,
      setPanelRealm,
      stageGrid,
      stepPanelDirection,
      stepPanelGridEdge,
      toggleCollapse,
      toggleExpandedSize,
      togglePanelMaximize,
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
