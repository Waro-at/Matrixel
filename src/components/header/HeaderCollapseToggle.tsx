import React from 'react';
import { Capacitor } from '@capacitor/core';
import { ChevronDown, ChevronUp } from 'lucide-react';

export interface HeaderRestoreFloatingBtnProps {
  onRestore: () => void;
  rightPanelOpen: boolean;
  label: string;
  title: string;
}

export const HeaderRestoreFloatingBtn: React.FC<HeaderRestoreFloatingBtnProps> = ({
  onRestore,
  rightPanelOpen,
  label,
  title,
}) => {
  return (
    <button
      type="button"
      onClick={onRestore}
      data-shape="pill"
      style={
        Capacitor.isNativePlatform()
          ? { top: 'max(2.35rem, calc(env(safe-area-inset-top, 0px) + 0.75rem))' }
          : { top: 'max(0.75rem, calc(env(safe-area-inset-top, 0px) + 0.5rem))' }
      }
      className={`mx-window mx-btn fixed ${
        Capacitor.isNativePlatform() ? 'top-9' : 'top-9 sm:top-3'
      } ${
        rightPanelOpen ? 'right-[415px]' : 'right-3'
      } z-[90] flex items-center gap-1.5 px-3.5 py-1.5 rounded-full backdrop-blur-md text-xs font-bold hover:scale-105 shadow-lg transition-all cursor-pointer`}
      title={title}
      aria-label={title}
    >
      <ChevronDown className="w-4 h-4 text-[var(--lumina-accent)] shrink-0" />
      <span>{label}</span>
    </button>
  );
};

export interface HeaderCollapseEdgeBtnProps {
  onCollapse: () => void;
  title: string;
}

export const HeaderCollapseEdgeBtn: React.FC<HeaderCollapseEdgeBtnProps> = ({
  onCollapse,
  title,
}) => {
  return (
    <div className="flex items-center border-l border-current/15 pl-1.5 ml-1 shrink-0">
      <button
        data-mx-hdr-btn="true"
        type="button"
        onClick={onCollapse}
        className="min-h-[36px] min-w-[32px] flex items-center justify-center rounded-xl text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)] hover:bg-black/6 dark:hover:bg-white/10 transition-colors cursor-pointer"
        title={title}
        aria-label={title}
      >
        <ChevronUp className="w-4 h-4 shrink-0" />
      </button>
    </div>
  );
};