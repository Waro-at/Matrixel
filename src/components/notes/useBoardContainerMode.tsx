import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { TodoImageAttachment } from '../../services/notesTodoStorage';

/**
 * Misst per ResizeObserver die echte Spalten-/Fensterbreite des To-Do-Boards
 * (unabhängig von der Monitorbreite!) und schaltet im schmalen Seiten-Dock
 * automatisch zwischen Reiter-Ansicht (Aufgaben | Notizen) und 2-Spalten-Ansicht um.
 */
export function useBoardContainerMode(
  isOpen: boolean,
  mobileSection: 'both' | 'todos' | 'notes',
  setMobileSection: (next: 'both' | 'todos' | 'notes') => void
) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState<number>(0);
  const wasCompactRef = useRef<boolean | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;

    const updateWidth = (w: number) => {
      const rounded = Math.round(w);
      if (rounded <= 0) return;
      setContainerWidth(rounded);
      const nowCompact = rounded < 780;
      if (wasCompactRef.current !== nowCompact) {
        wasCompactRef.current = nowCompact;
        if (nowCompact && mobileSection === 'both') {
          setMobileSection('todos');
        } else if (!nowCompact && mobileSection !== 'both') {
          setMobileSection('both');
        }
      }
    };

    updateWidth(el.getBoundingClientRect().width);
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        updateWidth(entry.contentRect.width);
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [isOpen, mobileSection, setMobileSection]);

  const isCompactColumn = containerWidth > 0 && containerWidth < 780;
  return { containerRef, isCompactColumn };
}

export const BoardAttachmentLightbox: React.FC<{
  attachment: TodoImageAttachment | null;
  onClose: () => void;
}> = ({ attachment, onClose }) => {
  if (!attachment) return null;
  return (
    <div
      className="fixed inset-0 z-[220] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="relative max-w-4xl max-h-[88vh] flex flex-col items-center gap-2"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-full flex items-center justify-between gap-3 px-3 py-1.5 rounded-full bg-[var(--lumina-surface)] text-[var(--lumina-text)] text-xs font-medium shadow-lg">
          <span className="truncate">{attachment.name}</span>
          <button
            type="button"
            onClick={onClose}
            title="Vorschau schließen"
            className="p-1 rounded-full hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <img
          src={attachment.dataUrl}
          alt={attachment.name}
          className="max-w-full max-h-[80vh] rounded-2xl object-contain shadow-2xl border border-white/15"
        />
      </div>
    </div>
  );
};
