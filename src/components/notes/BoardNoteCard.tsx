import { MxSelect } from '../../core/ui/MxSelect';
import React from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowUpToLine,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  GripVertical,
  Pencil,
  Star,
  Trash2,
} from 'lucide-react';
import type { NoteCard, NoteCardColor, NotesTodoCategory } from '../../services/notesTodoStorage';
import {
  getNoteCardColorClass,
  getNoteCardTint,
  NoteColorSwatchPicker,
} from './noteColorGrammar';
import { NoteActionMenu } from './BoardItemActionMenu';
import { CHECKBOX_LINE_RE, type NoteViewLayout } from './NotesBoardHelpers';

export interface BoardNoteCardProps {
  note: NoteCard;
  sectionList: NoteCard[];
  categories: NotesTodoCategory[];
  activeCategoryId: string;
  editingNoteId: string | null;
  draftNoteTitle: string;
  draftNoteContent: string;
  draftNoteColor: NoteCardColor;
  draftNoteImportant: boolean;
  noteViewLayout: NoteViewLayout;
  dragNoteId: string | null;
  dragOverNoteId: string | null;
  noteTextareaRef: React.RefObject<HTMLTextAreaElement | null>;
  setDraftNoteTitle: (val: string) => void;
  setDraftNoteContent: (val: string) => void;
  setDraftNoteColor: (val: NoteCardColor) => void;
  setDraftNoteImportant: React.Dispatch<React.SetStateAction<boolean>>;
  setEditingNoteId: (id: string | null) => void;
  setDragNoteId: (id: string | null) => void;
  setDragOverNoteId: (id: string | null) => void;
  handleToggleNoteInlineCheckbox: (noteId: string, lineIndex: number) => void;
  handleInsertNoteCheckboxLine: () => void;
  handleSaveNoteEdit: () => void;
  handleStartEditNote: (note: NoteCard) => void;
  handleQuickColorNote: (noteId: string, color: NoteCardColor) => void;
  handleToggleImportantNote: (noteId: string) => void;
  handleToggleCollapseNote: (noteId: string) => void;
  handleToggleArchiveNote: (noteId: string) => void;
  handleDeleteNote: (noteId: string) => void;
  handleMoveNoteInSection: (section: NoteCard[], noteId: string, dir: -1 | 1 | 'top') => void;
  handleMoveNoteToOtherCategory: (noteId: string, targetCategoryId: string) => void;
  handleDropNoteOn: (targetNote: NoteCard) => void;
  handleConvertNoteToTodo?: (noteId: string) => void;
}

export const BoardNoteCard: React.FC<BoardNoteCardProps> = ({
  note,
  sectionList,
  categories,
  activeCategoryId,
  editingNoteId,
  draftNoteTitle,
  draftNoteContent,
  draftNoteColor,
  draftNoteImportant,
  noteViewLayout,
  dragNoteId,
  dragOverNoteId,
  noteTextareaRef,
  setDraftNoteTitle,
  setDraftNoteContent,
  setDraftNoteColor,
  setDraftNoteImportant,
  setEditingNoteId,
  setDragNoteId,
  setDragOverNoteId,
  handleToggleNoteInlineCheckbox,
  handleInsertNoteCheckboxLine,
  handleSaveNoteEdit,
  handleStartEditNote,
  handleQuickColorNote,
  handleToggleImportantNote,
  handleToggleCollapseNote,
  handleToggleArchiveNote,
  handleDeleteNote,
  handleMoveNoteInSection,
  handleMoveNoteToOtherCategory,
  handleDropNoteOn,
  handleConvertNoteToTodo,
}) => {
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
        data-mx-tint={getNoteCardTint(activeColor)}
        className={`mx-card group rounded-3xl ${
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
                <NoteColorSwatchPicker
                  value={draftNoteColor}
                  onSelect={(c) => setDraftNoteColor(c)}
                  size="md"
                />

                <button
                  type="button"
                  onClick={handleInsertNoteCheckboxLine}
                  className="mx-btn inline-flex items-center gap-1 rounded-full bg-[var(--lumina-bg)]/85 px-2.5 py-1 text-xs font-medium text-[var(--lumina-text)] hover:bg-[var(--lumina-bg)] transition-colors"
                  title="Abhakbares Kästchen in die Notiz einfügen"
                >
                  <CheckSquare className="w-3.5 h-3.5 text-emerald-500" />
                  <span>+ Checkpunkt</span>
                </button>

                {categories.length > 1 && (
                  <MxSelect
                    value=""
                    placeholder="⇄ In Liste verschieben…"
                    onChange={(targetCatId) => {
                      if (targetCatId) handleMoveNoteToOtherCategory(note.id, targetCatId);
                    }}
                    options={categories
                      .filter((c) => c.id !== activeCategoryId)
                      .map((c) => ({ value: c.id, label: `${c.icon} ${c.name}` }))}
                    width={240}
                  />
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditingNoteId(null)}
                  className="mx-btn px-3.5 py-1.5 rounded-full text-xs text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)]"
                >
                  Abbrechen
                </button>
                <button
                  type="button"
                  data-variant="primary"
                  onClick={handleSaveNoteEdit}
                  className="mx-btn px-4 py-1.5 rounded-full text-xs font-semibold bg-[var(--lumina-accent)] text-white shadow-sm"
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

                <h4
                  onClick={() =>
                    isCompactView
                      ? handleToggleCollapseNote(note.id)
                      : handleStartEditNote(note)
                  }
                  className="text-sm sm:text-base font-semibold text-[var(--lumina-text)] cursor-pointer truncate flex-1"
                  title={note.content?.trim() ? `${note.title} — ${note.content.trim().slice(0, 220)}` : note.title}
                >
                  {note.aiCreated && (
                    <span
                      title="Neu von der KI angelegt"
                      className="mr-1.5 inline-flex items-center rounded-full bg-[var(--lumina-accent-soft)] px-1.5 py-0.2 text-[10px] font-semibold text-[var(--lumina-accent-text)] align-middle"
                    >
                      ✨ KI
                    </span>
                  )}
                  {note.title}
                </h4>
              </div>

              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  data-mx-ghost="true"
                  onClick={() => handleToggleImportantNote(note.id)}
                  className={`mx-icon-ghost p-1.5 rounded-full transition-colors shrink-0 ${
                    isImportant
                      ? 'text-amber-500 opacity-100'
                      : 'text-[var(--lumina-text-muted)] opacity-70 group-hover:opacity-100 hover:text-amber-500'
                  }`}
                  title={
                    isImportant
                      ? 'Aus „Wichtig & Angeheftet“ lösen'
                      : 'Als WICHTIG oben anheften (⭐)'
                  }
                >
                  <Star className="w-4 h-4" fill={isImportant ? 'currentColor' : 'none'} />
                </button>

                <NoteActionMenu
                  currentColor={note.color ?? 'default'}
                  isCollapsed={Boolean(note.collapsed)}
                  isArchived={Boolean(note.archived)}
                  canMoveTop={sectionList.findIndex((x) => x.id === note.id) > 1}
                  onSelectColor={(c) => handleQuickColorNote(note.id, c)}
                  onEdit={() => handleStartEditNote(note)}
                  onToggleCollapse={() => handleToggleCollapseNote(note.id)}
                  onMove={(dir) => handleMoveNoteInSection(sectionList, note.id, dir)}
                  onToggleArchive={() => handleToggleArchiveNote(note.id)}
                  onConvertToTodo={
                    handleConvertNoteToTodo ? () => handleConvertNoteToTodo(note.id) : undefined
                  }
                  onDelete={() => handleDeleteNote(note.id)}
                />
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

  return renderNoteCard(note, sectionList);
};
