import React from 'react';
import {
  Bell,
  ChevronDown,
  ChevronUp,
  Clock,
  Eye,
  EyeOff,
  Plus,
  Search,
  Star,
  X,
} from 'lucide-react';
import type { NotesTodoCategory, TodoImageAttachment, TodoItem } from '../../services/notesTodoStorage';
import { BOARD_TODO_TAGS, type TodoFilterMode } from './NotesBoardHelpers';
import { BoardTodoItemCard } from './BoardTodoItemCard';

export interface BoardTodoColumnProps {
  mobileSection: 'both' | 'todos' | 'notes';
  isCompactColumn?: boolean;
  activeCategory: NotesTodoCategory;
  categories: NotesTodoCategory[];
  totalCount: number;
  completedCount: number;
  openCount: number;
  progressPct: number;
  newTodoText: string;
  newTodoImportant: boolean;
  newTodoTags?: string[];
  setNewTodoTags?: React.Dispatch<React.SetStateAction<string[]>>;
  handleToggleTodoTag?: (todoId: string, tagId: string) => void;
  newTodoDueAt: number | undefined;
  newTodoDueBadge: { label: string; isOverdue?: boolean; isDueSoon?: boolean } | null;
  showNewTodoDueMenu: boolean;
  todoSearch: string;
  todoFilter: TodoFilterMode;
  hideCompletedTodos: boolean;
  sortedTodos: TodoItem[];
  hasAnyDescriptions: boolean;
  areAllDescriptionsExpanded: boolean;
  nowTick: number;
  expandedTodoIds: Record<string, boolean>;
  editingTodoId: string | null;
  todoTitleDraft: string;
  todoDescDraft: string;
  openDuePickerTodoId: string | null;
  dragTodoId: string | null;
  dragOverTodoId: string | null;
  setNewTodoText: (val: string) => void;
  setNewTodoImportant: React.Dispatch<React.SetStateAction<boolean>>;
  setNewTodoDueAt: (val: number | undefined) => void;
  setShowNewTodoDueMenu: React.Dispatch<React.SetStateAction<boolean>>;
  setTodoSearch: (val: string) => void;
  setTodoFilter: (val: TodoFilterMode) => void;
  setHideCompletedTodos: React.Dispatch<React.SetStateAction<boolean>>;
  setTodoTitleDraft: (val: string) => void;
  setTodoDescDraft: (val: string) => void;
  setEditingTodoId: (id: string | null) => void;
  setOpenDuePickerTodoId: React.Dispatch<React.SetStateAction<string | null>>;
  setDragTodoId: (id: string | null) => void;
  setDragOverTodoId: (id: string | null) => void;
  handleAddTodo: (e: React.FormEvent) => void;
  handleClearCompletedTodos: () => void;
  handleToggleAllDescriptions: () => void;
  handleToggleTodo: (todoId: string) => void;
  handleToggleExpandTodo: (todo: TodoItem, autoEditIfEmpty?: boolean) => void;
  handleStartEditTodo: (todo: TodoItem) => void;
  handleSaveTodoEdit: (todoId: string) => void;
  handleToggleTodoImportant: (todoId: string) => void;
  handleDeleteTodo: (todoId: string) => void;
  handleMoveTodo: (todoId: string, dir: -1 | 1) => void;
  handleMoveTodoToOtherCategory: (todoId: string, targetCategoryId: string) => void;
  handleSetTodoDue: (categoryId: string, todoId: string, dueTs: number | undefined) => void;
  handleSnoozeTodo: (categoryId: string, todoId: string, minutes: number) => void;
  handleDropTodoOn: (targetTodoId: string) => void;
  requestBrowserNotificationPermission: () => void;
  handleConvertTodoToNote?: (todoId: string) => void;
  handleAttachTodoImage?: (todoId: string, file: File) => void;
  handleRemoveTodoAttachment?: (todoId: string, attachmentId: string) => void;
  onPreviewAttachment?: (att: TodoImageAttachment) => void;
}

export const BoardTodoColumn: React.FC<BoardTodoColumnProps> = ({
  mobileSection,
  isCompactColumn = false,
  activeCategory,
  categories,
  totalCount,
  completedCount,
  openCount,
  progressPct,
  newTodoText,
  newTodoImportant,
  newTodoTags = [],
  setNewTodoTags,
  handleToggleTodoTag,
  newTodoDueAt,
  newTodoDueBadge,
  showNewTodoDueMenu,
  todoSearch,
  todoFilter,
  hideCompletedTodos,
  sortedTodos,
  hasAnyDescriptions,
  areAllDescriptionsExpanded,
  nowTick,
  expandedTodoIds,
  editingTodoId,
  todoTitleDraft,
  todoDescDraft,
  openDuePickerTodoId,
  dragTodoId,
  dragOverTodoId,
  setNewTodoText,
  setNewTodoImportant,
  setNewTodoDueAt,
  setShowNewTodoDueMenu,
  setTodoSearch,
  setTodoFilter,
  setHideCompletedTodos,
  setTodoTitleDraft,
  setTodoDescDraft,
  setEditingTodoId,
  setOpenDuePickerTodoId,
  setDragTodoId,
  setDragOverTodoId,
  handleAddTodo,
  handleClearCompletedTodos,
  handleToggleAllDescriptions,
  handleToggleTodo,
  handleToggleExpandTodo,
  handleStartEditTodo,
  handleSaveTodoEdit,
  handleToggleTodoImportant,
  handleDeleteTodo,
  handleMoveTodo,
  handleMoveTodoToOtherCategory,
  handleSetTodoDue,
  handleSnoozeTodo,
  handleDropTodoOn,
  requestBrowserNotificationPermission,
  handleConvertTodoToNote,
  handleAttachTodoImage,
  handleRemoveTodoAttachment,
  onPreviewAttachment,
}) => {
  const effectiveSection = isCompactColumn && mobileSection === 'both' ? 'todos' : mobileSection;
  return (
            <section
              className={`mx-card flex flex-col rounded-3xl bg-[var(--lumina-surface)]/85 ${isCompactColumn ? 'p-3.5 sm:p-4' : 'p-5 sm:p-6'} shadow-sm ${
                effectiveSection === 'notes' ? (isCompactColumn ? 'hidden' : 'hidden lg:flex') : 'flex'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                <div>
                  <h3 className="text-base font-semibold text-[var(--lumina-text)]">
                    Meine Gedanken &amp; Aufgaben
                  </h3>
                  {totalCount > 0 && (
                    <p className="text-[11px] text-[var(--lumina-text-muted)] mt-0.5">
                      {openCount} offen · {completedCount} erledigt ({progressPct}%)
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {hasAnyDescriptions && (
                    <button
                      type="button"
                      data-active={areAllDescriptionsExpanded ? 'true' : undefined}
                      onClick={handleToggleAllDescriptions}
                      className="mx-btn inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium transition-colors"
                    >
                      {areAllDescriptionsExpanded ? (
                        <>
                          <ChevronUp className="w-3.5 h-3.5" />
                          <span>Infos zu</span>
                        </>
                      ) : (
                        <>
                          <ChevronDown className="w-3.5 h-3.5" />
                          <span>Alle Infos</span>
                        </>
                      )}
                    </button>
                  )}
                  {completedCount > 0 && (
                    <>
                      <button
                        type="button"
                        data-active={hideCompletedTodos ? 'true' : undefined}
                        onClick={() => setHideCompletedTodos((v) => !v)}
                        className="mx-btn inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium transition-colors"
                      >
                        {hideCompletedTodos ? (
                          <>
                            <Eye className="w-3.5 h-3.5" />
                            <span>Erledigte ({completedCount})</span>
                          </>
                        ) : (
                          <>
                            <EyeOff className="w-3.5 h-3.5" />
                            <span>Ausblenden</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={handleClearCompletedTodos}
                        className="mx-btn inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium hover:text-rose-500 transition-colors"
                        title="Abgehakte Einträge entfernen"
                      >
                        <span>Aufräumen</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {totalCount > 0 && (
                <div
                  className="w-full h-2 bg-black/10 dark:bg-white/15 overflow-hidden mb-4"
                  style={{ borderRadius: 'var(--mx-radius-pill)' }}
                >
                  <div
                    className="h-full bg-[var(--lumina-accent)] transition-all duration-300"
                    style={{ width: `${progressPct}%`, borderRadius: 'var(--mx-radius-pill)' }}
                  />
                </div>
              )}

              <form onSubmit={handleAddTodo} className="flex flex-col gap-2 mb-3.5">
                <div className="mx-input-wrap flex items-center gap-1.5 px-2.5 py-1.5 focus-within:border-[var(--lumina-accent)] transition-colors">
                  <button
                    type="button"
                    data-mx-ghost="true"
                    onClick={() => setNewTodoImportant((v) => !v)}
                    className={`mx-icon-ghost mx-cmp-icon w-7 h-7 flex items-center justify-center transition-colors shrink-0 ${
                      newTodoImportant
                        ? 'bg-amber-400/20 text-amber-500'
                        : 'text-[var(--lumina-text-muted)] hover:text-amber-500'
                    }`}
                    title="Als wichtig markieren (⭐)"
                  >
                    <Star className="w-4 h-4" fill={newTodoImportant ? 'currentColor' : 'none'} />
                  </button>
                  <button
                    type="button"
                    data-mx-ghost="true"
                    onClick={() =>
                      setNewTodoTags?.((prev) =>
                        prev.includes('idea') ? prev.filter((x) => x !== 'idea') : [...prev, 'idea']
                      )
                    }
                    className={`mx-icon-ghost mx-cmp-icon w-7 h-7 flex items-center justify-center transition-colors shrink-0 text-sm ${
                      newTodoTags.includes('idea')
                        ? 'bg-amber-400/25 ring-1 ring-amber-400/60'
                        : 'opacity-65 hover:opacity-100'
                    }`}
                    title="Als 💡 Idee vormerken (oder Text mit 'Idee:' beginnen)"
                  >
                    💡
                  </button>
                  <input
                    type="text"
                    data-mx-bare-input="true"
                    value={newTodoText}
                    onChange={(e) => setNewTodoText(e.target.value)}
                    placeholder="Neue Aufgabe oder Idee eintragen…"
                    className="flex-1 min-w-0 border-0 bg-transparent shadow-none outline-none text-sm text-[var(--lumina-text)] placeholder:text-[var(--lumina-text-muted)] focus:outline-none"
                  />
                  {newTodoText && (
                    <button
                      type="button"
                      data-mx-ghost="true"
                      onClick={() => setNewTodoText('')}
                      className="mx-icon-ghost p-1 text-[var(--lumina-text-muted)] hover:text-rose-500 shrink-0"
                      title="Eingabe leeren"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    data-mx-ghost="true"
                    onClick={() => setShowNewTodoDueMenu((v) => !v)}
                    className={`mx-icon-ghost mx-cmp-icon w-7 h-7 flex items-center justify-center transition-colors shrink-0 ${
                      newTodoDueAt
                        ? 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-text)]'
                        : 'text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)]'
                    }`}
                    title="Direkt eine Erinnerung / Uhrzeit dazugeben"
                  >
                    <Bell className="w-4 h-4" />
                  </button>
                  <button
                    type="submit"
                    data-variant="primary"
                    disabled={!newTodoText.trim()}
                    className="mx-btn w-8 h-8 flex items-center justify-center p-0 bg-[var(--lumina-accent)] text-white disabled:opacity-35 transition-opacity shrink-0"
                    aria-label="Hinzufügen"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>

                {(showNewTodoDueMenu || newTodoDueAt) && (
                  <div className="mx-card flex flex-wrap items-center gap-1.5 px-3 py-2 border border-[var(--lumina-accent)]/40 text-xs">
                    <Clock className="w-3.5 h-3.5 text-[var(--lumina-accent)] shrink-0" />
                    {newTodoDueBadge ? (
                      <span className="font-semibold text-[var(--lumina-accent-text)] mr-1">
                        ⏰ {newTodoDueBadge.label}
                      </span>
                    ) : (
                      <span className="text-[var(--lumina-text-muted)] mr-1">Erinnern:</span>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setNewTodoDueAt(Date.now() + 60 * 60_000);
                        setShowNewTodoDueMenu(false);
                      }}
                      className="px-2 py-0.5 rounded-full bg-[var(--lumina-surface)] hover:bg-[var(--lumina-accent)]/15"
                    >
                      +1 Std.
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const d = new Date();
                        d.setHours(18, 0, 0, 0);
                        if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1);
                        setNewTodoDueAt(d.getTime());
                        setShowNewTodoDueMenu(false);
                      }}
                      className="px-2 py-0.5 rounded-full bg-[var(--lumina-surface)] hover:bg-[var(--lumina-accent)]/15"
                    >
                      Heute 18:00
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const d = new Date();
                        d.setDate(d.getDate() + 1);
                        d.setHours(9, 0, 0, 0);
                        setNewTodoDueAt(d.getTime());
                        setShowNewTodoDueMenu(false);
                      }}
                      className="px-2 py-0.5 rounded-full bg-[var(--lumina-surface)] hover:bg-[var(--lumina-accent)]/15"
                    >
                      Morgen 09:00
                    </button>
                    <input
                      type="datetime-local"
                      onChange={(e) => {
                        const ts = new Date(e.target.value).getTime();
                        if (Number.isFinite(ts)) setNewTodoDueAt(ts);
                      }}
                      className="rounded-lg bg-[var(--lumina-surface)] px-2 py-0.5 text-xs focus:outline-none"
                    />
                    {newTodoDueAt && (
                      <button
                        type="button"
                        onClick={() => setNewTodoDueAt(undefined)}
                        className="text-rose-500 px-1.5"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                )}
              </form>

              {(totalCount >= 1 || todoSearch || todoFilter !== 'all') && (
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <div className="inline-flex items-center gap-1 flex-wrap">
                    {(
                      [
                        { id: 'all' as TodoFilterMode, label: 'Alle' },
                        { id: 'important' as TodoFilterMode, label: '⭐ Wichtig' },
                        { id: 'due' as TodoFilterMode, label: '⏰ Termine' },
                        ...BOARD_TODO_TAGS.map((tg) => ({
                          id: tg.filterId,
                          label: `${tg.emoji} ${tg.label}`,
                        })),
                      ]
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        data-active={todoFilter === f.id ? 'true' : undefined}
                        onClick={() => setTodoFilter(f.id)}
                        className={`mx-btn px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${
                          todoFilter === f.id
                            ? 'bg-[var(--lumina-accent)] text-white shadow-xs'
                            : 'bg-[var(--lumina-bg)] text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)]'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  <div className="mx-input-wrap relative flex-1 min-w-[140px] max-w-[220px] flex items-center px-2.5 py-1">
                    <Search className="w-3.5 h-3.5 text-[var(--lumina-text-muted)] shrink-0 mr-1.5 pointer-events-none" />
                    <input
                      type="text"
                      data-mx-bare-input="true"
                      value={todoSearch}
                      onChange={(e) => setTodoSearch(e.target.value)}
                      placeholder="Aufgaben filtern…"
                      className="w-full text-xs border-0 bg-transparent shadow-none outline-none text-[var(--lumina-text)] placeholder:text-[var(--lumina-text-muted)] focus:outline-none"
                    />
                    {todoSearch && (
                      <button
                        type="button"
                        data-mx-ghost="true"
                        onClick={() => setTodoSearch('')}
                        className="mx-icon-ghost ml-1 text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)]"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div className="space-y-2.5">
                {sortedTodos.length === 0 ? (
                  <div className="py-10 px-4 text-center text-sm text-[var(--lumina-text-muted)] rounded-2xl bg-[var(--lumina-bg)]/60">
                    {todoSearch || todoFilter !== 'all'
                      ? 'Keine Aufgaben passend zum aktuellen Filter gefunden.'
                      : 'Alles frei und ruhig hier. Schreib oben einfach deinen nächsten Gedanken auf!'}
                  </div>
                ) : (
                  sortedTodos.map((todo) => (
                    <BoardTodoItemCard
                      key={todo.id}
                      todo={todo}
                      activeCategory={activeCategory}
                      categories={categories}
                      sortedTodos={sortedTodos}
                      nowTick={nowTick}
                      expandedTodoIds={expandedTodoIds}
                      editingTodoId={editingTodoId}
                      todoTitleDraft={todoTitleDraft}
                      todoDescDraft={todoDescDraft}
                      openDuePickerTodoId={openDuePickerTodoId}
                      dragTodoId={dragTodoId}
                      dragOverTodoId={dragOverTodoId}
                      setTodoTitleDraft={setTodoTitleDraft}
                      setTodoDescDraft={setTodoDescDraft}
                      setEditingTodoId={setEditingTodoId}
                      setOpenDuePickerTodoId={setOpenDuePickerTodoId}
                      setDragTodoId={setDragTodoId}
                      setDragOverTodoId={setDragOverTodoId}
                      handleToggleTodo={handleToggleTodo}
                      handleToggleExpandTodo={handleToggleExpandTodo}
                      handleStartEditTodo={handleStartEditTodo}
                      handleSaveTodoEdit={handleSaveTodoEdit}
                      handleToggleTodoImportant={handleToggleTodoImportant}
                      handleToggleTodoTag={handleToggleTodoTag}
                      handleDeleteTodo={handleDeleteTodo}
                      handleMoveTodo={handleMoveTodo}
                      handleMoveTodoToOtherCategory={handleMoveTodoToOtherCategory}
                      handleSetTodoDue={handleSetTodoDue}
                      handleSnoozeTodo={handleSnoozeTodo}
                      handleDropTodoOn={handleDropTodoOn}
                      requestBrowserNotificationPermission={requestBrowserNotificationPermission}
                      handleConvertTodoToNote={handleConvertTodoToNote}
                      handleAttachTodoImage={handleAttachTodoImage}
                      handleRemoveTodoAttachment={handleRemoveTodoAttachment}
                      onPreviewAttachment={onPreviewAttachment}
                    />
                  ))
                )}
              </div>
            </section>
  );
};
