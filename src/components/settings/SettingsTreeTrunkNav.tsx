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

  return (
    <nav
      aria-label="Matrixel-OS Stamm"
      className={
        'w-full lg:w-[305px] xl:w-[340px] shrink-0 p-4 sm:p-5 overflow-y-auto ' +
        (isLivingRoom
          ? 'border-b lg:border-b-0 lg:border-r border-white/55 dark:border-white/10'
          : 'border-b lg:border-b-0 lg:border-r border-[var(--lumina-accent)]/25 bg-white/35 dark:bg-black/25')
      }
    >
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
    </nav>
  );
};
