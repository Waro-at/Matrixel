import React, { useState } from 'react';
import { Check, CheckSquare, Copy, Download, FileText, Sparkles, Square, Trash2, X } from 'lucide-react';
import type { EaselArtworkThread, EaselVersionEntry } from './easelTypes';
import { copyTextReliable } from '../../utils/clipboardBridge';
import { exportFileCrossPlatform } from '../../utils/exportFile';

interface Props {
  thread: EaselArtworkThread;
  currentVersionNumber: number;
  onSelectVersion: (v: number) => void;
  onDownloadVersion: (targetVer: EaselVersionEntry) => Promise<void>;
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
}: Props) {
  const [selectedNums, setSelectedNums] = useState<Set<number>>(() => new Set([currentVersionNumber]));
  const [isDownloading, setIsDownloading] = useState(false);
  const [includePromptsOnDownload, setIncludePromptsOnDownload] = useState(true);
  const [copiedVersionNum, setCopiedVersionNum] = useState<number | null>(null);
  const [expandedPromptNum, setExpandedPromptNum] = useState<number | null>(null);

  const versions = thread.versions;
  const allSelected = versions.length > 0 && selectedNums.size === versions.length;

  const toggleOne = (vNum: number, ev: React.MouseEvent) => {
    ev.stopPropagation();
    setSelectedNums((prev) => {
      const next = new Set(prev);
      if (next.has(vNum)) next.delete(vNum);
      else next.add(vNum);
      return next;
    });
  };

  const toggleAll = () => {
    if (allSelected) {
      setSelectedNums(new Set());
    } else {
      setSelectedNums(new Set(versions.map((v) => v.version)));
    }
  };

  const selectedEntries = versions.filter((v) => selectedNums.has(v.version));

  const buildPromptsMarkdown = (entries: EaselVersionEntry[]): string => {
    const lines: string[] = [
      `# 🎨 Atelier-Rezeptbuch: ${thread.title || 'Staffelei-Serie'}`,
      `Exportiert am ${new Date().toLocaleString('de-DE')} · ${entries.length} Werk(e)`,
      '',
    ];
    for (const v of entries) {
      const dateStr = new Date(v.createdAt || Date.now()).toLocaleString('de-DE');
      lines.push(`## 🖼️ Version v${v.version} (${v.aspectRatio || '1:1'} · ${v.engineLabel || 'KI'})`);
      lines.push(`- **Erstellt am:** ${dateStr}`);
      if (v.styleId && v.styleId !== 'none') lines.push(`- **Stil-Rezept:** \`${v.styleId}\``);
      if (v.seed !== undefined && v.seed !== null) lines.push(`- **Seed:** \`${v.seed}\``);
      lines.push(`- **Prompt:**`);
      lines.push('```text');
      lines.push((v.userWish || v.compiledPrompt || '(Kein Prompt hinterlegt)').trim());
      lines.push('```');
      if (v.compiledPrompt && v.compiledPrompt !== v.userWish) {
        lines.push(`- **Erweiterter Studio-Prompt:** \`${v.compiledPrompt.trim()}\``);
      }
      lines.push('');
    }
    return lines.join('\n');
  };

  const handleSavePromptsFile = async (entries: EaselVersionEntry[]) => {
    if (entries.length === 0) return;
    const md = buildPromptsMarkdown(entries);
    const safeTitle = (thread.title || 'atelier-prompts').toLowerCase().replace(/[^a-z0-9äöüß_-]+/gi, '-').slice(0, 32);
    const fname = `${safeTitle}-v${entries[0].version}-v${entries[entries.length - 1].version}-prompts.md`;
    await exportFileCrossPlatform(fname, md, 'text/markdown;charset=utf-8', 'Atelier');
  };

  const handleDownloadClick = async () => {
    if (selectedEntries.length === 0 || isDownloading) return;
    setIsDownloading(true);
    try {
      for (const entry of selectedEntries) {
        await onDownloadVersion(entry);
      }
      if (includePromptsOnDownload) {
        await handleSavePromptsFile(selectedEntries);
      }
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div className="rounded-2xl border border-[var(--lumina-accent)]/40 bg-white/95 dark:bg-[#16171A]/95 shadow-xl p-3 space-y-3">
      {/* Kopfzeile des Leuchttischs */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-black/10 dark:border-white/10">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-[#1F1F1F] dark:text-[#E3E3E3] flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-[var(--lumina-accent)]" />
            <span>Leuchttisch ({versions.length} Bilder)</span>
          </span>
          <button
            type="button"
            onClick={toggleAll}
            className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-black/5 dark:bg-white/10 text-[#1F1F1F] dark:text-[#E3E3E3] hover:bg-black/10 dark:hover:bg-white/15 inline-flex items-center gap-1 transition-colors"
          >
            {allSelected ? <CheckSquare className="w-3.5 h-3.5 text-[var(--lumina-accent)]" /> : <Square className="w-3.5 h-3.5" />}
            <span>{allSelected ? 'Auswahl aufheben' : `Alle ${versions.length} auswählen`}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <label
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium bg-black/5 dark:bg-white/8 text-[#1F1F1F] dark:text-[#E3E3E3] cursor-pointer select-none"
            title="Speichert beim Bild-Download automatisch ein Rezeptbuch (.md) mit allen Prompts & Einstellungen mit!"
          >
            <input
              type="checkbox"
              checked={includePromptsOnDownload}
              onChange={(e) => setIncludePromptsOnDownload(e.target.checked)}
              className="rounded accent-[var(--lumina-accent)]"
            />
            <span>📄 Prompts mit-speichern</span>
          </label>
          <button
            type="button"
            disabled={selectedEntries.length === 0}
            onClick={() => void handleSavePromptsFile(selectedEntries)}
            className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-black/5 dark:bg-white/10 text-[#1F1F1F] dark:text-[#E3E3E3] hover:bg-black/10 dark:hover:bg-white/15 disabled:opacity-40 inline-flex items-center gap-1 transition-colors"
            title="Nur die Prompts der markierten Bilder als Markdown-Rezeptbuch speichern"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Nur Prompts ({selectedEntries.length})</span>
          </button>
          <button
            type="button"
            disabled={selectedEntries.length === 0 || isDownloading}
            onClick={() => void handleDownloadClick()}
            className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-600 text-white hover:bg-emerald-500 disabled:opacity-40 inline-flex items-center gap-1 transition-colors shadow-xs"
            title="Alle markierten Bilder (und optional Prompts) herunterladen / in Galerie speichern"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isDownloading ? 'Speichere…' : `Speichern (${selectedEntries.length})`}</span>
          </button>
          <button
            type="button"
            disabled={selectedEntries.length === 0}
            onClick={() => {
              if (window.confirm(`Möchtest du wirklich ${selectedEntries.length} markierte Version(en) löschen?`)) {
                onDeleteVersions(selectedEntries.map((v) => v.version));
              }
            }}
            className="p-1.5 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 disabled:opacity-40 transition-colors"
            title="Markierte Versionen löschen"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
            title="Leuchttisch schließen"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Kontaktabzug-Raster mit Prompt-Rezept unter jedem Bild */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5 max-h-[62vh] overflow-y-auto pr-1">
        {versions.map((v) => {
          const isSelected = selectedNums.has(v.version);
          const isCurrent = v.version === currentVersionNumber;
          const promptText = (v.userWish || v.compiledPrompt || '').trim();
          const isCopied = copiedVersionNum === v.version;
          const isExpanded = expandedPromptNum === v.version;

          return (
            <div
              key={v.id}
              onClick={() => {
                onSelectVersion(v.version);
              }}
              className={`group relative rounded-xl overflow-hidden border-2 flex flex-col cursor-pointer transition-all bg-black/5 dark:bg-white/5 ${
                isCurrent
                  ? 'border-[var(--lumina-accent)] ring-2 ring-[var(--lumina-accent)]/30'
                  : isSelected
                  ? 'border-emerald-500/80'
                  : 'border-black/10 dark:border-white/10 hover:border-black/25 dark:hover:border-white/25'
              }`}
            >
              <div className="relative aspect-square bg-black/10 dark:bg-black/30">
                {v.previewUrl ? (
                  <img
                    src={v.previewUrl}
                    alt={`v${v.version}`}
                    className="w-full h-full object-cover"
                    loading="lazy"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-xs text-gray-400">
                    v{v.version}
                  </div>
                )}

                {/* Versions-Badge links oben */}
                <span
                  className={`absolute top-1.5 left-1.5 px-2 py-0.5 rounded-md text-[11px] font-bold shadow-sm ${
                    isCurrent
                      ? 'bg-[var(--lumina-accent)] text-white'
                      : 'bg-black/70 text-white backdrop-blur-xs'
                  }`}
                >
                  v{v.version}
                </span>

                {/* Auswahl-Checkbox rechts oben */}
                <button
                  type="button"
                  onClick={(ev) => toggleOne(v.version, ev)}
                  className={`absolute top-1.5 right-1.5 w-7 h-7 rounded-lg flex items-center justify-center shadow-sm transition-colors ${
                    isSelected
                      ? 'bg-emerald-500 text-white'
                      : 'bg-black/60 text-white/90 hover:bg-black/80'
                  }`}
                  title={isSelected ? 'Auswahl aufheben' : 'Für Sammel-Aktion auswählen'}
                >
                  {isSelected ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4" />}
                </button>
              </div>

              {/* Prompt-Fußzeile + 1-Klick Prompt kopieren */}
              <div
                onClick={(ev) => {
                  ev.stopPropagation();
                  setExpandedPromptNum(isExpanded ? null : v.version);
                }}
                className="p-2 bg-white/95 dark:bg-[#1E1F22]/95 border-t border-black/8 dark:border-white/8 flex flex-col gap-1"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-semibold text-[#5F6368] dark:text-[#9AA0A6] truncate">
                    {v.aspectRatio || '1:1'} · {v.engineLabel || 'Studio'}
                  </span>
                  {promptText && (
                    <button
                      type="button"
                      onClick={(ev) => {
                        ev.stopPropagation();
                        void copyTextReliable(promptText);
                        setCopiedVersionNum(v.version);
                        setTimeout(() => setCopiedVersionNum((curr) => (curr === v.version ? null : curr)), 1800);
                      }}
                      className="px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10 hover:bg-black/10 dark:hover:bg-white/20 text-[10px] font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] inline-flex items-center gap-1 shrink-0"
                      title="Diesen Prompt in die Zwischenablage kopieren"
                    >
                      {isCopied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                      <span>{isCopied ? 'Kopiert!' : 'Prompt'}</span>
                    </button>
                  )}
                </div>
                {promptText && (
                  <p
                    className={`text-[10.5px] text-[#1F1F1F] dark:text-[#E3E3E3] leading-snug ${
                      isExpanded ? 'whitespace-pre-wrap' : 'line-clamp-2'
                    }`}
                    title="Antippen zum Auf-/Zuklappen des gesamten Prompts"
                  >
                    {promptText}
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
