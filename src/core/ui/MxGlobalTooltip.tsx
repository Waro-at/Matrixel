import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface ActiveTip {
  text: string;
  x: number;
  y: number;
  above: boolean;
}

function absorbNativeTitle(el: Element): void {
  const raw = el.getAttribute('title');
  if (raw === null) return;
  const clean = raw.trim();
  if (clean) {
    el.setAttribute('data-mx-tip', clean);
    if (!el.getAttribute('aria-label')) {
      el.setAttribute('aria-label', clean);
    }
  } else {
    el.removeAttribute('data-mx-tip');
  }
  el.removeAttribute('title');
}

function absorbSubtreeTitles(root: ParentNode): void {
  if (root instanceof Element && root.hasAttribute('title')) {
    absorbNativeTitle(root);
  }
  root.querySelectorAll?.('[title]').forEach(absorbNativeTitle);
}

/**
 * Globale Design-Tooltip-Engine für Matrixel OS:
 * Überführt alle nativen [title]-Attribute dauerhaft in data-mx-tip,
 * sodass der Browser niemals eigene ungestylte Doppel-Tooltips darüberlegt.
 */
export const MxGlobalTooltip: React.FC = () => {
  const [tip, setTip] = useState<ActiveTip | null>(null);
  const timerRef = useRef<number | null>(null);
  const currentElRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    absorbSubtreeTitles(document.body);

    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.type === 'attributes' && m.attributeName === 'title' && m.target instanceof Element) {
          absorbNativeTitle(m.target);
        } else if (m.type === 'childList') {
          m.addedNodes.forEach((n) => {
            if (n instanceof Element) absorbSubtreeTitles(n);
          });
        }
      }
    });
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['title'],
    });

    const clearTip = () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      currentElRef.current = null;
      setTip(null);
    };

    const handlePointerOver = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const rawTarget = e.target as HTMLElement | null;
      if (rawTarget) absorbSubtreeTitles(rawTarget);
      const target = rawTarget?.closest?.('[data-mx-tip],[title]') as HTMLElement | null;
      if (!target) {
        clearTip();
        return;
      }
      if (target.hasAttribute('title')) absorbNativeTitle(target);
      if (target === currentElRef.current) return;

      clearTip();
      const clean = (target.getAttribute('data-mx-tip') || '').trim();
      if (!clean) return;

      currentElRef.current = target;
      timerRef.current = window.setTimeout(() => {
        if (!currentElRef.current || !document.body.contains(currentElRef.current)) return;
        const rect = currentElRef.current.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) return;
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const maxW = 280;
        let x = rect.left + rect.width / 2;
        x = Math.max(maxW / 2 + 10, Math.min(vw - maxW / 2 - 10, x));
        const above = rect.bottom + 54 > vh && rect.top > 54;
        const y = above ? rect.top - 8 : rect.bottom + 8;
        setTip({ text: clean, x, y, above });
      }, 260);
    };

    const handlePointerOut = (e: PointerEvent) => {
      if (!currentElRef.current) return;
      const related = e.relatedTarget as Node | null;
      if (related && currentElRef.current.contains(related)) return;
      clearTip();
    };

    const handlePointerDownOrScroll = () => clearTip();

    document.addEventListener('pointerover', handlePointerOver, true);
    document.addEventListener('pointerout', handlePointerOut, true);
    document.addEventListener('pointerdown', handlePointerDownOrScroll, true);
    window.addEventListener('scroll', handlePointerDownOrScroll, true);
    window.addEventListener('blur', handlePointerDownOrScroll);

    return () => {
      clearTip();
      observer.disconnect();
      document.removeEventListener('pointerover', handlePointerOver, true);
      document.removeEventListener('pointerout', handlePointerOut, true);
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
        zIndex: 99999,
        maxWidth: '280px',
        pointerEvents: 'none',
      }}
      className="mx-tooltip px-2.5 py-1.5 text-[11.5px] font-medium leading-snug text-center break-words select-none transition-opacity duration-100"
    >
      {tip.text}
    </div>,
    document.body
  );
};
