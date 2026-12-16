import React from 'react';
import { Cpu, Database, Settings, Sliders, Users } from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext';
import { ct } from '../../i18n/translations';

export type SettingsTabId = 'engines' | 'behavior' | 'data' | 'conference';

export interface SettingsSegmentedTabsProps {
  isSimpleMode: boolean;
  activeTab: SettingsTabId;
  conferenceEnabled: boolean;
  connectedPeersCount: number;
  onSelectTab: (tab: SettingsTabId) => void;
}

export const SettingsSegmentedTabs: React.FC<SettingsSegmentedTabsProps> = ({
  isSimpleMode,
  activeTab,
  conferenceEnabled,
  connectedPeersCount,
  onSelectTab,
}) => {
  const { language, t } = useTranslation();

  if (!isSimpleMode) {
    return (
      <div className="px-5 pt-3 pb-2 border-b border-black/8 dark:border-white/8">
        <div
          className={`grid grid-cols-2 ${
            conferenceEnabled ? 'sm:grid-cols-4' : 'sm:grid-cols-3'
          } gap-1 p-1 rounded-2xl bg-[var(--lumina-surface)]`}
        >
          <button
            type="button"
            onClick={() => onSelectTab('engines')}
            className={`min-h-[40px] flex items-center justify-center gap-1.5 rounded-xl px-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
              activeTab === 'engines'
                ? 'bg-white dark:bg-white/[0.11] text-[#1F1F1F] dark:text-[#E3E3E3] shadow-xs'
                : 'text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3]'
            }`}
          >
            <Cpu className="w-4 h-4 shrink-0" />
            <span>{t('settings.tabEngines')}</span>
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('behavior')}
            className={`min-h-[40px] flex items-center justify-center gap-1.5 rounded-xl px-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
              activeTab === 'behavior'
                ? 'bg-white dark:bg-white/[0.11] text-[#1F1F1F] dark:text-[#E3E3E3] shadow-xs'
                : 'text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3]'
            }`}
          >
            <Sliders className="w-4 h-4 shrink-0" />
            <span>{t('settings.tabBehavior')}</span>
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('data')}
            className={`min-h-[40px] flex items-center justify-center gap-1.5 rounded-xl px-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
              activeTab === 'data'
                ? 'bg-white dark:bg-white/[0.11] text-[#1F1F1F] dark:text-[#E3E3E3] shadow-xs'
                : 'text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3]'
            }`}
          >
            <Database className="w-4 h-4 shrink-0" />
            <span>{t('settings.tabData')}</span>
          </button>
          {conferenceEnabled && (
            <button
              type="button"
              onClick={() => onSelectTab('conference')}
              className={`min-h-[40px] flex items-center justify-center gap-1.5 rounded-xl px-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                activeTab === 'conference'
                  ? 'bg-white dark:bg-white/[0.11] text-[#1F1F1F] dark:text-[#E3E3E3] shadow-xs'
                  : 'text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3]'
              }`}
            >
              <Users className="w-4 h-4 shrink-0" />
              <span>{ct(language, 'tabConference')}</span>
              {connectedPeersCount > 0 && (
                <span className="inline-flex items-center justify-center rounded-full bg-emerald-500/15 border border-emerald-500/30 px-1.5 py-0.2 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                  {connectedPeersCount + 1}
                </span>
              )}
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="px-5 pt-3 pb-2 border-b border-black/8 dark:border-white/8">
      <div
        className={`grid ${
          conferenceEnabled ? 'grid-cols-2' : 'grid-cols-1'
        } gap-1 p-1 rounded-2xl bg-[var(--lumina-surface)]`}
      >
        <button
          type="button"
          onClick={() => onSelectTab('engines')}
          className={`min-h-[40px] flex items-center justify-center gap-1.5 rounded-xl px-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
            activeTab !== 'conference'
              ? 'bg-white dark:bg-white/[0.11] text-[#1F1F1F] dark:text-[#E3E3E3] shadow-xs'
              : 'text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3]'
          }`}
        >
          <Settings className="w-4 h-4 shrink-0" />
          <span>{t('settings.title')}</span>
        </button>
        {conferenceEnabled && (
          <button
            type="button"
            onClick={() => onSelectTab('conference')}
            className={`min-h-[40px] flex items-center justify-center gap-1.5 rounded-xl px-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
              activeTab === 'conference'
                ? 'bg-white dark:bg-white/[0.11] text-[#1F1F1F] dark:text-[#E3E3E3] shadow-xs'
                : 'text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3]'
            }`}
          >
            <Users className="w-4 h-4 shrink-0" />
            <span>{ct(language, 'tabConference')}</span>
            {connectedPeersCount > 0 && (
              <span className="inline-flex items-center justify-center rounded-full bg-emerald-500/15 border border-emerald-500/30 px-1.5 py-0.2 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                {connectedPeersCount + 1}
              </span>
            )}
          </button>
        )}
      </div>
    </div>
  );
};