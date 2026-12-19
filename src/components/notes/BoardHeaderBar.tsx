import React from 'react';
import {
  Check,
  Lock,
  Plus,
  RefreshCw,
  PanelRightOpen,
  Sparkles,
  X,
} from 'lucide-react';
import { dispatchOpenOsNotesTodo } from '../../modules/osDock/osDockWorkspaceBridge';
import {
  requestImmediateNotesTodoSync,
  type NotesTodoCategory,
  type NotesTodoSyncStatus,
} from '../../services/notesTodoStorage';
import { MxSelect } from '../../core/ui/MxSelect';
import { LIST_ICON_CHOICES, formatSyncTimeShort } from './NotesBoardHelpers';

export interface BoardHeaderBarProps {
  embeddedStage?: boolean;
  isCompactColumn?: boolean;
  onClose: () => void;
  onRequestChatSheet?: (mode: 'full' | 'mid' | 'min') => void;
  activeCategory: NotesTodoCategory | undefined;
  categories: NotesTodoCategory[];
  syncStatus: NotesTodoSyncStatus;
  creatingList: boolean;
  newListName: string;
  newListIcon: string;
  zenMode: boolean;
  setCreatingList: React.Dispatch<React.SetStateAction<boolean>>;
  setNewListName: (val: string) => void;
  setNewListIcon: (val: string) => void;
  setRenamingListId: (id: string | null) => void;
  setConfirmDeleteListId: (id: string | null) => void;
  setZenMode: React.Dispatch<React.SetStateAction<boolean>>;
  setActiveCategoryId: (id: string) => void;
  setEditingNoteId: (id: string | null) => void;
  setEditingTodoId: (id: string | null) => void;
  handleCreateList: (e: React.FormEvent) => void;
  handleToggleAiVisible: () => void;
  toggleZenBoard: () => void;
}

export const BoardHeaderBar: React.FC<BoardHeaderBarProps> = ({
  embeddedStage,
  isCompactColumn = false,
  onClose,
  onRequestChatSheet,
  activeCategory,
  categories,
  syncStatus,
  creatingList,
  newListName,
  newListIcon,
  zenMode,
  setCreatingList,
  setNewListName,
  setNewListIcon,
  setRenamingListId,
  setConfirmDeleteListId,
  setZenMode,
  setActiveCategoryId,
  setEditingNoteId,
  setEditingTodoId,
  handleCreateList,
  handleToggleAiVisible,
  toggleZenBoard,
}) => {
  return (
      <header className="px-4 sm:px-7 pt-4 sm:pt-5 pb-3 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
        <div
          className="flex-1 min-w-[220px] overflow-x-auto no-scrollbar py-0.5"
          style={{ WebkitOverflowScrolling: 'touch', touchAction: 'pan-x' }}
          onWheel={(e) => {
            if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
              e.currentTarget.scrollLeft += e.deltaY;
            }
          }}
        >
          <div className="flex items-center gap-2 w-max pr-2">
            {isCompactColumn && !creatingList && activeCategory ? (
              <div
                className="inline-flex items-center gap-1.5"
                title={`Aktive Liste: ${activeCategory.icon} ${activeCategory.name} (${activeCategory.todos.filter((t) => !t.done).length} offene Aufgaben · ${activeCategory.notes.filter((n) => !n.archived).length} Notizen)`}
              >
                <MxSelect
                  value={activeCategory.id}
                  onChange={(nextId) => {
                    setActiveCategoryId(nextId);
                    setEditingNoteId(null);
                    setEditingTodoId(null);
                    setConfirmDeleteListId(null);
                  }}
                  options={categories.map((c) => {
                    const openCnt = c.todos.filter((t) => !t.done).length;
                    const noteCnt = c.notes.filter((n) => !n.archived).length;
                    return {
                      value: c.id,
                      label: `${c.icon} ${c.name} (${openCnt}/${noteCnt})`,
                    };
                  })}
                  width={235}
                />
              </div>
            ) : (
              categories.map((cat) => {
                const isActive = activeCategory?.id === cat.id;
                const openInCat = cat.todos.filter((t) => !t.done).length;
                const notesInCat = cat.notes.filter((n) => !n.archived).length;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    data-active={isActive ? 'true' : undefined}
                    title={`${cat.icon} ${cat.name} — ${openInCat} offene Aufgaben · ${notesInCat} Notizen (${cat.aiVisible ? '✨ KI hat Zugriff' : '🔒 Privat'})`}
                    onClick={() => {
                      setActiveCategoryId(cat.id);
                      setEditingNoteId(null);
                      setEditingTodoId(null);
                      setConfirmDeleteListId(null);
                    }}
                  className={`mx-btn inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-xs sm:text-sm font-medium transition-all shrink-0 ${
                    isActive
                      ? 'bg-[var(--lumina-accent)] text-white shadow-sm'
                      : 'bg-[var(--lumina-surface)] text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)] shadow-sm'
                  }`}
                >
                  <span>{cat.icon}</span>
                  <span className="max-w-[180px] truncate">{cat.name}</span>
                  {openInCat > 0 && (
                    <span
                      className={`px-1.5 py-0.2 rounded-full text-[11px] font-bold tabular-nums ${
                        isActive
                          ? 'bg-white/25 text-white'
                          : 'bg-black/6 dark:bg-white/10 text-[var(--lumina-text-muted)]'
                      }`}
                    >
                      {openInCat}
                    </span>
                  )}
                </button>
              );
            })
            )}

            {!creatingList ? (
              <button
                type="button"
                title="Neue Aufgaben- & Notizliste anlegen"
                onClick={() => {
                  setCreatingList(true);
                  setRenamingListId(null);
                }}
                className="mx-btn inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs sm:text-sm font-medium bg-[var(--lumina-surface)]/80 text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)] shadow-sm transition-colors shrink-0"
              >
                <Plus className="w-4 h-4" />
                {!isCompactColumn && <span>Neue Liste</span>}
              </button>
            ) : (
              <form
                onSubmit={handleCreateList}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--lumina-surface)] shadow-sm shrink-0"
              >
                <MxSelect
                  value={newListIcon}
                  onChange={(next) => setNewListIcon(next)}
                  options={LIST_ICON_CHOICES.map((ic) => ({
                    value: ic,
                    label: ic,
                  }))}
                  compact
                  width={120}
                  searchableThreshold={99}
                />
                <input
                  type="text"
                  value={newListName}
                  onChange={(e) => setNewListName(e.target.value)}
                  placeholder="Name der Liste…"
                  autoFocus
                  className="px-3 py-1 rounded-full text-xs sm:text-sm bg-[var(--lumina-bg)] text-[var(--lumina-text)] focus:outline-none w-36 sm:w-44"
                />
                <button
                  type="submit"
                  className="px-3 py-1 rounded-full text-xs font-semibold bg-[var(--lumina-accent)] text-white"
                >
                  Anlegen
                </button>
                <button
                  type="button"
                  onClick={() => setCreatingList(false)}
                  className="p-1 rounded-full text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </form>
            )}
          </div>
        </div>

        {/* Rechte Steuerung: Live-Sync-Status, KI-Zugriff, Freie Ansicht & Schließen */}
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
          {syncStatus.mode !== 'local' ? (
            <button
              type="button"
              onClick={() => requestImmediateNotesTodoSync()}
              title={
                syncStatus.errorMessage
                  ? `${syncStatus.providerLabel}: ${syncStatus.errorMessage} (Klicken zum erneuten Synchronisieren)`
                  : `Live-Synchronisation über ${syncStatus.providerLabel} – klicken zum sofortigen Abgleich`
              }
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-medium transition-all shadow-sm border ${
                syncStatus.state === 'error'
                  ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-400/40'
                  : syncStatus.state === 'locked'
                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-400/40'
                  : syncStatus.state === 'syncing'
                  ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-400/35'
                  : 'bg-[var(--lumina-surface)] text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)] border-[var(--lumina-border)]/50'
              }`}
            >
              {syncStatus.state === 'locked' ? (
                <Lock className="w-3.5 h-3.5 text-amber-500" />
              ) : (
                <RefreshCw
                  className={`w-3.5 h-3.5 ${
                    syncStatus.state === 'syncing'
                      ? 'animate-spin text-sky-500'
                      : syncStatus.state === 'synced'
                      ? 'text-emerald-500'
                      : ''
                  }`}
                />
              )}
              <span className="hidden sm:inline">{syncStatus.providerLabel}</span>
              <span>
                {syncStatus.state === 'syncing'
                  ? 'Gleiche ab…'
                  : syncStatus.state === 'locked'
                  ? 'E2EE gesperrt'
                  : syncStatus.state === 'error'
                  ? 'Sync prüfen'
                  : syncStatus.lastSyncedAt
                  ? `✓ ${formatSyncTimeShort(syncStatus.lastSyncedAt)}`
                  : 'Synchron'}
              </span>
            </button>
          ) : (
            <span
              title="Aktuell ist kein Cloud-/P2P-Sync in den Einstellungen aktiviert"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs text-[var(--lumina-text-muted)] bg-[var(--lumina-surface)] shadow-sm"
            >
              <span>💻 Lokal</span>
            </span>
          )}

          {activeCategory && (
            <button
              type="button"
              onClick={handleToggleAiVisible}
              aria-pressed={activeCategory.aiVisible}
              title="Legt fest, ob die KI im Chat diese Liste als Live-Gedächtnis mitlesen darf"
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs sm:text-sm font-medium transition-all shadow-sm ${
                activeCategory.aiVisible
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-400/35'
                  : 'bg-[var(--lumina-surface)] text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)]'
              }`}
            >
              {activeCategory.aiVisible ? (
                <span>✨ KI hat Zugriff</span>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5 opacity-55" />
                  <span>KI ohne Zugriff</span>
                </>
              )}
            </button>
          )}

          {!embeddedStage && (
            <button
              type="button"
              onClick={() => {
                dispatchOpenOsNotesTodo(false);
                onClose();
              }}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs sm:text-sm font-medium bg-[var(--lumina-surface)] text-[var(--lumina-text)] hover:bg-[var(--lumina-accent-soft)] shadow-sm transition-colors cursor-pointer"
              title="Notizen & To-Do als schmale Seitenspalte rechts neben dem Chat andocken"
            >
              <PanelRightOpen className="w-3.5 h-3.5" />
              <span>Rechts andocken</span>
            </button>
          )}

          <button
            type="button"
            onClick={toggleZenBoard}
            className="hidden sm:inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs sm:text-sm font-medium bg-[var(--lumina-surface)] text-[var(--lumina-text)] hover:bg-[var(--lumina-accent-soft)] shadow-sm transition-colors"
            title={zenMode ? 'Menüs wieder einblenden' : 'Seitenleisten für volle Ruhe ausblenden'}
          >
            <span>{zenMode ? '↘ Menüs' : '↗ Freie Ansicht'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (zenMode) {
                setZenMode(false);
                window.dispatchEvent(
                  new CustomEvent('matrixel:whiteboard-zen-mode', {
                    detail: { collapsed: false, active: false },
                  })
                );
                window.dispatchEvent(
                  new CustomEvent('matrixel:toggle-top-header', { detail: { collapsed: false } })
                );
              }
              if (embeddedStage && onRequestChatSheet) {
                onRequestChatSheet('full');
              }
              onClose();
            }}
            className="p-2 rounded-full bg-[var(--lumina-surface)] text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)] shadow-sm transition-colors"
            title={embeddedStage ? 'Zurück zum Chat' : 'Schließen'}
            aria-label={embeddedStage ? 'Zurück zum Chat' : 'Schließen'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </header>
  );
};
