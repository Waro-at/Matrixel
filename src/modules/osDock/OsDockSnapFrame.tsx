import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Magnet, X } from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext';
import type { OsDockCompassDir, OsDockPanelRegistration } from './osDockTypes';

export interface OsDockSnapFrameProps {
  panel: OsDockPanelRegistration;
  boxSizeClass: string;
  anchorMenu?: React.ReactNode;
  isAnchorMenuOpen: boolean;
  onToggleAnchorMenu: () => void;
  onHeaderPointerDown: (e: React.PointerEvent<HTMLElement>) => void;
  onStepDirection: (dir: OsDockCompassDir) => void;
  onCollapseToStrip: () => void;
  onClose: () => void;
  children: React.ReactNode;
}

export const OsDockSnapFrame: React.FC<OsDockSnapFrameProps> = ({
  panel,
  boxSizeClass,
  anchorMenu,
  isAnchorMenuOpen,
  onToggleAnchorMenu,
  onHeaderPointerDown,
  onStepDirection,
  onCollapseToStrip,
  onClose,
  children,
}) => {
  const { t } = useTranslation();
  const [activeFlashDir, setActiveFlashDir] = useState<OsDockCompassDir | null>(null);
  const flashTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
      }
    };
  }, []);

  const triggerEdgeStep = (dir: OsDockCompassDir) => {
    onStepDirection(dir);
    setActiveFlashDir(dir);
    if (flashTimerRef.current !== null) {
      window.clearTimeout(flashTimerRef.current);
    }
    flashTimerRef.current = window.setTimeout(() => {
      setActiveFlashDir((prev) => (prev === dir ? null : prev));
      flashTimerRef.current = null;
    }, 1600);
  };

  return (
    <div
      data-mx-modal="window"
      onContextMenu={(e) => e.stopPropagation()}
      className={`mx-window pointer-events-auto relative z-30 min-w-0 ${boxSizeClass} flex flex-col overflow-hidden text-[var(--mx-card-fg)] transition-all`}
    >
      {/* Rahmenloser Oberkanten-Streifen mit mittiger Titel-Leuchtkapsel */}
      <div className="relative z-30 flex items-center justify-center px-3 pt-1 pb-0.5 shrink-0 select-none">
        <div
          onPointerDown={onHeaderPointerDown}
          title={t('osDock.dragHint')}
          className="group/topcap relative inline-flex items-center gap-1.5 max-w-full px-3 py-0.5 rounded-full border border-[var(--lumina-accent)]/40 hover:border-[var(--lumina-accent)] bg-[var(--lumina-surface)]/90 backdrop-blur-md shadow-[0_0_12px_rgba(0,0,0,0.18)] cursor-grab active:cursor-grabbing transition-all"
        >
          <span className="h-1.5 w-6 rounded-full bg-[var(--lumina-accent)] shadow-[0_0_8px_var(--lumina-accent)] shrink-0" />
          <span className="text-[11px] font-semibold truncate max-w-[180px]">
            {panel.title}
          </span>
          {panel.badge && (
            <span className="text-[10px] font-mono text-[var(--lumina-accent-text,var(--lumina-accent))] shrink-0">
              {panel.badge}
            </span>
          )}

          <div
            data-mx-osdock-nodrag="true"
            onPointerDown={(e) => e.stopPropagation()}
            className={`flex items-center gap-0.5 shrink-0 transition-all duration-200 ${
              isAnchorMenuOpen
                ? 'max-w-[120px] opacity-100 ml-1 overflow-visible'
                : 'max-w-0 opacity-0 overflow-hidden group-hover/topcap:max-w-[120px] group-hover/topcap:opacity-100 group-hover/topcap:ml-1 group-focus-within/topcap:max-w-[120px] group-focus-within/topcap:opacity-100 group-focus-within/topcap:ml-1 max-lg:max-w-[120px] max-lg:opacity-100 max-lg:ml-1'
            }`}
          >
            <button
              type="button"
              data-mx-ghost="true"
              onClick={() => onStepDirection('north')}
              onDoubleClick={onCollapseToStrip}
              title={t('osDock.collapseToStripHint')}
              className="mx-btn p-0.5 rounded-full opacity-80 hover:opacity-100 hover:text-[var(--lumina-accent-text,var(--lumina-accent))] transition-colors cursor-pointer"
            >
              <ChevronUp className="w-3.5 h-3.5" />
            </button>

            <div
              className="relative flex items-center"
              data-mx-osdock-menu="true"
              onPointerDown={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                data-mx-ghost="true"
                onClick={onToggleAnchorMenu}
                title={t('osDock.dockMenuTitle')}
                className="mx-btn p-0.5 rounded-full opacity-85 hover:opacity-100 text-[var(--lumina-accent-text,var(--lumina-accent))] transition-colors cursor-pointer"
              >
                <Magnet className="w-3 h-3" />
              </button>
              {isAnchorMenuOpen && anchorMenu}
            </div>

            <button
              type="button"
              data-mx-ghost="true"
              onClick={onClose}
              title={t('osDock.closeFrame')}
              className="mx-btn p-0.5 rounded-full opacity-80 hover:opacity-100 hover:text-rose-500 transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Inhaltsbereich */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden px-1 pb-1.5">
        {children}
      </div>

      {/* Kanten-Leuchtbalken Unten (south ▼) */}
      <button
        type="button"
        onClick={() => triggerEdgeStep('south')}
        onDoubleClick={onCollapseToStrip}
        className="group/edge absolute bottom-0 left-1/2 -translate-x-1/2 h-5 px-4 flex items-end pb-0.5 z-40 cursor-pointer focus:outline-none"
      >
        <span
          className={`flex items-center justify-center rounded-full transition-all duration-150 ${
            activeFlashDir === 'south'
              ? 'px-2.5 py-0.5 bg-[var(--lumina-surface)]/95 border border-[var(--lumina-accent)] text-[var(--lumina-accent-text,var(--lumina-accent))] shadow-[0_0_14px_var(--lumina-accent)]'
              : 'h-[4px] w-11 bg-[var(--lumina-accent)]/75 shadow-[0_0_10px_var(--lumina-accent)] group-hover/edge:h-auto group-hover/edge:w-auto group-hover/edge:px-2.5 group-hover/edge:py-0.5 group-hover/edge:bg-[var(--lumina-surface)]/95 group-hover/edge:border group-hover/edge:border-[var(--lumina-accent)] group-hover/edge:text-[var(--lumina-accent-text,var(--lumina-accent))] group-hover/edge:shadow-[0_0_14px_var(--lumina-accent)]'
          }`}
        >
          <ChevronDown
            className={`w-3.5 h-3.5 ${
              activeFlashDir === 'south' ? 'block' : 'hidden group-hover/edge:block'
            }`}
          />
        </span>
      </button>

      {/* Kanten-Leuchtbalken Links (west ◀) */}
      <button
        type="button"
        onClick={() => triggerEdgeStep('west')}
        onDoubleClick={onCollapseToStrip}
        className="group/edge absolute left-0 top-1/2 -translate-y-1/2 w-5 py-4 flex items-center pl-0.5 z-40 cursor-pointer focus:outline-none"
      >
        <span
          className={`flex items-center justify-center rounded-full transition-all duration-150 ${
            activeFlashDir === 'west'
              ? 'py-2.5 px-0.5 bg-[var(--lumina-surface)]/95 border border-[var(--lumina-accent)] text-[var(--lumina-accent-text,var(--lumina-accent))] shadow-[0_0_14px_var(--lumina-accent)]'
              : 'w-[4px] h-11 bg-[var(--lumina-accent)]/75 shadow-[0_0_10px_var(--lumina-accent)] group-hover/edge:w-auto group-hover/edge:h-auto group-hover/edge:py-2.5 group-hover/edge:px-0.5 group-hover/edge:bg-[var(--lumina-surface)]/95 group-hover/edge:border group-hover/edge:border-[var(--lumina-accent)] group-hover/edge:text-[var(--lumina-accent-text,var(--lumina-accent))] group-hover/edge:shadow-[0_0_14px_var(--lumina-accent)]'
          }`}
        >
          <ChevronLeft
            className={`w-3.5 h-3.5 ${
              activeFlashDir === 'west' ? 'block' : 'hidden group-hover/edge:block'
            }`}
          />
        </span>
      </button>

      {/* Kanten-Leuchtbalken Rechts (east ▶) */}
      <button
        type="button"
        onClick={() => triggerEdgeStep('east')}
        onDoubleClick={onCollapseToStrip}
        className="group/edge absolute right-0 top-1/2 -translate-y-1/2 w-5 py-4 flex items-center justify-end pr-0.5 z-40 cursor-pointer focus:outline-none"
      >
        <span
          className={`flex items-center justify-center rounded-full transition-all duration-150 ${
            activeFlashDir === 'east'
              ? 'py-2.5 px-0.5 bg-[var(--lumina-surface)]/95 border border-[var(--lumina-accent)] text-[var(--lumina-accent-text,var(--lumina-accent))] shadow-[0_0_14px_var(--lumina-accent)]'
              : 'w-[4px] h-11 bg-[var(--lumina-accent)]/75 shadow-[0_0_10px_var(--lumina-accent)] group-hover/edge:w-auto group-hover/edge:h-auto group-hover/edge:py-2.5 group-hover/edge:px-0.5 group-hover/edge:bg-[var(--lumina-surface)]/95 group-hover/edge:border group-hover/edge:border-[var(--lumina-accent)] group-hover/edge:text-[var(--lumina-accent-text,var(--lumina-accent))] group-hover/edge:shadow-[0_0_14px_var(--lumina-accent)]'
          }`}
        >
          <ChevronRight
            className={`w-3.5 h-3.5 ${
              activeFlashDir === 'east' ? 'block' : 'hidden group-hover/edge:block'
            }`}
          />
        </span>
      </button>
    </div>
  );
};