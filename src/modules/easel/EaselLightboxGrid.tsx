import React, { useMemo, useState } from 'react';
import { CheckSquare, Download, Eye, Grid, Search, Square, Trash2, X, ArrowUpDown, Sparkles } from 'lucide-react';
import type { EaselArtworkThread, EaselVersionEntry } from './easelTypes';

interface EaselLightboxGridProps {
  thread: EaselArtworkThread;
  currentVersionNumber: number;
  onSelectVersion: (versionNumber: number) => void;
  onDownloadVersion: (entry: EaselVersionEntry) => Promise<void>;
  onDeleteVersions: (versionNumbers: number[]) => void;
  onClose: () => void;
}

export function EaselLightboxGrid({
  thread,
  currentVersionNumber,
  onSelectVersion,
  onDownloadVersion,
  onDeleteVersions,
  onClose,
}: EaselLightboxGridProps) {
  const [selectedVers, setSelectedVers] = useState<number[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortNewestFirst, setSortNewestFirst] = useState(true);
  const [cols, setCols] = useState<2 | 3 | 4>(3);
  const [batchSaving, setBatchSaving] = useState<{ current: number; total: number } | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const filteredVersions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = thread.versions.filter((v) => {
      if (!q) return true;
      return (
        `v${v.version}`.includes(q) ||
        (v.userWish || '').toLowerCase().includes(q) ||
        (v.compiledPrompt || '').toLowerCase().includes(q) ||
        (v.engineLabel || '').toLowerCase().includes(q)
      );
    });
    return sortNewestFirst ? [...list].reverse() : list;
  }, [thread.versions, searchQuery, sortNewestFirst]);

  const toggleSelect = (ver: number) => {
    setSelectedVers((prev) =>
      prev.includes(ver) ? prev.filter((x) => x !== ver) : [...prev, ver]
    );
  };

  const selectAllFiltered = () => {
    const allIds = filteredVersions.map((v) => v.version);
    const allSelected = allIds.every((id) => selectedVers.includes(id));
    if (allSelected) {
      setSelectedVers((prev) => prev.filter((id) => !allIds.includes(id)));
    } else {
      setSelectedVers((prev) => Array.from(new Set([...prev, ...allIds])));
    }
  };

  const handleBatchSave = async () => {
    const targets = thread.versions.filter((v) => selectedVers.includes(v.version));
    if (targets.length === 0) return;
    setBatchSaving({ current: 0, total: targets.length });
    setStatusMsg(null);
    let savedCount = 0;
    for (let i = 0; i < targets.length; i++) {
      setBatchSaving({ current: i + 1, total: targets.length });
      try {
        await onDownloadVersion(targets[i]);
        savedCount++;
        await new Promise((r) => setTimeout(r, 220));
      } catch {
        // continue with next
      }
    }
    setBatchSaving(null);
    setStatusMsg(`✅ ${savedCount} ${savedCount === 1 ? 'Bild' : 'Bilder'} erfolgreich gespeichert!`);
    setTimeout(() => setStatusMsg(null), 5000);
  };

  const handleBatchDelete = () => {
    if (selectedVers.length === 0) return;
    if (selectedVers.length >= thread.versions.length) {
      alert('Mindestens eine Version muss auf dem Blatt erhalten bleiben.');
      return;
    }
    if (!window.confirm(`Möchtest du die ${selectedVers.length} ausgewählten Versionen wirklich löschen?`)) {
      return;
    }
    onDeleteVersions(selectedVers);
    setSelectedVers([]);
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col rounded-2xl border border-black/12 dark:border-white/12 bg-white/95 dark:bg-[#141518]/95 shadow-2xl overflow-hidden">
      {/* Kopfzeile des Profi-Leuchttischs */}
      <div className="px-4 py-3 border-b border-black/10 dark:border-white/10 bg-[#F8F9FA] dark:bg-[#1B1C20] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-text)] flex items-center justify-center font-bold">
            <Grid className="w-4 h-4" />
          </div>
          <div>
            <div className="text-sm font-bold text-[#1F1F1F] dark:text-white flex items-center gap-2">
              <span>🖼️ Profi-Leuchttisch · {thread.title}</span>
              <span className="px-2 py-0.5 rounded-full text-[11px] bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-text)]">
                {thread.versions.length} Versionen
              </span>
            </div>
            <p className="text-[11px] text-gray-500 dark:text-gray-400">
              Alle Bilder auf einen Blick vergleichen, markieren und in einem Rutsch speichern
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {/* Raster-Spalten-Wähler */}
          <div className="inline-flex rounded-lg bg-gray-200/80 dark:bg-gray-800 p-0.5 text-[11px] font-semibold">
            {([
              [2, 'Groß (2)'],
              [3, 'Studio (3)'],
              [4, 'Übersicht (4)'],
            ] as const).map(([c, label]) => (
              <button
                key={c}
                type="button"
                onClick={() => setCols(c)}
                className={`px-2 py-1 rounded-md transition ${
                  cols === c
                    ? 'bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-2xs'
                    : 'text-gray-600 dark:text-gray-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setSortNewestFirst((p) => !p)}
            className="px-2.5 py-1.5 rounded-xl border border-black/10 dark:border-white/10 text-xs font-semibold flex items-center gap-1 text-gray-700 dark:text-gray-200 hover:bg-black/5 dark:hover:bg-white/5"
            title="Sortierreihenfolge umschalten"
          >
            <ArrowUpDown className="w-3.5 h-3.5" />
            {sortNewestFirst ? 'Neueste zuerst' : 'Älteste zuerst'}
          </button>

          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-xl bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] text-xs font-bold flex items-center gap-1 shadow-sm hover:brightness-110"
          >
            <X className="w-3.5 h-3.5" /> Zurück zur Bühne
          </button>
        </div>
      </div>

      {/* Aktions- & Filterleiste (Suche + Mehrfach-Auswahl + 1-Klick Serien-Speichern) */}
      <div className="px-4 py-2.5 border-b border-black/8 dark:border-white/8 bg-white dark:bg-[#18191C] flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="relative flex-1 min-w-[180px] max-w-xs">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Version (z.B. v42) oder Wunsch suchen…"
            className="w-full pl-8 pr-7 py-1.5 rounded-xl bg-gray-100 dark:bg-gray-800/90 border border-black/10 dark:border-white/10 text-xs text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-[var(--lumina-accent)]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={selectAllFiltered}
            className="px-2.5 py-1.5 rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 font-semibold flex items-center gap-1.5 transition"
          >
            <CheckSquare className="w-3.5 h-3.5 text-[var(--lumina-accent-text)]" />
            {filteredVersions.length > 0 && filteredVersions.every((v) => selectedVers.includes(v.version))
              ? 'Auswahl aufheben'
              : `Alle auswählen (${filteredVersions.length})`}
          </button>

          {selectedVers.length > 0 && (
            <>
              <button
                type="button"
                disabled={batchSaving !== null}
                onClick={() => void handleBatchSave()}
                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1.5 shadow-md transition disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                {batchSaving
                  ? `Speichere ${batchSaving.current} / ${batchSaving.total}…`
                  : `💾 ${selectedVers.length} Ausgewählte in 1 Rutsch speichern`}
              </button>

              {selectedVers.length < thread.versions.length && (
                <button
                  type="button"
                  onClick={handleBatchDelete}
                  className="px-2.5 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-600 dark:text-rose-300 font-semibold flex items-center gap-1 transition"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {selectedVers.length} löschen
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {statusMsg && (
        <div className="mx-4 mt-2.5 px-3 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-700 dark:text-emerald-200 text-xs font-bold flex items-center justify-between">
          <span>{statusMsg}</span>
          <button type="button" onClick={() => setStatusMsg(null)}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Galerie-Raster */}
      <div className="flex-1 min-h-0 overflow-y-auto p-4">
        <div
          className={`grid gap-3 ${
            cols === 2
              ? 'grid-cols-1 sm:grid-cols-2'
              : cols === 4
              ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4'
              : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
          }`}
        >
          {filteredVersions.map((v) => {
            const isSelected = selectedVers.includes(v.version);
            const isCurrent = v.version === currentVersionNumber;
            return (
              <div
                key={v.id}
                className={`group relative rounded-2xl border-2 overflow-hidden bg-gray-50 dark:bg-[#1E1F23] flex flex-col transition-all ${
                  isSelected
                    ? 'border-emerald-500 ring-2 ring-emerald-500/30 shadow-lg'
                    : isCurrent
                    ? 'border-[var(--lumina-accent)] ring-2 ring-[var(--lumina-accent)]/25'
                    : 'border-black/10 dark:border-white/10 hover:border-black/25 dark:hover:border-white/25'
                }`}
              >
                {/* Bildbereich */}
                <div className="relative aspect-square bg-black/90 flex items-center justify-center overflow-hidden">
                  <img
                    src={v.previewUrl}
                    alt={`v${v.version}`}
                    loading="lazy"
                    onClick={() => {
                      onSelectVersion(v.version);
                      onClose();
                    }}
                    className="w-full h-full object-contain cursor-pointer transition-transform duration-200 group-hover:scale-[1.02]"
                  />

                  {/* Links oben: Auswahl-Checkbox + Versions-Pille */}
                  <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleSelect(v.version);
                      }}
                      className={`px-2.5 py-1 rounded-xl font-mono text-xs font-extrabold flex items-center gap-1.5 shadow-md backdrop-blur-md transition ${
                        isSelected
                          ? 'bg-emerald-600 text-white'
                          : 'bg-black/70 text-white hover:bg-black/85'
                      }`}
                      title="Für Serien-Download markieren"
                    >
                      {isSelected ? (
                        <CheckSquare className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <Square className="w-3.5 h-3.5 shrink-0 opacity-80" />
                      )}
                      <span>v{v.version}</span>
                    </button>

                    {isCurrent && (
                      <span className="px-2 py-0.5 rounded-lg bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] text-[10px] font-bold shadow">
                        Aktiv
                      </span>
                    )}
                  </div>

                  {/* Rechts oben: Sofort-Speichern-Knopf auf jedem Bild */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void onDownloadVersion(v);
                    }}
                    className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-xl bg-black/70 hover:bg-emerald-600 text-white text-xs font-bold flex items-center gap-1 shadow-md backdrop-blur-md transition"
                    title={`Version v${v.version} sofort speichern`}
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Speichern</span>
                  </button>
                </div>

                {/* Fußbereich der Karte: Prompt + Auf die Bühne holen */}
                <div className="p-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-gray-800 dark:text-gray-100 truncate" title={v.userWish}>
                      {v.userWish || 'Ohne Titel'}
                    </p>
                    <p className="text-[10px] text-gray-500 dark:text-gray-400 truncate">
                      {v.aspectRatio} · {v.engineLabel || 'Studio'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectVersion(v.version);
                      onClose();
                    }}
                    className="shrink-0 px-2.5 py-1 rounded-xl bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-text)] font-bold text-[11px] flex items-center gap-1 hover:brightness-105"
                  >
                    <Sparkles className="w-3 h-3" /> Bühne
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
