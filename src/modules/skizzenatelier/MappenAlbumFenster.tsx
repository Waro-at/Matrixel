import React, { useMemo, useState } from 'react';
import { Copy, FolderPlus, MessageSquare, Plus, Search, Trash2, X } from 'lucide-react';
import {
  PAPIER_STIMMUNGEN,
  type SkizzenBlatt,
  type SkizzenMappe,
  type SkizzenMappenSpeicher,
} from './SkizzenModelle';
import { skizzenModusKatalog } from './SkizzenModusProfile';

interface MappenAlbumFensterProps {
  store: SkizzenMappenSpeicher;
  onClose: () => void;
  onSelectPage: (pageId: string) => void;
  onSelectFolder: (folderId: string) => void;
  onCreatePage: (folderId: string) => void;
  onDuplicatePage: (pageId: string) => void;
  onMovePageToFolder: (pageId: string, targetFolderId: string) => void;
  onDeletePage: (pageId: string) => void;
  onRenamePage: (pageId: string, nextTitle: string) => void;
  onCreateFolder: (name: string) => void;
  searchPages: (query: string) => SkizzenBlatt[];
}

export const MappenAlbumFenster: React.FC<MappenAlbumFensterProps> = ({
  store,
  onClose,
  onSelectPage,
  onSelectFolder,
  onCreatePage,
  onDuplicatePage,
  onMovePageToFolder,
  onDeletePage,
  onRenamePage,
  onCreateFolder,
  searchPages,
}) => {
  const [query, setQuery] = useState('');
  const [newFolder, setNewFolder] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [titleDraft, setTitleDraft] = useState('');
  const [dragPageId, setDragPageId] = useState<string | null>(null);
  const [hoverFolderId, setHoverFolderId] = useState<string | null>(null);

  const visiblePages = useMemo(() => {
    const q = query.trim();
    const base = q ? searchPages(q) : store.pages.filter((p) => p.folderId === store.activeFolderId);
    return [...base].sort((a, b) => b.updatedAt - a.updatedAt);
  }, [query, searchPages, store.pages, store.activeFolderId]);

  const folderById = useMemo(() => {
    const m = new Map<string, SkizzenMappe>();
    store.folders.forEach((f) => m.set(f.id, f));
    return m;
  }, [store.folders]);

  return (
    <div
      onClick={onClose}
      className="absolute inset-0 z-40 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
    >
      <div
        data-mx-tint="studio"
        data-insel-flaeche="album"
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-4xl max-h-[88vh] rounded-3xl border shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Schliessen-Kreuz fest rechts oben im Eck! */}
        <button
          type="button"
          data-insel-btn="werkzeug"
          onClick={onClose}
          className="absolute top-3 right-3 z-20 w-9 h-9 rounded-full flex items-center justify-center shadow-sm"
          title="Album schließen"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="pl-5 pr-14 py-3.5 border-b border-stone-200 flex flex-wrap items-center justify-between gap-3 bg-white">
          <div>
            <h3 className="text-base font-bold text-slate-900">🗂️ Mappen-Album & Skizzen-Vorschau</h3>
            <p className="text-[11px] text-slate-500">
              Blatt antippen zum Öffnen · Auf eine Mappe ziehen oder „↪ Mappe“ wählen zum Verschieben
            </p>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Alle Mappen durchsuchen…"
              style={{ backgroundColor: '#F8FAFC', color: '#0F172A' }}
              className="rounded-xl border border-slate-300 pl-8 pr-3 py-1.5 text-xs outline-none focus:border-amber-500 w-48 sm:w-60"
            />
          </div>
        </div>

        <div className="px-5 py-2.5 bg-stone-100 border-b border-stone-200 flex flex-wrap items-center gap-1.5">
          {store.folders.map((fld) => {
            const count = store.pages.filter((p) => p.folderId === fld.id).length;
            const isActive = !query.trim() && fld.id === store.activeFolderId;
            const isDropHover = hoverFolderId === fld.id;
            return (
              <button
                key={fld.id}
                type="button"
                data-insel-btn={isActive ? 'werkzeug-aktiv' : 'werkzeug'}
                onClick={() => {
                  setQuery('');
                  onSelectFolder(fld.id);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setHoverFolderId(fld.id);
                }}
                onDragLeave={() => setHoverFolderId(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  setHoverFolderId(null);
                  const pid = dragPageId || e.dataTransfer.getData('text/plain');
                  if (pid) onMovePageToFolder(pid, fld.id);
                  setDragPageId(null);
                }}
                style={
                  isDropHover
                    ? { backgroundColor: '#FDE68A', color: '#78350F' }
                    : undefined
                }
                className="rounded-xl px-3 py-1.5 text-xs font-bold transition inline-flex items-center gap-1.5"
              >
                <span>{fld.name}</span>
                <span className="text-[10px] opacity-75">({count})</span>
              </button>
            );
          })}

          <div className="ml-auto flex items-center gap-1">
            <input
              type="text"
              value={newFolder}
              onChange={(e) => setNewFolder(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && newFolder.trim()) {
                  onCreateFolder(newFolder);
                  setNewFolder('');
                }
              }}
              placeholder="Neue Mappe…"
              style={{ backgroundColor: '#FFFFFF', color: '#0F172A' }}
              className="rounded-xl border border-stone-300 px-2.5 py-1 text-xs outline-none w-32 sm:w-40"
            />
            <button
              type="button"
              data-insel-btn="werkzeug-aktiv"
              onClick={() => {
                if (newFolder.trim()) {
                  onCreateFolder(newFolder);
                  setNewFolder('');
                }
              }}
              className="rounded-xl px-2.5 py-1 text-xs font-bold inline-flex items-center gap-1"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              <span>Anlegen</span>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
            {!query.trim() && (
              <button
                type="button"
                data-mx-tint="studio"
                data-insel-flaeche="album-karte"
                onClick={() => {
                  onCreatePage(store.activeFolderId);
                  onClose();
                }}
                className="min-h-[190px] rounded-2xl border-2 border-dashed border-stone-300 hover:border-amber-500 flex flex-col items-center justify-center gap-2 transition group"
              >
                <div className="w-11 h-11 rounded-full bg-amber-100 text-amber-800 flex items-center justify-center group-hover:scale-110 transition-transform">
                  <Plus className="w-5 h-5" />
                </div>
                <span className="text-xs font-bold text-slate-800">Neues Blatt aufschlagen</span>
              </button>
            )}

            {visiblePages.map((pg) => {
              const isCurrent = pg.id === store.activePageId;
              const moodSpec = PAPIER_STIMMUNGEN[pg.paperMood || 'ivory'] || PAPIER_STIMMUNGEN.ivory;
              const modusDef = skizzenModusKatalog.holeModus(pg.modus);
              const hasReflection = Boolean(pg.aiReflection?.trim() || pg.myThoughts?.trim());
              return (
                <div
                  key={pg.id}
                  data-mx-tint="studio"
                  data-insel-flaeche="album-karte"
                  draggable
                  onDragStart={(e) => {
                    setDragPageId(pg.id);
                    e.dataTransfer.setData('text/plain', pg.id);
                  }}
                  onDragEnd={() => {
                    setDragPageId(null);
                    setHoverFolderId(null);
                  }}
                  className={`rounded-2xl border overflow-hidden flex flex-col shadow-xs transition ${
                    isCurrent ? 'border-amber-500 ring-2 ring-amber-400/60' : 'border-stone-200 hover:border-stone-400'
                  }`}
                >
                  <div
                    onClick={() => {
                      onSelectPage(pg.id);
                      onClose();
                    }}
                    style={{ backgroundColor: moodSpec.bgHex }}
                    className="h-36 w-full cursor-pointer relative flex items-center justify-center overflow-hidden border-b border-stone-200"
                  >
                    {pg.previewDataUrl ? (
                      <img src={pg.previewDataUrl} alt={pg.title} className="w-full h-full object-contain" />
                    ) : pg.bgDataUrl ? (
                      <img src={pg.bgDataUrl} alt={pg.title} className="w-full h-full object-contain opacity-90" />
                    ) : (
                      <span className="text-xs opacity-50 font-medium" style={{ color: moodSpec.defaultInk }}>
                        {pg.elements.length > 0 ? `${pg.elements.length} Striche` : 'Leeres Blatt'}
                      </span>
                    )}

                    <span
                      style={{ backgroundColor: 'rgba(15,23,42,0.78)', color: '#FFFFFF' }}
                      className="absolute top-2 left-2 rounded-full px-2 py-0.5 text-[10px] font-bold"
                    >
                      {modusDef.emoji} {modusDef.kurzName}
                    </span>

                    <div className="absolute top-2 right-2 flex items-center gap-1">
                      {pg.linkedConversationId && (
                        <span
                          style={{ backgroundColor: '#DCFCE7', color: '#166534' }}
                          className="rounded-full px-1.5 py-0.5 text-[10px] font-bold inline-flex items-center gap-0.5"
                          title="Mit Skizzen-Gespräch verknüpft"
                        >
                          <MessageSquare className="w-2.5 h-2.5" />
                        </span>
                      )}
                      {hasReflection && (
                        <span
                          style={{ backgroundColor: '#FEF3C7', color: '#92400E' }}
                          className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                        >
                          📖
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="p-2.5 space-y-2 bg-white text-slate-900">
                    {editingId === pg.id ? (
                      <div className="flex items-center gap-1">
                        <input
                          autoFocus
                          type="text"
                          value={titleDraft}
                          onChange={(e) => setTitleDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && titleDraft.trim()) {
                              onRenamePage(pg.id, titleDraft.trim());
                              setEditingId(null);
                            }
                            if (e.key === 'Escape') setEditingId(null);
                          }}
                          style={{ backgroundColor: '#F8FAFC', color: '#0F172A' }}
                          className="flex-1 rounded-lg border border-amber-400 px-2 py-0.5 text-xs outline-none"
                        />
                        <button
                          type="button"
                          data-insel-btn="werkzeug-aktiv"
                          onClick={() => {
                            if (titleDraft.trim()) onRenamePage(pg.id, titleDraft.trim());
                            setEditingId(null);
                          }}
                          className="rounded-lg px-2 py-0.5 text-[11px] font-bold"
                        >
                          OK
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            onSelectPage(pg.id);
                            onClose();
                          }}
                          className="text-xs font-bold text-slate-900 truncate text-left flex-1 hover:underline"
                        >
                          {pg.title}
                        </button>
                        <button
                          type="button"
                          data-insel-btn="werkzeug"
                          onClick={() => {
                            setTitleDraft(pg.title);
                            setEditingId(pg.id);
                          }}
                          className="rounded-md px-1.5 py-0.5 text-[10px] font-bold"
                        >
                          Name
                        </button>
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-1.5 pt-0.5">
                      <select
                        value={pg.folderId}
                        onChange={(e) => onMovePageToFolder(pg.id, e.target.value)}
                        title="Skizze in andere Mappe verschieben"
                        style={{ backgroundColor: '#F8FAFC', color: '#0F172A' }}
                        className="rounded-lg border border-stone-300 px-1.5 py-1 text-[10px] font-bold max-w-[150px] truncate outline-none"
                      >
                        {store.folders.map((f) => (
                          <option key={f.id} value={f.id}>
                            ↪ {f.name}
                          </option>
                        ))}
                      </select>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          data-insel-btn="werkzeug"
                          onClick={() => onDuplicatePage(pg.id)}
                          title="Blatt duplizieren (Gedanken-Abzweigung)"
                          className="p-1.5 rounded-lg"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeletePage(pg.id)}
                          title="Blatt löschen"
                          style={{ backgroundColor: '#FEF2F2', color: '#DC2626' }}
                          className="p-1.5 rounded-lg hover:opacity-80"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {query.trim() && (
                      <div className="text-[10px] text-slate-500 truncate">
                        in {folderById.get(pg.folderId)?.name || 'Mappe'}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
