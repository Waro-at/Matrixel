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
      data-shape="circle"
      style={
        Capacitor.isNativePlatform()
          ? { top: 'max(2.1rem, calc(env(safe-area-inset-top, 0px) + 0.45rem))' }
          : { top: 'max(0.5rem, calc(env(safe-area-inset-top, 0px) + 0.35rem))' }
      }
      className={`mx-window mx-btn fixed ${
        rightPanelOpen ? 'right-[415px]' : 'right-2.5'
      } z-[90] w-8 h-8 flex items-center justify-center rounded-full border border-black/15 dark:border-white/20 backdrop-blur-md hover:scale-105 shadow-lg transition-all cursor-pointer`}
      title={title || label}
      aria-label={label}
    >
      <ChevronDown className="w-4 h-4 text-[var(--lumina-accent)] shrink-0" />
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
        className="min-h-[34px] min-w-[30px] flex items-center justify-center rounded-xl text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)] hover:bg-black/6 dark:hover:bg-white/10 transition-colors cursor-pointer"
        title={title}
        aria-label={title}
      >
        <ChevronUp className="w-4 h-4 shrink-0" />
      </button>
    </div>
  );
};
