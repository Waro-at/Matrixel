import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface ActiveTip {
  text: string;
  x: number;
  y: number;
  above: boolean;
}

/**
 * Globale Design-Tooltip-Engine für Matrixel OS:
 * Verwandelt alle nativen [title]-Attribute automatisch in einheitliche,
 * zum aktiven Design passende Tooltips (--mx-tooltip-bg/fg/border/radius/font).
 */
export const MxGlobalTooltip: React.FC = () => {
  const [tip, setTip] = useState<ActiveTip | null>(null);
  const timerRef = useRef<number | null>(null);
  const currentElRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    // Auf reinen Touch-Geräten keine schwebenden Maus-Tooltips erzwingen
    if (typeof window === 'undefined') return;

    const restoreNativeTitle = (el: HTMLElement | null) => {
      if (!el) return;
      const stashed = el.getAttribute('data-mx-tip');
      if (stashed && !el.getAttribute('title')) {
        el.setAttribute('title', stashed);
      }
    };

    const clearTip = () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      restoreNativeTitle(currentElRef.current);
      currentElRef.current = null;
      setTip(null);
    };

    const handlePointerOver = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const target = (e.target as HTMLElement | null)?.closest?.('[title],[data-mx-tip]') as HTMLElement | null;
      if (!target) {
        clearTip();
        return;
      }
      if (target === currentElRef.current) return;

      clearTip();
      const rawTitle = target.getAttribute('title') || target.getAttribute('data-mx-tip') || '';
      const clean = rawTitle.trim();
      if (!clean) return;

      // Natives Browser-Tooltip unterdrücken & Text zwischenspeichern
      target.setAttribute('data-mx-tip', clean);
      target.removeAttribute('title');
      currentElRef.current = target;

      timerRef.current = window.setTimeout(() => {
        if (!currentElRef.current || !document.body.contains(currentElRef.current)) return;
        const rect = currentElRef.current.getBoundingClientRect();
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const maxW = 280;
        let x = rect.left + rect.width / 2;
        x = Math.max(maxW / 2 + 10, Math.min(vw - maxW / 2 - 10, x));
        const above = rect.bottom + 54 > vh && rect.top > 54;
        const y = above ? rect.top - 8 : rect.bottom + 8;
        setTip({ text: clean, x, y, above });
      }, 280);
    };

    const handlePointerDownOrScroll = () => clearTip();

    document.addEventListener('pointerover', handlePointerOver, true);
    document.addEventListener('pointerdown', handlePointerDownOrScroll, true);
    window.addEventListener('scroll', handlePointerDownOrScroll, true);
    window.addEventListener('blur', handlePointerDownOrScroll);

    return () => {
      clearTip();
      document.removeEventListener('pointerover', handlePointerOver, true);
      document.removeEventListener('pointerdown', handlePointerDownOrScroll, true);
      window.removeEventListener('scroll', handlePointerDownOrScroll, true);
      window.removeEventListener('blur', handlePointerDownOrScroll);
    };
  }, []);

  if (!tip || typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="tooltip"
      style={{
        position: 'fixed',
        left: `${tip.x}px`,
        top: `${tip.y}px`,
        transform: tip.above ? 'translate(-50%, -100%)' : 'translate(-50%, 0)',
        backgroundColor: 'var(--mx-tooltip-bg)',
        color: 'var(--mx-tooltip-fg)',
        borderColor: 'var(--mx-tooltip-border)',
        borderRadius: 'var(--mx-tooltip-radius, 12px)',
        boxShadow: 'var(--mx-tooltip-shadow)',
        fontFamily: 'var(--mx-font-sans, inherit)',
      }}
      className="z-[9995] pointer-events-none max-w-[280px] px-2.5 py-1.5 border text-[11.5px] font-medium leading-snug text-center backdrop-blur-md break-words"
    >
      {tip.text}
    </div>,
    document.body
  );
};
