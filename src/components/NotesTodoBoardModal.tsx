import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowRightLeft,
  ArrowUpToLine,
  Bell,
  Calendar,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Download,
  Eye,
  EyeOff,
  FileText,
  GripVertical,
  LayoutGrid,
  List,
  Lock,
  Minimize2,
  Maximize2,
  Pencil,
  Pin,
  Plus,
  RefreshCw,
  Rows3,
  Search,
  Send,
  Sparkles,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  applyCloudNotesTodoBoardSnapshot,
  exportNotesTodoBoardSnapshot,
  exportTodoToAndroidCalendar,
  formatTodoDueBadge,
  getNotesTodoSyncStatus,
  loadNotesTodoCategories,
  playGentleReminderChime,
  requestImmediateNotesTodoSync,
  saveNotesTodoCategories,
  subscribeNotesTodoChanges,
  subscribeNotesTodoSyncStatus,
  type NoteCard,
  type NoteCardColor,
  type NotesTodoCategory,
  type NotesTodoSyncStatus,
  type TodoItem,
} from '../services/notesTodoStorage';

export interface NotesTodoBoardModalProps {
  isOpen: boolean;
  onClose: () => void;
  embeddedStage?: boolean;
  onRequestChatSheet?: (mode: 'full' | 'mid' | 'min') => void;
}

const LIST_ICON_CHOICES = ['🌸', '💼', '🛠️', '📋', '✨', '💡', '🌿', '🎯', '📚', '🏡', '🛒', '❤️'];

const NOTE_LAYOUT_STORAGE_KEY = 'matrixel_notes_view_layout_v1';
const NOTE_SORT_STORAGE_KEY = 'matrixel_notes_sort_mode_v1';

type NoteViewLayout = 'cards' | 'grid' | 'compact';
type NoteSortMode = 'manual' | 'recent' | 'alpha' | 'color';

const NOTE_COLOR_OPTIONS: Array<{
  id: NoteCardColor;
  label: string;
  order: number;
  cardClass: string;
  swatchClass: string;
}> = [
  {
    id: 'default',
    label: 'Neutral',
    order: 5,
    cardClass: 'bg-[var(--lumina-surface)] border-[var(--lumina-border)]/60',
    swatchClass: 'bg-[var(--lumina-surface)] border-[var(--lumina-border)]',
  },
  {
    id: 'rose',
    label: 'Rosé',
    order: 0,
    cardClass: 'bg-rose-500/10 border-rose-400/35',
    swatchClass: 'bg-rose-400/80 border-rose-400',
  },
  {
    id: 'amber',
    label: 'Sonnenschein',
    order: 1,
    cardClass: 'bg-amber-500/10 border-amber-400/35',
    swatchClass: 'bg-amber-400/80 border-amber-400',
  },
  {
    id: 'sage',
    label: 'Salbei',
    order: 2,
    cardClass: 'bg-emerald-500/10 border-emerald-400/35',
    swatchClass: 'bg-emerald-400/80 border-emerald-400',
  },
  {
    id: 'sky',
    label: 'Himmelblau',
    order: 3,
    cardClass: 'bg-sky-500/10 border-sky-400/35',
    swatchClass: 'bg-sky-400/80 border-sky-400',
  },
  {
    id: 'lavender',
    label: 'Lavendel',
    order: 4,
    cardClass: 'bg-violet-500/10 border-violet-400/35',
    swatchClass: 'bg-violet-400/80 border-violet-400',
  },
];

function getNoteCardColorClass(color?: NoteCardColor): string {
  return (
    NOTE_COLOR_OPTIONS.find((opt) => opt.id === (color ?? 'default'))?.cardClass ??
    NOTE_COLOR_OPTIONS[0].cardClass
  );
}

function getNoteColorRank(color?: NoteCardColor): number {
  return NOTE_COLOR_OPTIONS.find((opt) => opt.id === (color ?? 'default'))?.order ?? 9;
}

function createLocalId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function formatSyncTimeShort(ts?: number): string {
  if (!ts) return '';
  try {
    return new Date(ts).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

const CHECKBOX_LINE_RE = /^(\s*[-*•]?\s*)\[([ xX])\]\s+(.*)$/;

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
  const [syncStatus, setSyncStatus] = useState<NotesTodoSyncStatus>(() =>
    getNotesTodoSyncStatus()
  );

  const [newTodoText, setNewTodoText] = useState('');
  const [newTodoImportant, setNewTodoImportant] = useState(false);
  const [newTodoDueAt, setNewTodoDueAt] = useState<number | undefined>(undefined);
  const [showNewTodoDueMenu, setShowNewTodoDueMenu] = useState(false);

  const [todoSearch, setTodoSearch] = useState('');
  const [todoFilter, setTodoFilter] = useState<'all' | 'important' | 'due'>('all');

  const [expandedTodoIds, setExpandedTodoIds] = useState<Record<string, boolean>>({});
  const [editingTodoId, setEditingTodoId] = useState<string | null>(null);
  const [todoTitleDraft, setTodoTitleDraft] = useState('');
  const [todoDescDraft, setTodoDescDraft] = useState('');
  const [openDuePickerTodoId, setOpenDuePickerTodoId] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  const [hideCompletedTodos, setHideCompletedTodos] = useState(false);

  // Romanas Notiz-Ordnungs-Zustände
  const [noteSearch, setNoteSearch] = useState('');
  const [noteFilterImportant, setNoteFilterImportant] = useState(false);
  const [noteFilterColor, setNoteFilterColor] = useState<NoteCardColor | 'all'>('all');
  const [noteViewLayout, setNoteViewLayout] = useState<NoteViewLayout>(() => {
    try {
      const v = window.localStorage.getItem(NOTE_LAYOUT_STORAGE_KEY);
      if (v === 'cards' || v === 'grid' || v === 'compact') return v;
    } catch {}
    return 'cards';
  });
  const [noteSortMode, setNoteSortMode] = useState<NoteSortMode>(() => {
    try {
      const v = window.localStorage.getItem(NOTE_SORT_STORAGE_KEY);
      if (v === 'manual' || v === 'recent' || v === 'alpha' || v === 'color') return v;
    } catch {}
    return 'manual';
  });
  const [showArchivedNotes, setShowArchivedNotes] = useState(false);

  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [draftNoteTitle, setDraftNoteTitle] = useState('');
  const [draftNoteContent, setDraftNoteContent] = useState('');
  const [draftNoteColor, setDraftNoteColor] = useState<NoteCardColor>('default');
  const [draftNoteImportant, setDraftNoteImportant] = useState(false);

  // Drag & Drop States für Aufgaben & Notizen
  const [dragTodoId, setDragTodoId] = useState<string | null>(null);
  const [dragOverTodoId, setDragOverTodoId] = useState<string | null>(null);
  const [dragNoteId, setDragNoteId] = useState<string | null>(null);
  const [dragOverNoteId, setDragOverNoteId] = useState<string | null>(null);

  const [creatingList, setCreatingList] = useState(false);
  const [newListName, setNewListName] = useState('');
  const [newListIcon, setNewListIcon] = useState('🌸');

  const [renamingListId, setRenamingListId] = useState<string | null>(null);
  const [renameListText, setRenameListText] = useState('');
  const [renameListIcon, setRenameListIcon] = useState('📋');

  const [mobileSection, setMobileSection] = useState<'both' | 'todos' | 'notes'>('both');
  const [sentToast, setSentToast] = useState(false);
  const [backupToast, setBackupToast] = useState<string | null>(null);
  const [confirmDeleteListId, setConfirmDeleteListId] = useState<string | null>(null);
  const [zenMode, setZenMode] = useState(false);

  const importFileInputRef = useRef<HTMLInputElement | null>(null);
  const noteTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const handleSetNoteLayout = (layout: NoteViewLayout) => {
    setNoteViewLayout(layout);
    try {
      window.localStorage.setItem(NOTE_LAYOUT_STORAGE_KEY, layout);
    } catch {}
  };

  const handleSetNoteSortMode = (mode: NoteSortMode) => {
    setNoteSortMode(mode);
    try {
      window.localStorage.setItem(NOTE_SORT_STORAGE_KEY, mode);
    } catch {}
  };

  // 12-Sekunden-Wächter für fällige Erinnerungen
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

  useEffect(() => {
    return subscribeNotesTodoSyncStatus((st) => setSyncStatus(st));
  }, []);

  const requestBrowserNotificationPermission = () => {
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission().catch(() => {});
    }
  };

  useEffect(() => {
    const onZenMode = (ev: Event) => {
      const detail = (ev as CustomEvent<{ active?: boolean; collapsed?: boolean } | undefined>).detail;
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
    requestImmediateNotesTodoSync();
  }, [isOpen]);

  useEffect(() => {
    return subscribeNotesTodoChanges((updated) => {
      setCategories(updated);
      setActiveCategoryId((prevId) =>
        updated.some((c) => c.id === prevId) ? prevId : updated[0]?.id || ''
      );
    });
  }, []);

  useEffect(() => {
    if (!isOpen || embeddedStage) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !editingNoteId && !editingTodoId && !creatingList && !renamingListId) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, embeddedStage, editingNoteId, editingTodoId, creatingList, renamingListId, onClose]);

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

  const updateTodoItem = (categoryId: string, todoId: string, patch: Partial<TodoItem>) => {
    const now = Date.now();
    persistCategories(
      categories.map((cat) =>
        cat.id === categoryId
          ? {
              ...cat,
              updatedAt: now,
              todos: cat.todos.map((t) => (t.id === todoId ? { ...t, ...patch, updatedAt: now } : t)),
            }
          : cat
      )
    );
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

  const handleToggleAiVisible = () => {
    updateActiveCategory((cat) => ({ ...cat, aiVisible: !cat.aiVisible, updatedAt: Date.now() }));
  };

  const handleCreateList = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newListName.trim();
    if (!trimmed) return;
    const now = Date.now();
    const created: NotesTodoCategory = {
      id: createLocalId('cat'),
      name: trimmed,
      icon: newListIcon || '🌸',
      aiVisible: true,
      todos: [],
      notes: [],
      updatedAt: now,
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
          c.id === renamingListId
            ? { ...c, name: trimmed, icon: renameListIcon || c.icon, updatedAt: Date.now() }
            : c
        )
      );
    }
    setRenamingListId(null);
  };

  const handleMoveCategoryTab = (dir: -1 | 1) => {
    if (!activeCategory) return;
    const idx = categories.findIndex((c) => c.id === activeCategory.id);
    const targetIdx = idx + dir;
    if (idx < 0 || targetIdx < 0 || targetIdx >= categories.length) return;
    const next = [...categories];
    const now = Date.now();
    [next[idx], next[targetIdx]] = [
      { ...next[targetIdx], updatedAt: now },
      { ...next[idx], updatedAt: now },
    ];
    persistCategories(next);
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
    if (newTodoDueAt) requestBrowserNotificationPermission();
    const now = Date.now();
    const minOrder = activeCategory.todos.reduce(
      (min, t, idx) => Math.min(min, typeof t.sortOrder === 'number' ? t.sortOrder : idx * 10),
      0
    );
    const item: TodoItem = {
      id: createLocalId('todo'),
      text,
      done: false,
      important: newTodoImportant,
      ...(newTodoDueAt ? { dueAt: newTodoDueAt } : {}),
      sortOrder: minOrder - 10,
      createdAt: now,
      updatedAt: now,
    };
    updateActiveCategory((cat) => ({ ...cat, updatedAt: now, todos: [item, ...cat.todos] }));
    setNewTodoText('');
    setNewTodoImportant(false);
    setNewTodoDueAt(undefined);
    setShowNewTodoDueMenu(false);
  };

  const handleToggleTodo = (todoId: string) => {
    const now = Date.now();
    updateActiveCategory((cat) => ({
      ...cat,
      updatedAt: now,
      todos: cat.todos.map((t) => (t.id === todoId ? { ...t, done: !t.done, updatedAt: now } : t)),
    }));
  };

  const handleToggleTodoImportant = (todoId: string) => {
    const now = Date.now();
    updateActiveCategory((cat) => ({
      ...cat,
      updatedAt: now,
      todos: cat.todos.map((t) =>
        t.id === todoId ? { ...t, important: !t.important, updatedAt: now } : t
      ),
    }));
  };

  const handleDeleteTodo = (todoId: string) => {
    if (editingTodoId === todoId) {
      setEditingTodoId(null);
    }
    updateActiveCategory((cat) => ({
      ...cat,
      updatedAt: Date.now(),
      todos: cat.todos.filter((t) => t.id !== todoId),
    }));
  };

  const handleMoveTodoToOtherCategory = (todoId: string, targetCategoryId: string) => {
    if (!activeCategory || targetCategoryId === activeCategory.id) return;
    const todoToMove = activeCategory.todos.find((t) => t.id === todoId);
    const targetCat = categories.find((c) => c.id === targetCategoryId);
    if (!todoToMove || !targetCat) return;
    const now = Date.now();
    const movedItem: TodoItem = { ...todoToMove, updatedAt: now };
    persistCategories(
      categories.map((cat) => {
        if (cat.id === activeCategory.id) {
          return {
            ...cat,
            updatedAt: now,
            todos: cat.todos.filter((t) => t.id !== todoId),
          };
        }
        if (cat.id === targetCategoryId) {
          return {
            ...cat,
            updatedAt: now,
            todos: [movedItem, ...cat.todos.filter((t) => t.id !== todoId)],
          };
        }
        return cat;
      })
    );
    setEditingTodoId(null);
    setBackupToast(`↪ Nach „${targetCat.icon} ${targetCat.name}“ verschoben`);
    window.setTimeout(() => setBackupToast(null), 2400);
  };

  const handleToggleExpandTodo = (todo: TodoItem, autoEditIfEmpty = false) => {
    const currentlyExpanded = Boolean(expandedTodoIds[todo.id]);
    const nextExpanded = !currentlyExpanded;
    setExpandedTodoIds((prev) => ({ ...prev, [todo.id]: nextExpanded }));
    if (nextExpanded && autoEditIfEmpty && !todo.description?.trim()) {
      setEditingTodoId(todo.id);
      setTodoTitleDraft(todo.text);
      setTodoDescDraft(todo.description ?? '');
    } else if (!nextExpanded && editingTodoId === todo.id) {
      setEditingTodoId(null);
    }
  };

  const handleStartEditTodo = (todo: TodoItem) => {
    setExpandedTodoIds((prev) => ({ ...prev, [todo.id]: true }));
    setEditingTodoId(todo.id);
    setTodoTitleDraft(todo.text);
    setTodoDescDraft(todo.description ?? '');
  };

  const handleSaveTodoEdit = (todoId: string) => {
    if (!activeCategory) return;
    const cleanTitle = todoTitleDraft.trim();
    const cleanDesc = todoDescDraft.trim();
    const existing = activeCategory.todos.find((t) => t.id === todoId);
    updateTodoItem(activeCategory.id, todoId, {
      text: cleanTitle || existing?.text || 'Aufgabe',
      description: cleanDesc ? cleanDesc : undefined,
    });
    setEditingTodoId(null);
  };

  const handleClearCompletedTodos = () => {
    updateActiveCategory((cat) => ({
      ...cat,
      updatedAt: Date.now(),
      todos: cat.todos.filter((t) => !t.done),
    }));
  };

  // ============================================================================
  // Romanas Notiz-Funktionen (Wichtigkeit, Ablage, Einklappen, Checklisten, Sort)
  // ============================================================================
  const handleCreateNote = (asImportant = false) => {
    if (!activeCategory) return;
    const now = Date.now();
    const minOrder = activeCategory.notes.reduce(
      (min, n, idx) => Math.min(min, typeof n.sortOrder === 'number' ? n.sortOrder : idx * 10),
      0
    );
    const fresh: NoteCard = {
      id: createLocalId('note'),
      title: 'Neue Notiz',
      content: '',
      pinned: asImportant,
      important: asImportant,
      sortOrder: minOrder - 10,
      color: asImportant ? 'amber' : 'rose',
      updatedAt: now,
    };
    updateActiveCategory((cat) => ({ ...cat, updatedAt: now, notes: [fresh, ...cat.notes] }));
    setEditingNoteId(fresh.id);
    setDraftNoteTitle(fresh.title);
    setDraftNoteContent('');
    setDraftNoteColor(fresh.color ?? 'rose');
    setDraftNoteImportant(asImportant);
  };

  const handleStartEditNote = (note: NoteCard) => {
    setEditingNoteId(note.id);
    setDraftNoteTitle(note.title);
    setDraftNoteContent(note.content);
    setDraftNoteColor(note.color ?? 'default');
    setDraftNoteImportant(Boolean(note.important || note.pinned));
  };

  const handleInsertNoteCheckboxLine = () => {
    const prefix = draftNoteContent && !draftNoteContent.endsWith('\n') ? '\n- [ ] ' : '- [ ] ';
    setDraftNoteContent((prev) => prev + prefix);
    window.setTimeout(() => noteTextareaRef.current?.focus(), 20);
  };

  const handleToggleNoteInlineCheckbox = (noteId: string, lineIndex: number) => {
    const now = Date.now();
    updateActiveCategory((cat) => ({
      ...cat,
      updatedAt: now,
      notes: cat.notes.map((n) => {
        if (n.id !== noteId) return n;
        const lines = n.content.split('\n');
        if (lineIndex < 0 || lineIndex >= lines.length) return n;
        const m = lines[lineIndex].match(CHECKBOX_LINE_RE);
        if (!m) return n;
        const isChecked = m[2].toLowerCase() === 'x';
        lines[lineIndex] = `${m[1]}[${isChecked ? ' ' : 'x'}] ${m[3]}`;
        return { ...n, content: lines.join('\n'), updatedAt: now };
      }),
    }));
  };

  const handleSaveNoteEdit = () => {
    if (!editingNoteId) return;
    const cleanTitle = draftNoteTitle.trim() || 'Notiz';
    const now = Date.now();
    updateActiveCategory((cat) => ({
      ...cat,
      updatedAt: now,
      notes: cat.notes.map((n) =>
        n.id === editingNoteId
          ? {
              ...n,
              title: cleanTitle,
              content: draftNoteContent,
              color: draftNoteColor,
              important: draftNoteImportant,
              pinned: draftNoteImportant ? true : n.pinned,
              collapsed: false,
              updatedAt: now,
            }
          : n
      ),
    }));
    setEditingNoteId(null);
  };

  const handleMoveNoteToOtherCategory = (noteId: string, targetCategoryId: string) => {
    if (!activeCategory || targetCategoryId === activeCategory.id) return;
    const noteToMove = activeCategory.notes.find((n) => n.id === noteId);
    const targetCat = categories.find((c) => c.id === targetCategoryId);
    if (!noteToMove || !targetCat) return;
    const now = Date.now();
    const movedNote: NoteCard = {
      ...noteToMove,
      title: editingNoteId === noteId ? draftNoteTitle.trim() || noteToMove.title : noteToMove.title,
      content: editingNoteId === noteId ? draftNoteContent : noteToMove.content,
      color: editingNoteId === noteId ? draftNoteColor : noteToMove.color,
      important: editingNoteId === noteId ? draftNoteImportant : noteToMove.important,
      updatedAt: now,
    };
    persistCategories(
      categories.map((cat) => {
        if (cat.id === activeCategory.id) {
          return {
            ...cat,
            updatedAt: now,
            notes: cat.notes.filter((n) => n.id !== noteId),
          };
        }
        if (cat.id === targetCategoryId) {
          return {
            ...cat,
            updatedAt: now,
            notes: [movedNote, ...cat.notes.filter((n) => n.id !== noteId)],
          };
        }
        return cat;
      })
    );
    setEditingNoteId(null);
    setBackupToast(`↪ Kärtchen nach „${targetCat.icon} ${targetCat.name}“ verschoben`);
    window.setTimeout(() => setBackupToast(null), 2400);
  };

  const handleQuickColorNote = (noteId: string, color: NoteCardColor) => {
    const now = Date.now();
    updateActiveCategory((cat) => ({
      ...cat,
      updatedAt: now,
      notes: cat.notes.map((n) => (n.id === noteId ? { ...n, color, updatedAt: now } : n)),
    }));
  };

  const handleToggleImportantNote = (noteId: string) => {
    const now = Date.now();
    updateActiveCategory((cat) => ({
      ...cat,
      updatedAt: now,
      notes: cat.notes.map((n) => {
        if (n.id !== noteId) return n;
        const nextImp = !(n.important || n.pinned);
        return {
          ...n,
          important: nextImp,
          pinned: nextImp,
          archived: nextImp ? false : n.archived,
          updatedAt: now,
        };
      }),
    }));
  };

  const handleToggleCollapseNote = (noteId: string) => {
    const now = Date.now();
    updateActiveCategory((cat) => ({
      ...cat,
      updatedAt: now,
      notes: cat.notes.map((n) =>
        n.id === noteId ? { ...n, collapsed: !n.collapsed, updatedAt: now } : n
      ),
    }));
  };

  const handleToggleArchiveNote = (noteId: string) => {
    const now = Date.now();
    updateActiveCategory((cat) => ({
      ...cat,
      updatedAt: now,
      notes: cat.notes.map((n) => {
        if (n.id !== noteId) return n;
        const nextArch = !n.archived;
        return {
          ...n,
          archived: nextArch,
          pinned: nextArch ? false : n.pinned,
          important: nextArch ? false : n.important,
          updatedAt: now,
        };
      }),
    }));
  };

  const handleDeleteNote = (noteId: string) => {
    if (editingNoteId === noteId) setEditingNoteId(null);
    updateActiveCategory((cat) => ({
      ...cat,
      updatedAt: Date.now(),
      notes: cat.notes.filter((n) => n.id !== noteId),
    }));
  };

  const handleExportBackupJson = () => {
    try {
      const snap = exportNotesTodoBoardSnapshot();
      const dateStr = new Date().toISOString().slice(0, 10);
      const blob = new Blob([JSON.stringify(snap, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Matrixel-Notizen-ToDos-${dateStr}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      setBackupToast('💾 Backup-Datei gespeichert!');
      window.setTimeout(() => setBackupToast(null), 2400);
    } catch {}
  };

  const handleImportBackupJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const merged = applyCloudNotesTodoBoardSnapshot(text);
      const fresh = loadNotesTodoCategories();
      setCategories(fresh);
      requestImmediateNotesTodoSync();
      setBackupToast(merged ? '✅ Backup zusammengeführt!' : 'ℹ️ Alle Einträge bereits vorhanden');
      window.setTimeout(() => setBackupToast(null), 2600);
    } catch {
      setBackupToast('⚠️ Datei konnte nicht gelesen werden');
      window.setTimeout(() => setBackupToast(null), 2600);
    }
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
    const activeNotes = activeCategory.notes.filter((n) => !n.archived);
    if (activeNotes.length > 0) {
      lines.push('\n**Notizen:**');
      for (const n of activeNotes) {
        lines.push(`- ${n.pinned || n.important ? '📌 ' : ''}**${n.title}**: ${n.content.trim()}`);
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

  const totalCount = activeCategory ? activeCategory.todos.length : 0;
  const completedCount = activeCategory
    ? activeCategory.todos.filter((t) => t.done).length
    : 0;
  const openCount = Math.max(0, totalCount - completedCount);
  const progressPct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  const qTodo = todoSearch.trim().toLowerCase();
  const sortedTodos = activeCategory
    ? [...activeCategory.todos]
        .map((t, idx) => ({ t, idx }))
        .filter(({ t }) => {
          if (hideCompletedTodos && t.done) return false;
          if (todoFilter === 'important' && !t.important) return false;
          if (todoFilter === 'due' && !t.dueAt && !t.snoozedUntil) return false;
          if (qTodo) {
            const inTitle = t.text.toLowerCase().includes(qTodo);
            const inDesc = (t.description || '').toLowerCase().includes(qTodo);
            if (!inTitle && !inDesc) return false;
          }
          return true;
        })
        .sort((a, b) => {
          if (a.t.done !== b.t.done) return a.t.done ? 1 : -1;
          const oa = typeof a.t.sortOrder === 'number' ? a.t.sortOrder : a.idx * 10;
          const ob = typeof b.t.sortOrder === 'number' ? b.t.sortOrder : b.idx * 10;
          if (oa !== ob) return oa - ob;
          return a.idx - b.idx;
        })
        .map(({ t }) => t)
    : [];

  const todosWithDescription = sortedTodos.filter((t) => Boolean(t.description?.trim()));
  const hasAnyDescriptions = todosWithDescription.length > 0;
  const areAllDescriptionsExpanded =
    hasAnyDescriptions && todosWithDescription.every((t) => Boolean(expandedTodoIds[t.id]));

  const handleToggleAllDescriptions = () => {
    if (!activeCategory) return;
    const nextExpandState = !areAllDescriptionsExpanded;
    setExpandedTodoIds((prev) => {
      const next = { ...prev };
      for (const t of activeCategory.todos) {
        next[t.id] = nextExpandState ? Boolean(t.description?.trim()) : false;
      }
      return next;
    });
    if (!nextExpandState) {
      setEditingTodoId(null);
    }
  };

  // Sortier-Helfer für Notizen innerhalb ihrer Sektion
  const sortNoteList = (items: Array<{ n: NoteCard; idx: number }>): NoteCard[] => {
    const copy = [...items];
    copy.sort((a, b) => {
      if (noteSortMode === 'recent') {
        return (b.n.updatedAt || 0) - (a.n.updatedAt || 0);
      }
      if (noteSortMode === 'alpha') {
        return a.n.title.localeCompare(b.n.title, 'de');
      }
      if (noteSortMode === 'color') {
        const cr = getNoteColorRank(a.n.color) - getNoteColorRank(b.n.color);
        if (cr !== 0) return cr;
      }
      const oa = typeof a.n.sortOrder === 'number' ? a.n.sortOrder : a.idx * 10;
      const ob = typeof b.n.sortOrder === 'number' ? b.n.sortOrder : b.idx * 10;
      if (oa !== ob) return oa - ob;
      return a.idx - b.idx;
    });
    return copy.map((x) => x.n);
  };

  const allIndexedNotes = activeCategory
    ? activeCategory.notes.map((n, idx) => ({ n, idx }))
    : [];

  const matchingNotes = allIndexedNotes.filter(({ n }) => {
    const q = noteSearch.trim().toLowerCase();
    if (q && !n.title.toLowerCase().includes(q) && !n.content.toLowerCase().includes(q)) {
      return false;
    }
    if (noteFilterImportant && !(n.important || n.pinned)) return false;
    if (noteFilterColor !== 'all' && (n.color ?? 'default') !== noteFilterColor) return false;
    return true;
  });

  const importantNotes = sortNoteList(
    matchingNotes.filter(({ n }) => !n.archived && Boolean(n.important || n.pinned))
  );
  const regularNotes = sortNoteList(
    matchingNotes.filter(({ n }) => !n.archived && !n.important && !n.pinned)
  );
  const archivedNotes = sortNoteList(matchingNotes.filter(({ n }) => Boolean(n.archived)));

  const applyNewTodoOrder = (orderedVisibleIds: string[]) => {
    if (!activeCategory) return;
    const posMap = new Map<string, number>();
    orderedVisibleIds.forEach((id, i) => posMap.set(id, i));
    const visItems = orderedVisibleIds
      .map((id) => activeCategory.todos.find((t) => t.id === id))
      .filter((x): x is TodoItem => Boolean(x));
    const restItems = activeCategory.todos.filter((t) => !posMap.has(t.id));
    const combined = [...visItems, ...restItems];
    const now = Date.now();
    updateActiveCategory((c) => ({
      ...c,
      updatedAt: now,
      todos: combined.map((t, idx) => ({
        ...t,
        sortOrder: idx * 10,
        updatedAt: posMap.has(t.id) ? now : t.updatedAt,
      })),
    }));
  };

  const handleMoveTodo = (todoId: string, dir: -1 | 1) => {
    const list = [...sortedTodos];
    const i = list.findIndex((t) => t.id === todoId);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= list.length || list[i].done !== list[j].done) return;
    [list[i], list[j]] = [list[j], list[i]];
    applyNewTodoOrder(list.map((t) => t.id));
  };

  const handleDropTodoOn = (targetTodoId: string) => {
    if (!dragTodoId || dragTodoId === targetTodoId) return;
    const list = [...sortedTodos];
    const fromIdx = list.findIndex((t) => t.id === dragTodoId);
    const toIdx = list.findIndex((t) => t.id === targetTodoId);
    if (fromIdx < 0 || toIdx < 0 || list[fromIdx].done !== list[toIdx].done) return;
    const [moved] = list.splice(fromIdx, 1);
    list.splice(toIdx, 0, moved);
    applyNewTodoOrder(list.map((t) => t.id));
  };

  const applySectionNoteOrder = (sectionNotes: NoteCard[], reorderedSectionIds: string[]) => {
    if (!activeCategory) return;
    if (noteSortMode !== 'manual') handleSetNoteSortMode('manual');
    const secSet = new Set(sectionNotes.map((n) => n.id));
    const reorderedSection = reorderedSectionIds
      .map((id) => activeCategory.notes.find((n) => n.id === id))
      .filter((x): x is NoteCard => Boolean(x));

    // Baue Gesamtliste sauber: Wichtig -> Normal -> Archiv
    const rebuildGroup = (group: NoteCard[]) =>
      group.some((g) => secSet.has(g.id)) ? reorderedSection : group;

    const allImp = activeCategory.notes.filter((n) => !n.archived && (n.important || n.pinned));
    const allReg = activeCategory.notes.filter((n) => !n.archived && !n.important && !n.pinned);
    const allArc = activeCategory.notes.filter((n) => Boolean(n.archived));

    const mergedAll = [
      ...rebuildGroup(allImp),
      ...rebuildGroup(allReg),
      ...rebuildGroup(allArc),
    ];
    // Sicherheit: keine ID verlieren (z. B. wenn Suchfilter aktiv war)
    const seen = new Set(mergedAll.map((n) => n.id));
    for (const orig of activeCategory.notes) {
      if (!seen.has(orig.id)) mergedAll.push(orig);
    }

    const now = Date.now();
    updateActiveCategory((c) => ({
      ...c,
      updatedAt: now,
      notes: mergedAll.map((n, idx) => ({
        ...n,
        sortOrder: idx * 10,
        updatedAt: secSet.has(n.id) ? now : n.updatedAt,
      })),
    }));
  };

  const handleMoveNoteInSection = (section: NoteCard[], noteId: string, dir: -1 | 1 | 'top') => {
    const list = [...section];
    const i = list.findIndex((n) => n.id === noteId);
    if (i < 0) return;
    if (dir === 'top') {
      if (i === 0) return;
      const [moved] = list.splice(i, 1);
      list.unshift(moved);
    } else {
      const j = i + dir;
      if (j < 0 || j >= list.length) return;
      [list[i], list[j]] = [list[j], list[i]];
    }
    applySectionNoteOrder(section, list.map((n) => n.id));
  };

  const handleDropNoteOn = (targetNote: NoteCard) => {
    if (!activeCategory || !dragNoteId || dragNoteId === targetNote.id) return;
    const dragged = activeCategory.notes.find((n) => n.id === dragNoteId);
    if (!dragged) return;

    const targetIsImp = !targetNote.archived && Boolean(targetNote.important || targetNote.pinned);
    const targetIsArch = Boolean(targetNote.archived);

    // Wenn man ein Kärtchen aus Normal nach Wichtig zieht (oder umgekehrt), übernimmt es automatisch die Gruppe!
    const now = Date.now();
    const adjustedNotes = activeCategory.notes.map((n) =>
      n.id === dragNoteId
        ? {
            ...n,
            archived: targetIsArch,
            important: targetIsImp,
            pinned: targetIsImp,
            updatedAt: now,
          }
        : n
    );

    const fromIdx = adjustedNotes.findIndex((n) => n.id === dragNoteId);
    const toIdx = adjustedNotes.findIndex((n) => n.id === targetNote.id);
    if (fromIdx < 0 || toIdx < 0) return;
    const [moved] = adjustedNotes.splice(fromIdx, 1);
    adjustedNotes.splice(toIdx, 0, moved);

    if (noteSortMode !== 'manual') handleSetNoteSortMode('manual');
    updateActiveCategory((c) => ({
      ...c,
      updatedAt: now,
      notes: adjustedNotes.map((n, idx) => ({
        ...n,
        sortOrder: idx * 10,
      })),
    }));
  };

  const areAllNotesCollapsed =
    activeCategory &&
    activeCategory.notes.filter((n) => !n.archived).length > 0 &&
    activeCategory.notes.filter((n) => !n.archived).every((n) => Boolean(n.collapsed));

  const handleToggleCollapseAllNotes = () => {
    if (!activeCategory) return;
    const nextCollapsed = !areAllNotesCollapsed;
    const now = Date.now();
    updateActiveCategory((cat) => ({
      ...cat,
      updatedAt: now,
      notes: cat.notes.map((n) => (n.archived ? n : { ...n, collapsed: nextCollapsed })),
    }));
  };

  const activeCatIndex = activeCategory
    ? categories.findIndex((c) => c.id === activeCategory.id)
    : -1;

  const newTodoDueBadge = formatTodoDueBadge(newTodoDueAt, undefined);

  const renderNoteContentWithCheckboxes = (note: NoteCard) => {
    if (!note.content.trim()) {
      return (
        <p
          onClick={() => handleStartEditNote(note)}
          className="text-sm italic text-[var(--lumina-text-muted)] cursor-pointer"
        >
          Antippen, um Gedanken festzuhalten…
        </p>
      );
    }
    const lines = note.content.split('\n');
    const hasAnyCheckbox = lines.some((l) => CHECKBOX_LINE_RE.test(l));
    if (!hasAnyCheckbox) {
      return (
        <p
          onClick={() => handleStartEditNote(note)}
          className="text-sm text-[var(--lumina-text)]/85 whitespace-pre-wrap break-words leading-relaxed cursor-pointer"
        >
          {note.content}
        </p>
      );
    }
    return (
      <div className="space-y-1 text-sm leading-relaxed">
        {lines.map((line, lIdx) => {
          const m = line.match(CHECKBOX_LINE_RE);
          if (!m) {
            return (
              <p
                key={lIdx}
                onClick={() => handleStartEditNote(note)}
                className="text-[var(--lumina-text)]/85 whitespace-pre-wrap break-words cursor-pointer min-h-[1.1rem]"
              >
                {line}
              </p>
            );
          }
          const checked = m[2].toLowerCase() === 'x';
          return (
            <div key={lIdx} className="flex items-start gap-2 py-0.5">
              <button
                type="button"
                onClick={() => handleToggleNoteInlineCheckbox(note.id, lIdx)}
                className={`mt-0.5 w-4 h-4 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                  checked
                    ? 'bg-emerald-500 border-emerald-500 text-white'
                    : 'border-[var(--lumina-border)] bg-[var(--lumina-bg)]/80 hover:border-[var(--lumina-accent)]'
                }`}
              >
                {checked && <Check className="w-3 h-3 stroke-[2.5]" />}
              </button>
              <span
                onClick={() => handleToggleNoteInlineCheckbox(note.id, lIdx)}
                className={`cursor-pointer break-words flex-1 ${
                  checked
                    ? 'line-through text-[var(--lumina-text-muted)]'
                    : 'text-[var(--lumina-text)]'
                }`}
              >
                {m[3]}
              </span>
            </div>
          );
        })}
      </div>
    );
  };

  const renderNoteCard = (note: NoteCard, sectionList: NoteCard[]) => {
    const isEditing = editingNoteId === note.id;
    const activeColor = isEditing ? draftNoteColor : note.color ?? 'default';
    const isImportant = Boolean(note.important || note.pinned);
    const isCompactView = noteViewLayout === 'compact' || Boolean(note.collapsed);
    const isDragTarget = dragOverNoteId === note.id && dragNoteId !== note.id;

    return (
      <div
        key={note.id}
        draggable={!isEditing}
        onDragStart={(e) => {
          setDragNoteId(note.id);
          e.dataTransfer.effectAllowed = 'move';
        }}
        onDragOver={(e) => {
          if (!dragNoteId || dragNoteId === note.id) return;
          e.preventDefault();
          if (dragOverNoteId !== note.id) setDragOverNoteId(note.id);
        }}
        onDragLeave={() => {
          if (dragOverNoteId === note.id) setDragOverNoteId(null);
        }}
        onDrop={(e) => {
          e.preventDefault();
          handleDropNoteOn(note);
          setDragNoteId(null);
          setDragOverNoteId(null);
        }}
        onDragEnd={() => {
          setDragNoteId(null);
          setDragOverNoteId(null);
        }}
        className={`group rounded-3xl ${
          isCompactView && !isEditing ? 'px-4 py-3' : 'p-4 sm:p-5'
        } shadow-sm border transition-all ${getNoteCardColorClass(activeColor)} ${
          isImportant && !note.archived ? 'ring-1 ring-amber-400/45' : ''
        } ${isDragTarget ? 'ring-2 ring-[var(--lumina-accent)] scale-[1.01]' : ''} ${
          dragNoteId === note.id ? 'opacity-50' : ''
        }`}
      >
        {isEditing ? (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDraftNoteImportant((v) => !v)}
                className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                  draftNoteImportant
                    ? 'bg-amber-400/25 text-amber-500'
                    : 'bg-[var(--lumina-bg)]/80 text-[var(--lumina-text-muted)] hover:text-amber-500'
                }`}
                title="Als wichtige Notiz oben anheften"
              >
                <Star className="w-4 h-4" fill={draftNoteImportant ? 'currentColor' : 'none'} />
              </button>
              <input
                type="text"
                value={draftNoteTitle}
                onChange={(e) => setDraftNoteTitle(e.target.value)}
                placeholder="Überschrift…"
                autoFocus
                className="flex-1 px-4 py-2 rounded-full text-sm font-semibold bg-[var(--lumina-bg)]/85 text-[var(--lumina-text)] focus:outline-none"
              />
            </div>

            <textarea
              ref={noteTextareaRef}
              value={draftNoteContent}
              onChange={(e) => setDraftNoteContent(e.target.value)}
              placeholder="Schreib deine Gedanken hier auf… (Tipp: Mit „+ Checkpunkt“ baust du abhakbare Kästchen ein!)"
              rows={5}
              className="w-full px-4 py-3 rounded-2xl text-sm bg-[var(--lumina-bg)]/85 text-[var(--lumina-text)] focus:outline-none resize-y leading-relaxed"
            />

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-2">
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

                <button
                  type="button"
                  onClick={handleInsertNoteCheckboxLine}
                  className="inline-flex items-center gap-1 rounded-full bg-[var(--lumina-bg)]/85 px-2.5 py-1 text-xs font-medium text-[var(--lumina-text)] hover:bg-[var(--lumina-bg)] transition-colors"
                  title="Abhakbares Kästchen in die Notiz einfügen"
                >
                  <CheckSquare className="w-3.5 h-3.5 text-emerald-500" />
                  <span>+ Checkpunkt</span>
                </button>

                {categories.length > 1 && (
                  <select
                    value=""
                    onChange={(e) => {
                      if (e.target.value) {
                        handleMoveNoteToOtherCategory(note.id, e.target.value);
                      }
                    }}
                    className="rounded-full bg-[var(--lumina-bg)]/85 px-2.5 py-1 text-xs text-[var(--lumina-text)] focus:outline-none"
                  >
                    <option value="">↪ In Liste…</option>
                    {categories
                      .filter((c) => c.id !== activeCategory?.id)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.icon} {c.name}
                        </option>
                      ))}
                  </select>
                )}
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
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                <span
                  className="cursor-grab active:cursor-grabbing text-[var(--lumina-text-muted)] opacity-45 hover:opacity-100 shrink-0"
                  title="Gedrückt halten & ziehen zum freien Anordnen"
                >
                  <GripVertical className="w-4 h-4" />
                </span>
                <button
                  type="button"
                  onClick={() => handleToggleImportantNote(note.id)}
                  className={`p-1 rounded-full transition-colors shrink-0 ${
                    isImportant
                      ? 'text-amber-500'
                      : 'text-[var(--lumina-text-muted)] opacity-55 hover:opacity-100 hover:text-amber-500'
                  }`}
                  title={
                    isImportant
                      ? 'Aus „Wichtig & Angeheftet“ lösen'
                      : 'Als WICHTIG oben anheften (⭐)'
                  }
                >
                  <Star className="w-4 h-4" fill={isImportant ? 'currentColor' : 'none'} />
                </button>

                <h4
                  onClick={() =>
                    isCompactView
                      ? handleToggleCollapseNote(note.id)
                      : handleStartEditNote(note)
                  }
                  className="text-sm sm:text-base font-semibold text-[var(--lumina-text)] cursor-pointer truncate flex-1"
                  title={note.title}
                >
                  {note.title}
                </h4>
              </div>

              <div className="flex items-center gap-0.5 opacity-85 hover:opacity-100 transition-opacity shrink-0">
                <div className="hidden sm:flex items-center gap-1 mr-1">
                  {NOTE_COLOR_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleQuickColorNote(note.id, opt.id)}
                      title={`Farbe: ${opt.label}`}
                      className={`w-3.5 h-3.5 rounded-full border ${opt.swatchClass} ${
                        (note.color ?? 'default') === opt.id
                          ? 'ring-2 ring-[var(--lumina-accent)]'
                          : 'opacity-65 hover:opacity-100'
                      }`}
                    />
                  ))}
                </div>

                {sectionList.findIndex((x) => x.id === note.id) > 1 && (
                  <button
                    type="button"
                    onClick={() => handleMoveNoteInSection(sectionList, note.id, 'top')}
                    className="p-1 rounded-full text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)]"
                    title="Ganz nach oben setzen"
                  >
                    <ArrowUpToLine className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleMoveNoteInSection(sectionList, note.id, -1)}
                  className="p-1 rounded-full text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)]"
                  title="Weiter nach oben"
                >
                  <ChevronUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleMoveNoteInSection(sectionList, note.id, 1)}
                  className="p-1 rounded-full text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)]"
                  title="Weiter nach unten"
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => handleToggleCollapseNote(note.id)}
                  className="p-1 rounded-full text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)]"
                  title={note.collapsed ? 'Notiz aufklappen' : 'Auf 1 Zeile zusammenfalten'}
                >
                  {note.collapsed ? (
                    <Maximize2 className="w-3.5 h-3.5" />
                  ) : (
                    <Minimize2 className="w-3.5 h-3.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => handleToggleArchiveNote(note.id)}
                  className={`p-1 rounded-full transition-colors ${
                    note.archived
                      ? 'text-sky-600 dark:text-sky-400'
                      : 'text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)]'
                  }`}
                  title={
                    note.archived
                      ? 'Wieder nach oben zu den aktiven Notizen holen'
                      : 'In „Unwichtigeres / Ablage“ unten verschieben'
                  }
                >
                  {note.archived ? (
                    <ArchiveRestore className="w-3.5 h-3.5" />
                  ) : (
                    <Archive className="w-3.5 h-3.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => handleStartEditNote(note)}
                  className="p-1 rounded-full text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)]"
                  title="Bearbeiten / Verschieben"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteNote(note.id)}
                  className="p-1 rounded-full text-[var(--lumina-text-muted)] hover:text-rose-500"
                  title="Kärtchen löschen"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {!isCompactView && <div className="mt-2 pl-6">{renderNoteContentWithCheckboxes(note)}</div>}
            {isCompactView && note.content.trim() && (
              <p
                onClick={() => handleToggleCollapseNote(note.id)}
                className="mt-1 pl-6 text-xs text-[var(--lumina-text-muted)] truncate cursor-pointer"
              >
                {note.content.replace(/\s+/g, ' ').trim()}
              </p>
            )}
          </div>
        )}
      </div>
    );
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
      {/* Kopfzeile: Wischbare Listen-Reiter mit Zählern + Live-Sync-Pille + KI-Zugriff */}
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
            {categories.map((cat) => {
              const isActive = activeCategory?.id === cat.id;
              const openInCat = cat.todos.filter((t) => !t.done).length;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setActiveCategoryId(cat.id);
                    setEditingNoteId(null);
                    setEditingTodoId(null);
                    setConfirmDeleteListId(null);
                  }}
                  className={`inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-xs sm:text-sm font-medium transition-all shrink-0 ${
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
            })}

            {!creatingList ? (
              <button
                type="button"
                onClick={() => {
                  setCreatingList(true);
                  setRenamingListId(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs sm:text-sm font-medium bg-[var(--lumina-surface)]/80 text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)] shadow-sm transition-colors shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Neue Liste</span>
              </button>
            ) : (
              <form
                onSubmit={handleCreateList}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--lumina-surface)] shadow-sm shrink-0"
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

      {/* Dezente Listen-Unterzeile */}
      {activeCategory && (
        <div className="px-4 sm:px-7 pb-3 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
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
              <div className="inline-flex items-center gap-1 text-xs text-[var(--lumina-text-muted)] flex-wrap">
                <button
                  type="button"
                  onClick={() => handleStartRenameList(activeCategory)}
                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 hover:bg-[var(--lumina-surface)] hover:text-[var(--lumina-text)] transition-colors"
                >
                  <Pencil className="w-3 h-3" />
                  <span>Liste umbenennen</span>
                </button>

                {categories.length > 1 && (
                  <div className="inline-flex items-center rounded-full bg-[var(--lumina-surface)]/70 px-1 py-0.5">
                    <button
                      type="button"
                      disabled={activeCatIndex <= 0}
                      onClick={() => handleMoveCategoryTab(-1)}
                      className="p-1 rounded-full hover:text-[var(--lumina-text)] disabled:opacity-30"
                      title="Listen-Reiter nach links schieben"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={activeCatIndex >= categories.length - 1}
                      onClick={() => handleMoveCategoryTab(1)}
                      className="p-1 rounded-full hover:text-[var(--lumina-text)] disabled:opacity-30"
                      title="Listen-Reiter nach rechts schieben"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {categories.length > 1 &&
                  (confirmDeleteListId === activeCategory.id ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--lumina-surface)]">
                      <span>Liste löschen?</span>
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
                      className="inline-flex items-center gap-1 rounded-full px-2 py-1 hover:bg-[var(--lumina-surface)] hover:text-rose-500 transition-colors"
                      title="Ganze Liste löschen"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  ))}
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

      {/* Mobil-Umschalter */}
      <div className="flex lg:hidden px-4 sm:px-5 pb-3 gap-2 shrink-0">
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
            {sec === 'both'
              ? 'Alles'
              : sec === 'todos'
              ? `Aufgaben (${openCount})`
              : `Notizen (${activeCategory?.notes.filter((n) => !n.archived).length || 0})`}
          </button>
        ))}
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

      {/* Hauptbühne */}
      {activeCategory && (
        <div className="flex-1 overflow-y-auto px-4 sm:px-7 pb-7 pt-1">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            {/* LINKE SEITE: TO-DO-BEREICH */}
            <section
              className={`flex flex-col rounded-3xl bg-[var(--lumina-surface)]/85 p-5 sm:p-6 shadow-sm ${
                mobileSection === 'notes' ? 'hidden lg:flex' : 'flex'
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
                      onClick={handleToggleAllDescriptions}
                      className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)] bg-[var(--lumina-bg)] transition-colors"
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
                        onClick={() => setHideCompletedTodos((v) => !v)}
                        className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)] bg-[var(--lumina-bg)] transition-colors"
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
                        className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs text-[var(--lumina-text-muted)] hover:text-rose-500 bg-[var(--lumina-bg)] transition-colors"
                        title="Abgehakte Einträge entfernen"
                      >
                        <span>Aufräumen</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {totalCount > 0 && (
                <div className="w-full h-1.5 rounded-full bg-[var(--lumina-bg)] overflow-hidden mb-4">
                  <div
                    className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              )}

              <form onSubmit={handleAddTodo} className="flex flex-col gap-2 mb-3.5">
                <div className="flex items-center gap-1.5 rounded-full bg-[var(--lumina-bg)] px-2.5 py-2 shadow-sm border border-[var(--lumina-border)]/50 focus-within:border-[var(--lumina-accent)] transition-colors">
                  <button
                    type="button"
                    onClick={() => setNewTodoImportant((v) => !v)}
                    className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors shrink-0 ${
                      newTodoImportant
                        ? 'bg-amber-400/20 text-amber-500'
                        : 'text-[var(--lumina-text-muted)] hover:text-amber-500'
                    }`}
                    title="Als wichtig markieren (⭐)"
                  >
                    <Star className="w-4 h-4" fill={newTodoImportant ? 'currentColor' : 'none'} />
                  </button>
                  <input
                    type="text"
                    value={newTodoText}
                    onChange={(e) => setNewTodoText(e.target.value)}
                    placeholder="Neue Aufgabe oder Idee eintragen…"
                    className="flex-1 min-w-0 bg-transparent text-sm text-[var(--lumina-text)] placeholder:text-[var(--lumina-text-muted)] focus:outline-none"
                  />
                  {newTodoText && (
                    <button
                      type="button"
                      onClick={() => setNewTodoText('')}
                      className="p-1 rounded-full text-[var(--lumina-text-muted)] hover:text-rose-500 shrink-0"
                      title="Eingabe leeren"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowNewTodoDueMenu((v) => !v)}
                    className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors shrink-0 ${
                      newTodoDueAt
                        ? 'bg-violet-500/20 text-violet-600 dark:text-violet-300'
                        : 'text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)]'
                    }`}
                    title="Direkt eine Erinnerung / Uhrzeit dazugeben"
                  >
                    <Bell className="w-4 h-4" />
                  </button>
                  <button
                    type="submit"
                    disabled={!newTodoText.trim()}
                    className="w-8 h-8 rounded-full flex items-center justify-center bg-[var(--lumina-accent)] text-white disabled:opacity-35 transition-opacity shrink-0"
                    aria-label="Hinzufügen"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>

                {(showNewTodoDueMenu || newTodoDueAt) && (
                  <div className="flex flex-wrap items-center gap-1.5 px-3 py-2 rounded-2xl bg-[var(--lumina-bg)]/80 border border-[var(--lumina-border)]/40 text-xs">
                    <Clock className="w-3.5 h-3.5 text-[var(--lumina-accent)] shrink-0" />
                    {newTodoDueBadge ? (
                      <span className="font-semibold text-violet-700 dark:text-violet-300 mr-1">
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

              {(totalCount >= 3 || todoSearch || todoFilter !== 'all') && (
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <div className="inline-flex items-center gap-1">
                    {(
                      [
                        { id: 'all', label: 'Alle' },
                        { id: 'important', label: '⭐ Wichtig' },
                        { id: 'due', label: '⏰ Termine' },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setTodoFilter(f.id)}
                        className={`px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${
                          todoFilter === f.id
                            ? 'bg-[var(--lumina-accent)] text-white shadow-xs'
                            : 'bg-[var(--lumina-bg)] text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)]'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  <div className="relative flex-1 min-w-[140px] max-w-[220px]">
                    <Search className="w-3.5 h-3.5 text-[var(--lumina-text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={todoSearch}
                      onChange={(e) => setTodoSearch(e.target.value)}
                      placeholder="Aufgaben filtern…"
                      className="w-full pl-8 pr-7 py-1 rounded-full text-xs bg-[var(--lumina-bg)] text-[var(--lumina-text)] placeholder:text-[var(--lumina-text-muted)] focus:outline-none"
                    />
                    {todoSearch && (
                      <button
                        type="button"
                        onClick={() => setTodoSearch('')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)]"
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
                  sortedTodos.map((todo) => {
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
                          if (!dragTodoId || dragTodoId === todo.id) return;
                          e.preventDefault();
                          if (dragOverTodoId !== todo.id) setDragOverTodoId(todo.id);
                        }}
                        onDragLeave={() => {
                          if (dragOverTodoId === todo.id) setDragOverTodoId(null);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          handleDropTodoOn(todo.id);
                          setDragTodoId(null);
                          setDragOverTodoId(null);
                        }}
                        onDragEnd={() => {
                          setDragTodoId(null);
                          setDragOverTodoId(null);
                        }}
                        className={`group flex flex-col px-3.5 py-3 rounded-2xl transition-all ${
                          todo.done
                            ? 'bg-[var(--lumina-bg)]/45 opacity-65'
                            : 'bg-[var(--lumina-bg)] hover:shadow-sm'
                        } ${isTodoDragOver ? 'ring-2 ring-[var(--lumina-accent)]' : ''}`}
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
                            className={`rounded-full w-6 h-6 flex items-center justify-center border-2 transition-all shrink-0 ${
                              todo.done
                                ? 'bg-emerald-500 border-emerald-500 text-white'
                                : 'border-[var(--lumina-border)] hover:border-[var(--lumina-accent)] bg-[var(--lumina-surface)]'
                            }`}
                            title={todo.done ? 'Wieder öffnen' : 'Sanft abhaken'}
                          >
                            {todo.done && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                          </button>

                          <div className="flex-1 min-w-[155px] flex flex-col gap-1">
                            <span
                              onClick={() => handleToggleExpandTodo(todo, false)}
                              title={!isExpanded && todo.description ? todo.description : 'Antippen für Details'}
                              className={`text-sm font-medium leading-snug cursor-pointer break-words ${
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

                          <div className="ml-auto shrink-0 flex items-center gap-0.5 sm:gap-1">
                            <button
                              type="button"
                              onClick={() => handleMoveTodo(todo.id, -1)}
                              className="p-1 rounded-full text-[var(--lumina-text-muted)] opacity-75 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/5"
                              title="Nach oben"
                            >
                              <ChevronUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveTodo(todo.id, 1)}
                              className="p-1 rounded-full text-[var(--lumina-text-muted)] opacity-75 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/5"
                              title="Nach unten"
                            >
                              <ChevronDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setOpenDuePickerTodoId((prev) => (prev === todo.id ? null : todo.id))
                              }
                              className={`inline-flex items-center gap-1 rounded-full px-1.5 py-1 text-[11px] font-medium transition-all ${
                                todo.dueAt || todo.snoozedUntil
                                  ? 'bg-violet-500/15 text-violet-700 dark:text-violet-300 opacity-100'
                                  : openDuePickerTodoId === todo.id
                                  ? 'bg-[var(--lumina-accent)]/15 text-[var(--lumina-accent-text)] opacity-100'
                                  : 'text-[var(--lumina-text-muted)] opacity-65 group-hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/5 hover:text-[var(--lumina-text)]'
                              }`}
                              title="Datum & Uhrzeit (Erinnerung) festlegen"
                            >
                              <Bell className="w-3.5 h-3.5" />
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                isEditing ? setEditingTodoId(null) : handleStartEditTodo(todo)
                              }
                              className={`p-1.5 rounded-full transition-all ${
                                isEditing
                                  ? 'bg-[var(--lumina-accent)]/15 text-[var(--lumina-accent-text)] opacity-100'
                                  : 'text-[var(--lumina-text-muted)] opacity-70 group-hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/5 hover:text-[var(--lumina-text)]'
                              }`}
                              title="Titel, Beschreibung oder Liste ändern"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>

                            {hasDesc && (
                              <button
                                type="button"
                                onClick={() => handleToggleExpandTodo(todo, false)}
                                className={`inline-flex items-center gap-0.5 rounded-full px-2 py-1 text-[11px] font-medium transition-all ${
                                  isExpanded
                                    ? 'bg-[var(--lumina-accent)]/15 text-[var(--lumina-accent-text)]'
                                    : 'bg-black/5 dark:bg-white/5 text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)]'
                                }`}
                                title={isExpanded ? 'Info zuklappen' : 'Info anzeigen'}
                              >
                                <FileText className="w-3.5 h-3.5" />
                                {isExpanded ? (
                                  <ChevronUp className="w-3 h-3" />
                                ) : (
                                  <ChevronDown className="w-3 h-3" />
                                )}
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => handleToggleTodoImportant(todo.id)}
                              className={`p-1.5 rounded-full transition-opacity shrink-0 ${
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

                            <button
                              type="button"
                              onClick={() => handleDeleteTodo(todo.id)}
                              className="p-1.5 rounded-full text-[var(--lumina-text-muted)] opacity-70 group-hover:opacity-100 hover:text-rose-500 transition-opacity shrink-0"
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
                                    placeholder="Optionale Notizen oder Details zur Aufgabe…"
                                    rows={2}
                                    className="w-full rounded-xl bg-[var(--lumina-bg)] px-3 py-2 text-xs leading-relaxed text-[var(--lumina-text)] placeholder:text-[var(--lumina-text-muted)] focus:outline-none border border-[var(--lumina-border)]/50 focus:border-[var(--lumina-accent)] resize-y"
                                  />
                                </div>
                                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                  {categories.length > 1 ? (
                                    <div className="inline-flex items-center gap-1.5 text-xs">
                                      <ArrowRightLeft className="w-3.5 h-3.5 text-[var(--lumina-text-muted)]" />
                                      <select
                                        value=""
                                        onChange={(e) => {
                                          if (e.target.value) {
                                            handleMoveTodoToOtherCategory(todo.id, e.target.value);
                                          }
                                        }}
                                        className="rounded-full bg-[var(--lumina-bg)] px-2.5 py-1 text-xs text-[var(--lumina-text)] border border-[var(--lumina-border)]/50 focus:outline-none"
                                      >
                                        <option value="">In andere Liste verschieben…</option>
                                        {categories
                                          .filter((c) => c.id !== activeCategory.id)
                                          .map((c) => (
                                            <option key={c.id} value={c.id}>
                                              {c.icon} {c.name}
                                            </option>
                                          ))}
                                      </select>
                                    </div>
                                  ) : (
                                    <span />
                                  )}
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => setEditingTodoId(null)}
                                      className="px-3 py-1 rounded-full text-xs text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)]"
                                    >
                                      Abbrechen
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleSaveTodoEdit(todo.id)}
                                      className="px-3.5 py-1 rounded-full text-xs font-semibold bg-[var(--lumina-accent)] text-white shadow-sm"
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
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </section>

            {/* RECHTE SEITE: ROMANAS GEORDNETE NOTIZ-PINWAND */}
            <section
              className={`flex flex-col gap-3.5 ${
                mobileSection === 'todos' ? 'hidden lg:flex' : 'flex'
              }`}
            >
              {/* Obere Pinwand-Kopfzeile: Titel, Suche & + Neues Kärtchen */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 px-1">
                <div>
                  <h3 className="text-base font-semibold text-[var(--lumina-text)]">
                    Notiz-Kärtchen &amp; Pinwand
                  </h3>
                  <p className="text-[11px] text-[var(--lumina-text-muted)]">
                    Mit ⭐ Wichtiges nach oben heben oder per Ziehen frei anordnen
                  </p>
                </div>

                <div className="flex items-center gap-2 flex-1 sm:flex-initial justify-end">
                  <div className="relative flex-1 sm:w-44">
                    <Search className="w-3.5 h-3.5 text-[var(--lumina-text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={noteSearch}
                      onChange={(e) => setNoteSearch(e.target.value)}
                      placeholder="Notizen suchen…"
                      className="w-full pl-9 pr-7 py-1.5 rounded-full text-xs bg-[var(--lumina-surface)] text-[var(--lumina-text)] placeholder:text-[var(--lumina-text-muted)] shadow-sm focus:outline-none"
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
                    onClick={() => handleCreateNote(false)}
                    className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium bg-[var(--lumina-accent)] text-white shadow-sm hover:opacity-95 transition-opacity shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Neues Kärtchen</span>
                  </button>
                </div>
              </div>

              {/* Ordnungs- & Übersichts-Leiste (Wichtig-Filter, Farben, Ansicht & Sortierung) */}
              {activeCategory.notes.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-[var(--lumina-surface)]/80 shadow-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setNoteFilterImportant((v) => !v)}
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                        noteFilterImportant
                          ? 'bg-amber-400/25 text-amber-700 dark:text-amber-300 border border-amber-400/40'
                          : 'bg-[var(--lumina-bg)] text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)]'
                      }`}
                      title="Nur wichtige Notizen anzeigen"
                    >
                      <Star className="w-3 h-3" fill={noteFilterImportant ? 'currentColor' : 'none'} />
                      <span>Wichtig</span>
                    </button>

                    <div className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-[var(--lumina-bg)]">
                      <button
                        type="button"
                        onClick={() => setNoteFilterColor('all')}
                        className={`text-[11px] px-1.5 rounded-full font-medium ${
                          noteFilterColor === 'all'
                            ? 'text-[var(--lumina-text)] font-bold underline'
                            : 'text-[var(--lumina-text-muted)]'
                        }`}
                        title="Alle Farben zeigen"
                      >
                        Alle
                      </button>
                      {NOTE_COLOR_OPTIONS.filter((o) => o.id !== 'default').map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            setNoteFilterColor((prev) => (prev === opt.id ? 'all' : opt.id))
                          }
                          title={`Nach Farbe filtern: ${opt.label}`}
                          className={`w-3.5 h-3.5 rounded-full border transition-transform ${
                            opt.swatchClass
                          } ${
                            noteFilterColor === opt.id
                              ? 'scale-125 ring-2 ring-[var(--lumina-accent)]'
                              : 'opacity-70 hover:opacity-100'
                          }`}
                        />
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 ml-auto">
                    <select
                      value={noteSortMode}
                      onChange={(e) => handleSetNoteSortMode(e.target.value as NoteSortMode)}
                      className="rounded-full bg-[var(--lumina-bg)] px-2.5 py-1 text-xs text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)] focus:outline-none cursor-pointer"
                      title="Sortierung der Notizen wählen"
                    >
                      <option value="manual">✋ Eigene Ordnung</option>
                      <option value="recent">🕒 Zuletzt geändert</option>
                      <option value="color">🎨 Nach Farbe</option>
                      <option value="alpha">🔤 A–Z</option>
                    </select>

                    <div className="inline-flex items-center rounded-full bg-[var(--lumina-bg)] p-0.5">
                      <button
                        type="button"
                        onClick={() => handleSetNoteLayout('cards')}
                        className={`p-1 rounded-full transition-colors ${
                          noteViewLayout === 'cards'
                            ? 'bg-[var(--lumina-accent)] text-white'
                            : 'text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)]'
                        }`}
                        title="Große Karten-Ansicht"
                      >
                        <Rows3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSetNoteLayout('grid')}
                        className={`p-1 rounded-full transition-colors ${
                          noteViewLayout === 'grid'
                            ? 'bg-[var(--lumina-accent)] text-white'
                            : 'text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)]'
                        }`}
                        title="2-Spalten-Pinwand (nebeneinander)"
                      >
                        <LayoutGrid className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSetNoteLayout('compact')}
                        className={`p-1 rounded-full transition-colors ${
                          noteViewLayout === 'compact'
                            ? 'bg-[var(--lumina-accent)] text-white'
                            : 'text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)]'
                        }`}
                        title="Kompakte 1-Zeilen-Übersicht"
                      >
                        <List className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {noteViewLayout !== 'compact' && activeCategory.notes.filter((n) => !n.archived).length >= 2 && (
                      <button
                        type="button"
                        onClick={handleToggleCollapseAllNotes}
                        className="p-1.5 rounded-full bg-[var(--lumina-bg)] text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)]"
                        title={areAllNotesCollapsed ? 'Alle Kärtchen aufklappen' : 'Alle Kärtchen kompakt einklappen'}
                      >
                        {areAllNotesCollapsed ? (
                          <Maximize2 className="w-3.5 h-3.5" />
                        ) : (
                          <Minimize2 className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Notiz-Sektionen: 1. Wichtig & Angeheftet | 2. Weitere Notizen | 3. Unwichtigeres / Ablage */}
              {importantNotes.length === 0 && regularNotes.length === 0 && archivedNotes.length === 0 ? (
                <div className="rounded-3xl p-8 text-center text-sm text-[var(--lumina-text-muted)] bg-[var(--lumina-surface)]/80 shadow-sm">
                  {noteSearch.trim() || noteFilterImportant || noteFilterColor !== 'all'
                    ? 'Kein Kärtchen passend zum aktuellen Filter gefunden.'
                    : 'Noch keine Kärtchen angeheftet. Tippe auf „+ Neues Kärtchen“ für deine Ideen!'}
                </div>
              ) : (
                <div className="space-y-5">
                  {importantNotes.length > 0 && (
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between px-1">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-300">
                          <Star className="w-3.5 h-3.5 fill-current" />
                          <span>Wichtig &amp; Oben angeheftet ({importantNotes.length})</span>
                        </span>
                      </div>
                      <div
                        className={
                          noteViewLayout === 'grid'
                            ? 'grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-start'
                            : 'grid grid-cols-1 gap-3.5'
                        }
                      >
                        {importantNotes.map((note) => renderNoteCard(note, importantNotes))}
                      </div>
                    </div>
                  )}

                  {regularNotes.length > 0 && (
                    <div className="space-y-2.5">
                      {importantNotes.length > 0 && (
                        <div className="flex items-center justify-between px-1 pt-1">
                          <span className="text-xs font-semibold uppercase tracking-wider text-[var(--lumina-text-muted)]">
                            Weitere Notizen ({regularNotes.length})
                          </span>
                        </div>
                      )}
                      <div
                        className={
                          noteViewLayout === 'grid'
                            ? 'grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-start'
                            : 'grid grid-cols-1 gap-3.5'
                        }
                      >
                        {regularNotes.map((note) => renderNoteCard(note, regularNotes))}
                      </div>
                    </div>
                  )}

                  {archivedNotes.length > 0 && (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => setShowArchivedNotes((v) => !v)}
                        className="w-full flex items-center justify-between px-4 py-2.5 rounded-2xl bg-[var(--lumina-surface)]/70 hover:bg-[var(--lumina-surface)] text-xs font-medium text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)] transition-colors"
                      >
                        <span className="inline-flex items-center gap-2">
                          <Archive className="w-3.5 h-3.5" />
                          <span>Unwichtigeres &amp; Ablage ({archivedNotes.length})</span>
                        </span>
                        {showArchivedNotes ? (
                          <ChevronUp className="w-4 h-4" />
                        ) : (
                          <ChevronDown className="w-4 h-4" />
                        )}
                      </button>

                      {showArchivedNotes && (
                        <div
                          className={`mt-3 opacity-85 ${
                            noteViewLayout === 'grid'
                              ? 'grid grid-cols-1 sm:grid-cols-2 gap-3 items-start'
                              : 'grid grid-cols-1 gap-3'
                          }`}
                        >
                          {archivedNotes.map((note) => renderNoteCard(note, archivedNotes))}
                        </div>
                      )}
                    </div>
                  )}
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
