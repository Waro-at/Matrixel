import React from 'react';
import { ClipboardList, Monitor, PenTool, X } from 'lucide-react';
import { EaselIcon } from '../EaselIcon';
import { useTranslation } from '../../i18n/LanguageContext';

export type MatrixelCenterStageId = 'desktop' | 'easel' | 'whiteboard' | 'notes-todo';

export interface HeaderOpenWorkspacesBarProps {
  activeCenterStage: MatrixelCenterStageId;
  easelStageOpen: boolean;
  whiteboardOpen: boolean;
  notesTodoOpen: boolean;
  workbenchOpen?: boolean;
  onSelectCenterStage: (stage: MatrixelCenterStageId) => void;
  onCloseStage: (stage: 'easel' | 'whiteboard' | 'notes-todo' | 'workbench') => void;
}

export const HeaderOpenWorkspacesBar: React.FC<HeaderOpenWorkspacesBarProps> = ({
  activeCenterStage,
  easelStageOpen,
  whiteboardOpen,
  notesTodoOpen,
  workbenchOpen = false,
  onSelectCenterStage,
  onCloseStage,
}) => {
  const { t } = useTranslation();

  const anyOverlayOpen = easelStageOpen || whiteboardOpen || notesTodoOpen || workbenchOpen;

  // Show taskbar as soon as the desktop is covered by another stage or at least one stage tool is open
  if (!anyOverlayOpen && activeCenterStage === 'desktop') {
    return null;
  }

  const pillBase =
    'inline-flex items-center gap-1.5 min-h-[32px] rounded-full px-2.5 py-1 text-xs font-semibold transition-all shrink-0 border';
  const pillActive =
    'bg-[var(--lumina-accent-soft)]/75 text-[var(--lumina-accent-text)] border-[var(--lumina-accent)]/45 shadow-xs';
  const pillInactive =
    'bg-black/[0.04] dark:bg-white/[0.06] text-[#444746] dark:text-[#C4C7C5] border-black/8 dark:border-white/10 hover:bg-black/8 dark:hover:bg-white/12';

  return (
    <nav
      data-mx-workspaces-bar="true"
      aria-label={t('header.workspaces.ariaLabel')}
      className="flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-black/[0.03] dark:bg-white/[0.04] border border-black/6 dark:border-white/8 shrink-0"
    >
      {/* Permanent Ground Floor: Desktop (no close X!) */}
      <button
        type="button"
        data-mx-hdr-btn="true"
        data-active={activeCenterStage === 'desktop' ? 'true' : undefined}
        onClick={() => onSelectCenterStage('desktop')}
        title={t('header.workspaces.desktopTitle')}
        className={`${pillBase} ${activeCenterStage === 'desktop' ? pillActive : pillInactive}`}
      >
        <Monitor className="w-3.5 h-3.5 shrink-0" />
        <span className={activeCenterStage !== 'desktop' ? 'inline text-[11px]' : 'hidden md:inline'}>
          {t('header.workspaces.desktop')}
        </span>
      </button>

      {/* Studio Stage Pill */}
      {easelStageOpen && (
        <div
          className={`${pillBase} pr-1 ${
            activeCenterStage === 'easel' ? pillActive : pillInactive
          }`}
        >
          <button
            type="button"
            onClick={() => onSelectCenterStage('easel')}
            title={t('header.workspaces.studioBringFront')}
            className="inline-flex items-center gap-1.5 outline-none"
          >
            <EaselIcon className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">{t('header.workspaces.studio')}</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onCloseStage('easel');
            }}
            title={t('header.workspaces.studioClose')}
            className="ml-0.5 w-4 h-4 rounded-full hover:bg-black/15 dark:hover:bg-white/20 flex items-center justify-center opacity-70 hover:opacity-100"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* Sketchboard Stage Pill */}
      {whiteboardOpen && (
        <div
          className={`${pillBase} pr-1 ${
            activeCenterStage === 'whiteboard' ? pillActive : pillInactive
          }`}
        >
          <button
            type="button"
            onClick={() => onSelectCenterStage('whiteboard')}
            title={t('header.workspaces.sketchboardBringFront')}
            className="inline-flex items-center gap-1.5 outline-none"
          >
            <PenTool className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">{t('header.workspaces.sketchboard')}</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onCloseStage('whiteboard');
            }}
            title={t('header.workspaces.sketchboardClose')}
            className="ml-0.5 w-4 h-4 rounded-full hover:bg-black/15 dark:hover:bg-white/20 flex items-center justify-center opacity-70 hover:opacity-100"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* Notes & To-Do Stage Pill */}
      {notesTodoOpen && (
        <div
          className={`${pillBase} pr-1 ${
            activeCenterStage === 'notes-todo' ? pillActive : pillInactive
          }`}
        >
          <button
            type="button"
            onClick={() => onSelectCenterStage('notes-todo')}
            title={t('header.workspaces.todoBringFront')}
            className="inline-flex items-center gap-1.5 outline-none"
          >
            <ClipboardList className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">{t('header.workspaces.todo')}</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onCloseStage('notes-todo');
            }}
            title={t('header.workspaces.todoClose')}
            className="ml-0.5 w-4 h-4 rounded-full hover:bg-black/15 dark:hover:bg-white/20 flex items-center justify-center opacity-70 hover:opacity-100"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}
    </nav>
  );
};