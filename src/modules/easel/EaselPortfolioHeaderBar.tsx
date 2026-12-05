import React, { useState } from 'react';
import { Download, Eye, Film, FolderPlus, Lock, MessageSquarePlus, Pencil, Plus, Redo2, Trash2, Undo2, Unlock, Upload, X } from 'lucide-react';
import { EaselIcon } from '../../components/EaselIcon';
import type {
  EaselArtworkThread,
  EaselPortfolio,
  EaselUiExperienceMode,
  EaselVersionEntry,
  EaselWorkspaceLayout,
} from './easelTypes';

interface Props {
  uiMode: EaselUiExperienceMode;
  onChangeUiMode: (m: EaselUiExperienceMode) => void;
  layout: EaselWorkspaceLayout;
  onChangeLayout: (l: EaselWorkspaceLayout) => void;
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
}

export function EaselPortfolioHeaderBar(p: Props) {
  const [confirmTrashOpen, setConfirmTrashOpen] = useState(false);

  return (
    <div className="space-y-2">
      {/* Oberste Studio-Leiste */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-gray-200 dark:border-gray-800 pb-2">
        <div className="flex items-center gap-2">
          <EaselIcon className="w-5 h-5 text-amber-500 shrink-0" />
          <span className="font-bold text-sm text-gray-900 dark:text-gray-100">Atelier</span>

          {/* Zwei-Gesichter-Schalter: Einfach vs. Profi */}
          <div className="inline-flex rounded-xl bg-gray-100 dark:bg-gray-800 p-0.5 text-[11px] font-semibold">
            <button type="button" onClick={() => p.onChangeUiMode('simple')}
              className={`px-2 py-0.5 rounded-lg transition ${p.uiMode === 'simple' ? 'bg-emerald-600 text-white shadow' : 'text-gray-600 dark:text-gray-300'}`}>
              🌿 Einfach
            </button>
            <button type="button" onClick={() => p.onChangeUiMode('pro')}
              className={`px-2 py-0.5 rounded-lg transition ${p.uiMode === 'pro' ? 'bg-indigo-600 text-white shadow' : 'text-gray-600 dark:text-gray-300'}`}>
              🎛️ Profi
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1">
          {/* Bühnen-Modus: Bild groß im Hintergrund + versenkbarer Chat vs. Nebeneinander */}
          <button
            type="button"
            onClick={() => p.onChangeLayout(p.layout === 'backdrop' ? 'split' : 'backdrop')}
            title="Zwischen großem Hintergrund-Atelier (mit versenkbarem Chat) und Seiten-Spalte wechseln"
            className={`px-2.5 py-1 rounded-xl text-[11px] font-semibold border transition ${
              p.layout === 'backdrop'
                ? 'border-blue-500/50 bg-blue-600 text-white shadow'
                : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200'
            }`}
          >
            {p.layout === 'backdrop' ? '🖥️ Großbühne aktiv' : '🖥️ Großbühne'}
          </button>

          <button type="button" onClick={p.onClose} title="Staffelei schließen"
            className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-gray-200">
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Mappen-Zeile + Foto laden + Skizzen-Block + Film */}
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <select value={p.activePortfolioId} onChange={(e) => p.onSelectPortfolio(e.target.value)}
          className="rounded-xl bg-gray-100 dark:bg-gray-800/90 border border-gray-200 dark:border-gray-700 px-2.5 py-1 text-xs font-medium max-w-[165px] truncate">
          {p.portfolios.map((pf) => <option key={pf.id} value={pf.id}>{pf.icon} {pf.name}</option>)}
        </select>
        <button type="button" onClick={p.onCreatePortfolio} title="Neue Mappe anlegen"
          className="p-1.5 rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700"><FolderPlus className="w-3.5 h-3.5" /></button>

        <button type="button" onClick={p.onNewThread}
          className="px-2.5 py-1 rounded-xl bg-blue-600/15 text-blue-600 dark:text-blue-300 font-semibold flex items-center gap-1 text-[11px]">
          <Plus className="w-3.5 h-3.5" /> Neues Blatt
        </button>

        <button type="button" onClick={p.onOpenSketchPad}
          className="px-2.5 py-1 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300 font-semibold flex items-center gap-1 text-[11px]">
          <Pencil className="w-3 h-3" /> Skizze
        </button>

        <label className="px-2.5 py-1 rounded-xl bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-200 font-medium flex items-center gap-1 text-[11px] cursor-pointer">
          <Upload className="w-3 h-3" /> Foto
          <input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) p.onUploadPhoto(f); e.target.value = ''; }} />
        </label>

        {p.threads.some((t) => t.versions.length > 0) && (
          <button type="button" disabled={p.storyboardProgress !== null} onClick={p.onExportStoryboard}
            className="px-2.5 py-1 rounded-xl bg-purple-600/15 text-purple-700 dark:text-purple-300 font-semibold flex items-center gap-1 text-[11px] ml-auto disabled:opacity-50">
            <Film className="w-3.5 h-3.5" /> {p.storyboardProgress !== null ? `${p.storyboardProgress}%` : 'Film'}
          </button>
        )}
      </div>

      {/* Sichtbarer Film-Fortschrittsbalken & Download-Erfolgsmeldung */}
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

      {/* KLEINE VORSCHAUBILDER-LEISTE (bleibt immer sichtbar + schnelles × zum Löschen!) */}
      {p.threads.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 pt-0.5">
          {p.threads.map((th) => {
            const thumb = th.versions.find((v) => v.version === th.activeVersion) || th.versions[th.versions.length - 1];
            const isSel = p.activeThread?.id === th.id;
            return (
              <div key={th.id} className="relative group shrink-0">
                <button type="button" onClick={() => p.onSelectThread(th.id)} title={`${th.code} · ${th.title}`}
                  className={`w-12 h-12 rounded-xl overflow-hidden border-2 transition flex items-center justify-center bg-gray-900 ${
                    isSel ? 'border-blue-500 ring-2 ring-blue-500/30 scale-105' : 'border-gray-300 dark:border-gray-700 opacity-75 hover:opacity-100'
                  }`}>
                  {thumb ? <img src={thumb.previewUrl} alt={th.title} className="w-full h-full object-cover" /> : <span className="text-[10px] text-gray-400">Leer</span>}
                </button>
                <button type="button" onClick={(e) => { e.stopPropagation(); p.onDeleteWholeThread(th.id); }}
                  title="Dieses Blatt löschen"
                  className="hidden group-hover:flex absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-600 text-white items-center justify-center text-[10px] shadow">
                  ×
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Versions-Zeitmaschine + Motiv-Schloss + Smarter Papierkorb + Aktionen */}
      {p.activeThread && p.currentVersion && (
        <div className="relative flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
          <div className="flex items-center gap-1 flex-wrap">
            {p.activeThread.versions.length > 1 && (() => {
              const idx = p.activeThread.versions.findIndex((x) => x.version === p.currentVersion?.version);
              const prevV = idx > 0 ? p.activeThread.versions[idx - 1] : null;
              const nextV = idx >= 0 && idx < p.activeThread.versions.length - 1 ? p.activeThread.versions[idx + 1] : null;
              return (
                <>
                  <button type="button" disabled={!prevV} onClick={() => prevV && p.onSelectVersion(prevV.version)}
                    title="Einen Bildschritt rückgängig (Strg+Z)"
                    className="px-2 py-0.5 rounded-lg bg-gray-200 dark:bg-gray-800 text-gray-700 dark:text-gray-200 font-semibold flex items-center gap-1 disabled:opacity-35">
                    <Undo2 className="w-3 h-3" /> Zurück
                  </button>
                  <button type="button" disabled={!nextV} onClick={() => nextV && p.onSelectVersion(nextV.version)}
                    title="Wiederherstellen (Strg+Y)"
                    className="px-1.5 py-0.5 rounded-lg bg-gray-200 dark:bg-gray-800 text-gray-700 dark:text-gray-200 font-semibold flex items-center disabled:opacity-35">
                    <Redo2 className="w-3 h-3" />
                  </button>
                </>
              );
            })()}
            {p.activeThread.versions.map((v) => (
              <button key={v.id} type="button" onClick={() => p.onSelectVersion(v.version)}
                className={`px-2 py-0.5 rounded-lg font-mono font-bold ${
                  v.version === p.currentVersion?.version ? 'bg-blue-600 text-white' : 'bg-gray-200 dark:bg-gray-800 text-gray-600 dark:text-gray-300'
                }`}>
                v{v.version}
              </button>
            ))}
            <button type="button" onClick={p.onToggleLockSeed}
              className={`px-2 py-0.5 rounded-lg font-semibold flex items-center gap-1 ${
                p.activeThread.lockedSeed !== null ? 'bg-amber-500/20 text-amber-600 dark:text-amber-300 border border-amber-500/40' : 'bg-gray-100 dark:bg-gray-800 text-gray-500'
              }`}>
              {p.activeThread.lockedSeed !== null ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
              Motiv {p.activeThread.lockedSeed !== null ? 'fest' : 'frei'}
            </button>
          </div>

          <div className="flex items-center gap-1">
            <button type="button" onClick={p.onSendToChat} title="In den Chat legen"
              className="px-2 py-1 rounded-lg bg-blue-600/15 text-blue-600 dark:text-blue-300 font-semibold flex items-center gap-1">
              <MessageSquarePlus className="w-3.5 h-3.5" /> In Chat
            </button>
            <button type="button" onClick={p.onAnalyzeImage} title="Foto-Röntgenblick (Bild analysieren)"
              className="p-1 rounded-lg bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300"><Eye className="w-3.5 h-3.5" /></button>
            <button type="button" onClick={p.onDownloadCurrent} title="Speichern (inkl. PNG-Rezept)"
              className="p-1 rounded-lg bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300"><Download className="w-3.5 h-3.5" /></button>
            <button type="button" onClick={() => setConfirmTrashOpen((v) => !v)} title="Version oder Blatt löschen"
              className="p-1 rounded-lg bg-rose-500/15 text-rose-500 hover:bg-rose-500/25"><Trash2 className="w-3.5 h-3.5" /></button>
          </div>

          {/* Smarter Papierkorb: Einzelne Version vs. Ganzes Blatt! */}
          {confirmTrashOpen && (
            <div className="w-full mt-1 rounded-xl border border-rose-500/40 bg-rose-950/90 text-rose-100 p-2 flex flex-wrap items-center justify-between gap-2 z-20">
              <span>Was soll gelöscht werden?</span>
              <div className="flex items-center gap-1.5">
                {p.activeThread.versions.length > 1 && (
                  <button type="button" onClick={() => { p.onDeleteSingleVersion(); setConfirmTrashOpen(false); }}
                    className="px-2.5 py-1 rounded-lg bg-amber-500 text-slate-950 font-bold">
                    Nur v{p.currentVersion.version} löschen
                  </button>
                )}
                <button type="button" onClick={() => { p.onDeleteWholeThread(); setConfirmTrashOpen(false); }}
                  className="px-2.5 py-1 rounded-lg bg-rose-600 text-white font-bold">
                  Ganzes Blatt löschen
                </button>
                <button type="button" onClick={() => setConfirmTrashOpen(false)} className="px-2 py-1 rounded-lg bg-gray-800 text-gray-300">Abbrechen</button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
