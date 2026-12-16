import React from 'react';
import { Image as ImageIcon } from 'lucide-react';
import type { ImageCompressionMode } from '../../utils/imageCompressor';

interface ComposerImageCompressionBarProps {
  imgCompMode: ImageCompressionMode;
  lastImgStats?: string | null;
  onSelectMode: (mode: ImageCompressionMode) => void;
}

const COMPRESSION_OPTIONS: Array<{
  id: ImageCompressionMode;
  shortLabel: string;
  fullLabel: string;
  tip: string;
}> = [
  {
    id: 'ai-optimal',
    shortLabel: '⚡ Optimal',
    fullLabel: '⚡ KI-Optimal (1600px)',
    tip: '90% kleinere Datei bei 100% Text-Lesbarkeit für KI',
  },
  {
    id: 'ultra-save',
    shortLabel: '🪶 Spar',
    fullLabel: '🪶 Spar (1024px)',
    tip: 'Maximale Ersparnis für schnelle Übersichten',
  },
  {
    id: 'original',
    shortLabel: '💎 Original',
    fullLabel: '💎 Original',
    tip: 'Unkomprimierte Originaldatei für nächsten Anhang',
  },
];

export const ComposerImageCompressionBar: React.FC<ComposerImageCompressionBarProps> = ({
  imgCompMode,
  lastImgStats,
  onSelectMode,
}) => {
  return (
    <div
      className="flex items-center justify-between gap-2 px-2.5 py-1.5 mx-2.5 sm:mx-3 mt-2 rounded-xl border text-[11px]"
      style={{
        backgroundColor: 'var(--mx-surface-bg, var(--mx-card-bg))',
        color: 'var(--mx-card-fg)',
        borderColor: 'var(--mx-card-border)',
      }}
    >
      <div className="flex items-center gap-1.5 min-w-0 shrink">
        <ImageIcon className="w-3.5 h-3.5 shrink-0 text-[var(--lumina-accent-text)]" />
        <span className="font-semibold truncate hidden sm:inline">Bildgröße:</span>
        {lastImgStats && (
          <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-semibold text-[10px] truncate">
            ✓ {lastImgStats}
          </span>
        )}
      </div>

      <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-black/5 dark:bg-white/6 shrink-0">
        {COMPRESSION_OPTIONS.map((m) => {
          const active = imgCompMode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              title={m.tip}
              aria-pressed={active}
              onClick={() => onSelectMode(m.id)}
              className={`px-2 py-1 rounded-md text-[10.5px] font-semibold transition-colors cursor-pointer text-center ${
                active
                  ? 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-text)] shadow-xs'
                  : 'opacity-75 hover:opacity-100'
              }`}
            >
              <span className="sm:hidden">{m.shortLabel}</span>
              <span className="hidden sm:inline">{m.fullLabel}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
