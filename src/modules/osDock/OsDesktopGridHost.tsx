import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext';
import {
  defaultOsDesktopGridEngine,
  type OsDesktopGridRect,
} from './OsDesktopGridEngine';
import { defaultOsDockAppRegistry } from './OsDockAppRegistry';
import { useOsDock } from './OsDockContext';
import { OsDockSnapFrame } from './OsDockSnapFrame';
import { OsDockStripItem } from './OsDockStripItem';
import {
  defaultOsFensterZonenPhysik,
  type OsFensterDragOutcome,
} from './OsFensterZonenPhysik';
import type {
  OsDockCompassDir,
  OsDockPanelRegistration,
  OsDockPanelRenderer,
  OsDockZoneId,
} from './osDockTypes';

export interface OsDesktopGridHostProps {
  renderers: Record<string, OsDockPanelRenderer>;
}

const INTERACTIVE_SELECTOR =
  'button, a, input, textarea, select, option, label, pre, code, [contenteditable="true"], [data-mx-osdock-nodrag="true"], [role="button"]';

export const OsDesktopGridHost: React.FC<OsDesktopGridHostProps> = ({ renderers }) => {
  const { t } = useTranslation();
  const {
    panels,
    stageGrid,
    stageElRef,
    isPhoneSimpleMode,
    activeDragFeedback,
    setActiveDragFeedback,
    setDraggingPanelId,
    reportStageDimensions,
    placePanelGridRect,
    setPanelRealm,
    stepPanelGridEdge,
    collapsePanelToZone,
    togglePanelMaximize,
    toggleCollapse,
    toggleExpandedSize,
    closePanel,
    dockToZone,
    updatePanelMeta,
  } = useOsDock();

  const [hoveredStripId, setHoveredStripId] = useState<string | null>(null);

  useEffect(() => {
    const el = stageElRef.current;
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
  }, [reportStageDimensions, stageElRef]);

  const resolvePanelRect = (panel: OsDockPanelRegistration): OsDesktopGridRect =>
    defaultOsDesktopGridEngine.clampRect(
      panel.gridRect || defaultOsDesktopGridEngine.defaultRectForZone(panel.zone, stageGrid),
      stageGrid
    );

  const applyOutcome = (panel: OsDockPanelRegistration, outcome: OsFensterDragOutcome) => {
    if (outcome.kind === 'chat-drop') {
      defaultOsDockAppRegistry.sendeFensterAnChat(panel.id, panel.title, panel.icon);
    } else if (outcome.kind === 'realm-switch') {
      setPanelRealm(panel.id, outcome.targetRealm, outcome.fallbackRect);
    } else if (outcome.kind === 'collapse') {
      collapsePanelToZone(panel.id, outcome.wall);
    } else if (outcome.kind === 'grid-place') {
      placePanelGridRect(panel.id, outcome.rect);
    }
  };

  /**
   * Verschieben über Titel-Leuchtkapsel ODER Anklicken & Fassen mitten im Fenster!
   */
  const startMoveDrag = (
    e: React.PointerEvent<HTMLElement>,
    panel: OsDockPanelRegistration,
    fromBody: boolean
  ) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (fromBody && target && target.closest(INTERACTIVE_SELECTOR)) return;
    if (!fromBody && target && target.closest('[data-mx-osdock-nodrag="true"]')) return;

    const stageRectInit = stageElRef.current?.getBoundingClientRect();
    if (!stageRectInit) return;

    const startX = e.clientX;
    const startY = e.clientY;
    const startRect = resolvePanelRect(panel);
    const startCell = defaultOsFensterZonenPhysik.punktZuRasterZelle(
      startX,
      startY,
      stageRectInit,
      stageGrid
    );
    const colOffset = Math.max(0, Math.min(startRect.colSpan - 1, startCell.col - startRect.col));
    const rowOffset = Math.max(0, Math.min(startRect.rowSpan - 1, startCell.row - startRect.row));
    let isDragging = false;
    let latestOutcome: OsFensterDragOutcome = {
      kind: 'grid-place',
      rect: startRect,
      label: '',
    };

    const onMove = (ev: PointerEvent) => {
      if (!isDragging && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 10) {
        isDragging = true;
        setDraggingPanelId(panel.id);
      }
      if (!isDragging) return;
      const stageRect = stageElRef.current?.getBoundingClientRect() ?? stageRectInit;
      latestOutcome = defaultOsFensterZonenPhysik.bewerteFensterVerschieben({
        clientX: ev.clientX,
        clientY: ev.clientY,
        stageRect,
        dims: stageGrid,
        startRect,
        colOffset,
        rowOffset,
      });
      setActiveDragFeedback({
        panelId: panel.id,
        panelTitle: panel.title,
        panelIcon: panel.icon,
        outcome: latestOutcome,
      });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      setDraggingPanelId(null);
      setActiveDragFeedback(null);
      if (isDragging) {
        applyOutcome(panel, latestOutcome);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  /**
   * 3-Stufen-Kanten-Ziehen in alle 4 Richtungen (Verkleinern -> Einfalten -> Anschlag = Bereichswechsel!)
   */
  const startEdgeResize = (
    panel: OsDockPanelRegistration,
    dir: OsDockCompassDir,
    e: React.PointerEvent<HTMLElement>
  ) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const stageRectInit = stageElRef.current?.getBoundingClientRect();
    if (!stageRectInit) return;

    const startX = e.clientX;
    const startY = e.clientY;
    const startRect =
      panel.realm === 'full-stage'
        ? { col: 0, row: 0, colSpan: stageGrid.cols, rowSpan: stageGrid.rows }
        : resolvePanelRect(panel);
    let isDragging = false;
    let latestOutcome: OsFensterDragOutcome = {
      kind: 'grid-place',
      rect: startRect,
      label: '',
    };

    const onMove = (ev: PointerEvent) => {
      if (!isDragging && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 10) {
        isDragging = true;
        setDraggingPanelId(panel.id);
      }
      if (!isDragging) return;
      const stageRect = stageElRef.current?.getBoundingClientRect() ?? stageRectInit;
      latestOutcome = defaultOsFensterZonenPhysik.bewerteKantenZug({
        clientX: ev.clientX,
        clientY: ev.clientY,
        dir,
        startRect,
        stageRect,
        dims: stageGrid,
      });
      setActiveDragFeedback({
        panelId: panel.id,
        panelTitle: panel.title,
        panelIcon: panel.icon,
        outcome: latestOutcome,
      });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      setDraggingPanelId(null);
      setActiveDragFeedback(null);
      if (isDragging) {
        applyOutcome(panel, latestOutcome);
      } else {
        stepPanelGridEdge(panel.id, dir, 'grow');
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const allPanels = Object.values(panels).filter((p) => Boolean(renderers[p.id]));

  // Handy (< 768px): Schlichte Einzel-Ansicht
  if (isPhoneSimpleMode) {
    const mobileOpen = [...allPanels.filter((p) => !p.collapsed)].sort(
      (a, b) => b.lastOpenedAt - a.lastOpenedAt
    )[0];
    if (!mobileOpen) return null;
    const renderFn = renderers[mobileOpen.id];
    return (
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[15] p-1">
        <div
          data-mx-modal="window"
          data-mx-osdock-panel-id={mobileOpen.id}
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

  // Hauptbühne rendert 'grid' + 'full-stage'; 'left-column' & 'right-column' stehen in OsDockSideColumnHost!
  const centerPanels = allPanels.filter((p) => {
    const r = p.realm ?? 'grid';
    return r === 'grid' || r === 'full-stage';
  });
  const openGridPanels = centerPanels.filter((p) => !p.collapsed && (p.realm ?? 'grid') === 'grid');
  const fullStagePanel = [...centerPanels]
    .filter((p) => !p.collapsed && p.realm === 'full-stage')
    .sort((a, b) => b.lastOpenedAt - a.lastOpenedAt)[0];
  const collapsedPanels = centerPanels.filter((p) => p.collapsed);

  const collapsedByZone: Record<OsDockZoneId, OsDockPanelRegistration[]> = {
    'center-top': [],
    'center-bottom': [],
    'center-left': [],
    'center-right': [],
  };
  for (const p of collapsedPanels) {
    collapsedByZone[p.zone]?.push(p);
  }

  const previewGridRect =
    activeDragFeedback?.outcome.kind === 'grid-place' ? activeDragFeedback.outcome.rect : null;

  return (
    <div ref={stageElRef} className="pointer-events-none absolute inset-0 z-[15] p-2">
      {/* Gestrichelte Design-Rasterlinien & Ziel-Vorschau beim Ziehen ins Raster */}
      {activeDragFeedback && (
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
                border: '1px dashed color-mix(in srgb, var(--lumina-accent) 42%, transparent)',
              }}
            />
          ))}
          {previewGridRect && (
            <div
              style={{
                gridColumn: `${previewGridRect.col + 1} / span ${previewGridRect.colSpan}`,
                gridRow: `${previewGridRect.row + 1} / span ${previewGridRect.rowSpan}`,
                borderRadius: 16,
                background: 'color-mix(in srgb, var(--lumina-accent) 15%, transparent)',
                border: '2px dashed color-mix(in srgb, var(--lumina-accent) 88%, transparent)',
                boxShadow: '0 0 18px color-mix(in srgb, var(--lumina-accent) 35%, transparent)',
              }}
              className="transition-all duration-100"
            />
          )}
        </div>
      )}

      {/* Überlappungsfreie 2D-Kachel-Bühne */}
      <div
        style={{
          gridTemplateColumns: `repeat(${stageGrid.cols}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${stageGrid.rows}, minmax(0, 1fr))`,
        }}
        className="pointer-events-none relative z-30 grid w-full h-full gap-2"
      >
        {openGridPanels.map((panel) => {
          const renderFn = renderers[panel.id];
          if (!renderFn) return null;
          const rect = resolvePanelRect(panel);
          const isBeingMoved = activeDragFeedback?.panelId === panel.id;

          return (
            <div
              key={panel.id}
              style={{
                gridColumn: `${rect.col + 1} / span ${rect.colSpan}`,
                gridRow: `${rect.row + 1} / span ${rect.rowSpan}`,
              }}
              className={`pointer-events-none min-w-0 min-h-0 flex ${
                isBeingMoved ? 'opacity-65 scale-[0.99]' : ''
              } transition-opacity`}
            >
              <OsDockSnapFrame
                panel={panel}
                boxSizeClass="w-full h-full"
                onHeaderPointerDown={(e) => startMoveDrag(e, panel, false)}
                onBodyPointerDown={(e) => startMoveDrag(e, panel, true)}
                onEdgePointerDown={(dir, e) => startEdgeResize(panel, dir, e)}
                onEdgeContextMenu={(dir) => stepPanelGridEdge(panel.id, dir, 'shrink')}
                onStepDirection={(dir) => stepPanelGridEdge(panel.id, dir, 'grow')}
                onSelectRealm={(r) => setPanelRealm(panel.id, r)}
                onSpawnInstance={
                  defaultOsDockAppRegistry.kannNeueInstanzSpawnen(panel.id)
                    ? () => {
                        defaultOsDockAppRegistry.spawneNeueInstanz(panel.id);
                      }
                    : undefined
                }
                onSendToChat={() =>
                  defaultOsDockAppRegistry.sendeFensterAnChat(panel.id, panel.title, panel.icon)
                }
                isMaximized={false}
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

      {/* Vollbühne ('full-stage'): 100 % des Hauptteils mit demselben ziehbaren OsDockSnapFrame */}
      {fullStagePanel && renderers[fullStagePanel.id] && (
        <div className="pointer-events-none absolute inset-1.5 z-40 flex">
          <OsDockSnapFrame
            panel={fullStagePanel}
            boxSizeClass="w-full h-full"
            onHeaderPointerDown={(e) => startMoveDrag(e, fullStagePanel, false)}
            onBodyPointerDown={(e) => startMoveDrag(e, fullStagePanel, true)}
            onEdgePointerDown={(dir, e) => startEdgeResize(fullStagePanel, dir, e)}
            onEdgeContextMenu={() => togglePanelMaximize(fullStagePanel.id)}
            onStepDirection={() => togglePanelMaximize(fullStagePanel.id)}
            onSelectRealm={(r) => setPanelRealm(fullStagePanel.id, r)}
            onSpawnInstance={
                  defaultOsDockAppRegistry.kannNeueInstanzSpawnen(fullStagePanel.id)
                    ? () => {
                        defaultOsDockAppRegistry.spawneNeueInstanz(fullStagePanel.id);
                      }
                    : undefined
                }
                onSendToChat={() =>
              defaultOsDockAppRegistry.sendeFensterAnChat(
                fullStagePanel.id,
                fullStagePanel.title,
                fullStagePanel.icon
              )
            }
            isMaximized={true}
            onToggleMaximize={() => togglePanelMaximize(fullStagePanel.id)}
            onCollapseToStrip={() => toggleCollapse(fullStagePanel.id, true)}
            onClose={() => closePanel(fullStagePanel.id)}
          >
            {renderers[fullStagePanel.id]({
              panel: fullStagePanel,
              effectiveZone: 'center-top',
              onCollapseToStrip: () => toggleCollapse(fullStagePanel.id, true),
              onToggleExpandedSize: () => toggleExpandedSize(fullStagePanel.id),
              onCloseCompletely: () => closePanel(fullStagePanel.id),
              onDockToZone: (z, r) => dockToZone(fullStagePanel.id, z, r),
              onUpdateMeta: (patch) => updatePanelMeta(fullStagePanel.id, patch),
            })}
          </OsDockSnapFrame>
        </div>
      )}

      {/* Eingeklappte Leuchtstreifen an den 4 Außenkanten */}
      {collapsedByZone['center-top'].length > 0 && (
        <div className="pointer-events-none absolute top-0 inset-x-4 z-50 flex items-start justify-center gap-2">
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
        <div className="pointer-events-none absolute bottom-0 left-4 right-4 z-50 flex items-end justify-start gap-2">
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
        <div className="pointer-events-none absolute left-0 inset-y-4 z-50 flex flex-col items-start justify-center gap-2">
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
        <div className="pointer-events-none absolute right-0 inset-y-4 z-50 flex flex-col items-end justify-center gap-2">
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
