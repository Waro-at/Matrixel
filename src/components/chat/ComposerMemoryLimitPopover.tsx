import React from 'react';
import type { MemoryBlocksLimit } from '../../services/memoryService';

interface ComposerMemoryLimitPopoverProps {
  memoryBlocksLimit: MemoryBlocksLimit;
  onSelectLimit: (limit: MemoryBlocksLimit) => void;
  onClose: () => void;
  onOpenMemoryInspector?: () => void;
}

const MEMORY_LIMIT_OPTIONS: MemoryBlocksLimit[] = ['all', 30, 15, 10, 5, 2, 0];

export const ComposerMemoryLimitPopover: React.FC<ComposerMemoryLimitPopoverProps> = ({
  memoryBlocksLimit,
  onSelectLimit,
  onClose,
  onOpenMemoryInspector,
}) => {
  return (
    <div
      data-mx-modal="window"
      className="mx-window absolute right-0 bottom-full mb-2 z-[120] w-64 max-w-[calc(100vw-2rem)] p-3 text-[var(--mx-card-fg)]"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between mb-2">
        <span className="text-[11px] font-bold text-[var(--lumina-accent-text)]">
          🧠 Gedächtnis-Blöcke im Prompt
        </span>
        <button
          type="button"
          data-mx-ghost="true"
          onClick={(e) => {
            e.stopPropagation();
            onClose();
          }}
          className="mx-icon-ghost text-xs opacity-70 hover:opacity-100 px-1 font-bold"
          aria-label="Schließen"
        >
          ✕
        </button>
      </div>
      <div className="grid grid-cols-4 gap-1.5 mb-2">
        {MEMORY_LIMIT_OPTIONS.map((opt) => {
          const active = memoryBlocksLimit === opt;
          return (
            <button
              key={String(opt)}
              type="button"
              aria-pressed={active}
              data-active={active ? 'true' : undefined}
              onClick={(e) => {
                e.stopPropagation();
                onSelectLimit(opt);
              }}
              className="mx-btn px-2 py-1 text-[11px] font-bold transition-all"
            >
              {opt === 'all' ? 'Alle' : opt}
            </button>
          );
        })}
      </div>
      <p className="text-[10px] opacity-80 mb-2.5 leading-snug">
        {memoryBlocksLimit === 'all'
          ? 'Alle komprimierten Langzeit-Blöcke werden mitgesendet.'
          : memoryBlocksLimit === 0
          ? '0 alte Blöcke (nur Stil-Profil & Kurzzeit-Fenster – maximale Token-Ersparnis).'
          : `Nur die neuesten ${memoryBlocksLimit} Gedächtnis-Blöcke werden mitgesendet.`}
      </p>
      <button
        type="button"
        data-variant="accent-soft"
        onClick={(e) => {
          e.stopPropagation();
          onClose();
          onOpenMemoryInspector?.();
        }}
        className="mx-btn w-full py-1.5 px-2.5 text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors"
      >
        <span>🧠 Gedächtnis-Inspektor öffnen…</span>
      </button>
    </div>
  );
};