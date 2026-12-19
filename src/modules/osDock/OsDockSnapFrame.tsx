import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Magnet,
  Maximize2,
  CopyPlus,
  MessageSquarePlus,
  Minimize2,
  PanelLeft,
  PanelRight,
  X,
} from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext';
import type { OsDockCompassDir, OsDockPanelRegistration, OsDockRealmId } from './osDockTypes';

export interface OsDockSnapFrameProps {
  panel: OsDockPanelRegistration;
  boxSizeClass: string;
  boxStyle?: React.CSSProperties;
  anchorMenu?: React.ReactNode;
  isAnchorMenuOpen?: boolean;
  onToggleAnchorMenu?: () => void;
  onHeaderPointerDown: (e: React.PointerEvent<HTMLElement>) => void;
  onBodyPointerDown?: (e: React.PointerEvent<HTMLElement>) => void;
  onEdgePointerDown?: (dir: OsDockCompassDir, e: React.PointerEvent<HTMLElement>) => void;
  onEdgeContextMenu?: (dir: OsDockCompassDir, e: React.MouseEvent<HTMLElement>) => void;
  onStepDirection: (dir: OsDockCompassDir) => void;
  onSelectRealm?: (realm: OsDockRealmId) => void;
  onSendToChat?: () => void;
  onSpawnInstance?: () => void;
  isMaximized?: boolean;
  onToggleMaximize?: () => void;
  onCollapseToStrip: () => void;
  onClose: () => void;
  children: React.ReactNode;
}

export const OsDockSnapFrame: React.FC<OsDockSnapFrameProps> = ({
  panel,
  boxSizeClass,
  boxStyle,
  anchorMenu,
  isAnchorMenuOpen = false,
  onToggleAnchorMenu,
  onHeaderPointerDown,
  onBodyPointerDown,
  onEdgePointerDown,
  onEdgeContextMenu,
  onStepDirection,
  onSelectRealm,
  onSendToChat,
  onSpawnInstance,
  isMaximized = false,
  onToggleMaximize,
  onCollapseToStrip,
  onClose,
  children,
}) => {
  const { t } = useTranslation();
  const [activeFlashDir, setActiveFlashDir] = useState<OsDockCompassDir | null>(null);
  const flashTimerRef = useRef<number | null>(null);
  const curRealm: OsDockRealmId = panel.realm ?? 'grid';

  useEffect(() => {
    return () => {
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
      }
    };
  }, []);

  const flashDir = (dir: OsDockCompassDir) => {
    setActiveFlashDir(dir);
    if (flashTimerRef.current !== null) {
      window.clearTimeout(flashTimerRef.current);
    }
    flashTimerRef.current = window.setTimeout(() => {
      setActiveFlashDir((prev) => (prev === dir ? null : prev));
      flashTimerRef.current = null;
    }, 1200);
  };

  const handleEdgePointerDown = (dir: OsDockCompassDir, e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    flashDir(dir);
    if (onEdgePointerDown) {
      onEdgePointerDown(dir, e);
    } else {
      onStepDirection(dir);
    }
  };

  const handleEdgeRightClick = (dir: OsDockCompassDir, e: React.MouseEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    flashDir(dir);
    if (onEdgeContextMenu) {
      onEdgeContextMenu(dir, e);
    }
  };

  const pillActive = (dir: OsDockCompassDir) => activeFlashDir === dir;

  return (
    <div
      style={boxStyle}
      data-mx-osdock-panel-id={panel.id}
      onContextMenu={(e) => e.stopPropagation()}
      className={`pointer-events-none relative z-30 min-w-0 min-h-0 ${boxSizeClass} flex flex-col transition-all`}
    >
      {/* Frei schwebende Titel-Leuchtkapsel über der Kapsel */}
      <div className="pointer-events-none relative z-40 flex items-center justify-center px-2 pb-1 shrink-0 select-none">
        <div
          onPointerDown={onHeaderPointerDown}
          onDoubleClick={() => onToggleMaximize?.()}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onCollapseToStrip();
          }}
          title={`${t('osDock.dragHint')} · Bis Anschlag ziehen = Spalte/Vollbühne · Auf 💬 ziehen = In Chat · Rechtsklick = Einfalten`}
          className="group/topcap pointer-events-auto relative inline-flex items-center gap-1.5 max-w-full px-2.5 py-0.5 rounded-full border border-[var(--lumina-accent)]/45 hover:border-[var(--lumina-accent)] bg-[var(--lumina-surface)]/92 backdrop-blur-md shadow-[0_4px_14px_rgba(0,0,0,0.22)] cursor-grab active:cursor-grabbing transition-all"
        >
          <span className="h-1.5 w-5 rounded-full bg-[var(--lumina-accent)] shadow-[0_0_8px_var(--lumina-accent)] shrink-0" />
          {panel.icon && (
            <span className="text-xs leading-none shrink-0" aria-hidden="true">
              {panel.icon}
            </span>
          )}
          <span className="text-[11px] font-semibold truncate max-w-[155px]">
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
            className="inline-flex items-center gap-0.5 pl-1 border-l border-[var(--mx-divider,var(--mx-card-border))]/60"
          >
            {onSpawnInstance && (
              <button
                type="button"
                data-mx-ghost="true"
                onClick={onSpawnInstance}
                title="Neue Fenster-Instanz dieses Programms öffnen (Multi-Instanz)"
                className="mx-btn p-0.5 rounded-full opacity-80 hover:opacity-100 hover:text-[var(--lumina-accent)] transition-colors cursor-pointer"
              >
                <CopyPlus className="w-3 h-3" />
              </button>
            )}

            {onSendToChat && (
              <button
                type="button"
                data-mx-ghost="true"
                onClick={onSendToChat}
                title="Mit KI im Chat über dieses Fenster sprechen (oder Fenster aufs 💬 Chat-Icon ziehen)"
                className="mx-btn p-0.5 rounded-full opacity-80 hover:opacity-100 hover:text-[var(--lumina-accent)] transition-colors cursor-pointer"
              >
                <MessageSquarePlus className="w-3 h-3" />
              </button>
            )}

            {onSelectRealm && (
              <>
                <button
                  type="button"
                  data-mx-ghost="true"
                  onClick={() => onSelectRealm(curRealm === 'left-column' ? 'grid' : 'left-column')}
                  title={curRealm === 'left-column' ? 'Zurück ins Schreibtisch-Raster' : 'Als linke Spalte neben dem Chat andocken'}
                  className={`mx-btn p-0.5 rounded-full transition-colors cursor-pointer ${
                    curRealm === 'left-column'
                      ? 'text-[var(--lumina-accent)] opacity-100'
                      : 'opacity-75 hover:opacity-100 hover:text-[var(--lumina-accent)]'
                  }`}
                >
                  <PanelLeft className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  data-mx-ghost="true"
                  onClick={() => onSelectRealm(curRealm === 'right-column' ? 'grid' : 'right-column')}
                  title={curRealm === 'right-column' ? 'Zurück ins Schreibtisch-Raster' : 'Als rechte Spalte neben dem Chat andocken'}
                  className={`mx-btn p-0.5 rounded-full transition-colors cursor-pointer ${
                    curRealm === 'right-column'
                      ? 'text-[var(--lumina-accent)] opacity-100'
                      : 'opacity-75 hover:opacity-100 hover:text-[var(--lumina-accent)]'
                  }`}
                >
                  <PanelRight className="w-3 h-3" />
                </button>
              </>
            )}

            {onToggleAnchorMenu && anchorMenu && (
              <div data-mx-osdock-menu="true" className="relative">
                <button
                  type="button"
                  data-mx-ghost="true"
                  onClick={onToggleAnchorMenu}
                  title={t('osDock.dockMenuHint')}
                  className="mx-btn p-0.5 rounded-full opacity-80 hover:opacity-100 hover:text-[var(--lumina-accent)] transition-colors cursor-pointer"
                >
                  <Magnet className="w-3 h-3" />
                </button>
                {isAnchorMenuOpen && anchorMenu}
              </div>
            )}

            {onToggleMaximize && (
              <button
                type="button"
                data-mx-ghost="true"
                onClick={onToggleMaximize}
                title={isMaximized ? 'Zurück zur vorherigen Größe' : 'Voll im Hauptteil anzeigen'}
                className="mx-btn p-0.5 rounded-full opacity-80 hover:opacity-100 hover:text-[var(--lumina-accent)] transition-colors cursor-pointer"
              >
                {isMaximized ? (
                  <Minimize2 className="w-3 h-3" />
                ) : (
                  <Maximize2 className="w-3 h-3" />
                )}
              </button>
            )}

            <button
              type="button"
              data-mx-ghost="true"
              onClick={onCollapseToStrip}
              title={t('osDock.collapseToStrip')}
              className="mx-btn p-0.5 rounded-full opacity-80 hover:opacity-100 hover:text-[var(--lumina-accent)] transition-colors cursor-pointer"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>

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

      {/* Eigentliche App-Kapsel (mx-window) – Anfassen mitten im Fenster verschiebt identisch! */}
      <div
        data-mx-modal="window"
        onPointerDown={onBodyPointerDown}
        className="mx-window pointer-events-auto relative flex-1 min-h-0 flex flex-col overflow-hidden text-[var(--mx-card-fg)]"
      >
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden px-1 pb-1.5">
          {children}
        </div>

        {/* Kanten-Leuchtpille Oben (north ▲) */}
        <button
          type="button"
          data-mx-osdock-nodrag="true"
          onPointerDown={(e) => handleEdgePointerDown('north', e)}
          onContextMenu={(e) => handleEdgeRightClick('north', e)}
          onDoubleClick={onCollapseToStrip}
          title="Ziehen: Größe / Einfalten / Anschlag = Vollbühne · Rechtsklick: verkleinern"
          className="group/edge pointer-events-auto absolute top-0 left-1/2 -translate-x-1/2 h-4 px-5 flex items-start pt-0.5 z-40 cursor-ns-resize focus:outline-none"
        >
          <span
            className={`flex items-center justify-center rounded-full transition-all duration-150 ${
              pillActive('north')
                ? 'px-2.5 py-0.5 bg-[var(--lumina-surface)]/95 border border-[var(--lumina-accent)] text-[var(--lumina-accent-text,var(--lumina-accent))] shadow-[0_0_14px_var(--lumina-accent)]'
                : 'h-[4px] w-11 bg-[var(--lumina-accent)]/70 shadow-[0_0_10px_var(--lumina-accent)] group-hover/edge:h-auto group-hover/edge:w-auto group-hover/edge:px-2.5 group-hover/edge:py-0.5 group-hover/edge:bg-[var(--lumina-surface)]/95 group-hover/edge:border group-hover/edge:border-[var(--lumina-accent)] group-hover/edge:text-[var(--lumina-accent-text,var(--lumina-accent))] group-hover/edge:shadow-[0_0_14px_var(--lumina-accent)]'
            }`}
          >
            <ChevronUp className={`w-3.5 h-3.5 ${pillActive('north') ? 'block' : 'hidden group-hover/edge:block'}`} />
          </span>
        </button>

        {/* Kanten-Leuchtpille Unten (south ▼) */}
        <button
          type="button"
          data-mx-osdock-nodrag="true"
          onPointerDown={(e) => handleEdgePointerDown('south', e)}
          onContextMenu={(e) => handleEdgeRightClick('south', e)}
          onDoubleClick={onCollapseToStrip}
          title="Ziehen: Größe / Einfalten / aufs 💬 Chat-Icon ziehen · Rechtsklick: verkleinern"
          className="group/edge pointer-events-auto absolute bottom-0 left-1/2 -translate-x-1/2 h-5 px-5 flex items-end pb-0.5 z-40 cursor-ns-resize focus:outline-none"
        >
          <span
            className={`flex items-center justify-center rounded-full transition-all duration-150 ${
              pillActive('south')
                ? 'px-2.5 py-0.5 bg-[var(--lumina-surface)]/95 border border-[var(--lumina-accent)] text-[var(--lumina-accent-text,var(--lumina-accent))] shadow-[0_0_14px_var(--lumina-accent)]'
                : 'h-[4px] w-11 bg-[var(--lumina-accent)]/75 shadow-[0_0_10px_var(--lumina-accent)] group-hover/edge:h-auto group-hover/edge:w-auto group-hover/edge:px-2.5 group-hover/edge:py-0.5 group-hover/edge:bg-[var(--lumina-surface)]/95 group-hover/edge:border group-hover/edge:border-[var(--lumina-accent)] group-hover/edge:text-[var(--lumina-accent-text,var(--lumina-accent))] group-hover/edge:shadow-[0_0_14px_var(--lumina-accent)]'
            }`}
          >
            <ChevronDown className={`w-3.5 h-3.5 ${pillActive('south') ? 'block' : 'hidden group-hover/edge:block'}`} />
          </span>
        </button>

        {/* Kanten-Leuchtpille Links (west ◀) */}
        <button
          type="button"
          data-mx-osdock-nodrag="true"
          onPointerDown={(e) => handleEdgePointerDown('west', e)}
          onContextMenu={(e) => handleEdgeRightClick('west', e)}
          onDoubleClick={onCollapseToStrip}
          title="Ziehen: Größe / Einfalten / Anschlag = Spalte · Rechtsklick: verkleinern"
          className="group/edge pointer-events-auto absolute left-0 top-1/2 -translate-y-1/2 w-5 py-5 flex items-center pl-0.5 z-40 cursor-ew-resize focus:outline-none"
        >
          <span
            className={`flex items-center justify-center rounded-full transition-all duration-150 ${
              pillActive('west')
                ? 'py-2.5 px-0.5 bg-[var(--lumina-surface)]/95 border border-[var(--lumina-accent)] text-[var(--lumina-accent-text,var(--lumina-accent))] shadow-[0_0_14px_var(--lumina-accent)]'
                : 'w-[4px] h-11 bg-[var(--lumina-accent)]/75 shadow-[0_0_10px_var(--lumina-accent)] group-hover/edge:w-auto group-hover/edge:h-auto group-hover/edge:py-2.5 group-hover/edge:px-0.5 group-hover/edge:bg-[var(--lumina-surface)]/95 group-hover/edge:border group-hover/edge:border-[var(--lumina-accent)] group-hover/edge:text-[var(--lumina-accent-text,var(--lumina-accent))] group-hover/edge:shadow-[0_0_14px_var(--lumina-accent)]'
            }`}
          >
            <ChevronLeft className={`w-3.5 h-3.5 ${pillActive('west') ? 'block' : 'hidden group-hover/edge:block'}`} />
          </span>
        </button>

        {/* Kanten-Leuchtpille Rechts (east ▶) */}
        <button
          type="button"
          data-mx-osdock-nodrag="true"
          onPointerDown={(e) => handleEdgePointerDown('east', e)}
          onContextMenu={(e) => handleEdgeRightClick('east', e)}
          onDoubleClick={onCollapseToStrip}
          title="Ziehen: Größe / Einfalten / Anschlag = Spalte · Rechtsklick: verkleinern"
          className="group/edge pointer-events-auto absolute right-0 top-1/2 -translate-y-1/2 w-5 py-5 flex items-center justify-end pr-0.5 z-40 cursor-ew-resize focus:outline-none"
        >
          <span
            className={`flex items-center justify-center rounded-full transition-all duration-150 ${
              pillActive('east')
                ? 'py-2.5 px-0.5 bg-[var(--lumina-surface)]/95 border border-[var(--lumina-accent)] text-[var(--lumina-accent-text,var(--lumina-accent))] shadow-[0_0_14px_var(--lumina-accent)]'
                : 'w-[4px] h-11 bg-[var(--lumina-accent)]/75 shadow-[0_0_10px_var(--lumina-accent)] group-hover/edge:w-auto group-hover/edge:h-auto group-hover/edge:py-2.5 group-hover/edge:px-0.5 group-hover/edge:bg-[var(--lumina-surface)]/95 group-hover/edge:border group-hover/edge:border-[var(--lumina-accent)] group-hover/edge:text-[var(--lumina-accent-text,var(--lumina-accent))] group-hover/edge:shadow-[0_0_14px_var(--lumina-accent)]'
            }`}
          >
            <ChevronRight className={`w-3.5 h-3.5 ${pillActive('east') ? 'block' : 'hidden group-hover/edge:block'}`} />
          </span>
        </button>
      </div>
    </div>
  );
};
