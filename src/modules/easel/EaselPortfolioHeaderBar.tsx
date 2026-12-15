import React, { useState } from 'react';
import { ChevronDown, Cpu, Download, Eye, Film, FolderPlus, LayoutPanelLeft, Lock, MessageSquarePlus, Pencil, Plus, Redo2, Settings2, Trash2, Undo2, Unlock, Upload, X } from 'lucide-react';
import { EaselIcon } from '../../components/EaselIcon';
import { HebammeWindowHelpButton } from '../hebamme/HebammeWindowHelpButton';
import type {
  EaselArtworkThread,
  EaselPortfolio,
  EaselVersionEntry,
  EaselWorkspaceLayout,
} from './easelTypes';

interface Props {
  layout: EaselWorkspaceLayout;
  isCompactViewport: boolean;
  onChangeLayout: (l: EaselWorkspaceLayout) => void;
  settingsOpen: boolean;
  onToggleSettings: () => void;
  activeEngineSummary: string;
  portfolios: EaselPortfolio[];
  activePortfolioId: string;
  onSelectPortfolio: (id: string) => void;
  onCreatePortfolio: () => void;
  threads: EaselArtworkThread[];
  activeThread: EaselArtworkThread | null;
  currentVersion: EaselVersionEntry | null;
  onSelectThread: (id: string) => void;
  onNewThread: () => void;
  onSelectVersion: (v: number) => void;
  onToggleLockSeed: () => void;
  onDeleteSingleVersion: () => void;
  onDeleteWholeThread: (threadId?: string) => void;
  onUploadPhoto: (file: File) => void;
  onOpenSketchPad: () => void;
  onExportStoryboard: () => void;
  storyboardProgress: number | null;
  storyboardDoneBanner: string | null;
  onAnalyzeImage: () => void;
  onDownloadCurrent: () => void;
  onSendToChat: () => void;
  onClose: () => void;
  lightboxOpen?: boolean;
  onToggleLightbox?: () => void;
  studioSettingsDrawer?: React.ReactNode;
}

export function EaselPortfolioHeaderBar(p: Props) {
  const [confirmTrashOpen, setConfirmTrashOpen] = useState(false);

  return (
    <div className="space-y-2">
      {/* Einheitlicher Matrixel-Studio-Container-Kopf (Geschwister-Look zur Werkbank) */}
      <div className="-mx-3 -mt-3 px-3.5 py-2 border-b border-black/8 dark:border-white/8 bg-white/90 dark:bg-[#18191B]/95 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-hidden">
            <div className="w-7 h-7 rounded-lg bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-text)] flex items-center justify-center shrink-0">
              <EaselIcon className="w-4 h-4" />
            </div>
            <select
              value={p.activePortfolioId}
              onChange={(e) => p.onSelectPortfolio(e.target.value)}
              title="Aktive Mappe im Atelier wechseln"
              className="min-w-0 flex-1 max-w-[135px] sm:max-w-[175px] rounded-lg bg-transparent hover:bg-black/5 dark:hover:bg-white/5 px-1.5 py-1 text-[13px] font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] truncate focus:outline-none cursor-pointer"
            >
              {p.portfolios.map((pf) => (
                <option key={pf.id} value={pf.id} className="bg-white dark:bg-[#1E1F22] text-[#1F1F1F] dark:text-[#E3E3E3]">
                  {pf.icon} {pf.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={p.onCreatePortfolio}
              title="Neue Mappe anlegen"
              className="p-1.5 rounded-lg text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/5 transition-colors shrink-0"
            >
              <FolderPlus className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            {!p.isCompactViewport && (
              <button
                type="button"
                onClick={() => p.onChangeLayout(p.layout === 'backdrop' ? 'split' : 'backdrop')}
                title={p.layout === 'backdrop' ? 'Auf kompakte Seiten-Spalte neben dem Chat umschalten' : 'Auf große Atelier-Bühne umschalten'}
                className={`px-2 py-1 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 transition-colors ${
                  p.layout === 'backdrop'
                    ? 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-text)]'
                    : 'text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/5'
                }`}
              >
                <LayoutPanelLeft className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{p.layout === 'backdrop' ? 'Bühne' : 'Spalte'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={p.onToggleSettings}
              title="Atelier-Einstellungen & Maler-KI wählen"
              className={`p-1.5 rounded-lg transition-colors ${
                p.settingsOpen
                  ? 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-text)]'
                  : 'text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/5'
              }`}
            >
              <Settings2 className="w-4 h-4" />
            </button>
            <HebammeWindowHelpButton windowId="main" />
            <button
              type="button"
              onClick={p.onClose}
              title="Atelier schließen"
              className="p-1.5 rounded-lg text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Zeile 2 im Studio-Container: Links Blatt-Aktionen, rechts kompakter KI-Wähler (wie in der Werkbank!) */}
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1 flex-wrap">
            <button
              type="button"
              onClick={p.onNewThread}
              className="px-2 py-0.5 rounded-md bg-[var(--lumina-accent-soft)]/70 text-[var(--lumina-accent-text)] font-semibold inline-flex items-center gap-1 text-[11px]"
            >
              <Plus className="w-3 h-3" /> Blatt
            </button>
            <button
              type="button"
              onClick={p.onOpenSketchPad}
              className="px-2 py-0.5 rounded-md border border-black/10 dark:border-white/10 text-[#444746] dark:text-[#C4C7C5] hover:bg-black/5 dark:hover:bg-white/5 font-medium inline-flex items-center gap-1 text-[11px]"
            >
              <Pencil className="w-3 h-3" /> Skizze
            </button>
            <label className="px-2 py-0.5 rounded-md border border-black/10 dark:border-white/10 text-[#444746] dark:text-[#C4C7C5] hover:bg-black/5 dark:hover:bg-white/5 font-medium inline-flex items-center gap-1 text-[11px] cursor-pointer">
              <Upload className="w-3 h-3" /> Foto
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) p.onUploadPhoto(f);
                  e.target.value = '';
                }}
              />
            </label>
            {p.threads.some((t) => t.versions.length > 0) && (
              <button
                type="button"
                disabled={p.storyboardProgress !== null}
                onClick={p.onExportStoryboard}
                title="Alle Blätter dieser Mappe als kurzes Video speichern"
                className="px-2 py-0.5 rounded-md border border-black/10 dark:border-white/10 text-[#444746] dark:text-[#C4C7C5] hover:bg-black/5 dark:hover:bg-white/5 font-medium inline-flex items-center gap-1 text-[11px] disabled:opacity-50"
              >
                <Film className="w-3 h-3" /> {p.storyboardProgress !== null ? `${p.storyboardProgress}%` : 'Film'}
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={p.onToggleSettings}
            title="Aktive Maler-KI wechseln"
            className={`px-2 py-0.5 rounded-md text-[10px] font-medium border border-black/10 dark:border-white/10 flex items-center gap-1 max-w-[165px] shrink-0 transition-colors ${
              p.settingsOpen
                ? 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-text)] border-transparent'
                : 'text-[#1F1F1F] dark:text-[#E3E3E3] hover:bg-black/5 dark:hover:bg-white/5'
            }`}
          >
            <Cpu className="w-3 h-3 shrink-0 text-[var(--lumina-accent-text)]" />
            <span className="truncate">{p.activeEngineSummary}</span>
            <ChevronDown className="w-3 h-3 shrink-0 opacity-70" />
          </button>
        </div>
      </div>

      {p.studioSettingsDrawer}

      {/* Film-Fortschrittsbalken (erscheint nur während des Exports) */}
      {p.storyboardProgress !== null && (
        <div className="rounded-xl border border-purple-500/40 bg-purple-950/30 px-3 py-2 text-xs text-purple-200 space-y-1">
          <div className="flex justify-between font-semibold">
            <span>🎬 Storyboard-Film wird erstellt…</span>
            <span>{p.storyboardProgress}%</span>
          </div>
          <div className="h-2 rounded-full bg-purple-950 overflow-hidden">
            <div style={{ width: `${p.storyboardProgress}%` }} className="h-full bg-gradient-to-r from-purple-500 to-pink-500 transition-all" />
          </div>
        </div>
      )}
      {p.storyboardDoneBanner && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-[11px] text-emerald-700 dark:text-emerald-200 font-medium">
          ✅ Gespeichert in Downloads: <strong>{p.storyboardDoneBanner}</strong>
        </div>
      )}

      {/* Kleine Vorschaubilder-Leiste der Blätter */}
      {p.threads.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 pt-0.5">
          {p.threads.map((th) => {
            const thumb = th.versions.find((v) => v.version === th.activeVersion) || th.versions[th.versions.length - 1];
            const isSel = p.activeThread?.id === th.id;
            return (
              <div key={th.id} className="relative group shrink-0">
                <button
                  type="button"
                  onClick={() => p.onSelectThread(th.id)}
                  title={`${th.code} · ${th.title}`}
                  className={`w-12 h-12 rounded-xl overflow-hidden border-2 transition flex items-center justify-center bg-gray-900 ${
                    isSel ? 'border-[var(--lumina-accent)] ring-2 ring-[var(--lumina-accent)]/30 scale-105' : 'border-gray-300 dark:border-gray-700 opacity-75 hover:opacity-100'
                  }`}
                >
                  {thumb ? <img src={thumb.previewUrl} alt={th.title} className="w-full h-full object-cover" /> : <span className="text-[10px] text-gray-400">Leer</span>}
                </button>
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); p.onDeleteWholeThread(th.id); }}
                  title="Dieses Blatt löschen"
                  className="hidden group-hover:flex absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-600 text-white items-center justify-center text-[10px] shadow"
                >
                  ×
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Versions-Zeitmaschine + Motiv-Schloss + Aktionen */}
      {p.activeThread && p.currentVersion && (
        <div className="relative flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
          <div className="flex items-center gap-1 flex-wrap">
            {p.activeThread.versions.length > 1 && (() => {
              const idx = p.activeThread.versions.findIndex((x) => x.version === p.currentVersion?.version);
              const prevV = idx > 0 ? p.activeThread.versions[idx - 1] : null;
              const nextV = idx >= 0 && idx < p.activeThread.versions.length - 1 ? p.activeThread.versions[idx + 1] : null;
              return (
                <>
                  <button
                    type="button"
                    disabled={!prevV}
                    onClick={() => prevV && p.onSelectVersion(prevV.version)}
                    title="Einen Bildschritt rückgängig (Strg+Z)"
                    className="px-2 py-0.5 rounded-lg bg-gray-200 dark:bg-gray-800 text-gray-700 dark:text-gray-200 font-semibold flex items-center gap-1 disabled:opacity-35"
                  >
                    <Undo2 className="w-3 h-3" /> Zurück
                  </button>
                  <button
                    type="button"
                    disabled={!nextV}
                    onClick={() => nextV && p.onSelectVersion(nextV.version)}
                    title="Wiederherstellen (Strg+Y)"
                    className="px-1.5 py-0.5 rounded-lg bg-gray-200 dark:bg-gray-800 text-gray-700 dark:text-gray-200 font-semibold flex items-center disabled:opacity-35"
                  >
                    <Redo2 className="w-3 h-3" />
                  </button>
                </>
              );
            })()}
            {(() => {
              const allVers = p.activeThread.versions;
              const curVer = p.currentVersion?.version;
              const visibleVers =
                allVers.length <= 6
                  ? allVers
                  : Array.from(
                      new Map(
                        [
                          allVers[0],
                          ...(curVer ? allVers.filter((x) => x.version === curVer) : []),
                          ...allVers.slice(-4),
                        ]
                          .filter(Boolean)
                          .map((x) => [x.version, x])
                      ).values()
                    ).sort((a, b) => a.version - b.version);

              return (
                <>
                  {visibleVers.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => p.onSelectVersion(v.version)}
                      className={`px-2 py-0.5 rounded-lg font-mono font-bold ${
                        v.version === p.currentVersion?.version
                          ? 'bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)]'
                          : 'bg-gray-200 dark:bg-gray-800 text-gray-600 dark:text-gray-300'
                      }`}
                    >
                      v{v.version}
                    </button>
                  ))}
                  {p.onToggleLightbox && (
                    <button
                      type="button"
                      onClick={p.onToggleLightbox}
                      title="Profi-Leuchttisch öffnen: Alle Versionen groß im Raster vergleichen & mehrfach speichern"
                      className={`px-2.5 py-0.5 rounded-lg font-bold flex items-center gap-1 transition shadow-2xs ${
                        p.lightboxOpen
                          ? 'bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)]'
                          : 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-text)] border border-[var(--lumina-accent)]/40 hover:brightness-105'
                      }`}
                    >
                      <span>⊞ Leuchttisch ({allVers.length})</span>
                    </button>
                  )}
                </>
              );
            })()}
            <button
              type="button"
              onClick={p.onToggleLockSeed}
              className={`px-2 py-0.5 rounded-lg font-semibold flex items-center gap-1 ${
                p.activeThread.lockedSeed !== null
                  ? 'bg-amber-500/20 text-amber-600 dark:text-amber-300 border border-amber-500/40'
                  : 'bg-gray-100 dark:bg-gray-800 text-gray-500'
              }`}
            >
              {p.activeThread.lockedSeed !== null ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
              Motiv {p.activeThread.lockedSeed !== null ? 'fest' : 'frei'}
            </button>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={p.onSendToChat}
              title="In den Chat legen"
              className="px-2 py-1 rounded-lg bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-text)] font-semibold flex items-center gap-1"
            >
              <MessageSquarePlus className="w-3.5 h-3.5" /> In Chat
            </button>
            <button
              type="button"
              onClick={(ev) => { ev.stopPropagation(); p.onAnalyzeImage(); }}
              title="Foto-Röntgenblick (Bild analysieren)"
              className="min-w-[30px] min-h-[30px] p-1.5 rounded-lg bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 flex items-center justify-center touch-manipulation transition"
            >
              <Eye className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={(ev) => { ev.stopPropagation(); p.onDownloadCurrent(); }}
              title="Aktuelles Bild herunterladen / in Galerie speichern"
              className="min-w-[30px] min-h-[30px] p-1.5 rounded-lg bg-[var(--lumina-accent-soft)] hover:brightness-95 text-[var(--lumina-accent-text)] flex items-center justify-center touch-manipulation transition"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={(ev) => { ev.stopPropagation(); setConfirmTrashOpen((v) => !v); }}
              title="Version oder Blatt löschen"
              className="min-w-[30px] min-h-[30px] p-1.5 rounded-lg bg-rose-500/15 text-rose-500 hover:bg-rose-500/25 flex items-center justify-center touch-manipulation transition"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {confirmTrashOpen && (
            <div className="w-full mt-1 rounded-xl border border-rose-500/40 bg-rose-950/90 text-rose-100 p-2 flex flex-wrap items-center justify-between gap-2 z-20">
              <span>Was soll gelöscht werden?</span>
              <div className="flex items-center gap-1.5">
                {p.activeThread.versions.length > 1 && (
                  <button
                    type="button"
                    onClick={() => { p.onDeleteSingleVersion(); setConfirmTrashOpen(false); }}
                    className="px-2.5 py-1 rounded-lg bg-amber-500 text-slate-950 font-bold"
                  >
                    Nur v{p.currentVersion.version} löschen
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => { p.onDeleteWholeThread(); setConfirmTrashOpen(false); }}
                  className="px-2.5 py-1 rounded-lg bg-rose-600 text-white font-bold"
                >
                  Ganzes Blatt löschen
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmTrashOpen(false)}
                  className="px-2 py-1 rounded-lg bg-gray-800 text-gray-300"
                >
                  Abbrechen
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
