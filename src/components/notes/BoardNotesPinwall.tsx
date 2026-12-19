import { MxSelect } from '../../core/ui/MxSelect';
import React from 'react';
import {
  Archive,
  ChevronDown,
  ChevronUp,
  LayoutGrid,
  List,
  Minimize2,
  Maximize2,
  Pin,
  Plus,
  Rows3,
  Search,
  Star,
  X,
} from 'lucide-react';
import type { NoteCard, NoteCardColor, NotesTodoCategory } from '../../services/notesTodoStorage';
import { NoteColorSwatchPicker } from './noteColorGrammar';
import type { NoteSortMode, NoteViewLayout } from './NotesBoardHelpers';

export interface BoardNotesPinwallProps {
  activeCategory: NotesTodoCategory;
  mobileSection: 'both' | 'todos' | 'notes';
  isCompactColumn?: boolean;
  noteSearch: string;
  noteFilterImportant: boolean;
  noteFilterColor: NoteCardColor | 'all';
  noteViewLayout: NoteViewLayout;
  noteSortMode: NoteSortMode;
  showArchivedNotes: boolean;
  areAllNotesCollapsed: boolean;
  importantNotes: NoteCard[];
  regularNotes: NoteCard[];
  archivedNotes: NoteCard[];
  setNoteSearch: (val: string) => void;
  setNoteFilterImportant: React.Dispatch<React.SetStateAction<boolean>>;
  setNoteFilterColor: React.Dispatch<React.SetStateAction<NoteCardColor | 'all'>>;
  setShowArchivedNotes: React.Dispatch<React.SetStateAction<boolean>>;
  handleSetNoteLayout: (layout: NoteViewLayout) => void;
  handleSetNoteSortMode: (mode: NoteSortMode) => void;
  handleToggleCollapseAllNotes: () => void;
  handleCreateNote: (asImportant?: boolean) => void;
  renderNoteCard: (note: NoteCard, sectionList: NoteCard[]) => React.ReactNode;
}

export const BoardNotesPinwall: React.FC<BoardNotesPinwallProps> = ({
  activeCategory,
  mobileSection,
  isCompactColumn = false,
  noteSearch,
  noteFilterImportant,
  noteFilterColor,
  noteViewLayout,
  noteSortMode,
  showArchivedNotes,
  areAllNotesCollapsed,
  importantNotes,
  regularNotes,
  archivedNotes,
  setNoteSearch,
  setNoteFilterImportant,
  setNoteFilterColor,
  setShowArchivedNotes,
  handleSetNoteLayout,
  handleSetNoteSortMode,
  handleToggleCollapseAllNotes,
  handleCreateNote,
  renderNoteCard,
}) => {
  return (
            <section
              className={`flex flex-col gap-3.5 ${
                (isCompactColumn && mobileSection === 'both' ? 'todos' : mobileSection) === 'todos'
                  ? isCompactColumn
                    ? 'hidden'
                    : 'hidden lg:flex'
                  : 'flex'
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
                  <div className="mx-input-wrap relative flex-1 sm:w-44 flex items-center px-3 py-1.5">
                    <Search className="w-3.5 h-3.5 text-[var(--lumina-text-muted)] shrink-0 mr-2 pointer-events-none" />
                    <input
                      type="text"
                      data-mx-bare-input="true"
                      value={noteSearch}
                      onChange={(e) => setNoteSearch(e.target.value)}
                      placeholder="Notizen suchen…"
                      className="w-full text-xs border-0 bg-transparent shadow-none outline-none text-[var(--lumina-text)] placeholder:text-[var(--lumina-text-muted)] focus:outline-none"
                    />
                    {noteSearch && (
                      <button
                        type="button"
                        data-mx-ghost="true"
                        onClick={() => setNoteSearch('')}
                        className="mx-icon-ghost ml-1 text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)]"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    data-variant="primary"
                    onClick={() => handleCreateNote(false)}
                    className="mx-btn inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[var(--lumina-accent)] text-white shadow-sm hover:opacity-95 transition-opacity shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Neues Kärtchen</span>
                  </button>
                </div>
              </div>

              {/* Ordnungs- & Übersichts-Leiste (Wichtig-Filter, Farben, Ansicht & Sortierung) */}
              {activeCategory.notes.length > 0 && (
                <div className="mx-card px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      data-active={noteFilterImportant ? 'true' : undefined}
                      onClick={() => setNoteFilterImportant((v) => !v)}
                      className="mx-btn inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium transition-colors"
                      title="Nur wichtige Notizen anzeigen"
                    >
                      <Star className="w-3 h-3" fill={noteFilterImportant ? 'currentColor' : 'none'} />
                      <span>Wichtig</span>
                    </button>

                    <div className="mx-segment inline-flex items-center gap-1.5 px-2.5 py-1">
                      <button
                        type="button"
                        data-mx-ghost="true"
                        onClick={() => setNoteFilterColor('all')}
                        className={`mx-icon-ghost text-[11px] px-1 font-medium ${
                          noteFilterColor === 'all'
                            ? 'text-[var(--lumina-text)] font-bold underline'
                            : 'text-[var(--lumina-text-muted)]'
                        }`}
                        title="Alle Farben zeigen"
                      >
                        Alle
                      </button>
                      <NoteColorSwatchPicker
                        value={noteFilterColor}
                        onSelect={(c) => setNoteFilterColor((prev) => (prev === c ? 'all' : c))}
                        size="sm"
                        includeDefault={false}
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 ml-auto">
                    <MxSelect
                      value={noteSortMode}
                      onChange={(next) => handleSetNoteSortMode(next as NoteSortMode)}
                      options={[
                        { value: 'manual', label: '✋ Eigene Ordnung' },
                        { value: 'recent', label: '🕒 Zuletzt geändert' },
                        { value: 'color', label: '🎨 Nach Farbe' },
                        { value: 'alpha', label: '🔤 A–Z' },
                      ]}
                      compact
                      width={200}
                      align="right"
                    />

                    <div className="mx-segment p-0.5 inline-flex items-center gap-0.5">
                      <button
                        type="button"
                        data-active={noteViewLayout === 'cards' ? 'true' : undefined}
                        onClick={() => handleSetNoteLayout('cards')}
                        className="mx-btn p-1 transition-colors"
                        title="Große Karten-Ansicht"
                      >
                        <Rows3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        data-active={noteViewLayout === 'grid' ? 'true' : undefined}
                        onClick={() => handleSetNoteLayout('grid')}
                        className="mx-btn p-1 transition-colors"
                        title="2-Spalten-Pinwand (nebeneinander)"
                      >
                        <LayoutGrid className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        data-active={noteViewLayout === 'compact' ? 'true' : undefined}
                        onClick={() => handleSetNoteLayout('compact')}
                        className="mx-btn p-1 transition-colors"
                        title="Kompakte 1-Zeilen-Übersicht"
                      >
                        <List className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {noteViewLayout !== 'compact' && activeCategory.notes.filter((n) => !n.archived).length >= 2 && (
                      <button
                        type="button"
                        data-active={areAllNotesCollapsed ? 'true' : undefined}
                        onClick={handleToggleCollapseAllNotes}
                        className="mx-btn p-1.5 transition-colors"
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
  );
};
