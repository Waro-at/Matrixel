import React from 'react';
import { useOsDock } from './OsDockContext';

/**
 * Schwebendes Live-Zonen-Overlay (z-[70]) während eines aktiven Fenster-Drags:
 * 1) Zeigt Bereichswechsel-Leuchtrahmen (Linke Spalte / Rechte Spalte / Vollbühne)
 * 2) Zeigt Einfalt-Leuchtstreifen
 * 3) Bietet unten mittig ein stets erreichbares magnetisches 💬 Chat-Drop-Ziel!
 */
export const OsFensterDragOverlay: React.FC = () => {
  const { draggingPanelId, activeDragFeedback } = useOsDock();
  if (!draggingPanelId) return null;

  const outcome = activeDragFeedback?.outcome;
  const isChatDrop = outcome?.kind === 'chat-drop';
  const targetRealm = outcome?.kind === 'realm-switch' ? outcome.targetRealm : null;
  const collapseWall = outcome?.kind === 'collapse' ? outcome.wall : null;

  return (
    <div className="pointer-events-none absolute inset-0 z-[70] overflow-hidden">
      {/* Bereichswechsel-Vorschaurahmen */}
      {targetRealm === 'left-column' && (
        <div
          style={{
            background: 'color-mix(in srgb, var(--lumina-accent) 16%, transparent)',
            borderColor: 'var(--lumina-accent)',
            boxShadow: '0 0 28px color-mix(in srgb, var(--lumina-accent) 45%, transparent)',
          }}
          className="absolute inset-y-2 left-2 w-[320px] max-w-[42%] rounded-2xl border-2 border-dashed transition-all duration-100"
        />
      )}
      {targetRealm === 'right-column' && (
        <div
          style={{
            background: 'color-mix(in srgb, var(--lumina-accent) 16%, transparent)',
            borderColor: 'var(--lumina-accent)',
            boxShadow: '0 0 28px color-mix(in srgb, var(--lumina-accent) 45%, transparent)',
          }}
          className="absolute inset-y-2 right-2 w-[340px] max-w-[42%] rounded-2xl border-2 border-dashed transition-all duration-100"
        />
      )}
      {targetRealm === 'full-stage' && (
        <div
          style={{
            background: 'color-mix(in srgb, var(--lumina-accent) 12%, transparent)',
            borderColor: 'var(--lumina-accent)',
            boxShadow: '0 0 30px color-mix(in srgb, var(--lumina-accent) 40%, transparent)',
          }}
          className="absolute inset-3 rounded-2xl border-2 border-dashed transition-all duration-100"
        />
      )}

      {/* Leuchtstreifen-Vorschau beim Einfalten */}
      {collapseWall && (
        <div
          className={`absolute rounded-full bg-[var(--lumina-accent)] shadow-[0_0_24px_var(--lumina-accent)] transition-all duration-100 ${
            collapseWall === 'center-left'
              ? 'left-1.5 top-1/2 -translate-y-1/2 w-3 h-40'
              : collapseWall === 'center-right'
              ? 'right-1.5 top-1/2 -translate-y-1/2 w-3 h-40'
              : collapseWall === 'center-top'
              ? 'top-1.5 left-1/2 -translate-x-1/2 h-3 w-48'
              : 'bottom-1.5 left-1/2 -translate-x-1/2 h-3 w-48'
          }`}
        />
      )}

      {/* Ruhiges Live-Statusschild oben mittig */}
      {outcome && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-[var(--lumina-accent)] bg-[var(--lumina-surface)]/95 backdrop-blur-md shadow-xl text-xs font-semibold text-[var(--mx-card-fg)]">
          {activeDragFeedback?.panelIcon && <span>{activeDragFeedback.panelIcon}</span>}
          <span>{outcome.label}</span>
        </div>
      )}

      {/* Magnetisches 💬 Chat-Icon-Dropziel unten mittig (immer erreichbar beim Ziehen!) */}
      <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 flex items-center justify-center">
        <div
          data-mx-chat-drop-target="true"
          style={
            isChatDrop
              ? {
                  borderColor: 'var(--lumina-accent)',
                  boxShadow: '0 0 28px var(--lumina-accent)',
                }
              : undefined
          }
          className={`flex items-center gap-2 px-4 py-2 rounded-full border-2 backdrop-blur-xl transition-all duration-150 ${
            isChatDrop
              ? 'scale-110 bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg,#ffffff)] font-bold'
              : 'border-[var(--lumina-accent)]/60 bg-[var(--lumina-surface)]/92 text-[var(--mx-card-fg)] shadow-lg'
          }`}
        >
          <span className="text-base leading-none">💬</span>
          <span className="text-xs font-semibold whitespace-nowrap">
            {isChatDrop
              ? 'Jetzt loslassen -> Im Chat mit KI öffnen!'
              : 'Hierher ziehen -> Mit KI im Chat besprechen'}
          </span>
        </div>
      </div>
    </div>
  );
};
