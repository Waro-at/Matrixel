import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext';
import { OsDockAnchorMenu } from './OsDockAnchorMenu';
import { useOsDock } from './OsDockContext';
import { defaultOsDockAppRegistry } from './OsDockAppRegistry';
import { OsDockSnapFrame } from './OsDockSnapFrame';
import { OsDockStripItem } from './OsDockStripItem';
import {
  computeDockBoxStyle,
  computePanelPocketSpan,
  computePocketCount,
  isHorizontalDockZone,
  pocketIndexToRatio,
  ratioToPocketIndex,
  resolvePanelDepthStep,
  type OsDockPanelRegistration,
  type OsDockPanelRenderer,
  type OsDockZoneId,
} from './osDockTypes';

export interface OsDockZoneHostProps {
  zone: OsDockZoneId;
  renderers: Record<string, OsDockPanelRenderer>;
  className?: string;
}

export const OsDockZoneHost: React.FC<OsDockZoneHostProps> = ({
  zone,
  renderers,
  className = '',
}) => {
  const { t } = useTranslation();
  const {
    panels,
    availableZones,
    zoneDims,
    isPhoneSimpleMode,
    draggingPanelId,
    setDraggingPanelId,
    resolveEffectiveZone,
    toggleCollapse,
    toggleExpandedSize,
    stepPanelDirection,
    closePanel,
    dockToZone,
    updatePanelMeta,
    reportZoneDimensions,
  } = useOsDock();

  const hostRef = useRef<HTMLDivElement | null>(null);
  const [openMenuPanelId, setOpenMenuPanelId] = useState<string | null>(null);
  const [hoveredStripId, setHoveredStripId] = useState<string | null>(null);
  const [hoveredPocketIdx, setHoveredPocketIdx] = useState<number | null>(null);

  useEffect(() => {
    const el = hostRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 || rect.height > 0) {
        reportZoneDimensions(zone, {
          widthPx: Math.round(rect.width),
          heightPx: Math.round(rect.height || window.innerHeight * 0.75),
        });
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [reportZoneDimensions, zone]);

  useEffect(() => {
    if (!openMenuPanelId) return;
    const onPointerDown = (e: Event) => {
      const target = e.target as HTMLElement | null;
      if (target && target.closest('[data-mx-osdock-menu="true"]')) return;
      setOpenMenuPanelId(null);
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [openMenuPanelId]);

  useEffect(() => {
    if (!draggingPanelId) setHoveredPocketIdx(null);
  }, [draggingPanelId]);

  if (!availableZones[zone]) return null;

  // Handy (< 768px): Schlichtes Programm ohne Andocksystem & ohne Leuchtstreifen
  if (isPhoneSimpleMode) {
    if (zone !== 'center-bottom') return null;
    const mobileOpen = Object.values(panels)
      .filter((p) => !p.collapsed && Boolean(renderers[p.id]))
      .sort((a, b) => b.lastOpenedAt - a.lastOpenedAt)[0];
    if (!mobileOpen) return null;
    const renderFn = renderers[mobileOpen.id];
    return (
      <div className={`pointer-events-none relative z-30 flex flex-col w-full ${className}`}>
        <div
          data-mx-modal="window"
          onContextMenu={(e) => e.stopPropagation()}
          className="mx-window pointer-events-auto relative z-30 w-full h-[46vh] flex flex-col overflow-hidden text-[var(--mx-card-fg)]"
        >
          <div
            style={{
              background: 'var(--lumina-surface)',
              borderBottom: 'var(--mx-border-width, 1px) solid var(--mx-divider, var(--mx-card-border))',
            }}
            className="flex items-center justify-between gap-2 px-3 py-1.5 shrink-0"
          >
            <span className="text-xs font-semibold text-[var(--mx-card-fg)] truncate">
              {mobileOpen.title}
            </span>
            <button
              type="button"
              data-mx-ghost="true"
              onClick={() => closePanel(mobileOpen.id)}
              title={t('osDock.closeFrame')}
              className="mx-btn p-1 hover:bg-rose-500/20 hover:text-rose-500 cursor-pointer"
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

  const zonePanels = Object.values(panels).filter(
    (p) => resolveEffectiveZone(p.zone) === zone && Boolean(renderers[p.id])
  );
  const openPanels = zonePanels.filter((p) => !p.collapsed);
  const collapsedPanels = zonePanels.filter((p) => p.collapsed);
  const horizontal = isHorizontalDockZone(zone);
  const isTopZone = zone === 'center-top';
  const isRightZone = zone === 'center-right';
  const pocketCount = computePocketCount(zone, zoneDims[zone]);

  const getZoneLabel = (z: OsDockZoneId): string => {
    switch (z) {
      case 'center-bottom':
        return t('osDock.zoneCenterBottom');
      case 'center-top':
        return t('osDock.zoneCenterTop');
      case 'center-left':
        return t('osDock.zoneCenterLeft');
      case 'center-right':
        return t('osDock.zoneCenterRight');
    }
  };

  const startHeaderDragOrClick = (
    e: React.PointerEvent<HTMLElement>,
    panelId: string,
    clickCollapses: boolean
  ) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target && target.closest('[data-mx-osdock-nodrag="true"]')) return;

    const captureEl = e.currentTarget;
    const pointerId = e.pointerId;
    const startX = e.clientX;
    const startY = e.clientY;
    let isDragging = false;

    try {
      captureEl.setPointerCapture?.(pointerId);
    } catch {}

    const onMove = (ev: PointerEvent) => {
      if (!isDragging && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 8) {
        isDragging = true;
        setOpenMenuPanelId(null);
        setDraggingPanelId(panelId);
      }
    };

    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      try {
        captureEl.releasePointerCapture?.(pointerId);
      } catch {}

      if (isDragging) {
        const hitEl = document
          .elementFromPoint(ev.clientX, ev.clientY)
          ?.closest('[data-mx-osdock-zone]') as HTMLElement | null;
        const targetZone = hitEl?.getAttribute('data-mx-osdock-zone') as OsDockZoneId | null;
        const rawRatio = hitEl?.getAttribute('data-mx-osdock-ratio');
        const targetRatio = rawRatio !== null && rawRatio !== undefined ? Number(rawRatio) : 0.5;
        setDraggingPanelId(null);
        if (targetZone && availableZones[targetZone]) {
          dockToZone(panelId, targetZone, Number.isFinite(targetRatio) ? targetRatio : 0.5);
        }
      } else if (clickCollapses) {
        toggleCollapse(panelId, true);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const collapsedByPocket = new Map<number, OsDockPanelRegistration[]>();
  for (const p of collapsedPanels) {
    const idx = ratioToPocketIndex(p.posRatio, pocketCount);
    const arr = collapsedByPocket.get(idx) || [];
    arr.push(p);
    collapsedByPocket.set(idx, arr);
  }

  const rootLayoutClass = horizontal
    ? isTopZone
      ? 'flex-col w-full'
      : 'flex-col-reverse w-full'
    : isRightZone
    ? 'flex-row-reverse h-full'
    : 'flex-row h-full';

  return (
    <div ref={hostRef} className={`pointer-events-none relative z-30 flex ${rootLayoutClass} gap-2 ${className}`}>
      {/* 1..N variable Magnet-Taschen entlang der gesamten Kante beim Ziehen */}
      {Boolean(draggingPanelId) && (
        <div
          className={`pointer-events-none flex ${
            horizontal ? 'flex-row w-full gap-2' : 'flex-col h-full gap-2'
          }`}
        >
          {Array.from({ length: pocketCount }, (_, idx) => {
            const ratio = pocketIndexToRatio(idx, pocketCount);
            const isHov = hoveredPocketIdx === idx;
            const slotLabel = t('osDock.pocketSlotLabel', { index: idx + 1, total: pocketCount });
            const fullTitle = pocketCount > 1 ? `${getZoneLabel(zone)} · ${slotLabel}` : getZoneLabel(zone);
            const shortText = pocketCount > 1 ? `🧲 ${idx + 1}/${pocketCount}` : `🧲 ${getZoneLabel(zone)}`;
            return (
              <div
                key={idx}
                data-mx-osdock-zone={zone}
                data-mx-osdock-pocket={String(idx)}
                data-mx-osdock-ratio={String(ratio)}
                onPointerEnter={() => setHoveredPocketIdx(idx)}
                onPointerLeave={() => setHoveredPocketIdx((p) => (p === idx ? null : p))}
                className="pointer-events-auto flex-1 flex items-center justify-center"
              >
                <div
                  title={fullTitle}
                  className={`flex items-center justify-center font-semibold text-white shadow-[0_0_22px_var(--lumina-accent)] backdrop-blur-md transition-all border-[var(--lumina-accent)] ${
                    horizontal
                      ? 'w-[38%] min-w-[84px] max-w-[165px] py-1 px-2.5 rounded-full border border-dashed text-[10px]'
                      : 'h-[38%] min-h-[64px] max-h-[115px] w-7 py-2 px-0.5 rounded-full border border-dashed text-[10px] [writing-mode:vertical-rl] rotate-180'
                  } ${isHov ? 'scale-[1.02] bg-[var(--lumina-accent)]/30' : 'bg-[var(--lumina-accent)]/14'}`}
                >
                  <span className={horizontal ? 'truncate' : ''}>
                    {shortText}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Zusammengeklappte pure Leuchtstreifen im 1..N Taschen-Raster */}
      {collapsedPanels.length > 0 && (
        <div
          className={`pointer-events-none flex ${
            horizontal
              ? isTopZone
                ? 'flex-row w-full items-start pt-0 gap-2 px-1'
                : 'flex-row w-full items-end pb-0 gap-2 px-1'
              : isRightZone
              ? 'flex-col h-full items-end pr-0 gap-2 py-1'
              : 'flex-col h-full items-start pl-0 gap-2 py-1'
          }`}
        >
          {Array.from({ length: pocketCount }, (_, idx) => {
            const items = collapsedByPocket.get(idx) || [];
            return (
              <div
                key={idx}
                className={`pointer-events-none flex-1 flex ${
                  horizontal
                    ? isTopZone
                      ? 'flex-wrap items-start pt-0 justify-center gap-2'
                      : 'flex-wrap items-end pb-0 justify-center gap-2'
                    : isRightZone
                    ? 'flex-col items-end pr-0 justify-center gap-2'
                    : 'flex-col items-start pl-0 justify-center gap-2'
                }`}
              >
                {items.map((panel) => (
                  <OsDockStripItem
                    key={panel.id}
                    panel={panel}
                    zone={zone}
                    isHovered={hoveredStripId === panel.id}
                    hintTitle={t('osDock.expandFromStripHint', { title: panel.title })}
                    onExpand={() => toggleCollapse(panel.id, false)}
                    onHoverChange={(hov) =>
                      setHoveredStripId((prev) => (hov ? panel.id : prev === panel.id ? null : prev))
                    }
                  />
                ))}
              </div>
            );
          })}
        </div>
      )}

      {/* Offene Rahmen im 1..N Taschen-Raster mit echtem Grid-Spanning über Nachbar-Andockstellen */}
      {openPanels.length > 0 && (
        <div
          style={
            horizontal
              ? { gridTemplateColumns: `repeat(${pocketCount}, minmax(0, 1fr))` }
              : { gridTemplateRows: `repeat(${pocketCount}, minmax(0, 1fr))` }
          }
          className={`pointer-events-none grid ${
            horizontal
              ? isTopZone
                ? 'items-start w-full gap-2.5'
                : 'items-end w-full gap-2.5'
              : isRightZone
              ? 'justify-items-end h-full gap-2.5'
              : 'justify-items-start h-full gap-2.5'
          }`}
        >
          {openPanels.map((panel) => {
            const renderFn = renderers[panel.id];
            if (!renderFn) return null;
            const { startIdx, span } = computePanelPocketSpan(
              panel.posRatio,
              pocketCount,
              panel.expandedSize,
              panel.pocketSpan
            );
            const depth = resolvePanelDepthStep(panel);

            const boxStyle = computeDockBoxStyle(zone, depth, zoneDims);
            const boxSizeClass = horizontal ? 'w-full min-h-[200px]' : 'h-full min-w-[260px]';

            return (
              <div
                key={panel.id}
                style={{
                  gridColumn: horizontal ? `${startIdx + 1} / span ${span}` : '1',
                  gridRow: horizontal ? '1' : `${startIdx + 1} / span ${span}`,
                }}
                className={`pointer-events-none min-w-0 min-h-0 flex ${
                  horizontal
                    ? 'w-full justify-center'
                    : isRightZone
                    ? 'h-full items-center justify-end'
                    : 'h-full items-center justify-start'
                }`}
              >
                <OsDockSnapFrame
                  panel={panel}
                  boxSizeClass={boxSizeClass}
                  boxStyle={boxStyle}
                  isAnchorMenuOpen={openMenuPanelId === panel.id}
                  onToggleAnchorMenu={() =>
                    setOpenMenuPanelId((prev) => (prev === panel.id ? null : panel.id))
                  }
                  anchorMenu={
                    <OsDockAnchorMenu
                      panel={panel}
                      effectiveZone={zone}
                      availableZones={availableZones}
                      zoneDims={zoneDims}
                      getZoneLabel={getZoneLabel}
                      onSelectPocket={(targetZone, ratio) => {
                        dockToZone(panel.id, targetZone, ratio);
                        setOpenMenuPanelId(null);
                      }}
                    />
                  }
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
                  onHeaderPointerDown={(e) => startHeaderDragOrClick(e, panel.id, false)}
                  onStepDirection={(dir) => stepPanelDirection(panel.id, dir)}
                  onCollapseToStrip={() => toggleCollapse(panel.id, true)}
                  onClose={() => closePanel(panel.id)}
                >
                  {renderFn({
                    panel,
                    effectiveZone: zone,
                    onCollapseToStrip: () => toggleCollapse(panel.id, true),
                    onToggleExpandedSize: () => toggleExpandedSize(panel.id),
                    onCloseCompletely: () => closePanel(panel.id),
                    onDockToZone: (z, r) => dockToZone(panel.id, z, r),
                    onUpdateMeta: (patch) => updatePanelMeta(panel.id, patch),
                    onStepDirection: (dir) => stepPanelDirection(panel.id, dir),
                  })}
                </OsDockSnapFrame>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};