import { defaultOsUniversalTrashClient } from '../../core/os/trash/OsUniversalTrashClient';
import React from 'react';
import type {
  NoteCard,
  NoteCardColor,
  NotesTodoCategory,
} from '../../services/notesTodoStorage';
import { CHECKBOX_LINE_RE, createLocalId, type NoteSortMode } from './NotesBoardHelpers';

export interface UseNotesBoardNoteActionsParams {
  categories: NotesTodoCategory[];
  activeCategory: NotesTodoCategory | undefined;
  editingNoteId: string | null;
  draftNoteTitle: string;
  draftNoteContent: string;
  draftNoteColor: NoteCardColor;
  draftNoteImportant: boolean;
  dragNoteId: string | null;
  noteSortMode: NoteSortMode;
  noteTextareaRef: React.RefObject<HTMLTextAreaElement | null>;
  setEditingNoteId: (id: string | null) => void;
  setDraftNoteTitle: (val: string) => void;
  setDraftNoteContent: React.Dispatch<React.SetStateAction<string>>;
  setDraftNoteColor: (val: NoteCardColor) => void;
  setDraftNoteImportant: React.Dispatch<React.SetStateAction<boolean>>;
  setDragNoteId: (id: string | null) => void;
  setDragOverNoteId: (id: string | null) => void;
  setBackupToast: (val: string | null) => void;
  handleSetNoteSortMode: (mode: NoteSortMode) => void;
  updateActiveCategory: (updater: (cat: NotesTodoCategory) => NotesTodoCategory) => void;
  persistCategories: (next: NotesTodoCategory[]) => void;
}

export function useNotesBoardNoteActions({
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
}: UseNotesBoardNoteActionsParams) {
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
    if (activeCategory) {
      const noteToTrash = activeCategory.notes.find((n) => n.id === noteId);
      if (noteToTrash) {
        void defaultOsUniversalTrashClient.legePinwandNotizInPapierkorb(noteToTrash, activeCategory);
      }
    }
    if (editingNoteId === noteId) setEditingNoteId(null);
    updateActiveCategory((cat) => ({
      ...cat,
      updatedAt: Date.now(),
      notes: cat.notes.filter((n) => n.id !== noteId),
    }));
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


  return {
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
  };
}
