import React, { useRef, useState } from 'react';
import { Settings } from 'lucide-react';
import { Capacitor } from '@capacitor/core';

export interface SettingsCeilingPullTabProps {
  isOpen: boolean;
  isLivingRoom: boolean;
  onPullOpen: () => void;
}

export const SettingsCeilingPullTab: React.FC<SettingsCeilingPullTabProps> = ({
  isOpen,
  isLivingRoom,
  onPullOpen,
}) => {
  const startYRef = useRef<number | null>(null);
  const openedDuringDragRef = useRef(false);
  const [pullOffset, setPullOffset] = useState(0);

  if (isOpen) return null;

  const isNativeMobile =
    Capacitor.isNativePlatform() ||
    (typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent));

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    startYRef.current = e.clientY;
    openedDuringDragRef.current = false;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore pointer capture errors
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (startYRef.current === null || openedDuringDragRef.current) return;
    const deltaY = e.clientY - startYRef.current;
    if (deltaY > 0) {
      setPullOffset(Math.min(24, deltaY * 0.6));
    }
    if (deltaY >= 14) {
      openedDuringDragRef.current = true;
      startYRef.current = null;
      setPullOffset(0);
      onPullOpen();
    }
  };

  const handlePointerUp = () => {
    startYRef.current = null;
    setPullOffset(0);
  };

  return (
    <div
      style={
        isNativeMobile
          ? { top: 'max(1.65rem, env(safe-area-inset-top, 0px))' }
          : { top: 0 }
      }
      className="hidden md:block fixed left-1/2 -translate-x-1/2 z-[55] pointer-events-none select-none"
    >
      <button
        type="button"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onClick={() => {
          if (!openedDuringDragRef.current) {
            onPullOpen();
          }
        }}
        title="Einstellungen herunterziehen"
        aria-label="Einstellungen-Rollo herunterziehen"
        style={{
          transform: pullOffset > 0 ? `translateY(${pullOffset}px)` : undefined,
        }}
        className={`group pointer-events-auto touch-none relative flex flex-col items-center justify-end ${
          isNativeMobile ? 'w-16 h-7' : 'w-14 h-5 hover:h-7'
        } rounded-b-full overflow-hidden transition-all duration-300 cursor-grab active:cursor-grabbing ${
          isLivingRoom
            ? 'bg-white/75 dark:bg-white/15 backdrop-blur-xl border-x border-b border-white/80 dark:border-white/25 shadow-[0_4px_16px_rgba(0,0,0,0.16)] hover:shadow-[0_6px_22px_rgba(56,189,248,0.35)]'
            : 'bg-[color-mix(in_srgb,var(--lumina-surface,#080c12)_90%,#000000)] backdrop-blur-xl border-x border-b border-[var(--lumina-accent)]/50 shadow-[0_4px_18px_rgba(0,0,0,0.5)]'
        }`}
      >
        <Settings
          style={{
            transform: pullOffset > 0 ? `rotate(${Math.round(pullOffset * 4)}deg)` : undefined,
          }}
          className={`${
            isNativeMobile ? 'w-6 h-6 -mt-3 mb-1' : 'w-5 h-5 -mt-3.5 mb-0.5'
          } text-[#5F6368] dark:text-[#CBD5E1] opacity-85 group-hover:opacity-100 group-hover:text-[var(--lumina-accent)] group-hover:rotate-45 transition-all duration-300 shrink-0`}
        />
      </button>
    </div>
  );
};
