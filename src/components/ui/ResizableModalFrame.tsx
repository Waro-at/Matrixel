import React, { useEffect, useRef, useState } from 'react';

interface StoredModalSize {
  width: number;
  heightPx?: number | null;
}

export interface ResizableModalFrameProps {
  storageKey: string;
  defaultWidth: number;
  minWidth?: number;
  maxWidth?: number;
  defaultHeightVh?: number;
  className?: string;
  role?: string;
  ariaLabel?: string;
  onClick?: React.MouseEventHandler<HTMLDivElement>;
  children: React.ReactNode;
}

const STORAGE_PREFIX = 'mx_modal_size_';

function loadStoredModalSize(storageKey: string, defaultWidth: number): StoredModalSize {
  if (typeof window === 'undefined') return { width: defaultWidth, heightPx: null };
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${storageKey}`);
    if (!raw) return { width: defaultWidth, heightPx: null };
    const parsed = JSON.parse(raw) as Partial<StoredModalSize>;
    const w = typeof parsed.width === 'number' && Number.isFinite(parsed.width) ? parsed.width : defaultWidth;
    const h =
      typeof parsed.heightPx === 'number' && Number.isFinite(parsed.heightPx) && parsed.heightPx >= 320
        ? parsed.heightPx
        : null;
    return { width: w, heightPx: h };
  } catch {
    return { width: defaultWidth, heightPx: null };
  }
}

function saveStoredModalSize(storageKey: string, size: StoredModalSize): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${storageKey}`, JSON.stringify(size));
  } catch {
    // Ignore storage quota errors
  }
}

export const ResizableModalFrame: React.FC<ResizableModalFrameProps> = ({
  storageKey,
  defaultWidth,
  minWidth = 420,
  maxWidth = 1240,
  defaultHeightVh = 90,
  className = '',
  role = 'dialog',
  ariaLabel,
  onClick,
  children,
}) => {
  const frameRef = useRef<HTMLDivElement>(null);
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 640 : true
  );
  const [size, setSize] = useState<StoredModalSize>(() => loadStoredModalSize(storageKey, defaultWidth));

  useEffect(() => {
    setSize(loadStoredModalSize(storageKey, defaultWidth));
  }, [storageKey, defaultWidth]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setIsDesktop(window.innerWidth >= 640);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const clampWidth = (w: number): number => {
    const vwCap = typeof window !== 'undefined' ? Math.max(minWidth, window.innerWidth - 32) : maxWidth;
    return Math.round(Math.min(Math.min(maxWidth, vwCap), Math.max(minWidth, w)));
  };

  const clampHeight = (h: number): number => {
    const vhCap = typeof window !== 'undefined' ? Math.max(360, window.innerHeight - 32) : 960;
    return Math.round(Math.min(vhCap, Math.max(360, h)));
  };

  const startResize = (mode: 'e' | 's' | 'se') => (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDesktop || !frameRef.current) return;
    e.preventDefault();
    e.stopPropagation();

    const rect = frameRef.current.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const startW = rect.width;
    const startH = rect.height;

    let latestSize: StoredModalSize = {
      width: clampWidth(startW),
      heightPx: size.heightPx ?? null,
    };

    const handleMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      // Da das Dialog-Fenster zentriert im Flex-Container steht, wächst die Breite symmetrisch (dx * 2)
      const nextWidth = mode === 'e' || mode === 'se' ? clampWidth(startW + dx * 2) : latestSize.width;
      const nextHeight =
        mode === 's' || mode === 'se' ? clampHeight(startH + dy * 2) : latestSize.heightPx ?? null;
      latestSize = { width: nextWidth, heightPx: nextHeight };
      setSize(latestSize);
    };

    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
      document.body.style.userSelect = '';
      saveStoredModalSize(storageKey, latestSize);
    };

    document.body.style.userSelect = 'none';
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
  };

  const handleResetSize = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const reset: StoredModalSize = { width: defaultWidth, heightPx: null };
    setSize(reset);
    saveStoredModalSize(storageKey, reset);
  };

  const desktopStyle: React.CSSProperties | undefined = isDesktop
    ? {
        width: `${clampWidth(size.width)}px`,
        maxWidth: 'calc(100vw - 2rem)',
        ...(size.heightPx
          ? {
              height: `${clampHeight(size.heightPx)}px`,
              maxHeight: 'calc(100vh - 2rem)',
            }
          : {
              maxHeight: `${defaultHeightVh}vh`,
            }),
      }
    : undefined;

  return (
    <div
      ref={frameRef}
      role={role}
      data-mx-modal="window"
      aria-modal="true"
      aria-label={ariaLabel}
      onClick={onClick}
      style={desktopStyle}
      className={`relative ${className}`}
    >
      {children}

      {isDesktop && (
        <>
          {/* Rechter Zieh-Rand */}
          <div
            aria-hidden="true"
            onPointerDown={startResize('e')}
            onDoubleClick={handleResetSize}
            className="hidden sm:block absolute top-3 bottom-5 right-0 w-2 cursor-ew-resize z-30 hover:bg-[var(--lumina-accent)]/20 transition-colors"
          />
          {/* Unterer Zieh-Rand */}
          <div
            aria-hidden="true"
            onPointerDown={startResize('s')}
            onDoubleClick={handleResetSize}
            className="hidden sm:block absolute left-4 right-5 bottom-0 h-2 cursor-ns-resize z-30 hover:bg-[var(--lumina-accent)]/20 transition-colors"
          />
          {/* Sichtbare rechte untere Zieh-Ecke (Doppelklick stellt Standardgröße wieder her) */}
          <div
            aria-hidden="true"
            onPointerDown={startResize('se')}
            onDoubleClick={handleResetSize}
            className="hidden sm:flex absolute right-0.5 bottom-0.5 w-5 h-5 items-end justify-end p-1 cursor-nwse-resize z-40 opacity-55 hover:opacity-100 text-[var(--lumina-accent-text)] transition-opacity select-none"
          >
            <svg viewBox="0 0 12 12" className="w-3 h-3 stroke-current" fill="none" strokeWidth="1.6" strokeLinecap="round">
              <path d="M11 3L3 11M11 7L7 11M11 10.5L10.5 11" />
            </svg>
          </div>
        </>
      )}
    </div>
  );
};