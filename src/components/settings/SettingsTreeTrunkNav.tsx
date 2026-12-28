import React, { useEffect, useState } from 'react';
import {
  Accessibility,
  Blocks,
  Cpu,
  FolderHeart,
  Globe,
  HardDriveDownload,
  KeyRound,
  Palette,
  Users,
  UsersRound,
  Volume2,
  ChevronDown,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { defaultOsBenutzerDomain } from '../../core/os/OsBenutzerDomain';
import {
  defaultSettingsRegistry,
  type SettingsBranchId,
  type SettingsBranchNode,
} from '../../core/settings/SettingsGovernanceRegistry';
import { useTranslation } from '../../i18n/LanguageContext';

export interface SettingsTreeTrunkNavProps {
  activeBranch: SettingsBranchId;
  isLivingRoom: boolean;
  prioritizeAccessibility: boolean;
  conferenceEnabled: boolean;
  connectedPeersCount: number;
  branchSummaries: Record<SettingsBranchId, string>;
  onSelectBranch: (branch: SettingsBranchId) => void;
}

export function getSettingsBranchIcon(id: SettingsBranchId) {
  switch (id) {
    case 'account':
      return <KeyRound className="w-4 h-4 shrink-0" />;
    case 'appearance':
      return <Palette className="w-4 h-4 shrink-0" />;
    case 'voice':
      return <Volume2 className="w-4 h-4 shrink-0" />;
    case 'users':
      return <UsersRound className="w-4 h-4 shrink-0" />;
    case 'network':
      return <Globe className="w-4 h-4 shrink-0" />;
    case 'intelligence':
      return <Cpu className="w-4 h-4 shrink-0" />;
    case 'storage':
      return <FolderHeart className="w-4 h-4 shrink-0" />;
    case 'system':
      return <HardDriveDownload className="w-4 h-4 shrink-0" />;
    case 'modules':
      return <Blocks className="w-4 h-4 shrink-0" />;
    case 'conference':
      return <Users className="w-4 h-4 shrink-0" />;
    case 'accessibility':
      return <Accessibility className="w-4 h-4 shrink-0" />;
  }
}

export const SettingsTreeTrunkNav: React.FC<SettingsTreeTrunkNavProps> = ({
  activeBranch,
  isLivingRoom,
  prioritizeAccessibility,
  conferenceEnabled,
  connectedPeersCount,
  branchSummaries,
  onSelectBranch,
}) => {
  const { t } = useTranslation();
  const [, setTick] = useState(0);
  useEffect(() => defaultOsBenutzerDomain.subscribe(() => setTick((tk) => tk + 1)), []);
  const activeOsUser = defaultOsBenutzerDomain.gibAktivenBenutzer();
  const isRestrictedRole = activeOsUser.rolle === 'kind' || activeOsUser.rolle === 'gast';

  const orderedSections = defaultSettingsRegistry.getOrderedSections({
    isRestrictedRole,
    conferenceEnabled,
    prioritizeAccessibility,
  });

  const resolveSectionTitle = (id: string, hackerHeading: string): string => {
    if (!isLivingRoom) return hackerHeading;
    if (id === 'personal') {
      return t('settings.trunk.sectionPersonal') + ' (' + activeOsUser.emoji + ' ' + activeOsUser.name + ')';
    }
    if (id === 'machine') return t('settings.trunk.sectionMachine');
    if (id === 'programs') return t('settings.trunk.sectionPrograms');
    return prioritizeAccessibility
      ? t('settings.trunk.sectionAccessibilityTop')
      : t('settings.trunk.sectionAccessibilityBottom');
  };

  const renderBranchButton = (node: SettingsBranchNode) => {
    const active = activeBranch === node.id;
    const summary = branchSummaries[node.id] || node.subtitle;

    if (isLivingRoom) {
      return (
        <button
          key={node.id}
          type="button"
          onClick={() => onSelectBranch(node.id)}
          className={
            'group relative w-full flex items-center gap-3 pl-9 pr-3.5 py-3 rounded-[var(--mx-radius-card,22px)] text-left transition-all duration-200 cursor-pointer ' +
            (active
              ? 'bg-white/85 dark:bg-white/[0.11] shadow-[0_10px_28px_rgba(15,23,42,0.08)] text-[#1F1F1F] dark:text-white'
              : 'hover:bg-white/45 dark:hover:bg-white/[0.05] text-[#475569] dark:text-[#CBD5E1]')
          }
        >
          <svg
            viewBox="0 0 36 44"
            className="absolute left-1.5 top-1/2 -translate-y-1/2 w-8 h-10 pointer-events-none overflow-visible"
            fill="none"
          >
            <path
              d="M 8 0 C 8 20, 18 22, 30 22"
              stroke={active ? 'var(--lumina-accent)' : 'currentColor'}
              strokeOpacity={active ? 0.95 : 0.22}
              strokeWidth={active ? 2.4 : 1.4}
              strokeLinecap="round"
            />
            <circle
              cx="30"
              cy="22"
              r={active ? 3.8 : 2.2}
              fill={active ? 'var(--lumina-accent)' : 'currentColor'}
              fillOpacity={active ? 1 : 0.3}
            />
          </svg>

          <span
            className={
              'p-2 rounded-2xl transition-colors ' +
              (active
                ? 'bg-[var(--lumina-accent-soft)]/65 text-[var(--lumina-accent)]'
                : 'bg-black/[0.04] dark:bg-white/[0.06] text-[#64748B] dark:text-[#94A3B8]')
            }
          >
            {getSettingsBranchIcon(node.id)}
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold truncate">{node.livingTitle}</span>
              {node.id === 'conference' && connectedPeersCount > 0 && (
                <span className="rounded-full bg-emerald-500 text-white text-[10px] font-bold px-2 py-0.5">
                  {connectedPeersCount}
                </span>
              )}
            </div>
            <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8] truncate mt-0.5">
              {summary}
            </div>
          </div>
        </button>
      );
    }

    return (
      <button
        key={node.id}
        type="button"
        onClick={() => onSelectBranch(node.id)}
        className={
          'group relative w-full flex items-center gap-3 pl-10 pr-3.5 py-2.5 rounded-[var(--mx-radius-btn,12px)] text-left font-mono transition-all cursor-pointer ' +
          (active
            ? 'bg-[var(--lumina-accent)]/16 border border-[var(--lumina-accent)]/60 shadow-xs text-[#1F1F1F] dark:text-white'
            : 'border border-transparent hover:border-black/10 dark:hover:border-white/12 hover:bg-black/[0.04] dark:hover:bg-white/[0.04] text-[#475569] dark:text-[#94A3B8]')
        }
      >
        <svg
          viewBox="0 0 38 40"
          className="absolute left-1.5 top-1/2 -translate-y-1/2 w-8 h-9 pointer-events-none overflow-visible"
          fill="none"
        >
          <path
            d="M 8 0 L 8 12 L 18 22 L 31 22"
            stroke={active ? 'var(--lumina-accent)' : '#475569'}
            strokeOpacity={active ? 1 : 0.45}
            strokeWidth={active ? 2 : 1.2}
          />
          <circle
            cx="31"
            cy="22"
            r={active ? 3.4 : 2.3}
            stroke={active ? 'var(--lumina-accent)' : '#64748B'}
            strokeWidth="1.6"
            fill={active ? 'var(--lumina-accent)' : 'var(--lumina-surface, #94A3B8)'}
          />
        </svg>

        <span className={active ? 'text-[var(--lumina-accent)]' : 'text-[#64748B] group-hover:text-[#CBD5E1]'}>
          {getSettingsBranchIcon(node.id)}
        </span>

        <div className="min-w-0 flex-1">
          <div className="text-[10px] tracking-wider text-[var(--lumina-accent)] opacity-85">
            {node.hackerCode}
          </div>
          <div className="text-xs font-semibold text-[#1F1F1F] dark:text-[#F1F5F9] truncate">
            {node.livingTitle}
          </div>
          <div className="text-[10px] text-[#64748B] dark:text-[#94A3B8] truncate">{summary}</div>
        </div>
      </button>
    );
  };

  const [mobileDrawerOpen, setMobileDrawerOpen] = React.useState(false);
  const [desktopCollapsed, setDesktopCollapsed] = React.useState(false);
  const allBranchesFlat = orderedSections.flatMap((s) => s.branches);
  const activeNode =
    allBranchesFlat.find((b) => b.id === activeBranch) ?? allBranchesFlat[0];
  const activeSummary = activeNode
    ? branchSummaries[activeNode.id] ?? activeNode.subtitle
    : '';

  const handlePickBranch = (id: SettingsBranchId) => {
    onSelectBranch(id);
    setMobileDrawerOpen(false);
  };

  return (
    <nav
      aria-label="Matrixel-OS Stamm"
      className={
        'w-full shrink-0 ' +
        (desktopCollapsed ? 'lg:w-[64px] ' : 'lg:w-[295px] xl:w-[335px] ') +
        'transition-[width] duration-200 ' +
        (isLivingRoom
          ? 'border-b lg:border-b-0 lg:border-r border-white/55 dark:border-white/10'
          : 'border-b lg:border-b-0 lg:border-r border-[var(--lumina-accent)]/25 bg-white/35 dark:bg-black/25')
      }
    >
      {/* Kompakter Ast-Waehler fuer Tablet-Hochformat & schmale Browser-Fenster (< 1024px) */}
      <div className="lg:hidden px-4 py-2.5 space-y-2">
        {activeNode && (
          <button
            type="button"
            onClick={() => setMobileDrawerOpen((v) => !v)}
            className="w-full flex items-center justify-between gap-2.5 rounded-2xl border border-[var(--lumina-accent)]/45 bg-[var(--lumina-accent-soft)]/30 px-3.5 py-2 text-left cursor-pointer"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="text-[var(--lumina-accent)] shrink-0">
                {getSettingsBranchIcon(activeNode.id)}
              </span>
              <div className="min-w-0">
                <div className="text-xs font-bold text-[#1F1F1F] dark:text-white truncate">
                  {activeNode.livingTitle}
                </div>
                <div className="text-[10px] text-[#64748B] dark:text-[#94A3B8] truncate">
                  {activeSummary}
                </div>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--lumina-accent)] shrink-0">
              <span>{mobileDrawerOpen ? 'Einklappen' : 'Alle Äste'}</span>
              <ChevronDown
                className={`w-4 h-4 transition-transform ${mobileDrawerOpen ? 'rotate-180' : ''}`}
              />
            </span>
          </button>
        )}

        {mobileDrawerOpen && (
          <div className="rounded-2xl border border-black/10 dark:border-white/15 bg-white/95 dark:bg-[#0D131D]/95 p-2.5 max-h-[52vh] overflow-y-auto space-y-1 shadow-xl">
            {orderedSections.map((sec, idx) =>
              sec.branches.length === 0 ? null : (
                <React.Fragment key={sec.id}>
                  <div
                    className={
                      'px-2 ' +
                      (idx === 0 ? 'pb-1' : 'pt-2.5 pb-1') +
                      ' text-[10px] font-bold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]'
                    }
                  >
                    {resolveSectionTitle(sec.id, sec.hackerHeading)}
                  </div>
                  {sec.branches.map((node) => {
                    const isAct = node.id === activeBranch;
                    return (
                      <button
                        key={node.id}
                        type="button"
                        onClick={() => handlePickBranch(node.id)}
                        className={
                          'w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs transition-colors cursor-pointer ' +
                          (isAct
                            ? 'bg-[var(--lumina-accent)]/18 border border-[var(--lumina-accent)]/50 font-bold text-[#1F1F1F] dark:text-white'
                            : 'hover:bg-black/5 dark:hover:bg-white/6 text-[#334155] dark:text-[#CBD5E1]')
                        }
                      >
                        <span className="text-[var(--lumina-accent)] shrink-0">
                          {getSettingsBranchIcon(node.id)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate">{node.livingTitle}</div>
                          <div className="text-[10px] text-[#64748B] dark:text-[#94A3B8] truncate">
                            {branchSummaries[node.id] ?? node.subtitle}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </React.Fragment>
              )
            )}
          </div>
        )}
      </div>

      {/* Desktop & Tablet-Querformat (>= 1024px): Volle Baum-Spalte mit optionalem 1-Klick-Einklappen */}
      <div className="hidden lg:flex lg:flex-col lg:h-full lg:overflow-y-auto p-3.5 xl:p-4">
        <div className={`flex items-center ${desktopCollapsed ? 'justify-center' : 'justify-end'} pb-1.5`}>
          <button
            type="button"
            onClick={() => setDesktopCollapsed((v) => !v)}
            title={desktopCollapsed ? 'Menü-Spalte ausklappen' : 'Menü-Spalte schmal einklappen'}
            aria-label={desktopCollapsed ? 'Menü-Spalte ausklappen' : 'Menü-Spalte schmal einklappen'}
            className="rounded-lg p-1.5 text-[#64748B] dark:text-[#94A3B8] hover:text-[var(--lumina-accent)] hover:bg-black/5 dark:hover:bg-white/8 transition-colors cursor-pointer"
          >
            {desktopCollapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        </div>

        {desktopCollapsed ? (
          <div className="flex flex-col items-center gap-1.5 pt-1">
            {allBranchesFlat.map((node) => {
              const isAct = node.id === activeBranch;
              return (
                <button
                  key={node.id}
                  type="button"
                  onClick={() => onSelectBranch(node.id)}
                  title={node.livingTitle}
                  aria-label={node.livingTitle}
                  className={
                    'w-10 h-10 rounded-xl flex items-center justify-center transition-all cursor-pointer ' +
                    (isAct
                      ? 'bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg,#ffffff)] shadow-sm'
                      : 'text-[#64748B] dark:text-[#94A3B8] hover:bg-black/5 dark:hover:bg-white/8 hover:text-[#1F1F1F] dark:hover:text-white')
                  }
                >
                  {getSettingsBranchIcon(node.id)}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="relative space-y-1">
        <div
          aria-hidden="true"
          className={
            'pointer-events-none absolute left-[13px] top-3 bottom-3 ' +
            (isLivingRoom
              ? 'w-[2.5px] rounded-full bg-gradient-to-b from-[var(--lumina-accent)]/65 via-[var(--lumina-accent)]/25 to-transparent'
              : 'w-[2px] bg-gradient-to-b from-[var(--lumina-accent)]/80 via-cyan-500/35 to-transparent')
          }
        />

        {orderedSections.map((sec, idx) =>
          sec.branches.length === 0 ? null : (
            <React.Fragment key={sec.id}>
              <div
                className={
                  'pl-7 ' +
                  (idx === 0 ? 'pb-1' : 'pt-3.5 pb-1') +
                  ' text-[11px] font-bold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]'
                }
              >
                {resolveSectionTitle(sec.id, sec.hackerHeading)}
              </div>
              {sec.branches.map(renderBranchButton)}
            </React.Fragment>
          )
        )}
          </div>
        )}
      </div>
    </nav>
  );
};
