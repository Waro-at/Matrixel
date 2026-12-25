import { NotesBoardActionReceiptBus } from '../../services/notes/NotesBoardActionReceiptBus';
import { computeTopNoteSortOrder, computeTopTodoSortOrder } from '../../services/notesTodoStorage';
import { defaultOsUniversalTrashClient } from '../../core/os/trash/OsUniversalTrashClient';
import React from 'react';
import {
  applyCloudNotesTodoBoardSnapshot,
  exportNotesTodoBoardSnapshot,
  loadNotesTodoCategories,
  requestImmediateNotesTodoSync,
  type NotesTodoCategory,
  type TodoItem,
} from '../../services/notesTodoStorage';
import { NotesBoardChatFormatter, createLocalId, detectAutoTagsFromText } from './NotesBoardHelpers';

export interface UseNotesBoardTodoAndListActionsParams {
  categories: NotesTodoCategory[];
  activeCategory: NotesTodoCategory | undefined;
  activeCategoryId: string;
  embeddedStage?: boolean;
  hideCompletedTodos: boolean;
  zenMode: boolean;
  setZenMode: (val: boolean) => void;
  newListName: string;
  newListIcon: string;
  renamingListId: string | null;
  renameListText: string;
  renameListIcon: string;
  newTodoText: string;
  newTodoImportant: boolean;
  newTodoTags?: string[];
  setNewTodoTags?: React.Dispatch<React.SetStateAction<string[]>>;
  newTodoDueAt: number | undefined;
  editingTodoId: string | null;
  todoTitleDraft: string;
  todoDescDraft: string;
  expandedTodoIds: Record<string, boolean>;
  onRequestChatSheet?: (mode: 'full' | 'mid' | 'min') => void;
  onClose: () => void;
  requestBrowserNotificationPermission: () => void;
  setCategories: React.Dispatch<React.SetStateAction<NotesTodoCategory[]>>;
  setActiveCategoryId: (id: string) => void;
  setCreatingList: (val: boolean) => void;
  setNewListName: (val: string) => void;
  setNewListIcon: (val: string) => void;
  setRenamingListId: (id: string | null) => void;
  setRenameListText: (val: string) => void;
  setRenameListIcon: (val: string) => void;
  setConfirmDeleteListId: (id: string | null) => void;
  setNewTodoText: (val: string) => void;
  setNewTodoImportant: (val: boolean) => void;
  setNewTodoDueAt: (val: number | undefined) => void;
  setShowNewTodoDueMenu: (val: boolean) => void;
  setOpenDuePickerTodoId: (id: string | null) => void;
  setExpandedTodoIds: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  setEditingTodoId: (id: string | null) => void;
  setTodoTitleDraft: (val: string) => void;
  setTodoDescDraft: (val: string) => void;
  setBackupToast: (val: string | null) => void;
  setSentToast: (val: boolean) => void;
  updateActiveCategory: (updater: (cat: NotesTodoCategory) => NotesTodoCategory) => void;
  persistCategories: (next: NotesTodoCategory[]) => void;
}

export function useNotesBoardTodoAndListActions({
  categories,
  activeCategory,
  activeCategoryId,
  embeddedStage,
  hideCompletedTodos,
  zenMode,
  setZenMode,
  newListName,
  newListIcon,
  renamingListId,
  renameListText,
  renameListIcon,
  newTodoText,
  newTodoImportant,
  newTodoTags = [],
  setNewTodoTags,
  newTodoDueAt,
  editingTodoId,
  todoTitleDraft,
  todoDescDraft,
  expandedTodoIds,
  onRequestChatSheet,
  onClose,
  requestBrowserNotificationPermission,
  setCategories,
  setActiveCategoryId,
  setCreatingList,
  setNewListName,
  setNewListIcon,
  setRenamingListId,
  setRenameListText,
  setRenameListIcon,
  setConfirmDeleteListId,
  setNewTodoText,
  setNewTodoImportant,
  setNewTodoDueAt,
  setShowNewTodoDueMenu,
  setOpenDuePickerTodoId,
  setExpandedTodoIds,
  setEditingTodoId,
  setTodoTitleDraft,
  setTodoDescDraft,
  setBackupToast,
  setSentToast,
  updateActiveCategory,
  persistCategories,
}: UseNotesBoardTodoAndListActionsParams) {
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
    const catToTrash = categories.find((c) => c.id === id);
    if (catToTrash) {
      void defaultOsUniversalTrashClient.legeKategorieInPapierkorb(catToTrash);
    }
    const next = categories.filter((c) => c.id !== id);
    persistCategories(next);
    if (activeCategoryId === id && next[0]) setActiveCategoryId(next[0].id);
    setConfirmDeleteListId(null);
    if (catToTrash) {
      setBackupToast(`🗑️ Liste „${catToTrash.name}“ in den Papierkorb gelegt`);
      window.setTimeout(() => setBackupToast(null), 2600);
    }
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
      ...(detectAutoTagsFromText(text, newTodoTags).length > 0 ? { tags: detectAutoTagsFromText(text, newTodoTags) } : {}),
      ...(newTodoDueAt ? { dueAt: newTodoDueAt } : {}),
      sortOrder: minOrder - 10,
      createdAt: now,
      updatedAt: now,
    };
    updateActiveCategory((cat) => ({ ...cat, updatedAt: now, todos: [item, ...cat.todos] }));
    setNewTodoText('');
    setNewTodoImportant(false);
    setNewTodoTags?.([]);
    setNewTodoDueAt(undefined);
    setShowNewTodoDueMenu(false);
  };

  const handleToggleTodo = (todoId: string) => {
    const now = Date.now();
    updateActiveCategory((cat) => ({
      ...cat,
      updatedAt: now,
      todos: cat.todos.map((t) => (t.id === todoId ? { ...t, done: !t.done, aiCreated: undefined, updatedAt: now } : t)),
    }));
  };

  const handleToggleTodoTag = (todoId: string, tagId: string) => {
    const now = Date.now();
    updateActiveCategory((cat) => ({
      ...cat,
      updatedAt: now,
      todos: cat.todos.map((t) => {
        if (t.id !== todoId) return t;
        const cur = new Set(t.tags || []);
        if (cur.has(tagId)) cur.delete(tagId);
        else cur.add(tagId);
        return {
    handleToggleTodoTag, ...t, tags: Array.from(cur), updatedAt: now };
      }),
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
    if (activeCategory) {
      const todoToTrash = activeCategory.todos.find((t) => t.id === todoId);
      if (todoToTrash) {
        void defaultOsUniversalTrashClient.legeTodoInPapierkorb(todoToTrash, activeCategory);
      }
    }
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
    window.dispatchEvent(
      new CustomEvent('matrixel:composer-insert-text', {
        detail: { text: NotesBoardChatFormatter.formatCategoryForChat(activeCategory) },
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



  const handleConvertTodoToNote = (todoId: string) => {
    if (!activeCategory) return;
    const todo = activeCategory.todos.find((t) => t.id === todoId);
    if (!todo) return;
    const now = Date.now();
    const noteCard = {
      id: createLocalId('note'),
      title: todo.text.slice(0, 120),
      content: todo.description?.trim() || '',
      pinned: Boolean(todo.important),
      important: Boolean(todo.important),
      sortOrder: computeTopNoteSortOrder(activeCategory.notes),
      color: 'default' as const,
      updatedAt: now,
    };
    updateActiveCategory((cat) => ({
      ...cat,
      updatedAt: now,
      todos: cat.todos.filter((t) => t.id !== todoId),
      notes: [noteCard, ...cat.notes],
    }));
    setBackupToast('📌 Aufgabe in Notiz-Kärtchen umgewandelt');
    window.setTimeout(() => setBackupToast(null), 2200);
  };

  const handleConvertNoteToTodo = (noteId: string) => {
    if (!activeCategory) return;
    const note = activeCategory.notes.find((n) => n.id === noteId);
    if (!note) return;
    const now = Date.now();
    const newTodo: TodoItem = {
      id: createLocalId('todo'),
      text: (note.title || 'Aufgabe aus Notiz').trim(),
      ...(note.content?.trim() ? { description: note.content.trim() } : {}),
      done: false,
      important: Boolean(note.important || note.pinned),
      sortOrder: computeTopTodoSortOrder(activeCategory.todos),
      createdAt: now,
      updatedAt: now,
    };
    updateActiveCategory((cat) => ({
      ...cat,
      updatedAt: now,
      notes: cat.notes.filter((n) => n.id !== noteId),
      todos: [newTodo, ...cat.todos],
    }));
    setBackupToast('☑️ Notiz als Aufgabe auf Platz 1 übernommen');
    window.setTimeout(() => setBackupToast(null), 2200);
  };

  const handleMergeActiveCategoryInto = (targetCategoryId: string) => {
    if (!activeCategory || activeCategory.id === targetCategoryId) return;
    const target = categories.find((c) => c.id === targetCategoryId);
    if (!target) return;
    const now = Date.now();
    void defaultOsUniversalTrashClient.legeKategorieInPapierkorb(activeCategory);
    const baseOrder = computeTopTodoSortOrder(target.todos, Math.max(1, activeCategory.todos.length));
    const movedTodos = activeCategory.todos.map((t, idx) => ({
      ...t,
      sortOrder: baseOrder + idx * 10,
      updatedAt: now,
    }));
    const movedNotes = activeCategory.notes.map((n) => ({ ...n, updatedAt: now }));
    const next = categories
      .filter((c) => c.id !== activeCategory.id)
      .map((c) =>
        c.id === targetCategoryId
          ? {
              ...c,
              updatedAt: now,
              todos: [...movedTodos, ...c.todos],
              notes: [...movedNotes, ...c.notes],
            }
          : c
      );
    persistCategories(next);
    setActiveCategoryId(targetCategoryId);
    setBackupToast(`⇄ Mit „${target.name}“ zusammengeführt (Kopie im Papierkorb)`);
    window.setTimeout(() => setBackupToast(null), 2800);
  };

  const handleAttachTodoImage = async (todoId: string, file: File) => {
    if (!activeCategory || !NotesBoardActionReceiptBus.isLikelyImageFile(file)) return;
    try {
      const dataUrl = await NotesBoardActionReceiptBus.compressImageFileToWebpDataUrl(file);
      const now = Date.now();
      const att = {
        id: createLocalId('att'),
        name: (file.name || 'Screenshot').slice(0, 72),
        dataUrl,
        createdAt: now,
      };
      updateActiveCategory((cat) => ({
        ...cat,
        updatedAt: now,
        todos: cat.todos.map((t) =>
          t.id === todoId
            ? {
                ...t,
                attachments: [...(t.attachments ?? []).slice(0, 5), att],
                aiCreated: undefined,
                updatedAt: now,
              }
            : t
        ),
      }));
      setExpandedTodoIds((prev) => ({ ...prev, [todoId]: true }));
      setBackupToast('🖼️ Screenshot kompakt als WebP angehängt');
      window.setTimeout(() => setBackupToast(null), 2200);
    } catch {
      setBackupToast('⚠️ Bild konnte nicht angehängt werden');
      window.setTimeout(() => setBackupToast(null), 2200);
    }
  };

  const handleRemoveTodoAttachment = (todoId: string, attachmentId: string) => {
    const now = Date.now();
    updateActiveCategory((cat) => ({
      ...cat,
      updatedAt: now,
      todos: cat.todos.map((t) =>
        t.id === todoId
          ? {
              ...t,
              attachments: (t.attachments ?? []).filter((a) => a.id !== attachmentId),
              updatedAt: now,
            }
          : t
      ),
    }));
  };

  return {
    handleToggleTodoTag,
    updateTodoItem,
    handleSetTodoDue,
    handleSnoozeTodo,
    handleToggleAiVisible,
    handleCreateList,
    handleStartRenameList,
    handleCommitRenameList,
    handleMoveCategoryTab,
    handleDeleteList,
    handleAddTodo,
    handleToggleTodo,
    handleToggleTodoImportant,
    handleDeleteTodo,
    handleMoveTodoToOtherCategory,
    handleToggleExpandTodo,
    handleStartEditTodo,
    handleSaveTodoEdit,
    handleClearCompletedTodos,
    handleExportBackupJson,
    handleImportBackupJson,
    handleSendListToChat,
    toggleZenBoard,
    handleConvertTodoToNote,
    handleConvertNoteToTodo,
    handleMergeActiveCategoryInto,
    handleAttachTodoImage,
    handleRemoveTodoAttachment,
  };
}
