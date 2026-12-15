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
  return (
    <div className="absolute bottom-3 left-0 right-0 z-30 flex items-center justify-center gap-2 pointer-events-none">
      <button
        type="button"
        onClick={onRestore}
        title={title}
        data-shape="pill"
        className="mx-btn pointer-events-auto group flex items-center gap-2.5 rounded-full pl-2 pr-4 py-1.5 shadow-[0_8px_30px_rgba(0,0,0,0.45)] hover:scale-105 transition font-bold text-xs cursor-pointer"
      >
        <span className="mx-roller-sphere w-8 h-8 flex items-center justify-center text-base font-black transition-all">
          ↑
        </span>
        <span>{label}</span>
      </button>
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