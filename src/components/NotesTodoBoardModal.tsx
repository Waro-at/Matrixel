import React, { useMemo, useRef, useState } from 'react';
import {
  formatTodoDueBadge,
  getNotesTodoSyncStatus,
  loadNotesTodoCategories,
  saveNotesTodoCategories,
  type NoteCard,
  type NoteCardColor,
  type NotesTodoCategory,
  type NotesTodoSyncStatus,
  type TodoItem,
} from '../services/notesTodoStorage';
import { BoardTodoColumn } from './notes/BoardTodoColumn';
import { BoardHeaderBar } from './notes/BoardHeaderBar';
import { BoardSubHeaderBar } from './notes/BoardSubHeaderBar';
import { useNotesBoardNoteActions } from './notes/useNotesBoardNoteActions';
import { useNotesBoardTodoAndListActions } from './notes/useNotesBoardTodoAndListActions';
import { useNotesBoardLifecycle } from './notes/useNotesBoardLifecycle';
import { BoardNoteCard } from './notes/BoardNoteCard';
import { BoardNotesPinwall } from './notes/BoardNotesPinwall';
import {
  NOTE_LAYOUT_STORAGE_KEY,
  NOTE_SORT_STORAGE_KEY,
  NotesBoardSortHelper,
  type NoteSortMode,
  type NoteViewLayout,
  type NotesTodoBoardModalProps,
} from './notes/NotesBoardHelpers';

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

  const { requestBrowserNotificationPermission } = useNotesBoardLifecycle({
    isOpen,
    embeddedStage,
    activeCategoryId,
    editingNoteId,
    editingTodoId,
    creatingList,
    renamingListId,
    onClose,
    setNowTick,
    setSyncStatus,
    setZenMode,
    setCategories,
    setActiveCategoryId,
  });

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

  const {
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
  } = useNotesBoardTodoAndListActions({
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
  });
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
  const sortNoteList = (items: Array<{ n: NoteCard; idx: number }>): NoteCard[] =>
    NotesBoardSortHelper.sortNotes(items, noteSortMode);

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

  const {
    areAllNotesCollapsed,
    handleCreateNote,
    handleStartEditNote,
    handleInsertNoteCheckboxLine,
    handleToggleNoteInlineCheckbox,
    handleSaveNoteEdit,
    handleMoveNoteToOtherCategory,
    handleQuickColorNote,
    handleToggleImportantNote,
    handleToggleCollapseNote,
    handleToggleArchiveNote,
    handleDeleteNote,
    handleMoveNoteInSection,
    handleDropNoteOn,
    handleToggleCollapseAllNotes,
  } = useNotesBoardNoteActions({
    categories,
    activeCategory,
    editingNoteId,
    draftNoteTitle,
    draftNoteContent,
    draftNoteColor,
    draftNoteImportant,
    dragNoteId,
    noteSortMode,
    noteTextareaRef,
    setEditingNoteId,
    setDraftNoteTitle,
    setDraftNoteContent,
    setDraftNoteColor,
    setDraftNoteImportant,
    setDragNoteId,
    setDragOverNoteId,
    setBackupToast,
    handleSetNoteSortMode,
    updateActiveCategory,
    persistCategories,
  });
  const activeCatIndex = activeCategory
    ? categories.findIndex((c) => c.id === activeCategory.id)
    : -1;

  const newTodoDueBadge = formatTodoDueBadge(newTodoDueAt, undefined);

  const renderNoteCard = (note: NoteCard, sectionList: NoteCard[]) => (
    <BoardNoteCard
      key={note.id}
      note={note}
      sectionList={sectionList}
      categories={categories}
      activeCategoryId={activeCategory?.id || ''}
      editingNoteId={editingNoteId}
      draftNoteTitle={draftNoteTitle}
      draftNoteContent={draftNoteContent}
      draftNoteColor={draftNoteColor}
      draftNoteImportant={draftNoteImportant}
      noteViewLayout={noteViewLayout}
      dragNoteId={dragNoteId}
      dragOverNoteId={dragOverNoteId}
      noteTextareaRef={noteTextareaRef}
      setDraftNoteTitle={setDraftNoteTitle}
      setDraftNoteContent={setDraftNoteContent}
      setDraftNoteColor={setDraftNoteColor}
      setDraftNoteImportant={setDraftNoteImportant}
      setEditingNoteId={setEditingNoteId}
      setDragNoteId={setDragNoteId}
      setDragOverNoteId={setDragOverNoteId}
      handleToggleNoteInlineCheckbox={handleToggleNoteInlineCheckbox}
      handleInsertNoteCheckboxLine={handleInsertNoteCheckboxLine}
      handleSaveNoteEdit={handleSaveNoteEdit}
      handleStartEditNote={handleStartEditNote}
      handleQuickColorNote={handleQuickColorNote}
      handleToggleImportantNote={handleToggleImportantNote}
      handleToggleCollapseNote={handleToggleCollapseNote}
      handleToggleArchiveNote={handleToggleArchiveNote}
      handleDeleteNote={handleDeleteNote}
      handleMoveNoteInSection={handleMoveNoteInSection}
      handleMoveNoteToOtherCategory={handleMoveNoteToOtherCategory}
      handleDropNoteOn={handleDropNoteOn}
    />
  );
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
      <BoardHeaderBar
        embeddedStage={embeddedStage}
        onClose={onClose}
        onRequestChatSheet={onRequestChatSheet}
        activeCategory={activeCategory}
        categories={categories}
        syncStatus={syncStatus}
        creatingList={creatingList}
        newListName={newListName}
        newListIcon={newListIcon}
        zenMode={zenMode}
        setCreatingList={setCreatingList}
        setNewListName={setNewListName}
        setNewListIcon={setNewListIcon}
        setRenamingListId={setRenamingListId}
        setConfirmDeleteListId={setConfirmDeleteListId}
        setZenMode={setZenMode}
        setActiveCategoryId={setActiveCategoryId}
        setEditingNoteId={setEditingNoteId}
        setEditingTodoId={setEditingTodoId}
        handleCreateList={handleCreateList}
        handleToggleAiVisible={handleToggleAiVisible}
        toggleZenBoard={toggleZenBoard}
      />

      <BoardSubHeaderBar
        embeddedStage={embeddedStage}
        onRequestChatSheet={onRequestChatSheet}
        activeCategory={activeCategory}
        activeCatIndex={activeCatIndex}
        categories={categories}
        openCount={openCount}
        nowTick={nowTick}
        renamingListId={renamingListId}
        renameListIcon={renameListIcon}
        renameListText={renameListText}
        confirmDeleteListId={confirmDeleteListId}
        mobileSection={mobileSection}
        backupToast={backupToast}
        sentToast={sentToast}
        importFileInputRef={importFileInputRef}
        setRenamingListId={setRenamingListId}
        setRenameListIcon={setRenameListIcon}
        setRenameListText={setRenameListText}
        setConfirmDeleteListId={setConfirmDeleteListId}
        setMobileSection={setMobileSection}
        setActiveCategoryId={setActiveCategoryId}
        handleStartRenameList={handleStartRenameList}
        handleCommitRenameList={handleCommitRenameList}
        handleMoveCategoryTab={handleMoveCategoryTab}
        handleDeleteList={handleDeleteList}
        handleImportBackupJson={handleImportBackupJson}
        handleExportBackupJson={handleExportBackupJson}
        handleSendListToChat={handleSendListToChat}
        handleSnoozeTodo={handleSnoozeTodo}
        handleSetTodoDue={handleSetTodoDue}
        updateTodoItem={updateTodoItem}
      />
      {/* Hauptbühne */}
      {activeCategory && (
        <div className="flex-1 overflow-y-auto px-4 sm:px-7 pb-7 pt-1">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            <BoardTodoColumn
              mobileSection={mobileSection}
              activeCategory={activeCategory}
              categories={categories}
              totalCount={totalCount}
              completedCount={completedCount}
              openCount={openCount}
              progressPct={progressPct}
              newTodoText={newTodoText}
              newTodoImportant={newTodoImportant}
              newTodoDueAt={newTodoDueAt}
              newTodoDueBadge={newTodoDueBadge}
              showNewTodoDueMenu={showNewTodoDueMenu}
              todoSearch={todoSearch}
              todoFilter={todoFilter}
              hideCompletedTodos={hideCompletedTodos}
              sortedTodos={sortedTodos}
              hasAnyDescriptions={hasAnyDescriptions}
              areAllDescriptionsExpanded={areAllDescriptionsExpanded}
              nowTick={nowTick}
              expandedTodoIds={expandedTodoIds}
              editingTodoId={editingTodoId}
              todoTitleDraft={todoTitleDraft}
              todoDescDraft={todoDescDraft}
              openDuePickerTodoId={openDuePickerTodoId}
              dragTodoId={dragTodoId}
              dragOverTodoId={dragOverTodoId}
              setNewTodoText={setNewTodoText}
              setNewTodoImportant={setNewTodoImportant}
              setNewTodoDueAt={setNewTodoDueAt}
              setShowNewTodoDueMenu={setShowNewTodoDueMenu}
              setTodoSearch={setTodoSearch}
              setTodoFilter={setTodoFilter}
              setHideCompletedTodos={setHideCompletedTodos}
              setTodoTitleDraft={setTodoTitleDraft}
              setTodoDescDraft={setTodoDescDraft}
              setEditingTodoId={setEditingTodoId}
              setOpenDuePickerTodoId={setOpenDuePickerTodoId}
              setDragTodoId={setDragTodoId}
              setDragOverTodoId={setDragOverTodoId}
              handleAddTodo={handleAddTodo}
              handleClearCompletedTodos={handleClearCompletedTodos}
              handleToggleAllDescriptions={handleToggleAllDescriptions}
              handleToggleTodo={handleToggleTodo}
              handleToggleExpandTodo={handleToggleExpandTodo}
              handleStartEditTodo={handleStartEditTodo}
              handleSaveTodoEdit={handleSaveTodoEdit}
              handleToggleTodoImportant={handleToggleTodoImportant}
              handleDeleteTodo={handleDeleteTodo}
              handleMoveTodo={handleMoveTodo}
              handleMoveTodoToOtherCategory={handleMoveTodoToOtherCategory}
              handleSetTodoDue={handleSetTodoDue}
              handleSnoozeTodo={handleSnoozeTodo}
              handleDropTodoOn={handleDropTodoOn}
              requestBrowserNotificationPermission={requestBrowserNotificationPermission}
            />

            <BoardNotesPinwall
              activeCategory={activeCategory}
              mobileSection={mobileSection}
              noteSearch={noteSearch}
              noteFilterImportant={noteFilterImportant}
              noteFilterColor={noteFilterColor}
              noteViewLayout={noteViewLayout}
              noteSortMode={noteSortMode}
              showArchivedNotes={showArchivedNotes}
              areAllNotesCollapsed={Boolean(areAllNotesCollapsed)}
              importantNotes={importantNotes}
              regularNotes={regularNotes}
              archivedNotes={archivedNotes}
              setNoteSearch={setNoteSearch}
              setNoteFilterImportant={setNoteFilterImportant}
              setNoteFilterColor={setNoteFilterColor}
              setShowArchivedNotes={setShowArchivedNotes}
              handleSetNoteLayout={handleSetNoteLayout}
              handleSetNoteSortMode={handleSetNoteSortMode}
              handleToggleCollapseAllNotes={handleToggleCollapseAllNotes}
              handleCreateNote={handleCreateNote}
              renderNoteCard={renderNoteCard}
            />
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
