import React, { useMemo, useState } from 'react';
import { ChevronDown, Cpu, Lock, RotateCcw, Search, Sparkles, X } from 'lucide-react';
import { defaultOsBenutzerDomain } from '../../core/os/OsBenutzerDomain';
import { OS_LEBENSWELT_OPTIONEN } from '../../core/os/OsLebensweltDomain';
import {
  defaultSettingsRegistry,
  type SettingsTrustPolicy,
} from '../../core/settings/SettingsGovernanceRegistry';
import { MxIconButton } from '../../core/ui';
import { useTranslation } from '../../i18n/LanguageContext';
import { APP_FULL_VERSION } from '../../version';
import { SettingsBranchStage } from './SettingsBranchStage';
import { getSettingsBranchIcon } from './SettingsTreeTrunkNav';
import type {
  SettingsModalProps,
  useSettingsModalController,
} from './useSettingsModalController';

export interface SettingsCompactMobileSheetProps {
  props: SettingsModalProps;
  ctrl: ReturnType<typeof useSettingsModalController>;
  renderModelDefaultsEditor: (inputIdPrefix: string, attachRef: boolean) => React.ReactNode;
  renderAppLockSection: () => React.ReactNode;
}

function renderMobileTrustSeal(policy: SettingsTrustPolicy) {
  if (policy === 'human-only') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300 border border-amber-500/30">
        <Lock className="w-2.5 h-2.5" />
        Mensch
      </span>
    );
  }
  if (policy === 'ai-guided') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-800 dark:text-sky-300 border border-sky-500/30">
        <Sparkles className="w-2.5 h-2.5" />
        Lotse
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:text-emerald-300 border border-emerald-500/30">
      <RotateCcw className="w-2.5 h-2.5" />
      Undo
    </span>
  );
}

export const SettingsCompactMobileSheet: React.FC<SettingsCompactMobileSheetProps> = ({
  props,
  ctrl,
  renderModelDefaultsEditor,
  renderAppLockSection,
}) => {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [treeMenuOpen, setTreeMenuOpen] = useState(false);

  const results = useMemo(() => defaultSettingsRegistry.search(query), [query]);
  const latestChange = ctrl.journalEntries[0] ?? null;
  const activeOsUser = defaultOsBenutzerDomain.gibAktivenBenutzer();
  const isRestrictedRole = activeOsUser.rolle === 'kind' || activeOsUser.rolle === 'gast';

  const allBranches = defaultSettingsRegistry
    .getOrderedSections({
      isRestrictedRole,
      conferenceEnabled: Boolean(ctrl.enabledModules.conference),
      prioritizeAccessibility: ctrl.prioritizeAccessibility,
    })
    .flatMap((sec) => sec.branches);

  const currentNode =
    allBranches.find((b) => b.id === ctrl.activeBranch) || allBranches[0];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('settings.title')}
      className="w-full h-[95dvh] max-h-[95dvh] flex flex-col rounded-t-3xl bg-[color-mix(in_srgb,var(--lumina-surface,#ffffff)_96%,transparent)] backdrop-blur-2xl border-t border-x border-black/10 dark:border-white/15 shadow-2xl overflow-hidden"
    >
      <div className="pt-2 pb-1 flex justify-center shrink-0">
        <div className="w-10 h-1.5 rounded-full bg-black/15 dark:bg-white/25" />
      </div>

      {/* OS-Kopfleiste auf Handy & Tablet */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-black/8 dark:border-white/10 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="font-display text-base font-bold text-[#1F1F1F] dark:text-[#E3E3E3] truncate">
              Matrixel-GUI · Stamm
            </h2>
            <span className="rounded-full bg-[var(--lumina-accent)]/15 px-2 py-0.5 text-[10px] font-bold text-[var(--lumina-accent)]">
              {activeOsUser.emoji} {activeOsUser.name}
            </span>
          </div>
          <div className="text-[10px] font-mono text-[#5F6368] dark:text-[#9AA0A6]">
            {APP_FULL_VERSION} · {defaultOsBenutzerDomain.gibEffektivenSyncRaum()}
          </div>
        </div>
        <MxIconButton
          icon={<X className="w-5 h-5" />}
          title={t('settings.closeAria')}
          size="lg"
          onClick={props.onClose}
          className="rounded-full"
        />
      </div>

      {/* Durchgehender Scroll-Container für Hoch- UND niedriges Querformat! */}
      <div
        ref={ctrl.bodyScrollRef}
        className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain"
        style={{
          WebkitOverflowScrolling: 'touch',
          paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 5rem)',
        }}
      >
      {/* Wohnzimmer/Maschinenraum + Lotsen-Suche + Aufklappbarer 10-Äste-Stamm */}
      <div className="px-3.5 py-2.5 border-b border-black/8 dark:border-white/10 space-y-2 bg-black/[0.02] dark:bg-white/[0.02]">
        <div className="flex items-center gap-2">
          <div className="inline-flex flex-1 rounded-xl p-0.5 bg-black/[0.05] dark:bg-white/[0.07] border border-black/6 dark:border-white/10">
            <button
              type="button"
              onClick={() => ctrl.handleSwitchDepth(true)}
              className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                ctrl.isLivingRoom
                  ? 'bg-[var(--lumina-accent)] text-white shadow-xs'
                  : 'text-[#5F6368] dark:text-[#9AA0A6]'
              }`}
            >
              {t('settings.deck.viewLiving')}
            </button>
            <button
              type="button"
              onClick={() => ctrl.handleSwitchDepth(false)}
              className={`flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                !ctrl.isLivingRoom
                  ? 'bg-[var(--lumina-accent)] text-white shadow-xs'
                  : 'text-[#5F6368] dark:text-[#9AA0A6]'
              }`}
            >
              <Cpu className="w-3.5 h-3.5" />
              <span>{t('settings.deck.viewCockpit')}</span>
            </button>
          </div>

          {latestChange && (
            <button
              type="button"
              onClick={ctrl.handleUndoLastChange}
              className="shrink-0 inline-flex items-center gap-1 rounded-xl border border-amber-500/35 bg-amber-500/12 px-2.5 py-1.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300"
              title="Letzte Änderung rückgängig"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Undo</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-4 gap-1 rounded-xl p-0.5 bg-black/[0.04] dark:bg-white/[0.06] border border-black/6 dark:border-white/10">
          {OS_LEBENSWELT_OPTIONEN.map((opt) => {
            const active = ctrl.lebenswelt === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => ctrl.handleSelectLebenswelt(opt.id)}
                className={
                  'py-1 px-1 rounded-lg text-[11px] font-semibold truncate transition-all ' +
                  (active
                    ? 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-soft-fg)]'
                    : 'opacity-75')
                }
              >
                {opt.icon} {t(opt.shortKey)}
              </button>
            );
          })}
        </div>



        {/* Suchfeld */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#64748B] pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Alles suchen (z. B. E2EE, P2P, Benutzer, IP, Backup)…"
            className="w-full rounded-xl pl-8 pr-7 py-1.5 text-xs bg-white/85 dark:bg-black/35 border border-black/10 dark:border-white/12 text-[#1F1F1F] dark:text-white outline-none focus:border-[var(--lumina-accent)]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-[#64748B]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {results.length > 0 && (
          <div className="rounded-xl border border-[var(--lumina-accent)]/35 bg-white dark:bg-[#11161F] divide-y divide-black/6 dark:divide-white/8 max-h-44 overflow-y-auto">
            {results.map((card) => (
              <button
                key={card.id}
                type="button"
                onClick={() => {
                  ctrl.handleJumpToCard(card);
                  setQuery('');
                  setTreeMenuOpen(false);
                }}
                className="w-full px-3 py-2 text-left flex items-center justify-between gap-2"
              >
                <span className="text-xs font-semibold text-[#1F1F1F] dark:text-white truncate">
                  {card.title}
                </span>
                {renderMobileTrustSeal(card.trustPolicy)}
              </button>
            ))}
          </div>
        )}

        {/* Aktiver Ast-Wähler (öffnet den kompletten 3-Bereiche-OS-Stamm auf Touch!) */}
        <button
          type="button"
          onClick={() => setTreeMenuOpen((v) => !v)}
          className="w-full flex items-center justify-between gap-2 rounded-2xl border border-[var(--lumina-accent)]/45 bg-[var(--lumina-accent-soft)]/35 px-3.5 py-2.5 text-left"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-[var(--lumina-accent)]">
              {getSettingsBranchIcon(currentNode.id)}
            </span>
            <div className="min-w-0">
              <div className="text-xs font-bold text-[#1F1F1F] dark:text-white truncate">
                {currentNode.livingTitle}
              </div>
              <div className="text-[10px] text-[#64748B] dark:text-[#94A3B8] truncate">
                {ctrl.branchSummaries[currentNode.id] || currentNode.subtitle}
              </div>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--lumina-accent)] shrink-0">
            <span>Alle Äste</span>
            <ChevronDown className={`w-4 h-4 transition-transform ${treeMenuOpen ? 'rotate-180' : ''}`} />
          </span>
        </button>

        {treeMenuOpen && (
          <div className="rounded-2xl border border-black/10 dark:border-white/15 bg-white/95 dark:bg-[#0D131D] p-2 max-h-64 overflow-y-auto space-y-1">
            {(['personal', 'machine', 'programs'] as const).map((grp) => {
              const items = allBranches.filter((b) => b.group === grp);
              if (items.length === 0) return null;
              const grpTitle =
                grp === 'personal'
                  ? '👤 Ich & Meine Welt'
                  : grp === 'machine'
                    ? '🏠 Haus, Netz & Maschine'
                    : '🧩 Wachsende Äste';
              return (
                <div key={grp} className="space-y-1">
                  <div className="px-2 pt-1 text-[10px] font-bold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                    {grpTitle}
                  </div>
                  {items.map((node) => {
                    const active = node.id === ctrl.activeBranch;
                    return (
                      <button
                        key={node.id}
                        type="button"
                        onClick={() => {
                          ctrl.setActiveBranch(node.id);
                          setTreeMenuOpen(false);
                        }}
                        className={`w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs ${
                          active
                            ? 'bg-[var(--lumina-accent)] text-white font-bold'
                            : 'text-[#1F1F1F] dark:text-[#E2E8F0] hover:bg-black/5 dark:hover:bg-white/5'
                        }`}
                      >
                        {getSettingsBranchIcon(node.id)}
                        <span className="truncate flex-1">{node.livingTitle}</span>
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Exakt dieselbe OS-Bühne wie auf PC & Raspberry Pi (eingebettet im gemeinsamen Mobil-Scroller)! */}
      <div className="[&>div]:!overflow-visible [&>div]:!pb-4">
        <SettingsBranchStage
          props={props}
          ctrl={ctrl}
          renderModelDefaultsEditor={renderModelDefaultsEditor}
          renderAppLockSection={renderAppLockSection}
        />
      </div>
      </div>
    </div>
  );
};
