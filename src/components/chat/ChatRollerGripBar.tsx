import { Capacitor } from '@capacitor/core';
import React from 'react';

export interface ChatRollerRestorePillProps {
  onRestore: () => void;
  label: string;
  title: string;
}

export const ChatRollerRestorePill: React.FC<ChatRollerRestorePillProps> = ({
  onRestore,
  label,
  title,
}) => {
  const [hovered, setHovered] = React.useState(false);

  const isNative = Capacitor.isNativePlatform();
  return (
    <div
      style={
        isNative
          ? { bottom: 'calc(max(env(safe-area-inset-bottom, 0px), 48px) + 10px)' }
          : undefined
      }
      className="absolute bottom-3 sm:bottom-2 left-0 right-0 z-30 flex items-center justify-center pointer-events-none"
    >
      <div
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        className="pointer-events-auto flex flex-col items-center justify-end px-5 pt-2.5 pb-1.5"
      >
        {hovered ? (
          <button
            type="button"
            onClick={onRestore}
            title={title}
            data-shape="pill"
            className="mx-btn group flex items-center gap-2 rounded-full pl-2 pr-3.5 py-1 shadow-[0_8px_28px_rgba(0,0,0,0.5)] hover:scale-105 transition-all font-bold text-xs cursor-pointer"
          >
            <span className="mx-roller-sphere w-7 h-7 flex items-center justify-center text-sm font-black transition-all">
              ↑
            </span>
            <span>{label}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onRestore}
            onFocus={() => setHovered(true)}
            title={title}
            aria-label={title}
            className="group flex flex-col items-center gap-1 cursor-pointer py-2 px-5 rounded-full bg-black/10 dark:bg-black/25 backdrop-blur-md border border-[var(--lumina-accent)]/35 shadow-sm focus:outline-none active:scale-95 transition-transform"
          >
            <span className="text-[10px] leading-none font-bold text-[var(--lumina-accent)]/75 select-none">
              ⌃
            </span>
            <span className="h-2 w-24 rounded-full bg-[var(--lumina-accent)]/85 shadow-[0_0_12px_var(--lumina-accent)] transition-all" />
          </button>
        )}
      </div>
    </div>
  );
};

export interface ChatRollerGripBarProps {
  heightPct: number;
  statusLabel: string;
  expandTitle: string;
  collapseTitle: string;
  onDragResize: (nextHeightPct: number, shouldCollapse: boolean) => void;
  onStepHeight: () => void;
  onCollapse: () => void;
}

export const ChatRollerGripBar: React.FC<ChatRollerGripBarProps> = ({
  heightPct,
  statusLabel,
  expandTitle,
  collapseTitle,
  onDragResize,
  onStepHeight,
  onCollapse,
}) => {
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    const startY = e.clientY;
    const startH = heightPct;
    const vh = window.innerHeight || 900;
    const onMove = (me: PointerEvent) => {
      const deltaPct = ((startY - me.clientY) / vh) * 100;
      const next = Math.max(18, Math.min(100, Math.round(startH + deltaPct)));
      onDragResize(next, next <= 20);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <div
      onPointerDown={handlePointerDown}
      className="shrink-0 flex items-center justify-between px-4 py-1.5 cursor-ns-resize select-none border-b border-gray-200/60 dark:border-gray-800/70 bg-white/50 dark:bg-gray-900/50 rounded-t-3xl"
    >
      <span className="text-[11px] font-semibold text-gray-600 dark:text-gray-300 truncate pr-2">
        {statusLabel}
      </span>
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onStepHeight}
          title={expandTitle}
          aria-label={expandTitle}
          className="mx-roller-sphere w-7 h-7 flex items-center justify-center font-black text-sm transition-all cursor-pointer hover:scale-105"
        >
          ↑
        </button>
        <button
          type="button"
          onClick={onCollapse}
          title={collapseTitle}
          aria-label={collapseTitle}
          className="mx-roller-sphere w-7 h-7 flex items-center justify-center font-black text-sm transition-all cursor-pointer hover:scale-105"
        >
          ↓
        </button>
      </div>
    </div>
  );
};