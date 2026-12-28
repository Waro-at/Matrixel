import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export interface MxPortalPopoverProps {
  isOpen: boolean;
  onClose: () => void;
  anchorRef: React.RefObject<HTMLElement | null>;
  width?: number | 'auto' | 'anchor';
  align?: 'left' | 'right';
  children: React.ReactNode;
}

interface PopoverCoords {
  top: number | null;
  bottom: number | null;
  left: number;
  maxHeight: number;
  fixedWidth: number | null;
  anchorWidth: number;
}

export const MxPortalPopover: React.FC<MxPortalPopoverProps> = ({
  isOpen,
  onClose,
  anchorRef,
  width = 340,
  align = 'left',
  children,
}) => {
  const panelRef = useRef<HTMLDivElement | null>(null);

  const measureCoords = useCallback((): PopoverCoords => {
    if (typeof window === 'undefined') {
      return {
        top: 56,
        bottom: null,
        left: 12,
        maxHeight: 420,
        fixedWidth: typeof width === 'number' ? width : null,
        anchorWidth: 180,
      };
    }
    const vv = window.visualViewport;
    const vw = vv ? vv.width : window.innerWidth;
    const vh = vv ? vv.height : window.innerHeight;
    const vvTop = vv ? vv.offsetTop : 0;
    const vvLeft = vv ? vv.offsetLeft : 0;
    const fullVh = window.innerHeight;
    const pad = 10;

    const anchor = anchorRef.current;
    const rect = anchor ? anchor.getBoundingClientRect() : null;
    const anchorWidth = rect ? Math.min(rect.width, vw - pad * 2) : 180;

    let fixedWidth: number | null = null;
    let measuredWidth: number;

    if (typeof width === 'number') {
      fixedWidth = Math.min(width, vw - pad * 2);
      measuredWidth = fixedWidth;
    } else if (width === 'anchor') {
      fixedWidth = Math.min(Math.max(anchorWidth, 120), vw - pad * 2);
      measuredWidth = fixedWidth;
    } else {
      fixedWidth = null;
      const naturalWidth = panelRef.current?.offsetWidth ?? anchorWidth;
      measuredWidth = Math.min(Math.max(naturalWidth, anchorWidth), vw - pad * 2);
    }

    if (!rect) {
      return {
        top: vvTop + 56,
        bottom: null,
        left: vvLeft + pad,
        maxHeight: Math.max(180, vh - 80),
        fixedWidth,
        anchorWidth,
      };
    }

    let left = align === 'right' ? rect.right - measuredWidth : rect.left;
    if (left + measuredWidth > vvLeft + vw - pad) left = vvLeft + vw - measuredWidth - pad;
    if (left < vvLeft + pad) left = vvLeft + pad;

    const visibleBottom = vvTop + vh;
    const spaceBelow = visibleBottom - rect.bottom - pad - 8;
    const spaceAbove = rect.top - vvTop - pad - 8;
    let top: number | null = rect.bottom + 6;
    let bottom: number | null = null;
    let maxHeight = Math.max(160, Math.min(540, spaceBelow));

    if (spaceBelow < 230 && spaceAbove > spaceBelow) {
      top = null;
      bottom = Math.max(pad, fullVh - rect.top + 6);
      maxHeight = Math.max(160, Math.min(520, spaceAbove));
    } else if (top !== null && top < vvTop + pad) {
      top = vvTop + pad;
      maxHeight = Math.max(160, Math.min(540, visibleBottom - top - pad));
    }

    return { top, bottom, left, maxHeight, fixedWidth, anchorWidth };
  }, [anchorRef, width, align]);

  const [coords, setCoords] = useState<PopoverCoords>(() => measureCoords());

  useLayoutEffect(() => {
    if (!isOpen) return;
    const updatePosition = () => setCoords(measureCoords());
    updatePosition();
    const vv = window.visualViewport;
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    vv?.addEventListener('resize', updatePosition);
    vv?.addEventListener('scroll', updatePosition);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
      vv?.removeEventListener('resize', updatePosition);
      vv?.removeEventListener('scroll', updatePosition);
    };
  }, [isOpen, measureCoords]);

  useEffect(() => {
    if (!isOpen) return;
    const handlePointer = (ev: MouseEvent | TouchEvent) => {
      const target = ev.target as HTMLElement | null;
      if (!target) return;
      if (panelRef.current?.contains(target)) return;
      if (anchorRef.current?.contains(target)) return;
      if (target.closest?.('[data-mx-portal-popover="true"]')) return;
      onClose();
    };
    const handleKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', handlePointer);
    document.addEventListener('touchstart', handlePointer, { passive: true });
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointer);
      document.removeEventListener('touchstart', handlePointer);
      document.removeEventListener('keydown', handleKey);
    };
  }, [isOpen, onClose, anchorRef]);

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      ref={panelRef}
      data-mx-modal="window"
      data-mx-portal-popover="true"
      onMouseDown={(e) => e.stopPropagation()}
      style={{
        position: 'fixed',
        ...(coords.bottom !== null ? { bottom: `${coords.bottom}px` } : { top: `${coords.top ?? 56}px` }),
        left: `${coords.left}px`,
        ...(coords.fixedWidth !== null
          ? { width: `${coords.fixedWidth}px` }
          : {
              width: 'max-content',
              minWidth: `${Math.max(coords.anchorWidth, 120)}px`,
              maxWidth: 'min(var(--mx-popover-max-width, 24rem), calc(100vw - 20px))',
            }),
        maxHeight: `${coords.maxHeight}px`,
        backgroundColor: 'var(--mx-card-bg)',
        color: 'var(--mx-card-fg)',
        borderColor: 'var(--mx-card-border)',
      }}
      className="z-[140] rounded-2xl border shadow-2xl p-2.5 flex flex-col overflow-hidden"
    >
      {children}
    </div>,
    document.body
  );
};
