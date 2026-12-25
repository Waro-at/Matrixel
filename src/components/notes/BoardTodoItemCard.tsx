import { Capacitor } from '@capacitor/core';
import { defaultMxDateiDialog } from '../../modules/fileManager/MxDateiDialog';
import { BOARD_TODO_TAGS, detectAutoTagsFromText } from './NotesBoardHelpers';
import React from 'react';
import {
  ArrowRightLeft,
  Bell,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  FileText,
  GripVertical,
  Pencil,
  Star,
  Trash2,
} from 'lucide-react';
import {
  exportTodoToAndroidCalendar,
  formatTodoDueBadge,
  type NotesTodoCategory,
  type TodoImageAttachment,
  type TodoItem,
} from '../../services/notesTodoStorage';
import { BoardTodoAttachmentsStrip } from './BoardTodoAttachmentsStrip';
import { MxSelect } from '../../core/ui/MxSelect';
import { TodoActionMenu } from './BoardItemActionMenu';
import { TodoSkizzenBlattPickerModal, hatTodoBildDropDaten, verarbeiteTodoBildDrop } from './TodoSkizzenBlattPickerModal';

export interface BoardTodoItemCardProps {
  todo: TodoItem;
  activeCategory: NotesTodoCategory;
  categories: NotesTodoCategory[];
  sortedTodos: TodoItem[];
  nowTick: number;
  expandedTodoIds: Record<string, boolean>;
  editingTodoId: string | null;
  todoTitleDraft: string;
  todoDescDraft: string;
  openDuePickerTodoId: string | null;
  dragTodoId: string | null;
  dragOverTodoId: string | null;
  setTodoTitleDraft: (val: string) => void;
  setTodoDescDraft: (val: string) => void;
  setEditingTodoId: (id: string | null) => void;
  setOpenDuePickerTodoId: React.Dispatch<React.SetStateAction<string | null>>;
  setDragTodoId: (id: string | null) => void;
  setDragOverTodoId: (id: string | null) => void;
  handleToggleTodo: (todoId: string) => void;
  handleToggleExpandTodo: (todo: TodoItem, autoEditIfEmpty?: boolean) => void;
  handleStartEditTodo: (todo: TodoItem) => void;
  handleSaveTodoEdit: (todoId: string) => void;
  handleToggleTodoImportant: (todoId: string) => void;
  handleToggleTodoTag?: (todoId: string, tagId: string) => void;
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

export const BoardTodoItemCard: React.FC<BoardTodoItemCardProps> = ({
  todo,
  activeCategory,
  categories,
  sortedTodos,
  nowTick,
  expandedTodoIds,
  editingTodoId,
  todoTitleDraft,
  todoDescDraft,
  openDuePickerTodoId,
  dragTodoId,
  dragOverTodoId,
  setTodoTitleDraft,
  setTodoDescDraft,
  setEditingTodoId,
  setOpenDuePickerTodoId,
  setDragTodoId,
  setDragOverTodoId,
  handleToggleTodo,
  handleToggleExpandTodo,
  handleStartEditTodo,
  handleSaveTodoEdit,
  handleToggleTodoImportant,
  handleToggleTodoTag,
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
  const quickFileInputRef = React.useRef<HTMLInputElement | null>(null);
  const [sketchPickerOpen, setSketchPickerOpen] = React.useState(false);
  const [fileDropHighlight, setFileDropHighlight] = React.useState(false);
                    const hasDesc = Boolean(todo.description?.trim());
                    const isExpanded = Boolean(expandedTodoIds[todo.id]);
                    const isEditing = editingTodoId === todo.id;
                    const isTodoDragOver = dragOverTodoId === todo.id && dragTodoId !== todo.id;

                    return (
                      <div
                        key={todo.id}
                        draggable={!isEditing}
                        onDragStart={(e) => {
                          setDragTodoId(todo.id);
                          e.dataTransfer.effectAllowed = 'move';
                        }}
                        onDragOver={(e) => {
                          if (!dragTodoId && handleAttachTodoImage && hatTodoBildDropDaten(e.dataTransfer)) {
                            e.preventDefault();
                            if (!fileDropHighlight) setFileDropHighlight(true);
                            return;
                          }
                          if (!dragTodoId || dragTodoId === todo.id) return;
                          e.preventDefault();
                          if (dragOverTodoId !== todo.id) setDragOverTodoId(todo.id);
                        }}
                        onDragLeave={() => {
                          if (fileDropHighlight) setFileDropHighlight(false);
                          if (dragOverTodoId === todo.id) setDragOverTodoId(null);
                        }}
                        onDrop={(e) => {
                          setFileDropHighlight(false);
                          if (!dragTodoId && handleAttachTodoImage && verarbeiteTodoBildDrop(e.dataTransfer, (f) => handleAttachTodoImage(todo.id, f))) {
                            e.preventDefault();
                            return;
                          }
                          e.preventDefault();
                          handleDropTodoOn(todo.id);
                          setDragTodoId(null);
                          setDragOverTodoId(null);
                        }}
                        onDragEnd={() => {
                          setDragTodoId(null);
                          setDragOverTodoId(null);
                        }}
                        className={`mx-card group flex flex-col px-3.5 py-3 rounded-2xl transition-all ${
                          todo.done
                            ? 'bg-[var(--lumina-bg)]/45 opacity-65'
                            : 'bg-[var(--lumina-bg)] hover:shadow-sm'
                        } ${isTodoDragOver || fileDropHighlight ? 'ring-2 ring-[var(--lumina-accent)]' : ''}`}
                      >
                        <div className="flex flex-wrap items-center gap-2 w-full">
                          <span
                            className="cursor-grab active:cursor-grabbing text-[var(--lumina-text-muted)] opacity-40 hover:opacity-100 shrink-0"
                            title="Ziehen zum Sortieren"
                          >
                            <GripVertical className="w-3.5 h-3.5" />
                          </span>

                          <button
                            type="button"
                            onClick={() => handleToggleTodo(todo.id)}
                            style={
                              {
                                '--mx-swatch-bg': todo.done ? '#10b981' : 'var(--mx-card-bg)',
                                '--mx-swatch-border': todo.done ? '#059669' : 'var(--mx-card-border)',
                              } as React.CSSProperties
                            }
                            className={`mx-swatch rounded-full w-6 h-6 flex items-center justify-center transition-all shrink-0 ${
                              todo.done ? 'text-white' : 'hover:opacity-90'
                            }`}
                            title={todo.done ? 'Wieder öffnen' : 'Sanft abhaken'}
                          >
                            {todo.done && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                          </button>

                          <div className="flex-1 min-w-[155px] flex flex-col gap-1">
                            <span
                              onClick={() => handleToggleExpandTodo(todo, false)}
                              title={todo.description ? `${detectAutoTagsFromText(todo.text, todo.tags || []).map((tgId) => {
                                const meta = BOARD_TODO_TAGS.find((m) => m.id === tgId);
                                if (!meta) return null;
                                return (
                                  <span
                                    key={tgId}
                                    title={`Tag: ${meta.label}`}
                                    className="mr-1.5 inline-flex items-center rounded-full bg-black/[0.06] dark:bg-white/[0.1] px-1.5 py-0.2 text-[10px] font-semibold align-middle"
                                  >
                                    {meta.emoji} {meta.label}
                                  </span>
                                );
                              })}
                              {todo.text} — ${todo.description}` : todo.text}
                              className={`text-sm font-medium leading-snug cursor-pointer break-words ${
                                todo.done
                                  ? 'line-through text-[var(--lumina-text-muted)]'
                                  : 'text-[var(--lumina-text)]'
                              }`}
                            >
                              {todo.aiCreated && !todo.done && (
                                <span
                                  title="Neu von der KI eingetragen"
                                  className="mr-1.5 inline-flex items-center rounded-full bg-[var(--lumina-accent-soft)] px-1.5 py-0.2 text-[10px] font-semibold text-[var(--lumina-accent-text)] align-middle"
                                >
                                  ✨ KI
                                </span>
                              )}
                              {todo.text}
                              {hasDesc && (
                                <FileText className="w-3.5 h-3.5 inline-block ml-1.5 opacity-55 align-text-bottom" />
                              )}
                            </span>
                            {!isExpanded && !isEditing && (todo.attachments?.length ?? 0) > 0 && (
                              <BoardTodoAttachmentsStrip
                                attachments={todo.attachments}
                                onRemoveAttachment={
                                  handleRemoveTodoAttachment
                                    ? (attId) => handleRemoveTodoAttachment(todo.id, attId)
                                    : undefined
                                }
                                onPreviewAttachment={onPreviewAttachment}
                              />
                            )}
                            {(() => {
                              const dueInfo = formatTodoDueBadge(todo.dueAt, todo.snoozedUntil);
                              if (!dueInfo) return null;
                              return (
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setOpenDuePickerTodoId((prev) => (prev === todo.id ? null : todo.id))
                                    }
                                    className={`mx-btn inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-medium transition-all ${
                                      todo.done
                                        ? 'bg-black/5 dark:bg-white/5 text-[var(--lumina-text-muted)]'
                                        : dueInfo.isOverdue
                                        ? 'bg-rose-500/20 text-rose-600 dark:text-rose-300 border border-rose-500/40 animate-pulse font-semibold'
                                        : dueInfo.isToday
                                        ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30'
                                        : 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-text)] border border-[var(--lumina-accent)]/40'
                                    }`}
                                  >
                                    <Bell className="w-3 h-3" />
                                    <span>
                                      {dueInfo.isOverdue && !todo.done
                                        ? `Jetzt fällig · ${dueInfo.label}`
                                        : dueInfo.label}
                                    </span>
                                  </button>
                                  {!todo.done && (
                                    <button
                                      type="button"
                                      onClick={() => exportTodoToAndroidCalendar(todo, activeCategory.name)}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-medium bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25 transition-colors"
                                    >
                                      <span>📲 Handy-Wecker</span>
                                    </button>
                                  )}
                                </div>
                              );
                            })()}
                          </div>

                          <div className="ml-auto shrink-0 flex items-center gap-0.5">
                            <button
                              type="button"
                              data-mx-ghost="true"
                              onClick={() => handleToggleTodoImportant(todo.id)}
                              className={`mx-icon-ghost p-1.5 rounded-full transition-opacity shrink-0 ${
                                todo.important
                                  ? 'text-amber-500 opacity-100'
                                  : 'text-[var(--lumina-text-muted)] opacity-70 group-hover:opacity-100 hover:text-amber-500'
                              }`}
                              title="Wichtig markieren"
                            >
                              <Star
                                className="w-4 h-4"
                                fill={todo.important ? 'currentColor' : 'none'}
                              />
                            </button>

                            {handleAttachTodoImage && (
                              <input
                                ref={quickFileInputRef}
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (f) handleAttachTodoImage(todo.id, f);
                                  e.currentTarget.value = '';
                                }}
                              />
                            )}
                            <TodoActionMenu
                              hasDue={Boolean(todo.dueAt || todo.snoozedUntil)}
                              hasDescription={hasDesc}
                              isExpanded={isExpanded}
                              onEdit={() =>
                                isEditing ? setEditingTodoId(null) : handleStartEditTodo(todo)
                              }
                              onToggleDuePicker={() =>
                                setOpenDuePickerTodoId((prev) => (prev === todo.id ? null : todo.id))
                              }
                              onToggleExpand={() => handleToggleExpandTodo(todo, false)}
                              onMove={(dir) => handleMoveTodo(todo.id, dir)}
                              onConvertToNote={
                                handleConvertTodoToNote ? () => handleConvertTodoToNote(todo.id) : undefined
                              }
                              onAttachImage={
                                handleAttachTodoImage ? () => {
                                    if (Capacitor.isNativePlatform()) {
                                      quickFileInputRef.current?.click();
                                      return;
                                    }
                                    void defaultMxDateiDialog
                                      .openFile({
                                        title: 'Bild an Aufgabe anhängen',
                                        initialDir: 'Screenshots',
                                        acceptExtensions: ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.svg'],
                                      })
                                      .then((r) => {
                                        if (r?.file && handleAttachTodoImage) {
                                          handleAttachTodoImage(todo.id, r.file);
                                        }
                                      });
                                  } : undefined
                              }
                              onAttachFromSketch={handleAttachTodoImage ? () => setSketchPickerOpen(true) : undefined}
                              onDelete={() => handleDeleteTodo(todo.id)}
                            />
                          </div>
                        </div>

                        {openDuePickerTodoId === todo.id && (
                          <div className="mt-2.5 ml-8 mr-1 p-3 rounded-2xl bg-[var(--lumina-surface)] border border-[var(--lumina-border)] shadow-sm space-y-2.5 animate-fadeIn">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-[var(--lumina-text)] flex items-center gap-1.5">
                                <Clock className="w-3.5 h-3.5 text-[var(--lumina-accent)]" />
                                <span>Wann soll Matrixel dich erinnern?</span>
                              </span>
                              <button
                                type="button"
                                onClick={() => setOpenDuePickerTodoId(null)}
                                className="text-xs text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)] px-1"
                              >
                                ✕
                              </button>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  handleSetTodoDue(activeCategory.id, todo.id, Date.now() + 60 * 60_000)
                                }
                                className="px-2.5 py-1 rounded-full text-xs font-medium bg-[var(--lumina-bg)] hover:bg-[var(--lumina-accent)]/15 text-[var(--lumina-text)] transition-colors"
                              >
                                ⏱️ In 1 Std.
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const d = new Date();
                                  d.setHours(18, 0, 0, 0);
                                  if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1);
                                  handleSetTodoDue(activeCategory.id, todo.id, d.getTime());
                                }}
                                className="px-2.5 py-1 rounded-full text-xs font-medium bg-[var(--lumina-bg)] hover:bg-[var(--lumina-accent)]/15 text-[var(--lumina-text)] transition-colors"
                              >
                                ☀️ Heute 18:00
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const d = new Date();
                                  d.setDate(d.getDate() + 1);
                                  d.setHours(9, 0, 0, 0);
                                  handleSetTodoDue(activeCategory.id, todo.id, d.getTime());
                                }}
                                className="px-2.5 py-1 rounded-full text-xs font-medium bg-[var(--lumina-bg)] hover:bg-[var(--lumina-accent)]/15 text-[var(--lumina-text)] transition-colors"
                              >
                                🌅 Morgen 09:00
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const d = new Date();
                                  d.setDate(d.getDate() + 7);
                                  d.setHours(9, 0, 0, 0);
                                  handleSetTodoDue(activeCategory.id, todo.id, d.getTime());
                                }}
                                className="px-2.5 py-1 rounded-full text-xs font-medium bg-[var(--lumina-bg)] hover:bg-[var(--lumina-accent)]/15 text-[var(--lumina-text)] transition-colors"
                              >
                                📅 Nächste Woche
                              </button>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              <input
                                type="datetime-local"
                                defaultValue={
                                  todo.dueAt
                                    ? new Date(todo.dueAt - new Date().getTimezoneOffset() * 60000)
                                        .toISOString()
                                        .slice(0, 16)
                                    : ''
                                }
                                onChange={(e) => {
                                  const val = e.target.value;
                                  if (!val) return;
                                  const ts = new Date(val).getTime();
                                  if (Number.isFinite(ts)) {
                                    handleSetTodoDue(activeCategory.id, todo.id, ts);
                                  }
                                }}
                                className="rounded-xl bg-[var(--lumina-bg)] border border-[var(--lumina-border)] px-3 py-1.5 text-xs text-[var(--lumina-text)] focus:outline-none focus:border-[var(--lumina-accent)]"
                              />
                              <button
                                type="button"
                                onClick={() => exportTodoToAndroidCalendar(todo, activeCategory.name)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25 transition-colors"
                              >
                                <Calendar className="w-3.5 h-3.5" />
                                <span>📲 In Android-Kalender</span>
                              </button>
                              {(todo.dueAt || todo.snoozedUntil) && (
                                <button
                                  type="button"
                                  onClick={() => handleSetTodoDue(activeCategory.id, todo.id, undefined)}
                                  className="px-2.5 py-1.5 rounded-xl text-xs text-rose-500 hover:bg-rose-500/10 transition-colors"
                                >
                                  Termin löschen
                                </button>
                              )}
                            </div>
                          </div>
                        )}

                        {(isExpanded || isEditing) && (
                          <div className="pl-8 pr-2 pt-2.5 pb-1 space-y-2">
                            {isEditing ? (
                              <div className="rounded-2xl bg-[var(--lumina-surface)] border border-[var(--lumina-border)]/60 p-3 space-y-2.5 shadow-xs">
                                <div>
                                  <label className="block text-[10.5px] font-semibold uppercase tracking-wide text-[var(--lumina-text-muted)] mb-1">
                                    Aufgaben-Titel
                                  </label>
                                  <input
                                    type="text"
                                    value={todoTitleDraft}
                                    onChange={(e) => setTodoTitleDraft(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Escape') {
                                        e.stopPropagation();
                                        setEditingTodoId(null);
                                      } else if (e.key === 'Enter') {
                                        e.preventDefault();
                                        handleSaveTodoEdit(todo.id);
                                      }
                                    }}
                                    autoFocus
                                    className="w-full rounded-xl bg-[var(--lumina-bg)] px-3 py-1.5 text-sm font-medium text-[var(--lumina-text)] focus:outline-none border border-[var(--lumina-border)]/50 focus:border-[var(--lumina-accent)]"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10.5px] font-semibold uppercase tracking-wide text-[var(--lumina-text-muted)] mb-1">
                                    Kurzbeschreibung / Details
                                  </label>
                                  <textarea
                                    value={todoDescDraft}
                                    onChange={(e) => setTodoDescDraft(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Escape') {
                                        e.stopPropagation();
                                        setEditingTodoId(null);
                                      } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                                        e.preventDefault();
                                        handleSaveTodoEdit(todo.id);
                                      }
                                    }}
                                    onPaste={(e) => {
                                      if (!handleAttachTodoImage) return;
                                      const items = Array.from(e.clipboardData?.items ?? []);
                                      const imgItem = items.find((it) => it.type.startsWith('image/'));
                                      const f = imgItem?.getAsFile();
                                      if (f) {
                                        e.preventDefault();
                                        handleAttachTodoImage(todo.id, f);
                                      }
                                    }}
                                    placeholder="Optionale Details… (Tipp: Mit Strg+V direkt Screenshot einfügen!)"
                                    rows={2}
                                    className="w-full rounded-xl bg-[var(--lumina-bg)] px-3 py-2 text-xs leading-relaxed text-[var(--lumina-text)] placeholder:text-[var(--lumina-text-muted)] focus:outline-none border border-[var(--lumina-border)]/50 focus:border-[var(--lumina-accent)] resize-y"
                                  />
                                </div>
                                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                  {categories.length > 1 ? (
                                    <div className="inline-flex items-center gap-1.5 text-xs">
                                      <ArrowRightLeft className="w-3.5 h-3.5 text-[var(--lumina-text-muted)]" />
                                      <MxSelect
                                        value=""
                                        placeholder="In andere Liste verschieben…"
                                        onChange={(targetCatId) => {
                                          if (targetCatId) handleMoveTodoToOtherCategory(todo.id, targetCatId);
                                        }}
                                        options={categories
                                          .filter((c) => c.id !== activeCategory.id)
                                          .map((c) => ({ value: c.id, label: `${c.icon} ${c.name}` }))}
                                        width={240}
                                      />
                                    </div>
                                  ) : (
                                    <span />
                                  )}
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => setEditingTodoId(null)}
                                      className="mx-btn px-3 py-1 rounded-full text-xs text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)]"
                                    >
                                      Abbrechen
                                    </button>
                                    <button
                                      type="button"
                                      data-variant="primary"
                                      onClick={() => handleSaveTodoEdit(todo.id)}
                                      className="mx-btn px-3.5 py-1 rounded-full text-xs font-semibold bg-[var(--lumina-accent)] text-white shadow-sm"
                                    >
                                      Speichern
                                    </button>
                                  </div>
                                </div>
                              </div>
                            ) : (
                              <div className="space-y-1.5">
                                <div
                                  onClick={() => handleStartEditTodo(todo)}
                                  title="Klicken zum Bearbeiten von Titel & Beschreibung"
                                  className="rounded-xl bg-black/5 dark:bg-white/5 px-3 py-2 text-xs leading-relaxed text-[var(--lumina-text)]/85 hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer flex items-start justify-between gap-2"
                                >
                                  <p className="whitespace-pre-wrap break-words flex-1">
                                    {todo.description || (
                                      <span className="italic text-[var(--lumina-text-muted)]">
                                        Keine Zusatzinfo – hier klicken zum Bearbeiten oder Verschieben…
                                      </span>
                                    )}
                                  </p>
                                  <Pencil className="w-3 h-3 text-[var(--lumina-text-muted)] shrink-0 mt-0.5 opacity-60" />
                                </div>
                              </div>
                            )}
                            <BoardTodoAttachmentsStrip
                              attachments={todo.attachments}
                              showUploadButton={Boolean(handleAttachTodoImage)}
                              onAttachFile={
                                handleAttachTodoImage ? (f) => handleAttachTodoImage(todo.id, f) : undefined
                              }
                              onRemoveAttachment={
                                handleRemoveTodoAttachment
                                  ? (attId) => handleRemoveTodoAttachment(todo.id, attId)
                                  : undefined
                              }
                              onOpenSketchPicker={handleAttachTodoImage ? () => setSketchPickerOpen(true) : undefined}
                              onPreviewAttachment={onPreviewAttachment}
                            />
                          </div>
                        )}
                        {sketchPickerOpen && handleAttachTodoImage && (
                          <TodoSkizzenBlattPickerModal
                            onSelectSketchFile={(f) => handleAttachTodoImage(todo.id, f)}
                            onClose={() => setSketchPickerOpen(false)}
                          />
                        )}
                      </div>
                    );
};
