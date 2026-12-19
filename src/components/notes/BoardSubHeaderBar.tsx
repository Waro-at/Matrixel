import React from 'react';
import {
  Bell,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Pencil,
  Send,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  formatTodoDueBadge,
  playGentleReminderChime,
  type NotesTodoCategory,
  type TodoItem,
} from '../../services/notesTodoStorage';
import { MxSelect } from '../../core/ui/MxSelect';
import { LIST_ICON_CHOICES } from './NotesBoardHelpers';

export interface BoardSubHeaderBarProps {
  embeddedStage?: boolean;
  isCompactColumn?: boolean;
  onRequestChatSheet?: (mode: 'full' | 'mid' | 'min') => void;
  activeCategory: NotesTodoCategory | undefined;
  activeCatIndex: number;
  categories: NotesTodoCategory[];
  openCount: number;
  nowTick: number;
  renamingListId: string | null;
  renameListIcon: string;
  renameListText: string;
  confirmDeleteListId: string | null;
  mobileSection: 'both' | 'todos' | 'notes';
  backupToast: string | null;
  sentToast: boolean;
  importFileInputRef: React.RefObject<HTMLInputElement | null>;
  setRenamingListId: (id: string | null) => void;
  setRenameListIcon: (val: string) => void;
  setRenameListText: (val: string) => void;
  setConfirmDeleteListId: (id: string | null) => void;
  setMobileSection: (val: 'both' | 'todos' | 'notes') => void;
  setActiveCategoryId: (id: string) => void;
  handleStartRenameList: (cat: NotesTodoCategory) => void;
  handleCommitRenameList: (e: React.FormEvent) => void;
  handleMoveCategoryTab: (dir: -1 | 1) => void;
  handleDeleteList: (id: string) => void;
  handleMergeActiveCategoryInto?: (targetCategoryId: string) => void;
  handleImportBackupJson: (e: React.ChangeEvent<HTMLInputElement>) => Promise<void>;
  handleExportBackupJson: () => void;
  handleSendListToChat: () => void;
  handleSnoozeTodo: (categoryId: string, todoId: string, minutes: number) => void;
  handleSetTodoDue: (categoryId: string, todoId: string, dueTs: number | undefined) => void;
  updateTodoItem: (categoryId: string, todoId: string, patch: Partial<TodoItem>) => void;
}

export const BoardSubHeaderBar: React.FC<BoardSubHeaderBarProps> = ({
  embeddedStage,
  isCompactColumn = false,
  onRequestChatSheet,
  activeCategory,
  activeCatIndex,
  categories,
  openCount,
  nowTick,
  renamingListId,
  renameListIcon,
  renameListText,
  confirmDeleteListId,
  mobileSection,
  backupToast,
  sentToast,
  importFileInputRef,
  setRenamingListId,
  setRenameListIcon,
  setRenameListText,
  setConfirmDeleteListId,
  setMobileSection,
  setActiveCategoryId,
  handleStartRenameList,
  handleCommitRenameList,
  handleMoveCategoryTab,
  handleDeleteList,
  handleMergeActiveCategoryInto,
  handleImportBackupJson,
  handleExportBackupJson,
  handleSendListToChat,
  handleSnoozeTodo,
  handleSetTodoDue,
  updateTodoItem,
}) => {
  return (
    <>
      {/* Dezente Listen-Unterzeile */}
      {activeCategory && (
        <div className="px-4 sm:px-7 pb-3 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
            {renamingListId === activeCategory.id ? (
              <form
                onSubmit={handleCommitRenameList}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--lumina-surface)] shadow-sm"
              >
                <MxSelect
                  value={renameListIcon}
                  onChange={(next) => setRenameListIcon(next)}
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
                  value={renameListText}
                  onChange={(e) => setRenameListText(e.target.value)}
                  autoFocus
                  className="px-2.5 py-0.5 rounded-full text-sm bg-[var(--lumina-bg)] text-[var(--lumina-text)] focus:outline-none"
                />
                <button
                  type="submit"
                  className="px-3 py-0.5 rounded-full text-xs font-semibold bg-[var(--lumina-accent)] text-white"
                >
                  OK
                </button>
                <button
                  type="button"
                  onClick={() => setRenamingListId(null)}
                  className="text-xs text-[var(--lumina-text-muted)] px-1.5"
                >
                  Abbrechen
                </button>
              </form>
            ) : (
              <div className="inline-flex items-center gap-1.5 text-xs text-[var(--lumina-text-muted)] flex-wrap">
                <button
                  type="button"
                  title={`Liste „${activeCategory.name}“ umbenennen oder Symbol ändern`}
                  onClick={() => handleStartRenameList(activeCategory)}
                  className="mx-btn inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium hover:text-[var(--lumina-text)] transition-colors"
                >
                  <Pencil className="w-3 h-3" />
                  {!isCompactColumn && <span>Liste umbenennen</span>}
                </button>

                {categories.length > 1 && (
                  <div className="mx-segment inline-flex items-center p-0.5 gap-0.5">
                    <button
                      type="button"
                      disabled={activeCatIndex <= 0}
                      onClick={() => handleMoveCategoryTab(-1)}
                      className="mx-btn p-1 hover:text-[var(--lumina-text)] disabled:opacity-30"
                      title="Listen-Reiter nach links schieben"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={activeCatIndex >= categories.length - 1}
                      onClick={() => handleMoveCategoryTab(1)}
                      className="mx-btn p-1 hover:text-[var(--lumina-text)] disabled:opacity-30"
                      title="Listen-Reiter nach rechts schieben"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {categories.length > 1 &&
                  (confirmDeleteListId === activeCategory.id ? (
                    <span className="mx-card inline-flex items-center gap-1.5 px-3 py-1">
                      <span>Liste löschen?</span>
                      <button
                        type="button"
                        onClick={() => handleDeleteList(activeCategory.id)}
                        className="mx-btn px-2 py-0.5 bg-rose-500 text-white font-semibold"
                      >
                        Ja
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteListId(null)}
                        className="mx-btn px-2 py-0.5"
                      >
                        Nein
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteListId(activeCategory.id)}
                      className="mx-btn inline-flex items-center gap-1 px-2 py-1 hover:text-rose-500 transition-colors"
                      title="Ganze Liste in den Papierkorb legen"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  ))}

                {categories.length > 1 && handleMergeActiveCategoryInto && !isCompactColumn && (
                  <MxSelect
                    value=""
                    placeholder="⇄ Zusammenführen…"
                    onChange={(targetId) => {
                      if (targetId) handleMergeActiveCategoryInto(targetId);
                    }}
                    options={categories
                      .filter((c) => c.id !== activeCategory.id)
                      .map((c) => ({ value: c.id, label: `In ${c.icon} ${c.name} übernehmen` }))}
                    compact
                    width={175}
                  />
                )}
              </div>
            )}

            {backupToast && (
              <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 animate-fadeIn">
                {backupToast}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <input
              ref={importFileInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => void handleImportBackupJson(e)}
            />
            <button
              type="button"
              onClick={handleExportBackupJson}
              className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium bg-[var(--lumina-surface)] text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)] shadow-sm transition-colors"
              title="Alle Listen & Notizen als JSON-Sicherungsdatei herunterladen"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sichern</span>
            </button>
            <button
              type="button"
              onClick={() => importFileInputRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium bg-[var(--lumina-surface)] text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)] shadow-sm transition-colors"
              title="JSON-Sicherungsdatei verlustfrei einspielen"
            >
              <Upload className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Laden</span>
            </button>

            {embeddedStage && onRequestChatSheet && (
              <button
                type="button"
                onClick={() => onRequestChatSheet('mid')}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium bg-[var(--lumina-surface)] text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)] shadow-sm transition-colors"
              >
                <span>💬 Chat halbhoch</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleSendListToChat}
              className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium bg-[var(--lumina-surface)] text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)] shadow-sm transition-colors"
            >
              {sentToast ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Im Chat bereit!</span>
                </>
              ) : (
                <>
                  <Send className="w-3.5 h-3.5" />
                  <span>In Chat einfügen</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Spalten- & Reiter-Umschalter (aktiv im schmalen Seiten-Dock neben dem Chat sowie auf Mobilgeräten) */}
      <div className={`${isCompactColumn ? 'flex' : 'flex lg:hidden'} px-4 sm:px-5 pb-3 gap-2 shrink-0`}>
        {(isCompactColumn ? (['todos', 'notes'] as const) : (['todos', 'notes', 'both'] as const)).map((sec) => {
          const noteCnt = activeCategory?.notes.filter((n) => !n.archived).length || 0;
          const isSelected = isCompactColumn && mobileSection === 'both' ? sec === 'todos' : mobileSection === sec;
          return (
            <button
              key={sec}
              type="button"
              onClick={() => setMobileSection(sec)}
              title={
                sec === 'todos'
                  ? `Aufgaben-Liste anzeigen (${openCount} offen)`
                  : sec === 'notes'
                  ? `Notiz-Kärtchen & Pinwand anzeigen (${noteCnt} aktiv)`
                  : 'Aufgaben und Notizen untereinander anzeigen'
              }
              className={`flex-1 py-2 px-3 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                isSelected
                  ? 'bg-[var(--lumina-accent)] text-white shadow-sm'
                  : 'bg-[var(--lumina-surface)] text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)]'
              }`}
            >
              {sec === 'todos'
                ? `☑️ Aufgaben (${openCount})`
                : sec === 'notes'
                ? `📌 Notizen (${noteCnt})`
                : '◫ Beides'}
            </button>
          );
        })}
      </div>

      {/* 🔔 LIVE-ERINNERUNGS-BANNER FÜR FÄLLIGE AUFGABEN */}
      {(() => {
        const dueItems: Array<{ cat: NotesTodoCategory; todo: TodoItem; badgeLabel: string }> = [];
        for (const c of categories) {
          for (const t of c.todos) {
            if (t.done) continue;
            const b = formatTodoDueBadge(t.dueAt, t.snoozedUntil);
            if (b && b.effectiveTs <= nowTick) {
              dueItems.push({ cat: c, todo: t, badgeLabel: b.label });
            }
          }
        }
        if (dueItems.length === 0) return null;
        return (
          <div className="mx-4 sm:mx-7 mb-3 rounded-3xl bg-rose-500/15 dark:bg-rose-500/20 border border-rose-400/40 p-3.5 shadow-sm animate-fadeIn">
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2 text-xs font-bold text-rose-700 dark:text-rose-200">
                <Bell className="w-4 h-4 animate-bounce text-rose-500" />
                <span>⏰ Jetzt fällige Erinnerung ({dueItems.length})</span>
              </div>
              <button
                type="button"
                onClick={() => playGentleReminderChime()}
                className="text-[11px] px-2.5 py-0.5 rounded-full bg-white/70 dark:bg-black/30 text-rose-700 dark:text-rose-200 hover:bg-white transition-colors"
                title="Erinnerungston testen"
              >
                🔔 Ton testen
              </button>
            </div>
            <div className="space-y-2">
              {dueItems.map(({ cat, todo, badgeLabel }) => (
                <div
                  key={`due-alert-${todo.id}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[var(--lumina-surface)]/95 px-3.5 py-2.5 shadow-xs border border-rose-400/30"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-[var(--lumina-text)] flex items-center gap-1.5 flex-wrap">
                      <span>{cat.icon}</span>
                      <span>{todo.text}</span>
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-300 font-medium">
                        ⏰ {badgeLabel}
                      </span>
                    </div>
                    {todo.description && (
                      <div className="text-xs text-[var(--lumina-text-muted)] mt-0.5 line-clamp-1">
                        {todo.description}
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => updateTodoItem(cat.id, todo.id, { done: true })}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500 text-white hover:bg-emerald-600 transition-colors shadow-xs"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Erledigt</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSnoozeTodo(cat.id, todo.id, 15)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25 transition-colors"
                    >
                      <span>💤 +15 Min.</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSnoozeTodo(cat.id, todo.id, 60)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25 transition-colors"
                    >
                      <span>💤 +1 Std.</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const tom = new Date();
                        tom.setDate(tom.getDate() + 1);
                        tom.setHours(9, 0, 0, 0);
                        handleSetTodoDue(cat.id, todo.id, tom.getTime());
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-sky-500/15 text-sky-700 dark:text-sky-300 hover:bg-sky-500/25 transition-colors"
                    >
                      <span>🌅 Morgen 09:00</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      })()}

    </>
  );
};
