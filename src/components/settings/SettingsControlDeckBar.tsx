import React, { useMemo, useState } from 'react';
import {
  ChevronUp,
  Cpu,
  History,
  Lock,
  PanelTop,
  RotateCcw,
  Search,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import {
  defaultSettingsRegistry,
  type SettingsCardDescriptor,
  type SettingsPresentationDock,
  type SettingsTrustPolicy,
} from '../../core/settings/SettingsGovernanceRegistry';
import type { SettingsChangeEntry } from '../../core/settings/SettingsChangeJournal';

export interface SettingsControlDeckBarProps {
  isLivingRoom: boolean;
  dockMode: SettingsPresentationDock;
  latestChange: SettingsChangeEntry | null;
  recentChanges: readonly SettingsChangeEntry[];
  onSwitchDepth: (toLivingRoom: boolean) => void;
  onChangeDockMode: (mode: SettingsPresentationDock) => void;
  onUndoLastChange: () => void;
  onJumpToCard: (card: SettingsCardDescriptor) => void;
  onClose: () => void;
}

function renderTrustBadge(policy: SettingsTrustPolicy) {
  if (policy === 'human-only') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300 border border-amber-500/30">
        <Lock className="w-2.5 h-2.5" />
        Nur Menschenhand
      </span>
    );
  }
  if (policy === 'ai-guided') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-800 dark:text-sky-300 border border-sky-500/30">
        <Sparkles className="w-2.5 h-2.5" />
        KI-Lotse
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:text-emerald-300 border border-emerald-500/30">
      <RotateCcw className="w-2.5 h-2.5" />
      1-Klick-Umkehrbar
    </span>
  );
}

export const SettingsControlDeckBar: React.FC<SettingsControlDeckBarProps> = ({
  isLivingRoom,
  dockMode,
  latestChange,
  recentChanges,
  onSwitchDepth,
  onChangeDockMode,
  onUndoLastChange,
  onJumpToCard,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [showHistoryList, setShowHistoryList] = useState(false);

  const searchResults = useMemo(() => defaultSettingsRegistry.search(query), [query]);

  const dockOptions: Array<{
    id: SettingsPresentationDock;
    label: string;
    icon: React.ReactNode;
  }> = [
    { id: 'panorama-rollo', label: 'Rollo', icon: <PanelTop className="w-3.5 h-3.5" /> },
    { id: 'center', label: 'Fenster', icon: <Square className="w-3 h-3" /> },
  ];

  return (
    <div
      className={`px-5 sm:px-7 py-3.5 space-y-2.5 ${
        isLivingRoom
          ? 'border-b border-black/8 dark:border-white/10 bg-white/35 dark:bg-white/[0.025]'
          : 'border-b border-[var(--lumina-accent)]/30 bg-white/45 dark:bg-black/35'
      }`}
    >
      <div className="flex flex-wrap items-center gap-3">
        {/* Gefühls-Umschalter: Organisches Milchglas vs. Platinen-Cockpit */}
        <div
          role="group"
          aria-label="Ansichts-Seele"
          className={`inline-flex rounded-full p-1 border ${
            isLivingRoom
              ? 'bg-white/70 dark:bg-black/35 border-black/8 dark:border-white/12 shadow-xs'
              : 'bg-white/75 dark:bg-black/40 border-[var(--lumina-accent)]/40 shadow-xs'
          }`}
        >
          <button
            type="button"
            onClick={() => onSwitchDepth(true)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all ${
              isLivingRoom
                ? 'bg-[var(--lumina-accent)] text-white shadow-xs'
                : 'text-[#5F6368] dark:text-[#94A3B8] hover:text-[#1F1F1F] dark:hover:text-white'
            }`}
          >
            <span>🌿 Wohnzimmer</span>
          </button>
          <button
            type="button"
            onClick={() => onSwitchDepth(false)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all ${
              !isLivingRoom
                ? 'bg-[var(--lumina-accent)] text-white shadow-[0_0_16px_rgba(56,189,248,0.35)] font-mono'
                : 'text-[#5F6368] dark:text-[#94A3B8] hover:text-[#1F1F1F] dark:hover:text-white'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            <span>⚡ Cockpit</span>
          </button>
        </div>

        {/* Weite Lotsen-Suche */}
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-[#64748B] dark:text-[#94A3B8] pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Schalter suchen (z. B. Ordner, Aqua, Ollama, PIN, Sprache)…"
            className={`w-full rounded-full pl-9 pr-8 py-1.5 text-xs outline-none transition-colors ${
              isLivingRoom
                ? 'bg-white/75 dark:bg-black/30 border border-black/10 dark:border-white/12 text-[#1F1F1F] dark:text-white focus:border-[var(--lumina-accent)]'
                : 'bg-white/80 dark:bg-black/40 border border-[var(--lumina-accent)]/35 font-mono text-[#1F1F1F] dark:text-white focus:border-[var(--lumina-accent)]'
            }`}
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Suche leeren"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Darstellungs-Wahl: Rollo vs. Mitten-Fenster */}
        <div className="hidden sm:inline-flex items-center rounded-full p-1 border border-black/10 dark:border-white/12 bg-white/55 dark:bg-black/30">
          {dockOptions.map((opt) => {
            const active = dockMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeDockMode(opt.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold transition-all ${
                  active
                    ? 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-text,var(--lumina-accent))]'
                    : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#1F1F1F] dark:hover:text-white'
                }`}
              >
                {opt.icon}
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>

        {/* Rechts außen: Im Rollo "Raufziehen", im Fenster ein klares ✕ Schließkreuz */}
        {dockMode === 'panorama-rollo' ? (
          <button
            type="button"
            onClick={onClose}
            title="Einstellungen wieder raufziehen"
            className="inline-flex items-center gap-1 rounded-full border border-black/10 dark:border-white/15 bg-white/65 dark:bg-white/[0.08] px-3 py-1.5 text-xs font-semibold text-[#1F1F1F] dark:text-[#F1F5F9] hover:bg-white dark:hover:bg-white/15 transition-colors"
          >
            <ChevronUp className="w-4 h-4" />
            <span className="hidden sm:inline">Raufziehen</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onClose}
            title="Einstellungen schließen"
            aria-label="Einstellungen schließen"
            className="w-8 h-8 rounded-full inline-flex items-center justify-center border border-black/10 dark:border-white/15 bg-white/65 dark:bg-white/[0.08] text-[#1F1F1F] dark:text-[#F1F5F9] hover:bg-rose-500/15 hover:text-rose-500 hover:border-rose-500/35 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Lotsen-Trefferliste */}
      {searchResults.length > 0 && (
        <div className="rounded-2xl border border-[var(--lumina-accent)]/35 bg-white/95 dark:bg-[var(--lumina-surface,#0b1118)]/95 backdrop-blur-xl divide-y divide-black/6 dark:divide-white/8 max-h-56 overflow-y-auto shadow-lg">
          {searchResults.map((card) => (
            <button
              key={card.id}
              type="button"
              onClick={() => {
                onJumpToCard(card);
                setQuery('');
              }}
              className="w-full px-4 py-2.5 text-left hover:bg-[var(--lumina-accent-soft)]/30 flex items-center justify-between gap-3 transition-colors"
            >
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#1F1F1F] dark:text-white truncate">
                  {card.title}
                </div>
                <div className="text-[11px] text-[#5F6368] dark:text-[#94A3B8] truncate">
                  {card.summary}
                </div>
              </div>
              <div className="shrink-0">{renderTrustBadge(card.trustPolicy)}</div>
            </button>
          ))}
        </div>
      )}

      {/* Angst-Bremse: Zuletzt geändert + 1-Klick-Zurückstellen */}
      {latestChange && (
        <div className="rounded-full bg-emerald-500/12 border border-emerald-500/30 px-3.5 py-1 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0 text-[11px] text-[#1F1F1F] dark:text-[#E2E8F0]">
            <History className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span className="truncate">
              Zuletzt geändert: <strong>{latestChange.label}</strong>
            </span>
            {recentChanges.length > 1 && (
              <button
                type="button"
                onClick={() => setShowHistoryList((v) => !v)}
                className="underline text-[10px] text-[#64748B] dark:text-[#94A3B8] ml-1 shrink-0"
              >
                ({recentChanges.length})
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onUndoLastChange}
            className="inline-flex items-center gap-1 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white px-2.5 py-0.5 text-[11px] font-semibold transition-colors shrink-0"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Zurückstellen</span>
          </button>
        </div>
      )}

      {showHistoryList && recentChanges.length > 1 && (
        <div className="rounded-2xl border border-black/8 dark:border-white/10 bg-white/90 dark:bg-black/45 px-3.5 py-2 space-y-1 max-h-28 overflow-y-auto">
          {recentChanges.slice(0, 6).map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between text-[11px] text-[#5F6368] dark:text-[#94A3B8]"
            >
              <span className="truncate">{item.label}</span>
              <span className="font-mono text-[10px] shrink-0">
                {new Date(item.timestamp).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
