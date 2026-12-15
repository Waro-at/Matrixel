import React from 'react';
import type { ImageCompressionMode } from '../../utils/imageCompressor';

interface ComposerImageCompressionBarProps {
  imgCompMode: ImageCompressionMode;
  lastImgStats?: string | null;
  onSelectMode: (mode: ImageCompressionMode) => void;
}

const COMPRESSION_OPTIONS: Array<{
  id: ImageCompressionMode;
  label: string;
  tip: string;
}> = [
  {
    id: 'ai-optimal',
    label: '⚡ KI-Optimal (1600px)',
    tip: '90% kleinere Datei bei 100% Text-Lesbarkeit für KI',
  },
  {
    id: 'ultra-save',
    label: '🪶 Spar (1024px)',
    tip: 'Maximale Ersparnis für schnelle Übersichten',
  },
  {
    id: 'original',
    label: '💎 Original',
    tip: 'Unkomprimierte Originaldatei für nächsten Anhang',
  },
];

export const ComposerImageCompressionBar: React.FC<ComposerImageCompressionBarProps> = ({
  imgCompMode,
  lastImgStats,
  onSelectMode,
}) => {
  return (
    <div className="mx-segment flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 mx-3 mt-2.5 text-[11px]">
      <div className="flex items-center gap-1.5 flex-wrap">
        <span className="font-bold text-[var(--mx-card-fg)]">🖼️ Bild-Komprimierer:</span>
        {lastImgStats && (
          <span className="px-2 py-0.5 rounded-full bg-emerald-500/18 text-emerald-800 dark:text-emerald-200 font-bold text-[10px]">
            ✓ {lastImgStats}
          </span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-1">
        {COMPRESSION_OPTIONS.map((m) => {
          const active = imgCompMode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              title={m.tip}
              aria-pressed={active}
              data-active={active ? 'true' : undefined}
              onClick={() => onSelectMode(m.id)}
              className="mx-btn px-2 py-0.5 text-[10.5px] font-bold transition-all cursor-pointer"
            >
              {m.label}
            </button>
          );
        })}
      </div>
    </div>
  );
};