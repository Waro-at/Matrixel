import React, { useRef, useState } from 'react';
import {
  ArrowRightLeft,
  ImagePlus,
  Palette,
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
import { MxMenuPopover, type MxMenuItem } from '../../core/ui/MxMenuPopover';

export interface TodoActionMenuProps {
  hasDue: boolean;
  hasDescription: boolean;
  isExpanded: boolean;
  onEdit: () => void;
  onToggleDuePicker: () => void;
  onToggleExpand: () => void;
  onMove: (dir: -1 | 1) => void;
  onConvertToNote?: () => void;
  onAttachImage?: () => void;
  onAttachFromSketch?: () => void;
  onDelete: () => void;
}

export const TodoActionMenu: React.FC<TodoActionMenuProps> = ({
  hasDue,
  hasDescription,
  onEdit,
  onToggleDuePicker,
  onToggleExpand,
  onMove,
  onConvertToNote,
  onAttachImage,
  onAttachFromSketch,
  onDelete,
}) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const items: MxMenuItem[] = [
    {
      id: 'edit',
      label: t('boardMenu.edit'),
      icon: <Pencil className="w-3.5 h-3.5" />,
      onSelect: onEdit,
    },
    {
      id: 'reminder',
      label: t('boardMenu.reminder'),
      icon: <Bell className="w-3.5 h-3.5" />,
      accent: hasDue,
      onSelect: onToggleDuePicker,
    },
    ...(hasDescription
      ? [
          {
            id: 'details',
            label: t('boardMenu.toggleDetails'),
            icon: <FileText className="w-3.5 h-3.5" />,
            onSelect: onToggleExpand,
          },
        ]
      : []),
    {
      id: 'up',
      label: t('boardMenu.moveUp'),
      icon: <ChevronUp className="w-3.5 h-3.5" />,
      onSelect: () => onMove(-1),
    },
    {
      id: 'down',
      label: t('boardMenu.moveDown'),
      icon: <ChevronDown className="w-3.5 h-3.5" />,
      onSelect: () => onMove(1),
    },
    ...(onAttachImage
      ? [
          {
            id: 'attach-img',
            label: '🖼️ Bild / Screenshot anhängen',
            icon: <ImagePlus className="w-3.5 h-3.5" />,
            onSelect: onAttachImage,
          },
        ]
      : []),
    ...(onAttachFromSketch
      ? [
          {
            id: 'attach-sketch',
            label: '🎨 Aus Skizzenbrett einfügen',
            icon: <Palette className="w-3.5 h-3.5" />,
            onSelect: onAttachFromSketch,
          },
        ]
      : []),
    ...(onConvertToNote
      ? [
          {
            id: 'to-note',
            label: '📌 In Notiz-Kärtchen umwandeln',
            icon: <ArrowRightLeft className="w-3.5 h-3.5" />,
            onSelect: onConvertToNote,
          },
        ]
      : []),
    {
      id: 'delete',
      label: t('boardMenu.deleteTodo'),
      icon: <Trash2 className="w-3.5 h-3.5" />,
      danger: true,
      dividerBefore: true,
      onSelect: onDelete,
    },
  ];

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
        className="mx-icon-ghost p-1.5 rounded-full opacity-75 hover:opacity-100 transition-opacity shrink-0 cursor-pointer"
        style={{ color: 'var(--mx-card-fg)' }}
      >
        <MoreVertical className="w-4 h-4" />
      </button>

      <MxMenuPopover
        isOpen={open}
        onClose={() => setOpen(false)}
        anchorRef={triggerRef}
        items={items}
        width={224}
      />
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
  onConvertToTodo?: () => void;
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
  onConvertToTodo,
  onDelete,
}) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const items: MxMenuItem[] = [
    {
      id: 'edit',
      label: t('boardMenu.edit'),
      icon: <Pencil className="w-3.5 h-3.5" />,
      onSelect: onEdit,
    },
    {
      id: 'collapse',
      label: isCollapsed ? t('boardMenu.expandNote') : t('boardMenu.collapseNote'),
      icon: isCollapsed ? <Maximize2 className="w-3.5 h-3.5" /> : <Minimize2 className="w-3.5 h-3.5" />,
      onSelect: onToggleCollapse,
    },
    ...(canMoveTop
      ? [
          {
            id: 'top',
            label: t('boardMenu.moveTop'),
            icon: <ArrowUpToLine className="w-3.5 h-3.5" />,
            onSelect: () => onMove('top' as const),
          },
        ]
      : []),
    {
      id: 'up',
      label: t('boardMenu.moveUp'),
      icon: <ChevronUp className="w-3.5 h-3.5" />,
      onSelect: () => onMove(-1),
    },
    {
      id: 'down',
      label: t('boardMenu.moveDown'),
      icon: <ChevronDown className="w-3.5 h-3.5" />,
      onSelect: () => onMove(1),
    },
    {
      id: 'archive',
      label: isArchived ? t('boardMenu.unarchiveNote') : t('boardMenu.archiveNote'),
      icon: isArchived ? <ArchiveRestore className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />,
      onSelect: onToggleArchive,
    },
    ...(onConvertToTodo
      ? [
          {
            id: 'to-todo',
            label: '☑️ In Aufgabe umwandeln',
            icon: <ArrowRightLeft className="w-3.5 h-3.5" />,
            onSelect: onConvertToTodo,
          },
        ]
      : []),
    {
      id: 'delete',
      label: t('boardMenu.deleteNote'),
      icon: <Trash2 className="w-3.5 h-3.5" />,
      danger: true,
      dividerBefore: true,
      onSelect: onDelete,
    },
  ];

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
        className="mx-icon-ghost p-1.5 rounded-full opacity-75 hover:opacity-100 transition-opacity shrink-0 cursor-pointer"
        style={{ color: 'var(--mx-card-fg)' }}
      >
        <MoreVertical className="w-4 h-4" />
      </button>

      <MxMenuPopover
        isOpen={open}
        onClose={() => setOpen(false)}
        anchorRef={triggerRef}
        width={242}
        headerSlot={
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold opacity-75 shrink-0">
              {t('boardMenu.colorLabel')}
            </span>
            <NoteColorSwatchPicker
              value={currentColor}
              onSelect={(c) => {
                onSelectColor(c);
                setOpen(false);
              }}
              size="md"
            />
          </div>
        }
        items={items}
      />
    </>
  );
};
