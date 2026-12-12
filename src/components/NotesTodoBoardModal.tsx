import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Calendar,
  Check,
  ChevronDown,
  Clock,
  ChevronUp,
  Eye,
  EyeOff,
  FileText,
  Pencil,
  Pin,
  Plus,
  Search,
  Send,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {
  exportTodoToAndroidCalendar,
  formatTodoDueBadge,
  loadNotesTodoCategories,
  playGentleReminderChime,
  saveNotesTodoCategories,
  subscribeNotesTodoChanges,
  type NoteCard,
  type NoteCardColor,
  type NotesTodoCategory,
  type TodoItem,
} from '../services/notesTodoStorage';

export interface NotesTodoBoardModalProps {
  isOpen: boolean;
  onClose: () => void;
  embeddedStage?: boolean;
  onRequestChatSheet?: (mode: 'full' | 'mid' | 'min') => void;
}

const LIST_ICON_CHOICES = ['🌸', '💼', '🛠️', '📋', '✨', '💡', '🌿', '🎯', '📚', '🏡'];

const NOTE_COLOR_OPTIONS: Array<{
  id: NoteCardColor;
  label: string;
  cardClass: string;
  swatchClass: string;
}> = [
  {
    id: 'default',
    label: 'Neutral',
    cardClass: 'bg-[var(--lumina-surface)] border-[var(--lumina-border)]/60',
    swatchClass: 'bg-[var(--lumina-surface)] border-[var(--lumina-border)]',
  },
  {
    id: 'rose',
    label: 'Rosé',
    cardClass: 'bg-rose-500/10 border-rose-400/30',
    swatchClass: 'bg-rose-400/75 border-rose-400',
  },
  {
    id: 'sage',
    label: 'Salbei',
    cardClass: 'bg-emerald-500/10 border-emerald-400/30',
    swatchClass: 'bg-emerald-400/75 border-emerald-400',
  },
  {
    id: 'lavender',
    label: 'Lavendel',
    cardClass: 'bg-violet-500/10 border-violet-400/30',
    swatchClass: 'bg-violet-400/75 border-violet-400',
  },
  {
    id: 'amber',
    label: 'Sonnenschein',
    cardClass: 'bg-amber-500/10 border-amber-400/30',
    swatchClass: 'bg-amber-400/75 border-amber-400',
  },
  {
    id: 'sky',
    label: 'Himmelblau',
    cardClass: 'bg-sky-500/10 border-sky-400/30',
    swatchClass: 'bg-sky-400/75 border-sky-400',
  },
];

function getNoteCardColorClass(color?: NoteCardColor): string {
  return (
    NOTE_COLOR_OPTIONS.find((opt) => opt.id === (color ?? 'default'))?.cardClass ??
    NOTE_COLOR_OPTIONS[0].cardClass
  );
}

function createLocalId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export const NotesTodoBoardModal: React.FC<NotesTodoBoardModalProps> = ({
  isOpen,
  onClose,
  embeddedStage = false,
  onRequestChatSheet,
}) => {
  const [categories, setCategories] = useState<NotesTodoCategory[]>(() =>
    loadNotesTodoCategories()
  );
  const [activeCategoryId, setActiveCategoryId] = useState<string>(
    () => loadNotesTodoCategories()[0]?.id || ''
  );

  const [newTodoText, setNewTodoText] = useState('');
  const [expandedTodoIds, setExpandedTodoIds] = useState<Record<string, boolean>>({});
  const [editingTodoId, setEditingTodoId] = useState<string | null>(null);
  const [todoDescDraft, setTodoDescDraft] = useState('');
  const [newTodoImportant, setNewTodoImportant] = useState(false);
  const [newTodoDueAt, setNewTodoDueAt] = useState<number | undefined>(undefined);
  const [openDuePickerTodoId, setOpenDuePickerTodoId] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());

  // 15-Sekunden-Wächter für fällige Erinnerungen (inkl. Android/Browser-Notification & sanftem Glockenton)
  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = Date.now();
      setNowTick(now);
      const currentCats = loadNotesTodoCategories();
      let changed = false;
      for (const cat of currentCats) {
        for (const t of cat.todos) {
          if (t.done) continue;
          const eff = t.snoozedUntil && t.snoozedUntil > (t.dueAt || 0) ? t.snoozedUntil : t.dueAt;
          if (eff && eff <= now && (!t.notifiedAt || t.notifiedAt < eff)) {
            t.notifiedAt = now;
            changed = true;
            playGentleReminderChime();
            if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
              try {
                new Notification(`🌸 Erinnerung: ${t.text}`, {
                  body: t.description || `Liste: ${cat.icon} ${cat.name}`,
                  tag: `matrixel-todo-${t.id}`,
                });
              } catch {}
            }
          }
        }
      }
      if (changed) {
        saveNotesTodoCategories(currentCats);
      }
    }, 12000);
    return () => window.clearInterval(timer);
  }, []);

  const requestBrowserNotificationPermission = () => {
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission().catch(() => {});
    }
  };

  const handleSetTodoDue = (categoryId: string, todoId: string, dueTs: number | undefined) => {
    requestBrowserNotificationPermission();
    updateTodoItem(categoryId, todoId, {
      dueAt: dueTs,
      snoozedUntil: undefined,
      notifiedAt: undefined,
    });
    setOpenDuePickerTodoId(null);
  };

  const handleSnoozeTodo = (categoryId: string, todoId: string, minutes: number) => {
    const targetTs = Date.now() + minutes * 60_000;
    updateTodoItem(categoryId, todoId, {
      snoozedUntil: targetTs,
      notifiedAt: undefined,
    });
  };
  const [hideCompletedTodos, setHideCompletedTodos] = useState(false);

  const [noteSearch, setNoteSearch] = useState('');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [draftNoteTitle, setDraftNoteTitle] = useState('');
  const [draftNoteContent, setDraftNoteContent] = useState('');
  const [draftNoteColor, setDraftNoteColor] = useState<NoteCardColor>('default');

  const [creatingList, setCreatingList] = useState(false);
  const [newListName, setNewListName] = useState('');
  const [newListIcon, setNewListIcon] = useState('🌸');

  const [renamingListId, setRenamingListId] = useState<string | null>(null);
  const [renameListText, setRenameListText] = useState('');
  const [renameListIcon, setRenameListIcon] = useState('📋');

  const [mobileSection, setMobileSection] = useState<'both' | 'todos' | 'notes'>('both');
  const [sentToast, setSentToast] = useState(false);
  const [confirmDeleteListId, setConfirmDeleteListId] = useState<string | null>(null);
  const [zenMode, setZenMode] = useState(false);

  useEffect(() => {
    const onZenMode = (ev: Event) => {
      const detail = (ev as CustomEvent<{ active?: boolean; collapsed?: boolean } | undefined>)
        .detail;
      if (typeof detail?.active === 'boolean') {
        setZenMode(detail.active);
      } else if (typeof detail?.collapsed === 'boolean') {
        setZenMode(detail.collapsed);
      }
    };
    window.addEventListener('matrixel:whiteboard-zen-mode', onZenMode);
    return () => window.removeEventListener('matrixel:whiteboard-zen-mode', onZenMode);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const fresh = loadNotesTodoCategories();
    setCategories(fresh);
    if (!fresh.some((c) => c.id === activeCategoryId) && fresh[0]) {
      setActiveCategoryId(fresh[0].id);
    }
  }, [isOpen, activeCategoryId]);

  useEffect(() => {
    return subscribeNotesTodoChanges((updated) => {
      setCategories(updated);
    });
  }, []);

  useEffect(() => {
    if (!isOpen || embeddedStage) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !editingNoteId && !creatingList && !renamingListId) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, embeddedStage, editingNoteId, creatingList, renamingListId, onClose]);

  const activeCategory = useMemo(
    () => categories.find((c) => c.id === activeCategoryId) ?? categories[0] ?? null,
    [categories, activeCategoryId]
  );

  const persistCategories = (next: NotesTodoCategory[]) => {
    setCategories(next);
    saveNotesTodoCategories(next);
  };

  const updateActiveCategory = (updater: (cat: NotesTodoCategory) => NotesTodoCategory) => {
    if (!activeCategory) return;
    persistCategories(categories.map((c) => (c.id === activeCategory.id ? updater(c) : c)));
  };

  const handleToggleAiVisible = () => {
    updateActiveCategory((cat) => ({ ...cat, aiVisible: !cat.aiVisible }));
  };

  const handleCreateList = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newListName.trim();
    if (!trimmed) return;
    const created: NotesTodoCategory = {
      id: createLocalId('cat'),
      name: trimmed,
      icon: newListIcon || '🌸',
      aiVisible: true,
      todos: [],
      notes: [],
    };
    persistCategories([...categories, created]);
    setActiveCategoryId(created.id);
    setNewListName('');
    setCreatingList(false);
  };

  const handleStartRenameList = (cat: NotesTodoCategory) => {
    setRenamingListId(cat.id);
    setRenameListText(cat.name);
    setRenameListIcon(cat.icon || '🌸');
  };

  const handleCommitRenameList = (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingListId) return;
    const trimmed = renameListText.trim();
    if (trimmed) {
      persistCategories(
        categories.map((c) =>
          c.id === renamingListId ? { ...c, name: trimmed, icon: renameListIcon || c.icon } : c
        )
      );
    }
    setRenamingListId(null);
  };

  const handleDeleteList = (id: string) => {
    if (categories.length <= 1) return;
    const next = categories.filter((c) => c.id !== id);
    persistCategories(next);
    if (activeCategoryId === id && next[0]) setActiveCategoryId(next[0].id);
    setConfirmDeleteListId(null);
  };

  const handleAddTodo = (e: React.FormEvent) => {
    e.preventDefault();
    const text = newTodoText.trim();
    if (!text || !activeCategory) return;
    const item: TodoItem = {
      id: createLocalId('todo'),
      text,
      done: false,
      important: newTodoImportant,
      ...(newTodoDueAt ? { dueAt: newTodoDueAt } : {}),
      createdAt: Date.now(),
    };
    updateActiveCategory((cat) => ({ ...cat, todos: [item, ...cat.todos] }));
    setNewTodoText('');
    setNewTodoImportant(false);
    setNewTodoDueAt(undefined);
  };

  const handleToggleTodo = (todoId: string) => {
    updateActiveCategory((cat) => ({
      ...cat,
      todos: cat.todos.map((t) => (t.id === todoId ? { ...t, done: !t.done } : t)),
    }));
  };

  const handleToggleTodoImportant = (todoId: string) => {
    updateActiveCategory((cat) => ({
      ...cat,
      todos: cat.todos.map((t) => (t.id === todoId ? { ...t, important: !t.important } : t)),
    }));
  };

  const handleDeleteTodo = (todoId: string) => {
    if (editingTodoId === todoId) {
      setEditingTodoId(null);
    }
    updateActiveCategory((cat) => ({
      ...cat,
      todos: cat.todos.filter((t) => t.id !== todoId),
    }));
  };

  const updateTodoItem = (categoryId: string, todoId: string, patch: Partial<TodoItem>) => {
    persistCategories(
      categories.map((cat) =>
        cat.id === categoryId
          ? {
              ...cat,
              todos: cat.todos.map((t) => (t.id === todoId ? { ...t, ...patch } : t)),
            }
          : cat
      )
    );
  };

  const handleToggleExpandTodo = (todo: TodoItem, autoEditIfEmpty = false) => {
    const currentlyExpanded = Boolean(expandedTodoIds[todo.id]);
    const nextExpanded = !currentlyExpanded;
    setExpandedTodoIds((prev) => ({ ...prev, [todo.id]: nextExpanded }));
    if (nextExpanded && autoEditIfEmpty && !todo.description?.trim()) {
      setEditingTodoId(todo.id);
      setTodoDescDraft(todo.description ?? '');
    } else if (!nextExpanded && editingTodoId === todo.id) {
      setEditingTodoId(null);
    }
  };

  const handleStartEditTodoDesc = (todo: TodoItem) => {
    setExpandedTodoIds((prev) => ({ ...prev, [todo.id]: true }));
    setEditingTodoId(todo.id);
    setTodoDescDraft(todo.description ?? '');
  };

  const handleSaveTodoDesc = (todoId: string) => {
    if (!activeCategory) return;
    const cleaned = todoDescDraft.trim();
    updateTodoItem(activeCategory.id, todoId, {
      description: cleaned ? cleaned : undefined,
    });
    setEditingTodoId(null);
  };

  const handleClearCompletedTodos = () => {
    updateActiveCategory((cat) => ({
      ...cat,
      todos: cat.todos.filter((t) => !t.done),
    }));
  };

  const handleCreateNote = () => {
    if (!activeCategory) return;
    const fresh: NoteCard = {
      id: createLocalId('note'),
      title: 'Neue Notiz',
      content: '',
      pinned: false,
      color: 'rose',
      updatedAt: Date.now(),
    };
    updateActiveCategory((cat) => ({ ...cat, notes: [fresh, ...cat.notes] }));
    setEditingNoteId(fresh.id);
    setDraftNoteTitle(fresh.title);
    setDraftNoteContent('');
    setDraftNoteColor('rose');
  };

  const handleStartEditNote = (note: NoteCard) => {
    setEditingNoteId(note.id);
    setDraftNoteTitle(note.title);
    setDraftNoteContent(note.content);
    setDraftNoteColor(note.color ?? 'default');
  };

  const handleSaveNoteEdit = () => {
    if (!editingNoteId) return;
    const cleanTitle = draftNoteTitle.trim() || 'Notiz';
    updateActiveCategory((cat) => ({
      ...cat,
      notes: cat.notes.map((n) =>
        n.id === editingNoteId
          ? {
              ...n,
              title: cleanTitle,
              content: draftNoteContent,
              color: draftNoteColor,
              updatedAt: Date.now(),
            }
          : n
      ),
    }));
    setEditingNoteId(null);
  };

  const handleQuickColorNote = (noteId: string, color: NoteCardColor) => {
    updateActiveCategory((cat) => ({
      ...cat,
      notes: cat.notes.map((n) =>
        n.id === noteId ? { ...n, color, updatedAt: Date.now() } : n
      ),
    }));
  };

  const handleTogglePinNote = (noteId: string) => {
    updateActiveCategory((cat) => ({
      ...cat,
      notes: cat.notes.map((n) =>
        n.id === noteId ? { ...n, pinned: !n.pinned, updatedAt: Date.now() } : n
      ),
    }));
  };

  const handleDeleteNote = (noteId: string) => {
    if (editingNoteId === noteId) setEditingNoteId(null);
    updateActiveCategory((cat) => ({
      ...cat,
      notes: cat.notes.filter((n) => n.id !== noteId),
    }));
  };

  const handleSendListToChat = () => {
    if (!activeCategory) return;
    const lines: string[] = [`📋 **${activeCategory.icon} ${activeCategory.name}**`];
    const openTodos = activeCategory.todos.filter((t) => !t.done);
    const doneTodos = activeCategory.todos.filter((t) => t.done);
    if (openTodos.length > 0) {
      lines.push('\n**Offene Aufgaben:**');
      for (const t of openTodos) lines.push(`- [ ] ${t.important ? '⭐ ' : ''}${t.text}`);
    }
    if (doneTodos.length > 0 && !hideCompletedTodos) {
      lines.push('\n**Erledigt:**');
      for (const t of doneTodos) lines.push(`- [x] ${t.text}`);
    }
    if (activeCategory.notes.length > 0) {
      lines.push('\n**Notizen:**');
      for (const n of activeCategory.notes) {
        lines.push(`- ${n.pinned ? '📌 ' : ''}**${n.title}**: ${n.content.trim()}`);
      }
    }
    window.dispatchEvent(
      new CustomEvent('matrixel:composer-attach-file', {
        detail: { appendText: lines.join('\n') },
      })
    );
    setSentToast(true);
    if (embeddedStage) {
      onRequestChatSheet?.('mid');
      window.setTimeout(() => setSentToast(false), 1500);
    } else {
      window.setTimeout(() => {
        setSentToast(false);
        onClose();
      }, 650);
    }
  };

  const toggleZenBoard = () => {
    const next = !zenMode;
    setZenMode(next);
    window.dispatchEvent(
      new CustomEvent('matrixel:whiteboard-zen-mode', {
        detail: { collapsed: next, active: next },
      })
    );
    window.dispatchEvent(
      new CustomEvent('matrixel:toggle-top-header', { detail: { collapsed: next } })
    );
  };

  if (!isOpen) return null;

  const isMasterTodoCategory = Boolean(
    activeCategory &&
      (activeCategory.id === 'cat_matrixel_master' ||
        /master-to-do/i.test(activeCategory.name))
  );

  const sortedTodos = activeCategory
    ? [...activeCategory.todos]
        .filter((t) => (hideCompletedTodos ? !t.done : true))
        .sort((a, b) => {
          if (a.done !== b.done) return a.done ? 1 : -1;
          return 0;
        })
    : [];

  const todosWithDescription = sortedTodos.filter((t) => Boolean(t.description?.trim()));
  const hasAnyDescriptions = todosWithDescription.length > 0;
  const areAllDescriptionsExpanded =
    hasAnyDescriptions && todosWithDescription.every((t) => Boolean(expandedTodoIds[t.id]));

  const handleToggleAllDescriptions = () => {
    if (!activeCategory) return;
    const targetTodos = sortedTodos.filter((t) => Boolean(t.description?.trim()));
    if (targetTodos.length === 0) return;
    const nextExpandState = !areAllDescriptionsExpanded;
    setExpandedTodoIds((prev) => {
      const next = { ...prev };
      for (const t of activeCategory.todos) {
        if (nextExpandState) {
          if (t.description?.trim()) next[t.id] = true;
        } else {
          next[t.id] = false;
        }
      }
      return next;
    });
    if (!nextExpandState) {
      setEditingTodoId(null);
    }
  };

  const completedCount = activeCategory
    ? activeCategory.todos.filter((t) => t.done).length
    : 0;

  const filteredNotes = activeCategory
    ? [...activeCategory.notes]
        .filter((n) => {
          const q = noteSearch.trim().toLowerCase();
          return !q || n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q);
        })
        .sort((a, b) => {
          if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
          return 0;
        })
    : [];

  const handleMoveTodo = (todoId: string, dir: -1 | 1) => {
    if (!activeCategory) return;
    const list = [...sortedTodos];
    const i = list.findIndex((t) => t.id === todoId);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= list.length || list[i].done !== list[j].done) return;
    [list[i], list[j]] = [list[j], list[i]];
    const vis = new Set(list.map((t) => t.id));
    const rest = activeCategory.todos.filter((t) => !vis.has(t.id));
    const now = Date.now();
    updateActiveCategory((c) => ({
      ...c,
      todos: [...list, ...rest].map((t, idx) => ({ ...t, createdAt: now - idx * 100 })),
    }));
  };

  const handleMoveNote = (noteId: string, dir: -1 | 1) => {
    if (!activeCategory) return;
    const list = [...filteredNotes];
    const i = list.findIndex((n) => n.id === noteId);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= list.length || Boolean(list[i].pinned) !== Boolean(list[j].pinned)) return;
    [list[i], list[j]] = [list[j], list[i]];
    const vis = new Set(list.map((n) => n.id));
    const rest = activeCategory.notes.filter((n) => !vis.has(n.id));
    const now = Date.now();
    updateActiveCategory((c) => ({
      ...c,
      notes: [...list, ...rest].map((n, idx) => ({ ...n, updatedAt: now - idx * 100 })),
    }));
  };

  const boardInner = (
    <div
      className={
        embeddedStage
          ? 'w-full h-full flex flex-col bg-[var(--lumina-bg)] text-[var(--lumina-text)] overflow-hidden'
          : 'w-full max-w-6xl max-h-[92vh] flex flex-col rounded-3xl border border-[var(--lumina-border)]/60 bg-[var(--lumina-bg)] text-[var(--lumina-text)] shadow-2xl overflow-hidden'
      }
      onClick={embeddedStage ? undefined : (e) => e.stopPropagation()}
    >
      {/* Sanfte Kopfzeile mit Listen-Reitern & KI-Zugriffs-Pille */}
      <header className="px-5 sm:px-7 pt-5 pb-4 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {categories.map((cat) => {
            const isActive = activeCategory?.id === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setActiveCategoryId(cat.id);
                  setEditingNoteId(null);
                  setConfirmDeleteListId(null);
                }}
                className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs sm:text-sm font-medium transition-all ${
                  isActive
                    ? 'bg-[var(--lumina-accent)] text-white shadow-sm'
                    : 'bg-[var(--lumina-surface)] text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)] shadow-sm'
                }`}
              >
                <span>{cat.icon}</span>
                <span className="max-w-[190px] truncate">{cat.name}</span>
              </button>
            );
          })}

          {!creatingList ? (
            <button
              type="button"
              onClick={() => {
                setCreatingList(true);
                setRenamingListId(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs sm:text-sm font-medium bg-[var(--lumina-surface)]/80 text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)] shadow-sm transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Neue Liste</span>
            </button>
          ) : (
            <form
              onSubmit={handleCreateList}
              className="inline-flex flex-wrap items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--lumina-surface)] shadow-sm"
            >
              <select
                value={newListIcon}
                onChange={(e) => setNewListIcon(e.target.value)}
                className="px-2 py-1 rounded-full bg-[var(--lumina-bg)] text-sm focus:outline-none"
                aria-label="Symbol wählen"
              >
                {LIST_ICON_CHOICES.map((ic) => (
                  <option key={ic} value={ic}>
                    {ic}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={newListName}
                onChange={(e) => setNewListName(e.target.value)}
                placeholder="Name der Liste…"
                autoFocus
                className="px-3 py-1 rounded-full text-xs sm:text-sm bg-[var(--lumina-bg)] text-[var(--lumina-text)] focus:outline-none"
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

        {/* Rechte Wohlfühl-Steuerung: KI-Zugriff, Freie Ansicht & Schließen */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {activeCategory && (
            <button
              type="button"
              onClick={handleToggleAiVisible}
              aria-pressed={activeCategory.aiVisible}
              title="Legt fest, ob die KI im Chat diese Liste als Live-Gedächtnis mitlesen darf"
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs sm:text-sm font-medium transition-all shadow-sm ${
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

          <button
            type="button"
            onClick={toggleZenBoard}
            className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs sm:text-sm font-medium bg-[var(--lumina-surface)] text-[var(--lumina-text)] hover:bg-[var(--lumina-accent-soft)] shadow-sm transition-colors"
            title={zenMode ? 'Menüs wieder einblenden' : 'Seitenleisten für volle Ruhe ausblenden'}
          >
            <span>{zenMode ? '↘ Menüs einblenden' : '↗ Freie Ansicht'}</span>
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

      {/* Dezente Listen-Unterzeile (Umbenennen, In Chat senden, Mobil-Umschalter) */}
      {activeCategory && (
        <div className="px-5 sm:px-7 pb-3 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            {renamingListId === activeCategory.id ? (
              <form
                onSubmit={handleCommitRenameList}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--lumina-surface)] shadow-sm"
              >
                <select
                  value={renameListIcon}
                  onChange={(e) => setRenameListIcon(e.target.value)}
                  className="px-1.5 py-0.5 rounded-full bg-[var(--lumina-bg)] text-sm"
                >
                  {LIST_ICON_CHOICES.map((ic) => (
                    <option key={ic} value={ic}>
                      {ic}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={renameListText}
                  onChange={(e) => setRenameListText(e.target.value)}
                  autoFocus
                  className="px-2.5 py-0.5 rounded-full text-sm bg-[var(--lumina-bg)] focus:outline-none"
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
              <div className="inline-flex items-center gap-1.5 text-xs text-[var(--lumina-text-muted)]">
                <button
                  type="button"
                  onClick={() => handleStartRenameList(activeCategory)}
                  className="inline-flex items-center gap-1 rounded-full px-3 py-1 hover:bg-[var(--lumina-surface)] hover:text-[var(--lumina-text)] transition-colors"
                >
                  <Pencil className="w-3 h-3" />
                  <span>Liste umbenennen</span>
                </button>
                {categories.length > 1 &&
                  (confirmDeleteListId === activeCategory.id ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--lumina-surface)]">
                      <span>Wirklich löschen?</span>
                      <button
                        type="button"
                        onClick={() => handleDeleteList(activeCategory.id)}
                        className="px-2 py-0.5 rounded-full bg-rose-500 text-white font-semibold"
                      >
                        Ja
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteListId(null)}
                        className="px-1.5"
                      >
                        Nein
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteListId(activeCategory.id)}
                      className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 hover:bg-[var(--lumina-surface)] hover:text-rose-500 transition-colors"
                      title="Liste löschen"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  ))}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            {embeddedStage && onRequestChatSheet && (
              <button
                type="button"
                onClick={() => onRequestChatSheet('mid')}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium bg-[var(--lumina-surface)] text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)] shadow-sm transition-colors"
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

      {/* Mobil-Umschalter */}
      <div className="flex lg:hidden px-5 pb-3 gap-2 shrink-0">
        {(['both', 'todos', 'notes'] as const).map((sec) => (
          <button
            key={sec}
            type="button"
            onClick={() => setMobileSection(sec)}
            className={`flex-1 py-1.5 rounded-full text-xs font-medium transition-colors ${
              mobileSection === sec
                ? 'bg-[var(--lumina-accent)] text-white shadow-sm'
                : 'bg-[var(--lumina-surface)] text-[var(--lumina-text-muted)]'
            }`}
          >
            {sec === 'both' ? 'Alles' : sec === 'todos' ? 'Aufgaben' : 'Notizen'}
          </button>
        ))}
      </div>

      {/* 🔔 ROMANAS LIVE-ERINNERUNGS-BANNER FÜR FÄLLIGE AUFGABEN */}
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
          <div className="mx-5 sm:mx-7 mb-3 rounded-3xl bg-rose-500/15 dark:bg-rose-500/20 border border-rose-400/40 p-3.5 shadow-sm animate-fadeIn">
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
                      title="In 15 Minuten noch einmal erinnern"
                    >
                      <span>💤 +15 Min.</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSnoozeTodo(cat.id, todo.id, 60)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25 transition-colors"
                      title="In 1 Stunde noch einmal erinnern"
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

      {/* Hauptbühne: Viel Luft, runde Wohlfühl-Flächen & sanfte Pastell-Kärtchen */}
      {activeCategory && (
        <div className="flex-1 overflow-y-auto px-5 sm:px-7 pb-7 pt-1">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            {/* LINKE SEITE: RUHIGER TO-DO-BEREICH */}
            <section
              className={`flex flex-col rounded-3xl bg-[var(--lumina-surface)]/85 p-6 shadow-sm ${
                mobileSection === 'notes' ? 'hidden lg:flex' : 'flex'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <h3 className="text-base font-semibold text-[var(--lumina-text)]">
                  Meine Gedanken &amp; Aufgaben
                </h3>
                <div className="flex flex-wrap items-center gap-1.5">
                  {hasAnyDescriptions && (
                    <button
                      type="button"
                      onClick={handleToggleAllDescriptions}
                      className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)] bg-[var(--lumina-bg)] transition-colors"
                      title={
                        areAllDescriptionsExpanded
                          ? 'Alle Kurzbeschreibungen zuklappen'
                          : 'Alle Kurzbeschreibungen aufklappen'
                      }
                    >
                      {areAllDescriptionsExpanded ? (
                        <>
                          <ChevronUp className="w-3.5 h-3.5" />
                          <span>Alle zuklappen</span>
                        </>
                      ) : (
                        <>
                          <ChevronDown className="w-3.5 h-3.5" />
                          <span>Alle aufklappen</span>
                        </>
                      )}
                    </button>
                  )}
                  {completedCount > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => setHideCompletedTodos((v) => !v)}
                        className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)] bg-[var(--lumina-bg)] transition-colors"
                      >
                        {hideCompletedTodos ? (
                          <>
                            <Eye className="w-3.5 h-3.5" />
                            <span>Erledigte zeigen</span>
                          </>
                        ) : (
                          <>
                            <EyeOff className="w-3.5 h-3.5" />
                            <span>Erledigte ausblenden</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={handleClearCompletedTodos}
                        className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs text-[var(--lumina-text-muted)] hover:text-rose-500 bg-[var(--lumina-bg)] transition-colors"
                        title="Abgehakte Einträge entfernen"
                      >
                        <span>Aufräumen</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Einladendes, rundes Eingabefeld */}
              <form
                onSubmit={handleAddTodo}
                className="flex items-center gap-2 rounded-full bg-[var(--lumina-bg)] px-3 py-2 mb-5 shadow-sm border border-[var(--lumina-border)]/50 focus-within:border-[var(--lumina-accent)] transition-colors"
              >
                <button
                  type="button"
                  onClick={() => setNewTodoImportant((v) => !v)}
                  className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors shrink-0 ${
                    newTodoImportant
                      ? 'bg-amber-400/20 text-amber-500'
                      : 'text-[var(--lumina-text-muted)] hover:text-amber-500'
                  }`}
                  title="Als Herzenspunkt / wichtig markieren"
                >
                  <Star className="w-4 h-4" fill={newTodoImportant ? 'currentColor' : 'none'} />
                </button>
                <input
                  type="text"
                  value={newTodoText}
                  onChange={(e) => setNewTodoText(e.target.value)}
                  placeholder="Neuen Gedanken oder Aufgabe aufschreiben…"
                  className="flex-1 bg-transparent text-sm text-[var(--lumina-text)] placeholder:text-[var(--lumina-text-muted)] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!newTodoText.trim()}
                  className="w-8 h-8 rounded-full flex items-center justify-center bg-[var(--lumina-accent)] text-white disabled:opacity-35 transition-opacity shrink-0"
                  aria-label="Hinzufügen"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </form>

              {/* Ruhige Aufgaben-Zeilen mit runden Wohlfühl-Checkboxen */}
              <div className="space-y-2.5">
                {sortedTodos.length === 0 ? (
                  <div className="py-10 px-4 text-center text-sm text-[var(--lumina-text-muted)] rounded-2xl bg-[var(--lumina-bg)]/60">
                    Alles frei und ruhig hier. Schreib oben einfach deinen nächsten Gedanken auf!
                  </div>
                ) : (
                  sortedTodos.map((todo) => {
                    const hasDesc = Boolean(todo.description?.trim());
                    const isExpanded = Boolean(expandedTodoIds[todo.id]);
                    const isEditingDesc = editingTodoId === todo.id;

                    return (
                      <div
                        key={todo.id}
                        className={`group flex flex-col px-4 py-3 rounded-2xl transition-all ${
                          todo.done
                            ? 'bg-[var(--lumina-bg)]/45 opacity-65'
                            : 'bg-[var(--lumina-bg)] hover:shadow-sm'
                        }`}
                      >
                        <div className="flex flex-wrap items-center gap-2.5 w-full">
                          <button
                            type="button"
                            onClick={() => handleToggleTodo(todo.id)}
                            className={`rounded-full w-6 h-6 flex items-center justify-center border-2 transition-all shrink-0 ${
                              todo.done
                                ? 'bg-emerald-500 border-emerald-500 text-white'
                                : 'border-[var(--lumina-border)] hover:border-[var(--lumina-accent)] bg-[var(--lumina-surface)]'
                            }`}
                            title={todo.done ? 'Wieder öffnen' : 'Sanft abhaken'}
                          >
                            {todo.done && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                          </button>

                          <div className="flex-1 min-w-[175px] flex flex-col gap-1">
                            <span
                              onClick={() => handleToggleExpandTodo(todo, true)}
                              title={!isExpanded && todo.description ? todo.description : ''}
                              className={`text-sm font-medium leading-snug cursor-pointer select-none break-words ${
                                todo.done
                                  ? 'line-through text-[var(--lumina-text-muted)]'
                                  : 'text-[var(--lumina-text)]'
                              }`}
                            >
                              {todo.text}
                            </span>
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
                                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium transition-all ${
                                      todo.done
                                        ? 'bg-black/5 dark:bg-white/5 text-[var(--lumina-text-muted)]'
                                        : dueInfo.isOverdue
                                        ? 'bg-rose-500/20 text-rose-600 dark:text-rose-300 border border-rose-500/40 animate-pulse font-semibold'
                                        : dueInfo.isToday
                                        ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30'
                                        : 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border border-violet-500/25'
                                    }`}
                                    title="Termin ändern oder Schlummer-Zeit anpassen"
                                  >
                                    <Bell className="w-3 h-3" />
                                    <span>{dueInfo.isOverdue && !todo.done ? `Jetzt fällig · ${dueInfo.label}` : dueInfo.label}</span>
                                  </button>
                                  {!todo.done && (
                                    <button
                                      type="button"
                                      onClick={() => exportTodoToAndroidCalendar(todo, activeCategory.name)}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-medium bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25 transition-colors"
                                      title="Als sicheren Wecker/Termin in den Android-Handy-Kalender eintragen (klingelt auch bei gesperrtem Display & offline!)"
                                    >
                                      <span>📲 Handy-Wecker</span>
                                    </button>
                                  )}
                                </div>
                              );
                            })()}
                          </div>

                          <div className="ml-auto shrink-0 flex items-center gap-0.5 sm:gap-1">
                            <button type="button" onClick={() => handleMoveTodo(todo.id, -1)} className="p-1 rounded-full text-[var(--lumina-text-muted)] opacity-75 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/5" title="Nach oben"><ChevronUp className="w-3.5 h-3.5" /></button>
                            <button type="button" onClick={() => handleMoveTodo(todo.id, 1)} className="p-1 rounded-full text-[var(--lumina-text-muted)] opacity-75 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/5" title="Nach unten"><ChevronDown className="w-3.5 h-3.5" /></button>
                            <button
                              type="button"
                              onClick={() =>
                                setOpenDuePickerTodoId((prev) => (prev === todo.id ? null : todo.id))
                              }
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium transition-all ${
                                todo.dueAt || todo.snoozedUntil
                                  ? 'bg-violet-500/15 text-violet-700 dark:text-violet-300 opacity-100'
                                  : openDuePickerTodoId === todo.id
                                  ? 'bg-[var(--lumina-accent)]/15 text-[var(--lumina-accent-text)] opacity-100'
                                  : 'text-[var(--lumina-text-muted)] opacity-60 group-hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/5 hover:text-[var(--lumina-text)]'
                              }`}
                              title="Datum & Uhrzeit (Erinnerung) festlegen"
                            >
                              <Bell className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleExpandTodo(todo, true)}
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium transition-all ${
                                hasDesc
                                  ? isExpanded
                                    ? 'bg-[var(--lumina-accent)]/15 text-[var(--lumina-accent-text)] opacity-100'
                                    : 'bg-black/5 dark:bg-white/5 text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)] opacity-95'
                                  : isExpanded
                                  ? 'bg-black/5 dark:bg-white/5 text-[var(--lumina-text)] opacity-100'
                                  : 'text-[var(--lumina-text-muted)] opacity-70 group-hover:opacity-100 focus:opacity-100 hover:bg-black/5 dark:hover:bg-white/5 hover:text-[var(--lumina-text)]'
                              }`}
                              title={
                                hasDesc
                                  ? isExpanded
                                    ? 'Beschreibung zuklappen'
                                    : 'Beschreibung anzeigen'
                                  : 'Kurzbeschreibung hinzufügen'
                              }
                            >
                              <FileText className="w-3.5 h-3.5" />
                              {hasDesc && <span className="hidden sm:inline">Info</span>}
                              {isExpanded ? (
                                <ChevronUp className="w-3 h-3" />
                              ) : (
                                <ChevronDown className="w-3 h-3" />
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => handleToggleTodoImportant(todo.id)}
                              className={`p-1.5 rounded-full transition-opacity shrink-0 ${
                                todo.important
                                  ? 'text-amber-500 opacity-100'
                                  : 'text-[var(--lumina-text-muted)] opacity-70 group-hover:opacity-100 focus:opacity-100 hover:text-amber-500'
                              }`}
                              title="Wichtig markieren"
                            >
                              <Star
                                className="w-4 h-4"
                                fill={todo.important ? 'currentColor' : 'none'}
                              />
                            </button>

                            <button
                              type="button"
                              onClick={() => handleDeleteTodo(todo.id)}
                              className="p-1.5 rounded-full text-[var(--lumina-text-muted)] opacity-70 group-hover:opacity-100 focus:opacity-100 hover:text-rose-500 transition-opacity shrink-0"
                              title="Eintrag entfernen"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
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

                            {/* Schnellwahl-Pillen für 1-Fingertipp auf Android */}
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

                            {/* Freie Datum- & Uhrzeit-Auswahl (öffnet auf Android nativ das Kalender- & Uhrenrad) */}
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
                                title="Übergibt den Termin mit Alarm direkt an die Android-Kalender-App"
                              >
                                <Calendar className="w-3.5 h-3.5" />
                                <span>📲 In Android-Kalender eintragen</span>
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

                        {isExpanded && (
                          <div className="pl-8 pr-2 pt-2 pb-1">
                            {isEditingDesc ? (
                              <div className="rounded-xl bg-black/5 dark:bg-white/5 px-3 py-2 space-y-2">
                                <textarea
                                  value={todoDescDraft}
                                  onChange={(e) => setTodoDescDraft(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Escape') {
                                      e.stopPropagation();
                                      setEditingTodoId(null);
                                    } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                                      e.preventDefault();
                                      handleSaveTodoDesc(todo.id);
                                    }
                                  }}
                                  placeholder="Kurzbeschreibung oder Details zur Aufgabe eingeben…"
                                  rows={2}
                                  autoFocus
                                  className="w-full bg-transparent text-xs leading-relaxed text-[var(--lumina-text)] placeholder:text-[var(--lumina-text-muted)] focus:outline-none resize-y"
                                />
                                <div className="flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingTodoId(null);
                                      if (!hasDesc) {
                                        setExpandedTodoIds((prev) => ({
                                          ...prev,
                                          [todo.id]: false,
                                        }));
                                      }
                                    }}
                                    className="px-2.5 py-1 rounded-full text-[11px] text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)]"
                                  >
                                    Abbrechen
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleSaveTodoDesc(todo.id)}
                                    className="px-3 py-1 rounded-full text-[11px] font-semibold bg-[var(--lumina-accent)] text-white shadow-sm"
                                  >
                                    Speichern
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div
                                onClick={() => handleStartEditTodoDesc(todo)}
                                title="Klicken, um die Beschreibung zu bearbeiten"
                                className="rounded-xl bg-black/5 dark:bg-white/5 px-3 py-2 text-xs leading-relaxed text-[var(--lumina-text)]/85 hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer flex items-start justify-between gap-2"
                              >
                                <p className="whitespace-pre-wrap break-words flex-1">
                                  {todo.description || (
                                    <span className="italic text-[var(--lumina-text-muted)]">
                                      Noch keine Beschreibung – hier klicken zum Ergänzen…
                                    </span>
                                  )}
                                </p>
                                <Pencil className="w-3 h-3 text-[var(--lumina-text-muted)] shrink-0 mt-0.5 opacity-60" />
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </section>

            {/* RECHTE SEITE: SANFTE PASTELL-NOTIZKÄRTCHEN */}
            <section
              className={`flex flex-col gap-4 ${
                mobileSection === 'todos' ? 'hidden lg:flex' : 'flex'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3 px-1">
                <h3 className="text-base font-semibold text-[var(--lumina-text)]">
                  Notiz-Kärtchen &amp; Pinwand
                </h3>
                <div className="flex items-center gap-2 flex-1 sm:flex-initial justify-end">
                  <div className="relative flex-1 sm:w-48">
                    <Search className="w-3.5 h-3.5 text-[var(--lumina-text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={noteSearch}
                      onChange={(e) => setNoteSearch(e.target.value)}
                      placeholder="Suchen…"
                      className="w-full pl-9 pr-7 py-1.5 rounded-full text-xs sm:text-sm bg-[var(--lumina-surface)] text-[var(--lumina-text)] placeholder:text-[var(--lumina-text-muted)] shadow-sm focus:outline-none"
                    />
                    {noteSearch && (
                      <button
                        type="button"
                        onClick={() => setNoteSearch('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--lumina-text-muted)]"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleCreateNote}
                    className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs sm:text-sm font-medium bg-[var(--lumina-accent)] text-white shadow-sm hover:opacity-95 transition-opacity shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Neues Kärtchen</span>
                  </button>
                </div>
              </div>

              {filteredNotes.length === 0 ? (
                <div className="rounded-3xl p-8 text-center text-sm text-[var(--lumina-text-muted)] bg-[var(--lumina-surface)]/80 shadow-sm">
                  {noteSearch.trim()
                    ? 'Kein Kärtchen zu deiner Suche gefunden.'
                    : 'Noch keine Kärtchen angeheftet. Tippe auf „+ Neues Kärtchen“ für deine Ideen!'}
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4">
                  {filteredNotes.map((note) => {
                    const isEditing = editingNoteId === note.id;
                    const activeColor = isEditing ? draftNoteColor : note.color ?? 'default';
                    return (
                      <div
                        key={note.id}
                        className={`group rounded-3xl p-5 shadow-sm border transition-all ${getNoteCardColorClass(
                          activeColor
                        )}`}
                      >
                        {isEditing ? (
                          <div className="space-y-3">
                            <input
                              type="text"
                              value={draftNoteTitle}
                              onChange={(e) => setDraftNoteTitle(e.target.value)}
                              placeholder="Überschrift…"
                              autoFocus
                              className="w-full px-4 py-2 rounded-full text-sm font-semibold bg-[var(--lumina-bg)]/80 text-[var(--lumina-text)] focus:outline-none"
                            />
                            <textarea
                              value={draftNoteContent}
                              onChange={(e) => setDraftNoteContent(e.target.value)}
                              placeholder="Schreib deine Gedanken ganz entspannt hier auf…"
                              rows={4}
                              className="w-full px-4 py-3 rounded-2xl text-sm bg-[var(--lumina-bg)]/80 text-[var(--lumina-text)] focus:outline-none resize-y leading-relaxed"
                            />
                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                              <div className="flex items-center gap-1.5">
                                {NOTE_COLOR_OPTIONS.map((opt) => (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => setDraftNoteColor(opt.id)}
                                    title={opt.label}
                                    className={`w-6 h-6 rounded-full border transition-transform ${
                                      opt.swatchClass
                                    } ${
                                      draftNoteColor === opt.id
                                        ? 'scale-110 ring-2 ring-[var(--lumina-accent)]'
                                        : 'opacity-75 hover:opacity-100'
                                    }`}
                                  />
                                ))}
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setEditingNoteId(null)}
                                  className="px-3.5 py-1.5 rounded-full text-xs text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)]"
                                >
                                  Abbrechen
                                </button>
                                <button
                                  type="button"
                                  onClick={handleSaveNoteEdit}
                                  className="px-4 py-1.5 rounded-full text-xs font-semibold bg-[var(--lumina-accent)] text-white shadow-sm"
                                >
                                  Speichern
                                </button>
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div>
                            <div className="flex items-start justify-between gap-3 mb-2">
                              <h4
                                onClick={() => handleStartEditNote(note)}
                                className="text-base font-semibold text-[var(--lumina-text)] cursor-pointer flex items-center gap-1.5"
                              >
                                {note.pinned && <span title="Angeheftet">📌</span>}
                                <span>{note.title}</span>
                              </h4>

                              <div className="flex items-center gap-1 opacity-85 hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0">
                                {NOTE_COLOR_OPTIONS.map((opt) => (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => handleQuickColorNote(note.id, opt.id)}
                                    title={`Farbe: ${opt.label}`}
                                    className={`w-4 h-4 rounded-full border ${opt.swatchClass} ${
                                      (note.color ?? 'default') === opt.id
                                        ? 'ring-2 ring-[var(--lumina-accent)]'
                                        : 'opacity-70 hover:opacity-100'
                                    }`}
                                  />
                                ))}
                                <button type="button" onClick={() => handleMoveNote(note.id, -1)} className="p-1 rounded-full text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)] ml-1" title="Nach oben"><ChevronUp className="w-3.5 h-3.5" /></button>
                                <button type="button" onClick={() => handleMoveNote(note.id, 1)} className="p-1 rounded-full text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)]" title="Nach unten"><ChevronDown className="w-3.5 h-3.5" /></button>
                                <button
                                  type="button"
                                  onClick={() => handleTogglePinNote(note.id)}
                                  className={`p-1.5 rounded-full transition-colors ml-1 ${
                                    note.pinned
                                      ? 'text-[var(--lumina-accent-text)]'
                                      : 'text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)]'
                                  }`}
                                  title={note.pinned ? 'Loslösen' : 'Oben anheften'}
                                >
                                  <Pin className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleStartEditNote(note)}
                                  className="p-1.5 rounded-full text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)]"
                                  title="Bearbeiten"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteNote(note.id)}
                                  className="p-1.5 rounded-full text-[var(--lumina-text-muted)] hover:text-rose-500"
                                  title="Kärtchen löschen"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            <p
                              onClick={() => handleStartEditNote(note)}
                              className="text-sm text-[var(--lumina-text)]/85 whitespace-pre-wrap break-words leading-relaxed cursor-pointer"
                            >
                              {note.content || 'Antippen, um Gedanken festzuhalten…'}
                            </p>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );

  if (embeddedStage) {
    return boardInner;
  }

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/45 backdrop-blur-sm p-3 sm:p-6"
      onClick={onClose}
    >
      {boardInner}
    </div>
  );
};