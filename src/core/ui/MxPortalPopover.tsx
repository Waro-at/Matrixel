import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export interface MxPortalPopoverProps {
  isOpen: boolean;
  onClose: () => void;
  anchorRef: React.RefObject<HTMLElement | null>;
  width?: number | 'auto' | 'anchor';
  align?: 'left' | 'right';
  children: React.ReactNode;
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
  const [coords, setCoords] = useState<{
    top: number | null;
    bottom: number | null;
    left: number;
    maxHeight: number;
    fixedWidth: number | null;
    anchorWidth: number;
  }>({
    top: 56,
    bottom: null,
    left: 12,
    maxHeight: 480,
    fixedWidth: typeof width === 'number' ? width : null,
    anchorWidth: 180,
  });

  useLayoutEffect(() => {
    if (!isOpen) return;
    const updatePosition = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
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
        setCoords({ top: 56, bottom: null, left: pad, maxHeight: vh - 80, fixedWidth, anchorWidth });
        return;
      }

      let left = align === 'right' ? rect.right - measuredWidth : rect.left;
      if (left + measuredWidth > vw - pad) left = vw - measuredWidth - pad;
      if (left < pad) left = pad;

      const spaceBelow = vh - rect.bottom - pad - 8;
      const spaceAbove = rect.top - pad - 8;
      let top: number | null = rect.bottom + 6;
      let bottom: number | null = null;
      let maxHeight = Math.max(180, Math.min(540, spaceBelow));

      if (spaceBelow < 260 && spaceAbove > spaceBelow) {
        top = null;
        bottom = Math.max(pad, vh - rect.top + 6);
        maxHeight = Math.max(180, Math.min(520, spaceAbove));
      }
      setCoords({ top, bottom, left, maxHeight, fixedWidth, anchorWidth });
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [isOpen, anchorRef, width, align]);

  useEffect(() => {
    if (!isOpen) return;
    const handlePointer = (ev: MouseEvent) => {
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
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointer);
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
