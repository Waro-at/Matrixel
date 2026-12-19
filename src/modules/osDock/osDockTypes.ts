import type React from 'react';
import type { OsDesktopGridRect } from './OsDesktopGridEngine';

/**
 * Magnetische Andock-Zonen in Matrixel OS:
 * Überall an festen Bühnenkanten & ausgeklappten Spalten erlaubt – NIEMALS am Chat-Roller!
 */
export type OsDockZoneId = 'center-bottom' | 'center-top' | 'center-left' | 'center-right';

export type OsDockRealmId = 'grid' | 'left-column' | 'right-column' | 'full-stage';

export type OsDockExpandedSize = 'half' | 'wide' | 'large';

export type OsDockCompassDir = 'north' | 'south' | 'east' | 'west';

export type OsDockDepthStep = 1 | 2 | 3;

export type OsDockIconId = 'terminal' | 'folder' | 'monitor' | 'sparkles';

export interface OsDockPanelRegistration {
  id: string;
  title: string;
  badge?: string;
  icon?: string;
  iconId?: OsDockIconId;
  zone: OsDockZoneId;
  /** Kontinuierliche relative Position entlang der Kante (0.0 = ganz links/oben bis 1.0 = ganz rechts/unten) */
  posRatio: number;
  collapsed: boolean;
  expandedSize: OsDockExpandedSize;
  pocketSpan?: number;
  depthStep?: OsDockDepthStep;
  realm?: OsDockRealmId;
  prevRealm?: OsDockRealmId;
  gridRect?: OsDesktopGridRect;
  prevGridRect?: OsDesktopGridRect;
  minWidthPx?: number;
  minHeightPx?: number;
  lastOpenedAt: number;
}

export interface OsDockPersistedItem {
  zone: OsDockZoneId;
  posRatio: number;
  collapsed: boolean;
  expandedSize: OsDockExpandedSize;
  pocketSpan?: number;
  depthStep?: OsDockDepthStep;
  realm?: OsDockRealmId;
  prevRealm?: OsDockRealmId;
  gridRect?: OsDesktopGridRect;
  prevGridRect?: OsDesktopGridRect;
}

export type OsDockPersistedLayout = Record<string, OsDockPersistedItem>;

export interface OsDockZoneDimensions {
  widthPx: number;
  heightPx: number;
}

export interface OsDockPanelRenderProps {
  panel: OsDockPanelRegistration;
  effectiveZone: OsDockZoneId;
  onCollapseToStrip: () => void;
  onToggleExpandedSize: () => void;
  onCloseCompletely: () => void;
  onDockToZone: (targetZone: OsDockZoneId, posRatio?: number) => void;
  onUpdateMeta: (patch: { title?: string; badge?: string }) => void;
  onStepDirection?: (dir: OsDockCompassDir) => void;
}

export type OsDockPanelRenderer = (props: OsDockPanelRenderProps) => React.ReactNode;

export function isHorizontalDockZone(zone: OsDockZoneId): boolean {
  return zone === 'center-bottom' || zone === 'center-top';
}

export function normalizeDockZoneId(raw: unknown): OsDockZoneId {
  switch (raw) {
    case 'center-top':
      return 'center-top';
    case 'center-left':
    case 'sidebar-bottom':
      return 'center-left';
    case 'center-right':
    case 'easel-bottom':
    case 'workbench-bottom':
      return 'center-right';
    default:
      return 'center-bottom';
  }
}

export function clampPosRatio(raw: unknown, fallback = 0.5): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.min(1, Math.max(0, raw));
  }
  return fallback;
}

/**
 * Berechnet stufenlos 1..N Andockstellen abhängig von der echten gemessenen Kantenbreite/-höhe.
 */
export function computePocketCount(zone: OsDockZoneId, dims?: OsDockZoneDimensions): number {
  const safeDims = dims || { widthPx: 960, heightPx: 640 };
  if (isHorizontalDockZone(zone)) {
    return Math.max(1, Math.min(6, Math.floor(safeDims.widthPx / 430)));
  }
  return Math.max(1, Math.min(5, Math.floor(safeDims.heightPx / 250)));
}

export function ratioToPocketIndex(posRatio: number, pocketCount: number): number {
  if (pocketCount <= 1) return 0;
  return Math.min(pocketCount - 1, Math.max(0, Math.round(clampPosRatio(posRatio) * (pocketCount - 1))));
}

export function pocketIndexToRatio(pocketIndex: number, pocketCount: number): number {
  if (pocketCount <= 1) return 0.5;
  const safeIdx = Math.min(pocketCount - 1, Math.max(0, pocketIndex));
  return safeIdx / (pocketCount - 1);
}

export function resolvePanelDepthStep(
  panel: Pick<OsDockPanelRegistration, 'depthStep' | 'expandedSize'>
): OsDockDepthStep {
  if (panel.depthStep === 1 || panel.depthStep === 2 || panel.depthStep === 3) {
    return panel.depthStep;
  }
  if (panel.expandedSize === 'large') return 3;
  if (panel.expandedSize === 'wide') return 2;
  return 1;
}

export function depthAndSpanToExpandedSize(
  depthStep: OsDockDepthStep,
  span: number,
  pocketCount: number
): OsDockExpandedSize {
  const safeCount = Math.max(1, pocketCount);
  if (depthStep >= 3 || (safeCount > 1 && span >= safeCount)) {
    return 'large';
  }
  if (depthStep === 2 || span >= 2) {
    return 'wide';
  }
  return 'half';
}

export function computePanelPocketSpan(
  posRatio: number,
  pocketCount: number,
  size: OsDockExpandedSize,
  explicitSpan?: number
): { startIdx: number; span: number } {
  const safeCount = Math.max(1, pocketCount);
  const anchorIdx = ratioToPocketIndex(posRatio, safeCount);
  if (typeof explicitSpan === 'number' && Number.isFinite(explicitSpan) && explicitSpan >= 1) {
    const span = Math.min(safeCount, Math.max(1, Math.round(explicitSpan)));
    const startIdx =
      anchorIdx + span > safeCount ? Math.max(0, safeCount - span) : anchorIdx;
    return { startIdx, span };
  }
  if (safeCount <= 1 || size === 'half') {
    return { startIdx: anchorIdx, span: 1 };
  }
  if (size === 'wide') {
    const span = Math.min(2, safeCount);
    const startIdx =
      anchorIdx + span > safeCount ? Math.max(0, safeCount - span) : anchorIdx;
    return { startIdx, span };
  }
  return { startIdx: 0, span: safeCount };
}

export function nextExpandedSize(
  current: OsDockExpandedSize,
  pocketCount: number
): OsDockExpandedSize {
  if (pocketCount <= 1) {
    return current === 'large' ? 'half' : 'large';
  }
  if (current === 'half') return 'wide';
  if (current === 'wide') return 'large';
  return 'half';
}

export function computeDirectionalPanelStep(
  panel: OsDockPanelRegistration,
  effectiveZone: OsDockZoneId,
  pocketCount: number,
  dir: OsDockCompassDir
): OsDockPanelRegistration {
  const safeCount = Math.max(1, pocketCount);
  const wallDir: OsDockCompassDir =
    effectiveZone === 'center-bottom'
      ? 'south'
      : effectiveZone === 'center-top'
      ? 'north'
      : effectiveZone === 'center-left'
      ? 'west'
      : 'east';
  const roomDir: OsDockCompassDir =
    effectiveZone === 'center-bottom'
      ? 'north'
      : effectiveZone === 'center-top'
      ? 'south'
      : effectiveZone === 'center-left'
      ? 'east'
      : 'west';

  const curDepth = resolvePanelDepthStep(panel);
  const { startIdx, span } = computePanelPocketSpan(
    panel.posRatio,
    safeCount,
    panel.expandedSize,
    panel.pocketSpan
  );

  if (dir === wallDir) {
    if (panel.collapsed || curDepth <= 1) {
      return {
        ...panel,
        collapsed: true,
        depthStep: 1,
        pocketSpan: span,
        expandedSize: depthAndSpanToExpandedSize(1, span, safeCount),
      };
    }
    const nextDepth = (curDepth - 1) as OsDockDepthStep;
    return {
      ...panel,
      collapsed: false,
      depthStep: nextDepth,
      pocketSpan: span,
      expandedSize: depthAndSpanToExpandedSize(nextDepth, span, safeCount),
    };
  }

  if (dir === roomDir) {
    if (panel.collapsed) {
      return {
        ...panel,
        collapsed: false,
        depthStep: 1,
        pocketSpan: span,
        expandedSize: depthAndSpanToExpandedSize(1, span, safeCount),
      };
    }
    const nextDepth = Math.min(3, curDepth + 1) as OsDockDepthStep;
    return {
      ...panel,
      collapsed: false,
      depthStep: nextDepth,
      pocketSpan: span,
      expandedSize: depthAndSpanToExpandedSize(nextDepth, span, safeCount),
    };
  }

  const horizontal = isHorizontalDockZone(effectiveZone);
  const delta: -1 | 1 = horizontal
    ? dir === 'west'
      ? -1
      : 1
    : dir === 'north'
    ? -1
    : 1;

  const endIdx = Math.min(safeCount - 1, startIdx + span - 1);

  if (panel.collapsed) {
    const nextIdx = Math.min(safeCount - 1, Math.max(0, startIdx + delta));
    return {
      ...panel,
      collapsed: false,
      depthStep: curDepth,
      pocketSpan: 1,
      posRatio: pocketIndexToRatio(nextIdx, safeCount),
      expandedSize: depthAndSpanToExpandedSize(curDepth, 1, safeCount),
    };
  }

  if (delta === -1) {
    if (startIdx > 0) {
      const nextStart = startIdx - 1;
      const nextSpan = endIdx - nextStart + 1;
      return {
        ...panel,
        collapsed: false,
        depthStep: curDepth,
        pocketSpan: nextSpan,
        posRatio: pocketIndexToRatio(nextStart, safeCount),
        expandedSize: depthAndSpanToExpandedSize(curDepth, nextSpan, safeCount),
      };
    }
    if (endIdx > 0) {
      const nextEnd = endIdx - 1;
      const nextSpan = nextEnd + 1;
      return {
        ...panel,
        collapsed: false,
        depthStep: curDepth,
        pocketSpan: nextSpan,
        posRatio: pocketIndexToRatio(0, safeCount),
        expandedSize: depthAndSpanToExpandedSize(curDepth, nextSpan, safeCount),
      };
    }
    return {
      ...panel,
      collapsed: true,
      pocketSpan: 1,
      posRatio: pocketIndexToRatio(0, safeCount),
      expandedSize: depthAndSpanToExpandedSize(curDepth, 1, safeCount),
    };
  }

  if (endIdx < safeCount - 1) {
    const nextEnd = endIdx + 1;
    const nextSpan = nextEnd - startIdx + 1;
    return {
      ...panel,
      collapsed: false,
      depthStep: curDepth,
      pocketSpan: nextSpan,
      posRatio: pocketIndexToRatio(startIdx, safeCount),
      expandedSize: depthAndSpanToExpandedSize(curDepth, nextSpan, safeCount),
    };
  }
  if (startIdx < endIdx) {
    const nextStart = startIdx + 1;
    const nextSpan = endIdx - nextStart + 1;
    return {
      ...panel,
      collapsed: false,
      depthStep: curDepth,
      pocketSpan: nextSpan,
      posRatio: pocketIndexToRatio(nextStart, safeCount),
      expandedSize: depthAndSpanToExpandedSize(curDepth, nextSpan, safeCount),
    };
  }
  return {
    ...panel,
    collapsed: true,
    pocketSpan: 1,
    posRatio: pocketIndexToRatio(safeCount - 1, safeCount),
    expandedSize: depthAndSpanToExpandedSize(curDepth, 1, safeCount),
  };
}

export function packZonePanelsWithNeighborShrink(
  panelsMap: Record<string, OsDockPanelRegistration>,
  zone: OsDockZoneId,
  pocketCount: number,
  resolveZone: (z: OsDockZoneId) => OsDockZoneId,
  prioritizedId?: string
): { nextMap: Record<string, OsDockPanelRegistration>; mutated: boolean } {
  const safeCount = Math.max(1, pocketCount);
  const openInZone = Object.values(panelsMap)
    .filter((p) => !p.collapsed && resolveZone(p.zone) === zone)
    .sort((a, b) => {
      if (prioritizedId && a.id === prioritizedId) return -1;
      if (prioritizedId && b.id === prioritizedId) return 1;
      return b.lastOpenedAt - a.lastOpenedAt;
    });

  const nextMap: Record<string, OsDockPanelRegistration> = { ...panelsMap };
  const occupied = new Array<boolean>(safeCount).fill(false);
  let mutated = false;

  for (const p of openInZone) {
    const { startIdx, span } = computePanelPocketSpan(
      p.posRatio,
      safeCount,
      p.expandedSize,
      p.pocketSpan
    );
    const pStart = startIdx;
    const pEnd = Math.min(safeCount - 1, startIdx + span - 1);

    let hasOverlap = false;
    for (let i = pStart; i <= pEnd; i++) {
      if (occupied[i]) {
        hasOverlap = true;
        break;
      }
    }

    if (!hasOverlap) {
      for (let i = pStart; i <= pEnd; i++) occupied[i] = true;
      continue;
    }

    // 1. Längstes freies zusammenhängendes Teil-Intervall innerhalb [pStart..pEnd] suchen
    let bestStart = -1;
    let bestLen = 0;
    let curStart = -1;
    let curLen = 0;
    for (let i = pStart; i <= pEnd; i++) {
      if (!occupied[i]) {
        if (curLen === 0) curStart = i;
        curLen++;
        if (curLen > bestLen) {
          bestLen = curLen;
          bestStart = curStart;
        }
      } else {
        curLen = 0;
      }
    }

    if (bestLen > 0 && bestStart >= 0) {
      for (let i = bestStart; i < bestStart + bestLen; i++) occupied[i] = true;
      const depth = resolvePanelDepthStep(p);
      nextMap[p.id] = {
        ...p,
        pocketSpan: bestLen,
        posRatio: pocketIndexToRatio(bestStart, safeCount),
        expandedSize: depthAndSpanToExpandedSize(depth, bestLen, safeCount),
      };
      mutated = true;
      continue;
    }

    // 2. Nächstgelegene freie Einzeltasche in 0..safeCount-1 suchen
    const center = (pStart + pEnd) / 2;
    let nearestPocket = -1;
    let nearestDist = Infinity;
    for (let i = 0; i < safeCount; i++) {
      if (!occupied[i]) {
        const dist = Math.abs(i - center);
        if (dist < nearestDist) {
          nearestDist = dist;
          nearestPocket = i;
        }
      }
    }

    if (nearestPocket >= 0) {
      occupied[nearestPocket] = true;
      const depth = resolvePanelDepthStep(p);
      nextMap[p.id] = {
        ...p,
        pocketSpan: 1,
        posRatio: pocketIndexToRatio(nearestPocket, safeCount),
        expandedSize: depthAndSpanToExpandedSize(depth, 1, safeCount),
      };
      mutated = true;
      continue;
    }

    // 3. Keine Tasche mehr frei -> einklappen
    nextMap[p.id] = { ...p, collapsed: true };
    mutated = true;
  }

  return { nextMap, mutated };
}

export interface OsDockCapsuleDropTarget {
  zone: OsDockZoneId;
  ratio: number;
}

export interface OsDockCapsuleDropMap {
  north?: OsDockCapsuleDropTarget;
  south?: OsDockCapsuleDropTarget;
  west?: OsDockCapsuleDropTarget;
  east?: OsDockCapsuleDropTarget;
}

/**
 * Dynamische Kapsel-Ausbreitung nach der Flächen-/Pad-Formel:
 * Ausbreitung je Dimension = (Flächengröße / Anzahl Pads) * belegte Stufen - Gap.
 * Keine starren Pixel-Obergrenzen: wächst & schrumpft nahtlos mit der Fenstergröße.
 */
export function computeDockBoxStyle(
  zone: OsDockZoneId,
  depthStep: OsDockDepthStep,
  zoneDims: Record<OsDockZoneId, OsDockZoneDimensions>,
  gapPx = 12
): { width?: string; height?: string } {
  const stageW = Math.max(
    zoneDims['center-bottom']?.widthPx || 0,
    zoneDims['center-top']?.widthPx || 0,
    typeof window !== 'undefined' ? Math.round(window.innerWidth * 0.72) : 960
  );
  const stageH = Math.max(
    zoneDims['center-left']?.heightPx || 0,
    zoneDims['center-right']?.heightPx || 0,
    typeof window !== 'undefined' ? Math.round(window.innerHeight * 0.78) : 640
  );

  if (isHorizontalDockZone(zone)) {
    const vertPads = Math.max(2, computePocketCount('center-left', { widthPx: stageW, heightPx: stageH }));
    const clampedDepth = Math.min(depthStep, vertPads);
    const cellH = stageH / vertPads;
    const targetH = Math.max(200, Math.min(stageH - gapPx, Math.round(cellH * clampedDepth - gapPx)));
    return { width: '100%', height: `${targetH}px` };
  }

  const horizPads = Math.max(2, computePocketCount('center-bottom', { widthPx: stageW, heightPx: stageH }));
  const clampedDepth = Math.min(depthStep, horizPads);
  const cellW = stageW / horizPads;
  const targetW = Math.max(280, Math.min(stageW - gapPx, Math.round(cellW * clampedDepth - gapPx)));
  return { width: `${targetW}px`, height: '100%' };
}

/**
 * Berechnet die 4 magnetischen Andock-Pads direkt an einer offenen Kapsel
 * (links/rechts/oben/unten an dieser Kapsel andocken).
 */
export function computeCapsuleNeighborDropMap(
  zone: OsDockZoneId,
  startIdx: number,
  span: number,
  pocketCount: number
): OsDockCapsuleDropMap {
  const safeCount = Math.max(1, pocketCount);
  const endIdx = Math.min(safeCount - 1, startIdx + span - 1);
  const prevIdx = Math.max(0, startIdx - 1);
  const nextIdx = Math.min(safeCount - 1, endIdx + 1);
  const selfRatio = pocketIndexToRatio(Math.round((startIdx + endIdx) / 2), safeCount);

  if (isHorizontalDockZone(zone)) {
    const opposite: OsDockZoneId = zone === 'center-bottom' ? 'center-top' : 'center-bottom';
    return {
      west: { zone, ratio: pocketIndexToRatio(prevIdx, safeCount) },
      east: { zone, ratio: pocketIndexToRatio(nextIdx, safeCount) },
      north: { zone: zone === 'center-bottom' ? opposite : zone, ratio: selfRatio },
      south: { zone: zone === 'center-top' ? opposite : zone, ratio: selfRatio },
    };
  }

  const opposite: OsDockZoneId = zone === 'center-left' ? 'center-right' : 'center-left';
  return {
    north: { zone, ratio: pocketIndexToRatio(prevIdx, safeCount) },
    south: { zone, ratio: pocketIndexToRatio(nextIdx, safeCount) },
    west: { zone: zone === 'center-right' ? opposite : zone, ratio: selfRatio },
    east: { zone: zone === 'center-left' ? opposite : zone, ratio: selfRatio },
  };
}
