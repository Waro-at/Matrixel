import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Archive,
  ArchiveRestore,
  ArrowUpToLine,
  Bell,
  ChevronDown,
  ChevronUp,
  FileText,
  Maximize2,
  Minimize2,
  MoreVertical,
  Pencil,
  Trash2,
} from 'lucide-react';
import type { NoteCardColor } from '../../services/notesTodoStorage';
import { useTranslation } from '../../i18n/LanguageContext';
import { NoteColorSwatchPicker } from './noteColorGrammar';

function usePortalMenuPosition(open: boolean, close: () => void) {
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: -9999, left: -9999 });

  const updatePosition = useCallback(() => {
    const btn = triggerRef.current;
    const menu = menuRef.current;
    if (!btn || !menu) return;
    const rect = btn.getBoundingClientRect();
    const menuRect = menu.getBoundingClientRect();
    const menuWidth = menuRect.width || 224;
    const menuHeight = menuRect.height || 240;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 8;

    let left = rect.right - menuWidth;
    if (left < margin) left = margin;
    if (left + menuWidth > vw - margin) left = Math.max(margin, vw - menuWidth - margin);

    const spaceBelow = vh - rect.bottom;
    let top = rect.bottom + 6;
    if (spaceBelow < menuHeight + 12 && rect.top > menuHeight + 12) {
      top = rect.top - menuHeight - 6;
    } else if (top + menuHeight > vh - margin) {
      top = Math.max(margin, vh - menuHeight - margin);
    }

    setCoords({ top, left });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
    const raf = window.requestAnimationFrame(updatePosition);
    return () => window.cancelAnimationFrame(raf);
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (
        target &&
        !menuRef.current?.contains(target) &&
        !triggerRef.current?.contains(target)
      ) {
        close();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close();
      }
    };
    const handleScrollOrResize = (e: Event) => {
      if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) {
        return;
      }
      close();
    };

    document.addEventListener('mousedown', handlePointerDown, true);
    document.addEventListener('touchstart', handlePointerDown, true);
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown, true);
      document.removeEventListener('touchstart', handlePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [open, close]);

  return { triggerRef, menuRef, coords };
}

export interface TodoActionMenuProps {
  hasDue: boolean;
  hasDescription: boolean;
  isExpanded: boolean;
  onEdit: () => void;
  onToggleDuePicker: () => void;
  onToggleExpand: () => void;
  onMove: (dir: -1 | 1) => void;
  onDelete: () => void;
}

export const TodoActionMenu: React.FC<TodoActionMenuProps> = ({
  hasDue,
  hasDescription,
  onEdit,
  onToggleDuePicker,
  onToggleExpand,
  onMove,
  onDelete,
}) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const { triggerRef, menuRef, coords } = usePortalMenuPosition(open, close);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        data-mx-ghost="true"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        title={t('boardMenu.moreActions')}
        aria-label={t('boardMenu.moreActions')}
        aria-expanded={open}
        className="mx-icon-ghost p-1.5 rounded-full text-[var(--lumina-text-muted)] opacity-75 hover:opacity-100 hover:text-[var(--lumina-text)] transition-opacity shrink-0 cursor-pointer"
      >
        <MoreVertical className="w-4 h-4" />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            data-mx-modal="window"
            onClick={(e) => e.stopPropagation()}
            style={{ top: coords.top, left: coords.left }}
            className="mx-window fixed z-[260] min-w-[215px] p-1.5 shadow-xl text-xs select-none"
          >
            <button
              type="button"
              data-mx-ghost="true"
              onClick={() => {
                close();
                onEdit();
              }}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left text-[var(--lumina-text)] hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
            >
              <Pencil className="w-3.5 h-3.5 text-[var(--lumina-text-muted)] shrink-0" />
              <span>{t('boardMenu.edit')}</span>
            </button>

            <button
              type="button"
              data-mx-ghost="true"
              onClick={() => {
                close();
                onToggleDuePicker();
              }}
              className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left hover:bg-black/5 dark:hover:bg-white/10 transition-colors ${
                hasDue
                  ? 'text-violet-600 dark:text-violet-300 font-semibold'
                  : 'text-[var(--lumina-text)]'
              }`}
            >
              <Bell
                className={`w-3.5 h-3.5 shrink-0 ${
                  hasDue ? 'text-violet-500' : 'text-[var(--lumina-text-muted)]'
                }`}
              />
              <span>{t('boardMenu.reminder')}</span>
            </button>

            {hasDescription && (
              <button
                type="button"
                data-mx-ghost="true"
                onClick={() => {
                  close();
                  onToggleExpand();
                }}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left text-[var(--lumina-text)] hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
              >
                <FileText className="w-3.5 h-3.5 text-[var(--lumina-text-muted)] shrink-0" />
                <span>{t('boardMenu.toggleDetails')}</span>
              </button>
            )}

            <button
              type="button"
              data-mx-ghost="true"
              onClick={() => {
                close();
                onMove(-1);
              }}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left text-[var(--lumina-text)] hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
            >
              <ChevronUp className="w-3.5 h-3.5 text-[var(--lumina-text-muted)] shrink-0" />
              <span>{t('boardMenu.moveUp')}</span>
            </button>

            <button
              type="button"
              data-mx-ghost="true"
              onClick={() => {
                close();
                onMove(1);
              }}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left text-[var(--lumina-text)] hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
            >
              <ChevronDown className="w-3.5 h-3.5 text-[var(--lumina-text-muted)] shrink-0" />
              <span>{t('boardMenu.moveDown')}</span>
            </button>

            <div className="my-1 border-t border-[var(--lumina-border)]/50" />

            <button
              type="button"
              data-mx-ghost="true"
              onClick={() => {
                close();
                onDelete();
              }}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors font-medium"
            >
              <Trash2 className="w-3.5 h-3.5 shrink-0" />
              <span>{t('boardMenu.deleteTodo')}</span>
            </button>
          </div>,
          document.body
        )}
    </>
  );
};

export interface NoteActionMenuProps {
  currentColor: NoteCardColor;
  isCollapsed: boolean;
  isArchived: boolean;
  canMoveTop: boolean;
  onSelectColor: (color: NoteCardColor) => void;
  onEdit: () => void;
  onToggleCollapse: () => void;
  onMove: (dir: -1 | 1 | 'top') => void;
  onToggleArchive: () => void;
  onDelete: () => void;
}

export const NoteActionMenu: React.FC<NoteActionMenuProps> = ({
  currentColor,
  isCollapsed,
  isArchived,
  canMoveTop,
  onSelectColor,
  onEdit,
  onToggleCollapse,
  onMove,
  onToggleArchive,
  onDelete,
}) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const { triggerRef, menuRef, coords } = usePortalMenuPosition(open, close);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        data-mx-ghost="true"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        title={t('boardMenu.moreActions')}
        aria-label={t('boardMenu.moreActions')}
        aria-expanded={open}
        className="mx-icon-ghost p-1.5 rounded-full text-[var(--lumina-text-muted)] opacity-75 hover:opacity-100 hover:text-[var(--lumina-text)] transition-opacity shrink-0 cursor-pointer"
      >
        <MoreVertical className="w-4 h-4" />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            data-mx-modal="window"
            onClick={(e) => e.stopPropagation()}
            style={{ top: coords.top, left: coords.left }}
            className="mx-window fixed z-[260] min-w-[232px] p-1.5 shadow-xl text-xs select-none"
          >
            <div className="px-2.5 py-2 flex items-center justify-between gap-3 border-b border-[var(--lumina-border)]/50 mb-1">
              <span className="text-[11px] font-semibold text-[var(--lumina-text-muted)] shrink-0">
                {t('boardMenu.colorLabel')}
              </span>
              <NoteColorSwatchPicker
                value={currentColor}
                onSelect={(c) => {
                  onSelectColor(c);
                  close();
                }}
                size="md"
              />
            </div>

            <button
              type="button"
              data-mx-ghost="true"
              onClick={() => {
                close();
                onEdit();
              }}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left text-[var(--lumina-text)] hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
            >
              <Pencil className="w-3.5 h-3.5 text-[var(--lumina-text-muted)] shrink-0" />
              <span>{t('boardMenu.edit')}</span>
            </button>

            <button
              type="button"
              data-mx-ghost="true"
              onClick={() => {
                close();
                onToggleCollapse();
              }}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left text-[var(--lumina-text)] hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
            >
              {isCollapsed ? (
                <Maximize2 className="w-3.5 h-3.5 text-[var(--lumina-text-muted)] shrink-0" />
              ) : (
                <Minimize2 className="w-3.5 h-3.5 text-[var(--lumina-text-muted)] shrink-0" />
              )}
              <span>{isCollapsed ? t('boardMenu.expandNote') : t('boardMenu.collapseNote')}</span>
            </button>

            {canMoveTop && (
              <button
                type="button"
                data-mx-ghost="true"
                onClick={() => {
                  close();
                  onMove('top');
                }}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left text-[var(--lumina-text)] hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
              >
                <ArrowUpToLine className="w-3.5 h-3.5 text-[var(--lumina-text-muted)] shrink-0" />
                <span>{t('boardMenu.moveTop')}</span>
              </button>
            )}

            <button
              type="button"
              data-mx-ghost="true"
              onClick={() => {
                close();
                onMove(-1);
              }}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left text-[var(--lumina-text)] hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
            >
              <ChevronUp className="w-3.5 h-3.5 text-[var(--lumina-text-muted)] shrink-0" />
              <span>{t('boardMenu.moveUp')}</span>
            </button>

            <button
              type="button"
              data-mx-ghost="true"
              onClick={() => {
                close();
                onMove(1);
              }}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left text-[var(--lumina-text)] hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
            >
              <ChevronDown className="w-3.5 h-3.5 text-[var(--lumina-text-muted)] shrink-0" />
              <span>{t('boardMenu.moveDown')}</span>
            </button>

            <button
              type="button"
              data-mx-ghost="true"
              onClick={() => {
                close();
                onToggleArchive();
              }}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left text-[var(--lumina-text)] hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
            >
              {isArchived ? (
                <ArchiveRestore className="w-3.5 h-3.5 text-sky-500 shrink-0" />
              ) : (
                <Archive className="w-3.5 h-3.5 text-[var(--lumina-text-muted)] shrink-0" />
              )}
              <span>{isArchived ? t('boardMenu.unarchiveNote') : t('boardMenu.archiveNote')}</span>
            </button>

            <div className="my-1 border-t border-[var(--lumina-border)]/50" />

            <button
              type="button"
              data-mx-ghost="true"
              onClick={() => {
                close();
                onDelete();
              }}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors font-medium"
            >
              <Trash2 className="w-3.5 h-3.5 shrink-0" />
              <span>{t('boardMenu.deleteNote')}</span>
            </button>
          </div>,
          document.body
        )}
    </>
  );
};