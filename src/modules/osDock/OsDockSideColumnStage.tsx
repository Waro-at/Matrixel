import React, { useState } from 'react';
import { useTranslation } from '../../i18n/LanguageContext';
import { defaultOsDesktopGridEngine } from './OsDesktopGridEngine';
import { defaultOsDockAppRegistry } from './OsDockAppRegistry';
import { useOsDock } from './OsDockContext';
import { OsDockSnapFrame } from './OsDockSnapFrame';
import { OsDockStripItem } from './OsDockStripItem';
import { defaultOsFensterZonenPhysik } from './OsFensterZonenPhysik';
import type {
  OsDockCompassDir,
  OsDockPanelRegistration,
  OsDockPanelRenderer,
  OsDockRealmId,
} from './osDockTypes';

const INTERACTIVE_SELECTOR =
  'button, a, input, textarea, select, option, label, pre, code, [contenteditable="true"], [data-mx-osdock-nodrag="true"], [role="button"]';

export interface OsDockSideColumnHostProps {
  side: 'left' | 'right';
  renderers: Record<string, OsDockPanelRenderer>;
}

export const OsDockSideColumnHost: React.FC<OsDockSideColumnHostProps> = ({ side, renderers }) => {
  const { t } = useTranslation();
  const {
    panels,
    stageGrid,
    stageElRef,
    isPhoneSimpleMode,
    columnWidths,
    setColumnWidth,
    setDraggingPanelId,
    setActiveDragFeedback,
    placePanelGridRect,
    setPanelRealm,
    collapsePanelToZone,
    togglePanelMaximize,
    toggleCollapse,
    toggleExpandedSize,
    closePanel,
    dockToZone,
    updatePanelMeta,
  } = useOsDock();

  const [hoveredStripId, setHoveredStripId] = useState<string | null>(null);
  if (isPhoneSimpleMode) return null;

  const targetRealm: OsDockRealmId = side === 'left' ? 'left-column' : 'right-column';
  const wallZone = side === 'left' ? 'center-left' : 'center-right';
  const widthPx = side === 'left' ? columnWidths.leftPx : columnWidths.rightPx;

  const realmPanels = Object.values(panels).filter(
    (p) => Boolean(renderers[p.id]) && p.realm === targetRealm
  );
  const openPanels = realmPanels.filter((p) => !p.collapsed);
  const collapsedPanels = realmPanels.filter((p) => p.collapsed);

  if (openPanels.length === 0 && collapsedPanels.length === 0) {
    return null;
  }

  const startMoveOutDrag = (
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
    const baseRect = defaultOsDesktopGridEngine.clampRect(
      panel.gridRect || defaultOsDesktopGridEngine.defaultRectForZone(panel.zone, stageGrid),
      stageGrid
    );
    let isDragging = false;
    let latestOutcome = defaultOsFensterZonenPhysik.bewerteFensterVerschieben({
      clientX: startX,
      clientY: startY,
      stageRect: stageElRef.current?.getBoundingClientRect() ?? new DOMRect(0, 0, 1200, 800),
      dims: stageGrid,
      startRect: baseRect,
      colOffset: 0,
      rowOffset: 0,
    });

    const onMove = (ev: PointerEvent) => {
      if (!isDragging && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 10) {
        isDragging = true;
        setDraggingPanelId(panel.id);
      }
      if (!isDragging) return;
      const stageRect = stageElRef.current?.getBoundingClientRect();
      if (!stageRect) return;
      latestOutcome = defaultOsFensterZonenPhysik.bewerteFensterVerschieben({
        clientX: ev.clientX,
        clientY: ev.clientY,
        stageRect,
        dims: stageGrid,
        startRect: baseRect,
        colOffset: Math.floor(baseRect.colSpan / 2),
        rowOffset: 0,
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
      if (!isDragging) return;

      if (latestOutcome.kind === 'chat-drop') {
        defaultOsDockAppRegistry.sendeFensterAnChat(panel.id, panel.title, panel.icon);
      } else if (latestOutcome.kind === 'realm-switch') {
        setPanelRealm(panel.id, latestOutcome.targetRealm);
      } else if (latestOutcome.kind === 'collapse') {
        // Behält die Spalten-Zugehörigkeit beim Einfalten, damit 1 Klick sie genau hier wieder öffnet!
        toggleCollapse(panel.id, true);
      } else if (latestOutcome.kind === 'grid-place') {
        placePanelGridRect(panel.id, latestOutcome.rect);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('matrixel:open-backdrop-stage', {
              detail: { stage: 'desktop', forceOpen: true },
            })
          );
        }
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const startColumnEdgeDrag = (
    panel: OsDockPanelRegistration,
    dir: OsDockCompassDir,
    e: React.PointerEvent<HTMLElement>
  ) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const isInnerHorizontal =
      (side === 'left' && dir === 'east') || (side === 'right' && dir === 'west');
    const isOuterHorizontal =
      (side === 'left' && dir === 'west') || (side === 'right' && dir === 'east');

    if (isOuterHorizontal) {
      toggleCollapse(panel.id, true);
      return;
    }

    if (!isInnerHorizontal) {
      // Nord/Süd-Kante in der Spalte: Nord -> Vollbühne, Süd -> Chat/Einfalten
      startMoveOutDrag(e, panel, false);
      return;
    }

    const startX = e.clientX;
    const startW = widthPx;
    let isDragging = false;
    let pendingAction: 'resize' | 'collapse' | 'full-stage' | 'opposite' | 'chat' = 'resize';

    const onMove = (ev: PointerEvent) => {
      if (!isDragging && Math.abs(ev.clientX - startX) > 6) {
        isDragging = true;
        setDraggingPanelId(panel.id);
      }
      if (!isDragging) return;

      if (defaultOsFensterZonenPhysik.pruefeChatDropZiel(ev.clientX, ev.clientY)) {
        pendingAction = 'chat';
        setActiveDragFeedback({
          panelId: panel.id,
          panelTitle: panel.title,
          panelIcon: panel.icon,
          outcome: { kind: 'chat-drop', label: '💬 Loslassen: Mit KI im Chat besprechen' },
        });
        return;
      }

      const rawW = side === 'left' ? startW + (ev.clientX - startX) : startW + (startX - ev.clientX);
      const stageRect = stageElRef.current?.getBoundingClientRect();
      const maxStageW = stageRect ? stageRect.width : 900;

      if (rawW <= 150) {
        pendingAction = 'collapse';
        setActiveDragFeedback({
          panelId: panel.id,
          panelTitle: panel.title,
          panelIcon: panel.icon,
          outcome: {
            kind: 'collapse',
            wall: wallZone,
            label: `✨ ${side === 'left' ? 'Links' : 'Rechts'} zum Leuchtstreifen einfalten`,
          },
        });
      } else if (rawW >= Math.max(690, maxStageW * 0.78)) {
        pendingAction = 'opposite';
        const oppRealm: OsDockRealmId = side === 'left' ? 'right-column' : 'left-column';
        setActiveDragFeedback({
          panelId: panel.id,
          panelTitle: panel.title,
          panelIcon: panel.icon,
          outcome: {
            kind: 'realm-switch',
            targetRealm: oppRealm,
            label:
              oppRealm === 'right-column'
                ? '◨ Bereichswechsel: Rechte Spalte'
                : '◧ Bereichswechsel: Linke Spalte',
          },
        });
      } else if (rawW >= 650) {
        pendingAction = 'full-stage';
        setActiveDragFeedback({
          panelId: panel.id,
          panelTitle: panel.title,
          panelIcon: panel.icon,
          outcome: {
            kind: 'realm-switch',
            targetRealm: 'full-stage',
            label: '⬚ Bereichswechsel: Voll im Hauptteil',
          },
        });
      } else {
        pendingAction = 'resize';
        setColumnWidth(side, rawW);
        setActiveDragFeedback(null);
      }
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      setDraggingPanelId(null);
      setActiveDragFeedback(null);
      if (!isDragging) return;
      if (pendingAction === 'chat') {
        defaultOsDockAppRegistry.sendeFensterAnChat(panel.id, panel.title, panel.icon);
      } else if (pendingAction === 'collapse') {
        toggleCollapse(panel.id, true);
      } else if (pendingAction === 'full-stage') {
        setPanelRealm(panel.id, 'full-stage');
      } else if (pendingAction === 'opposite') {
        setPanelRealm(panel.id, side === 'left' ? 'right-column' : 'left-column');
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Nur eingeklappte Spalten-Fenster -> schmaler Außen-Leuchtstreifen neben dem Chat (immer klickbar!)
  if (openPanels.length === 0) {
    return (
      <div
        className={`relative z-40 shrink-0 flex flex-col justify-center gap-2 py-4 ${
          side === 'left' ? 'pl-0.5 pr-1 items-start' : 'pr-0.5 pl-1 items-end'
        }`}
      >
        {collapsedPanels.map((p) => (
          <OsDockStripItem
            key={p.id}
            panel={p}
            zone={wallZone}
            isHovered={hoveredStripId === p.id}
            hintTitle={t('osDock.expandFromStripHint', { title: p.title })}
            onExpand={() => toggleCollapse(p.id, false)}
            onHoverChange={(hov) =>
              setHoveredStripId((prev) => (hov ? p.id : prev === p.id ? null : prev))
            }
          />
        ))}
      </div>
    );
  }

  return (
    <aside
      style={{ width: `${widthPx}px` }}
      className={`relative z-30 shrink-0 h-full flex flex-col gap-1.5 p-1.5 bg-[var(--lumina-bg)]/55 ${
        side === 'left'
          ? 'border-r border-[var(--mx-divider,var(--mx-card-border))]/50'
          : 'border-l border-[var(--mx-divider,var(--mx-card-border))]/50'
      }`}
    >
      <div className="flex-1 min-h-0 flex flex-col gap-2">
        {openPanels.map((panel) => {
          const renderFn = renderers[panel.id];
          if (!renderFn) return null;
          return (
            <div key={panel.id} className="flex-1 min-h-0 min-w-0 flex">
              <OsDockSnapFrame
                panel={panel}
                boxSizeClass="w-full h-full"
                onHeaderPointerDown={(e) => startMoveOutDrag(e, panel, false)}
                onBodyPointerDown={(e) => startMoveOutDrag(e, panel, true)}
                onEdgePointerDown={(dir, e) => startColumnEdgeDrag(panel, dir, e)}
                onEdgeContextMenu={() => toggleCollapse(panel.id, true)}
                onStepDirection={(dir) => {
                  if ((side === 'left' && dir === 'east') || (side === 'right' && dir === 'west')) {
                    setColumnWidth(side, widthPx + 48);
                  }
                }}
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
                  effectiveZone: wallZone,
                  onCollapseToStrip: () => toggleCollapse(panel.id, true),
                  onToggleExpandedSize: () => toggleExpandedSize(panel.id),
                  onCloseCompletely: () => closePanel(panel.id),
                  onDockToZone: (z, r) => dockToZone(panel.id, z, r),
                  onUpdateMeta: (patch) => updatePanelMeta(panel.id, patch),
                })}
              </OsDockSnapFrame>
            </div>
          );
        })}
      </div>

      {collapsedPanels.length > 0 && (
        <div className="shrink-0 flex flex-wrap items-center justify-center gap-1.5 pt-0.5">
          {collapsedPanels.map((p) => (
            <OsDockStripItem
              key={p.id}
              panel={p}
              zone="center-bottom"
              isHovered={hoveredStripId === p.id}
              hintTitle={t('osDock.expandFromStripHint', { title: p.title })}
              onExpand={() => toggleCollapse(p.id, false)}
              onHoverChange={(hov) =>
                setHoveredStripId((prev) => (hov ? p.id : prev === p.id ? null : prev))
              }
            />
          ))}
        </div>
      )}
    </aside>
  );
};
