import React from 'react';
import { MxPortalPopover } from './MxPortalPopover';

export interface MxMenuItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  active?: boolean;
  danger?: boolean;
  accent?: boolean;
  dividerBefore?: boolean;
  onSelect: () => void;
}

export interface MxMenuPopoverProps {
  isOpen: boolean;
  onClose: () => void;
  anchorRef: React.RefObject<HTMLElement | null>;
  headerSlot?: React.ReactNode;
  items: MxMenuItem[];
  width?: number;
  align?: 'left' | 'right';
}

export const MxMenuPopover: React.FC<MxMenuPopoverProps> = ({
  isOpen,
  onClose,
  anchorRef,
  headerSlot,
  items,
  width = 236,
  align = 'right',
}) => {
  return (
    <MxPortalPopover
      isOpen={isOpen}
      onClose={onClose}
      anchorRef={anchorRef}
      width={width}
      align={align}
    >
      <div className="space-y-0.5 text-xs select-none" onClick={(e) => e.stopPropagation()}>
        {headerSlot && (
          <div
            className="px-2 py-1.5 mb-1 border-b"
            style={{ borderColor: 'var(--mx-card-border)' }}
          >
            {headerSlot}
          </div>
        )}
        {items.map((item) => (
          <React.Fragment key={item.id}>
            {item.dividerBefore && (
              <div
                className="my-1 border-t"
                style={{ borderColor: 'var(--mx-card-border)' }}
              />
            )}
            <button
              type="button"
              onClick={() => {
                onClose();
                item.onSelect();
              }}
              className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left transition-colors cursor-pointer ${
                item.danger
                  ? 'text-rose-600 dark:text-rose-400 hover:bg-rose-500/12 font-medium'
                  : item.active || item.accent
                  ? 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-soft-fg)] font-semibold'
                  : 'hover:bg-black/6 dark:hover:bg-white/8'
              }`}
              style={
                !item.danger && !item.active && !item.accent
                  ? { color: 'var(--mx-card-fg)' }
                  : undefined
              }
            >
              {item.icon && <span className="shrink-0 opacity-80">{item.icon}</span>}
              <span className="truncate">{item.label}</span>
            </button>
          </React.Fragment>
        ))}
      </div>
    </MxPortalPopover>
  );
};
