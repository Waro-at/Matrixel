import React from 'react';
import { Lock } from 'lucide-react';

export interface MxSchreibtischKachelProps {
  titel: string;
  icon: React.ReactNode;
  tooltip?: string;
  gesperrt?: boolean;
  zaehlerBadge?: number;
  kleinesBadge?: string;
  onClick?: () => void;
  onContextMenu?: (e: React.MouseEvent) => void;
}

/**
 * Einzige, wiederverwendbare OOP-Kachel-Klasse für Matrixel-OS (Schreibtisch-Ordner & Steckdosen-Apps).
 * Alle Ordner (Atelier, Privat, Apps…) und alle Laufzeit-Apps nutzen Instanzen dieser Klasse.
 */
export class MxSchreibtischKachel extends React.Component<MxSchreibtischKachelProps> {
  public render(): React.ReactNode {
    const {
      titel,
      icon,
      tooltip,
      gesperrt = false,
      zaehlerBadge = 0,
      kleinesBadge,
      onClick,
      onContextMenu,
    } = this.props;

    return (
      <div
        role="button"
        tabIndex={0}
        onClick={onClick}
        onContextMenu={onContextMenu}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onClick?.();
          }
        }}
        title={tooltip || titel}
        className={`mx-fs-tile group relative w-full aspect-square flex flex-col items-center justify-center gap-1.5 p-2 text-center cursor-pointer transition-all hover:-translate-y-0.5 active:scale-95 text-[var(--mx-card-fg)] ${
          gesperrt ? 'ring-1 ring-amber-500/55' : ''
        }`}
      >
        {gesperrt && (
          <span
            title="🔒 KI-Schloss aktiv"
            className="absolute top-1 right-1 inline-flex items-center justify-center w-5 h-5 rounded-full bg-amber-500 text-slate-950 shadow-[0_0_10px_rgba(245,158,11,0.7)]"
          >
            <Lock className="w-3 h-3 stroke-[2.6]" />
          </span>
        )}

        {zaehlerBadge > 0 && (
          <span className="absolute top-1 right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--lumina-accent)] text-white text-[10px] font-bold flex items-center justify-center shadow">
            {zaehlerBadge}
          </span>
        )}

        {!gesperrt && zaehlerBadge === 0 && kleinesBadge && (
          <span className="absolute top-1.5 right-2 text-[9px] opacity-55 font-mono">
            {kleinesBadge}
          </span>
        )}

        <div
          style={{
            borderRadius: 'min(14px, var(--mx-radius-card, 14px))',
            background: gesperrt ? 'rgba(245, 158, 11, 0.18)' : 'var(--lumina-accent-soft)',
            border: gesperrt
              ? '1px solid rgba(245, 158, 11, 0.55)'
              : 'var(--mx-border-width, 1px) solid var(--mx-card-border)',
          }}
          className="w-11 h-11 flex items-center justify-center text-2xl transition-transform group-hover:scale-105"
        >
          {icon}
        </div>

        <div className="text-[11px] font-bold leading-tight truncate max-w-full px-1">
          {titel}
        </div>
      </div>
    );
  }
}
