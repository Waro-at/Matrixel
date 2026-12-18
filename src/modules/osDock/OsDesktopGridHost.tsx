import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext';
import {
  defaultOsDesktopGridEngine,
  type OsDesktopGridRect,
} from './OsDesktopGridEngine';
import { useOsDock } from './OsDockContext';
import { OsDockSnapFrame } from './OsDockSnapFrame';
import { OsDockStripItem } from './OsDockStripItem';
import type {
  OsDockCompassDir,
  OsDockPanelRegistration,
  OsDockPanelRenderer,
  OsDockZoneId,
} from './osDockTypes';

export interface OsDesktopGridHostProps {
  renderers: Record<string, OsDockPanelRenderer>;
}

interface ActiveGridInteraction {
  kind: 'move' | 'resize';
  panelId: string;
  previewRect: OsDesktopGridRect;
  collapseWall?: OsDockZoneId | null;
}

const INTERACTIVE_SELECTOR =
  'button, a, input, textarea, select, option, label, pre, code, [contenteditable="true"], [data-mx-osdock-nodrag="true"], [role="button"]';

export const OsDesktopGridHost: React.FC<OsDesktopGridHostProps> = ({ renderers }) => {
  const { t } = useTranslation();
  const {
    panels,
    stageGrid,
    isPhoneSimpleMode,
    setDraggingPanelId,
    reportStageDimensions,
    placePanelGridRect,
    stepPanelGridEdge,
    collapsePanelToZone,
    togglePanelMaximize,
    toggleCollapse,
    toggleExpandedSize,
    closePanel,
    dockToZone,
    updatePanelMeta,
  } = useOsDock();

  const stageRef = useRef<HTMLDivElement | null>(null);
  const [interaction, setInteraction] = useState<ActiveGridInteraction | null>(null);
  const [hoveredStripId, setHoveredStripId] = useState<string | null>(null);

  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        reportStageDimensions(rect.width, rect.height);
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [reportStageDimensions]);

  const pointToCell = (clientX: number, clientY: number): { col: number; row: number } => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return { col: 0, row: 0 };
    const relX = Math.max(0, Math.min(0.9999, (clientX - rect.left) / rect.width));
    const relY = Math.max(0, Math.min(0.9999, (clientY - rect.top) / rect.height));
    return {
      col: Math.floor(relX * stageGrid.cols),
      row: Math.floor(relY * stageGrid.rows),
    };
  };

  const detectEdgeCollapseWall = (
    clientX: number,
    clientY: number
  ): OsDockZoneId | null => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return null;
    const edgePx = 52;
    const dLeft = clientX - rect.left;
    const dRight = rect.right - clientX;
    const dTop = clientY - rect.top;
    const dBottom = rect.bottom - clientY;

    const candidates: Array<{ zone: OsDockZoneId; dist: number }> = [];
    if (dLeft <= edgePx) candidates.push({ zone: 'center-left', dist: dLeft });
    if (dRight <= edgePx) candidates.push({ zone: 'center-right', dist: dRight });
    if (dTop <= edgePx) candidates.push({ zone: 'center-top', dist: dTop });
    if (dBottom <= edgePx) candidates.push({ zone: 'center-bottom', dist: dBottom });
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => a.dist - b.dist);
    return candidates[0].zone;
  };

  /**
   * Nach innen ziehen = immer zusammenfalten (egal wo die Kapsel im Raster steht):
   * Wird eine Kante über ihre letzte verbleibende Kachel hinaus nach innen gedrückt,
   * klappt die Kapsel als Leuchtstreifen an die Wand in Zugrichtung zusammen.
   */
  const detectInwardCollapseWall = (
    startRect: OsDesktopGridRect,
    dir: OsDockCompassDir,
    clientX: number,
    clientY: number
  ): OsDockZoneId | null => {
    const stageRect = stageRef.current?.getBoundingClientRect();
    if (!stageRect || stageRect.width <= 0 || stageRect.height <= 0) return null;
    const cellW = stageRect.width / Math.max(1, stageGrid.cols);
    const cellH = stageRect.height / Math.max(1, stageGrid.rows);

    const panelLeft = stageRect.left + startRect.col * cellW;
    const panelRight = stageRect.left + (startRect.col + startRect.colSpan) * cellW;
    const panelTop = stageRect.top + startRect.row * cellH;
    const panelBottom = stageRect.top + (startRect.row + startRect.rowSpan) * cellH;

    // Rechte Kante weit nach links (innen) gezogen -> nach links falten
    if (dir === 'east' && clientX <= panelLeft + cellW * 0.35) return 'center-left';
    // Linke Kante weit nach rechts (innen) gezogen -> nach rechts falten
    if (dir === 'west' && clientX >= panelRight - cellW * 0.35) return 'center-right';
    // Untere Kante weit nach oben (innen) gezogen -> nach oben falten
    if (dir === 'south' && clientY <= panelTop + cellH * 0.35) return 'center-top';
    // Obere Kante weit nach unten (innen) gezogen -> nach unten falten
    if (dir === 'north' && clientY >= panelBottom - cellH * 0.35) return 'center-bottom';
    return null;
  };

  const resolvePanelRect = (panel: OsDockPanelRegistration): OsDesktopGridRect =>
    defaultOsDesktopGridEngine.clampRect(
      panel.gridRect || defaultOsDesktopGridEngine.defaultRectForZone(panel.zone, stageGrid),
      stageGrid
    );

  const startMoveDrag = (
    e: React.PointerEvent<HTMLElement>,
    panel: OsDockPanelRegistration,
    fromBody: boolean
  ) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (fromBody && target && target.closest(INTERACTIVE_SELECTOR)) return;
    if (!fromBody && target && target.closest('[data-mx-osdock-nodrag="true"]')) return;

    const startX = e.clientX;
    const startY = e.clientY;
    const startRect = resolvePanelRect(panel);
    const startCell = pointToCell(startX, startY);
    const colOffset = Math.max(0, Math.min(startRect.colSpan - 1, startCell.col - startRect.col));
    const rowOffset = Math.max(0, Math.min(startRect.rowSpan - 1, startCell.row - startRect.row));
    let isDragging = false;
    let latestRect = startRect;
    let latestWall: OsDockZoneId | null = null;

    const onMove = (ev: PointerEvent) => {
      if (!isDragging && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 10) {
        isDragging = true;
        setDraggingPanelId(panel.id);
      }
      if (!isDragging) return;
      latestWall = detectEdgeCollapseWall(ev.clientX, ev.clientY);
      const cell = pointToCell(ev.clientX, ev.clientY);
      latestRect = defaultOsDesktopGridEngine.clampRect(
        {
          col: cell.col - colOffset,
          row: cell.row - rowOffset,
          colSpan: startRect.colSpan,
          rowSpan: startRect.rowSpan,
        },
        stageGrid
      );
      setInteraction({ kind: 'move', panelId: panel.id, previewRect: latestRect, collapseWall: latestWall });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      setDraggingPanelId(null);
      setInteraction(null);
      if (isDragging) {
        if (latestWall) {
          collapsePanelToZone(panel.id, latestWall);
        } else {
          placePanelGridRect(panel.id, latestRect);
        }
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const startEdgeResize = (
    panel: OsDockPanelRegistration,
    dir: OsDockCompassDir,
    e: React.PointerEvent<HTMLElement>
  ) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const startRect = resolvePanelRect(panel);
    let isDragging = false;
    let latestRect = startRect;
    let latestWall: OsDockZoneId | null = null;

    const onMove = (ev: PointerEvent) => {
      if (!isDragging && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 10) {
        isDragging = true;
        setDraggingPanelId(panel.id);
      }
      if (!isDragging) return;
      latestWall = detectInwardCollapseWall(startRect, dir, ev.clientX, ev.clientY) || detectEdgeCollapseWall(ev.clientX, ev.clientY);
      const cell = pointToCell(ev.clientX, ev.clientY);
      latestRect = defaultOsDesktopGridEngine.resizeEdgeToCell(
        startRect,
        dir,
        cell.col,
        cell.row,
        stageGrid
      );
      setInteraction({ kind: 'resize', panelId: panel.id, previewRect: latestRect, collapseWall: latestWall });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      setDraggingPanelId(null);
      setInteraction(null);
      if (isDragging) {
        if (latestWall) {
          collapsePanelToZone(panel.id, latestWall);
        } else {
          placePanelGridRect(panel.id, latestRect);
        }
      } else {
        // Kurzer Linksklick auf Kanten-Pille -> +1 Kachel (oder an der Wand: zusammenfalten)
        stepPanelGridEdge(panel.id, dir, 'grow');
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const allPanels = Object.values(panels).filter((p) => Boolean(renderers[p.id]));
  const openPanels = allPanels.filter((p) => !p.collapsed);
  const collapsedPanels = allPanels.filter((p) => p.collapsed);

  // Handy (< 768px): Schlichte Einzel-Ansicht ohne Raster-Komplexität
  if (isPhoneSimpleMode) {
    const mobileOpen = [...openPanels].sort((a, b) => b.lastOpenedAt - a.lastOpenedAt)[0];
    if (!mobileOpen) return null;
    const renderFn = renderers[mobileOpen.id];
    return (
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[15] p-1">
        <div
          data-mx-modal="window"
          className="mx-window pointer-events-auto w-full h-[46vh] flex flex-col overflow-hidden text-[var(--mx-card-fg)]"
        >
          <div className="flex items-center justify-between gap-2 px-3 py-1.5 shrink-0 border-b border-[var(--mx-divider,var(--mx-card-border))]">
            <span className="text-xs font-semibold truncate">{mobileOpen.title}</span>
            <button
              type="button"
              data-mx-ghost="true"
              onClick={() => closePanel(mobileOpen.id)}
              title={t('osDock.closeFrame')}
              className="mx-btn p-1 hover:text-rose-500 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            {renderFn({
              panel: mobileOpen,
              effectiveZone: 'center-bottom',
              onCollapseToStrip: () => closePanel(mobileOpen.id),
              onToggleExpandedSize: () => toggleExpandedSize(mobileOpen.id),
              onCloseCompletely: () => closePanel(mobileOpen.id),
              onDockToZone: (z, r) => dockToZone(mobileOpen.id, z, r),
              onUpdateMeta: (patch) => updatePanelMeta(mobileOpen.id, patch),
            })}
          </div>
        </div>
      </div>
    );
  }

  const collapsedByZone: Record<OsDockZoneId, OsDockPanelRegistration[]> = {
    'center-top': [],
    'center-bottom': [],
    'center-left': [],
    'center-right': [],
  };
  for (const p of collapsedPanels) {
    collapsedByZone[p.zone]?.push(p);
  }

  return (
    <div ref={stageRef} className="pointer-events-none absolute inset-0 z-[15] p-2">
      {/* Gestrichelte Design-Rasterlinien & Ziel-Vorschau – NUR sichtbar beim Ziehen/Vergrößern */}
      {interaction && (
        <div
          style={{
            gridTemplateColumns: `repeat(${stageGrid.cols}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${stageGrid.rows}, minmax(0, 1fr))`,
          }}
          className="pointer-events-none absolute inset-2 z-20 grid gap-2"
        >
          {Array.from({ length: stageGrid.cols * stageGrid.rows }, (_, idx) => (
            <div
              key={idx}
              data-mx-tint="grid-ghost"
              style={{
                background: 'transparent',
                borderRadius: 16,
                border: '1px dashed color-mix(in srgb, var(--lumina-accent) 45%, transparent)',
              }}
            />
          ))}

          {/* Ziel-Vorschau-Kachel (oder ausgeblendet, wenn gerade zusammengefaltet wird) */}
          {!interaction.collapseWall && (
            <div
              data-mx-tint="grid-ghost"
              style={{
                gridColumn: `${interaction.previewRect.col + 1} / span ${interaction.previewRect.colSpan}`,
                gridRow: `${interaction.previewRect.row + 1} / span ${interaction.previewRect.rowSpan}`,
                borderRadius: 16,
                background: 'color-mix(in srgb, var(--lumina-accent) 14%, transparent)',
                border: '2px dashed color-mix(in srgb, var(--lumina-accent) 85%, transparent)',
                boxShadow: '0 0 18px color-mix(in srgb, var(--lumina-accent) 35%, transparent)',
              }}
              className="transition-all duration-100"
            />
          )}
        </div>
      )}

      {/* Leuchtstreifen-Vorschau an der Wand, wenn die Kapsel gegen den Rand gedrückt wird */}
      {interaction?.collapseWall && (
        <div
          className={`pointer-events-none absolute z-50 rounded-full bg-[var(--lumina-accent)] shadow-[0_0_22px_var(--lumina-accent)] transition-all duration-100 ${
            interaction.collapseWall === 'center-left'
              ? 'left-1 top-1/2 -translate-y-1/2 w-2.5 h-36'
              : interaction.collapseWall === 'center-right'
              ? 'right-1 top-1/2 -translate-y-1/2 w-2.5 h-36'
              : interaction.collapseWall === 'center-top'
              ? 'top-1 left-1/2 -translate-x-1/2 h-2.5 w-44'
              : 'bottom-1 left-1/2 -translate-x-1/2 h-2.5 w-44'
          }`}
        />
      )}

      {/* Echte 2D-Kachel-Bühne für alle offenen Kapseln (100 % überlappungsfrei) */}
      <div
        style={{
          gridTemplateColumns: `repeat(${stageGrid.cols}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${stageGrid.rows}, minmax(0, 1fr))`,
        }}
        className="pointer-events-none relative z-30 grid w-full h-full gap-2"
      >
        {openPanels.map((panel) => {
          const renderFn = renderers[panel.id];
          if (!renderFn) return null;
          const rect = resolvePanelRect(panel);
          const isBeingMoved = interaction?.panelId === panel.id;

          return (
            <div
              key={panel.id}
              style={{
                gridColumn: `${rect.col + 1} / span ${rect.colSpan}`,
                gridRow: `${rect.row + 1} / span ${rect.rowSpan}`,
              }}
              className={`pointer-events-none min-w-0 min-h-0 flex ${isBeingMoved ? 'opacity-65 scale-[0.99]' : ''} transition-opacity`}
            >
              <OsDockSnapFrame
                panel={panel}
                boxSizeClass="w-full h-full"
                onHeaderPointerDown={(e) => startMoveDrag(e, panel, false)}
                onBodyPointerDown={(e) => startMoveDrag(e, panel, true)}
                onEdgePointerDown={(dir, e) => startEdgeResize(panel, dir, e)}
                onEdgeContextMenu={(dir) => stepPanelGridEdge(panel.id, dir, 'shrink')}
                onStepDirection={(dir) => stepPanelGridEdge(panel.id, dir, 'grow')}
                isMaximized={rect.col === 0 && rect.row === 0 && rect.colSpan >= stageGrid.cols && rect.rowSpan >= stageGrid.rows}
              onToggleMaximize={() => togglePanelMaximize(panel.id)}
              onCollapseToStrip={() => toggleCollapse(panel.id, true)}
                onClose={() => closePanel(panel.id)}
              >
                {renderFn({
                  panel,
                  effectiveZone: panel.zone,
                  onCollapseToStrip: () => toggleCollapse(panel.id, true),
                  onToggleExpandedSize: () => toggleExpandedSize(panel.id),
                  onCloseCompletely: () => closePanel(panel.id),
                  onDockToZone: (z, r) => dockToZone(panel.id, z, r),
                  onUpdateMeta: (patch) => updatePanelMeta(panel.id, patch),
                  onStepDirection: (dir) => stepPanelGridEdge(panel.id, dir, 'grow'),
                })}
              </OsDockSnapFrame>
            </div>
          );
        })}
      </div>

      {/* Eingeklappte Leuchtstreifen an den 4 Außenkanten */}
      {collapsedByZone['center-top'].length > 0 && (
        <div className="pointer-events-none absolute top-0 inset-x-4 z-40 flex items-start justify-center gap-2">
          {collapsedByZone['center-top'].map((p) => (
            <OsDockStripItem
              key={p.id}
              panel={p}
              zone="center-top"
              isHovered={hoveredStripId === p.id}
              hintTitle={t('osDock.expandFromStripHint', { title: p.title })}
              onExpand={() => toggleCollapse(p.id, false)}
              onHoverChange={(hov) => setHoveredStripId((prev) => (hov ? p.id : prev === p.id ? null : prev))}
            />
          ))}
        </div>
      )}
      {collapsedByZone['center-bottom'].length > 0 && (
        <div className="pointer-events-none absolute bottom-0 left-4 right-4 z-40 flex items-end justify-start gap-2">
          {collapsedByZone['center-bottom'].map((p) => (
            <OsDockStripItem
              key={p.id}
              panel={p}
              zone="center-bottom"
              isHovered={hoveredStripId === p.id}
              hintTitle={t('osDock.expandFromStripHint', { title: p.title })}
              onExpand={() => toggleCollapse(p.id, false)}
              onHoverChange={(hov) => setHoveredStripId((prev) => (hov ? p.id : prev === p.id ? null : prev))}
            />
          ))}
        </div>
      )}
      {collapsedByZone['center-left'].length > 0 && (
        <div className="pointer-events-none absolute left-0 inset-y-4 z-40 flex flex-col items-start justify-center gap-2">
          {collapsedByZone['center-left'].map((p) => (
            <OsDockStripItem
              key={p.id}
              panel={p}
              zone="center-left"
              isHovered={hoveredStripId === p.id}
              hintTitle={t('osDock.expandFromStripHint', { title: p.title })}
              onExpand={() => toggleCollapse(p.id, false)}
              onHoverChange={(hov) => setHoveredStripId((prev) => (hov ? p.id : prev === p.id ? null : prev))}
            />
          ))}
        </div>
      )}
      {collapsedByZone['center-right'].length > 0 && (
        <div className="pointer-events-none absolute right-0 inset-y-4 z-40 flex flex-col items-end justify-center gap-2">
          {collapsedByZone['center-right'].map((p) => (
            <OsDockStripItem
              key={p.id}
              panel={p}
              zone="center-right"
              isHovered={hoveredStripId === p.id}
              hintTitle={t('osDock.expandFromStripHint', { title: p.title })}
              onExpand={() => toggleCollapse(p.id, false)}
              onHoverChange={(hov) => setHoveredStripId((prev) => (hov ? p.id : prev === p.id ? null : prev))}
            />
          ))}
        </div>
      )}
    </div>
  );
};
