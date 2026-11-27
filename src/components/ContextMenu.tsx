import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from '../i18n/LanguageContext';

export interface ContextMenuItem {
  id: string;
  label: string;
  hint?: string;
  icon?: React.ReactNode;
  onSelect: () => void;
  destructive?: boolean;
  disabled?: boolean;
  dividerBefore?: boolean;
}

export interface ContextMenuState {
  x: number;
  y: number;
  title?: string;
  subtitle?: string;
  mode?: 'auto' | 'cursor' | 'sheet';
  items: ContextMenuItem[];
}

interface ContextMenuProps {
  menu: ContextMenuState | null;
  onClose: () => void;
}

export const ContextMenu: React.FC<ContextMenuProps> = ({ menu, onClose }) => {
  const { t } = useTranslation();
  const menuRef = useRef<HTMLDivElement>(null);
  const openedAtRef = useRef<number>(0);
  const [position, setPosition] = useState<{ left: number; top: number }>({
    left: 0,
    top: 0,
  });

  const isMobileSheet = Boolean(
    menu &&
      (menu.mode === 'sheet' ||
        (menu.mode !== 'cursor' && typeof window !== 'undefined' && window.innerWidth < 640))
  );

  useLayoutEffect(() => {
    if (!menu) return;
    openedAtRef.current = Date.now();
    if (isMobileSheet || !menuRef.current) return;

    const rect = menuRef.current.getBoundingClientRect();
    const pad = 12;
    const maxLeft = Math.max(pad, window.innerWidth - rect.width - pad);
    const maxTop = Math.max(pad, window.innerHeight - rect.height - pad);
    setPosition({
      left: Math.min(Math.max(pad, menu.x), maxLeft),
      top: Math.min(Math.max(pad, menu.y), maxTop),
    });
  }, [menu, isMobileSheet]);

  useEffect(() => {
    if (!menu) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }

      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const container = menuRef.current;
        if (!container) return;
        const buttons = Array.from(
          container.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]:not(:disabled)')
        );
        if (buttons.length === 0) return;
        const activeIdx = buttons.findIndex((b) => b === document.activeElement);
        const delta = e.key === 'ArrowDown' ? 1 : -1;
        const nextIdx =
          activeIdx === -1
            ? delta > 0
              ? 0
              : buttons.length - 1
            : (activeIdx + delta + buttons.length) % buttons.length;
        buttons[nextIdx]?.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [menu, onClose]);

  if (!menu || typeof document === 'undefined') return null;

  const menuBody = (
    <div
      ref={menuRef}
      role="menu"
      aria-label={menu.title || t('messageList.moreOptionsTitle')}
      onMouseDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
      style={
        isMobileSheet
          ? undefined
          : {
              left: `${position.left}px`,
              top: `${position.top}px`,
            }
      }
      className={
        isMobileSheet
          ? 'w-full max-w-lg mx-auto rounded-t-3xl bg-[var(--lumina-surface-elevated)] border-t border-black/10 dark:border-white/12 shadow-2xl px-3 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]'
          : 'fixed z-[80] w-64 rounded-2xl bg-[var(--lumina-surface-elevated)] border border-black/10 dark:border-white/12 shadow-2xl p-1.5 backdrop-blur-md'
      }
    >
      {isMobileSheet && (
        <div className="w-10 h-1 rounded-full bg-black/20 dark:bg-white/25 mx-auto mb-2.5" />
      )}

      {(menu.title || menu.subtitle) && (
        <div className="px-3 py-2 mb-1 border-b border-black/8 dark:border-white/8">
          {menu.title && (
            <div className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] truncate">
              {menu.title}
            </div>
          )}
          {menu.subtitle && (
            <div className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] truncate mt-0.5">
              {menu.subtitle}
            </div>
          )}
        </div>
      )}

      <div className="space-y-0.5 max-h-[65vh] overflow-y-auto">
        {menu.items.map((item) => (
          <React.Fragment key={item.id}>
            {item.dividerBefore && (
              <div className="my-1 border-t border-black/8 dark:border-white/8" />
            )}
            <button
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onClick={() => {
                if (item.disabled) return;
                onClose();
                item.onSelect();
              }}
              className={`w-full flex items-center justify-between gap-2.5 rounded-xl px-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--lumina-accent)] ${
                isMobileSheet ? 'min-h-[48px] text-sm' : 'min-h-[38px] text-[13px]'
              } ${
                item.disabled
                  ? 'opacity-45 cursor-not-allowed text-[#5F6368] dark:text-[#9AA0A6]'
                  : item.destructive
                  ? 'text-rose-600 dark:text-rose-400 hover:bg-rose-500/12 focus-visible:bg-rose-500/12'
                  : 'text-[#1F1F1F] dark:text-[#E3E3E3] hover:bg-[var(--lumina-accent-soft)]/70 hover:text-[var(--lumina-accent-soft-fg)] focus-visible:bg-[var(--lumina-accent-soft)]/70'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                {item.icon && <span className="shrink-0 opacity-85">{item.icon}</span>}
                <span className="font-medium truncate">{item.label}</span>
              </span>
              {item.hint && (
                <span className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] shrink-0 font-mono">
                  {item.hint}
                </span>
              )}
            </button>
          </React.Fragment>
        ))}
      </div>
    </div>
  );

  return createPortal(
    <div
      className={`fixed inset-0 z-[75] ${
        isMobileSheet
          ? 'bg-black/45 backdrop-blur-xs flex items-end justify-center'
          : 'bg-transparent'
      }`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        if (e.target === e.currentTarget && Date.now() - openedAtRef.current > 400) {
          onClose();
        }
      }}
    >
      {menuBody}
    </div>,
    document.body
  );
};
