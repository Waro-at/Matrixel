import React from 'react';
import { ClipboardList, Monitor, PenTool, Wrench, X } from 'lucide-react';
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
  const { language } = useTranslation();
  const isEn = language === 'en';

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
      aria-label={isEn ? 'Open stages & desktop' : 'Offene Bühnen & Schreibtisch'}
      className="flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-black/[0.03] dark:bg-white/[0.04] border border-black/6 dark:border-white/8 shrink-0"
    >
      {/* Permanent Ground Floor: Desktop (no close X!) */}
      <button
        type="button"
        data-mx-hdr-btn="true"
        data-active={activeCenterStage === 'desktop' ? 'true' : undefined}
        onClick={() => onSelectCenterStage('desktop')}
        title={
          isEn
            ? 'Switch to Matrixel Desktop (File Kiosk)'
            : 'Zum Matrixel-Schreibtisch (Datei-Kiosk) wechseln'
        }
        className={`${pillBase} ${activeCenterStage === 'desktop' ? pillActive : pillInactive}`}
      >
        <Monitor className="w-3.5 h-3.5 shrink-0" />
        <span className={activeCenterStage !== 'desktop' ? 'inline text-[11px]' : 'hidden md:inline'}>
          {isEn ? 'Desktop' : 'Schreibtisch'}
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
            title={isEn ? 'Bring Studio Stage to front' : 'Atelier-Bühne nach vorn holen'}
            className="inline-flex items-center gap-1.5 outline-none"
          >
            <EaselIcon className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">{isEn ? 'Studio' : 'Atelier'}</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onCloseStage('easel');
            }}
            title={isEn ? 'Turn off Studio Stage' : 'Atelier-Bühne ausschalten'}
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
            title={isEn ? 'Bring Sketchboard to front' : 'Skizzenbrett nach vorn holen'}
            className="inline-flex items-center gap-1.5 outline-none"
          >
            <PenTool className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">{isEn ? 'Sketchboard' : 'Skizzenbrett'}</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onCloseStage('whiteboard');
            }}
            title={isEn ? 'Close Sketchboard' : 'Skizzenbrett schließen'}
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
            title={isEn ? 'Bring Notes & To-Do to front' : 'Notizen & To-Do nach vorn holen'}
            className="inline-flex items-center gap-1.5 outline-none"
          >
            <ClipboardList className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">{isEn ? 'To-Do' : 'To-Do'}</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onCloseStage('notes-todo');
            }}
            title={isEn ? 'Close Notes & To-Do' : 'Notizen & To-Do schließen'}
            className="ml-0.5 w-4 h-4 rounded-full hover:bg-black/15 dark:hover:bg-white/20 flex items-center justify-center opacity-70 hover:opacity-100"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* Workbench Right Dock Pill */}
      {workbenchOpen && (
        <div className={`${pillBase} pr-1 ${pillInactive}`}>
          <span className="inline-flex items-center gap-1.5">
            <Wrench className="w-3.5 h-3.5 shrink-0 text-[var(--lumina-accent-text)]" />
            <span className="hidden lg:inline">{isEn ? 'Workbench' : 'Werkbank'}</span>
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onCloseStage('workbench');
            }}
            title={isEn ? 'Close Workbench' : 'Werkbank schließen'}
            className="ml-0.5 w-4 h-4 rounded-full hover:bg-black/15 dark:hover:bg-white/20 flex items-center justify-center opacity-70 hover:opacity-100"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}
    </nav>
  );
};