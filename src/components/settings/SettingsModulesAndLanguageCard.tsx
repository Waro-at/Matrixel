import React, { useState } from 'react';
import { Globe } from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext';
import { type LanguageCode } from '../../i18n/translations';
import { getLocalizedDefaultSystemPrompt, isDefaultSystemPrompt } from '../../i18n/translations';
import { MATRIXEL_MODULES, setModuleEnabled, type EnabledModulesState, type MatrixelModuleId } from '../../modules/moduleRegistry';
import { getWorkbenchDbStats, loadWorkbenchDb, subscribeWorkbenchDbChange, type WorkbenchDbStats } from '../../modules/workbench/workbenchDb';
import { getEaselDbStats, loadEaselDb, subscribeEaselDbChange } from '../../modules/easel/easelDb';
import { type EaselDbStats } from '../../modules/easel/easelTypes';
import { type AppSettings } from '../../types/chat';

export interface SettingsModulesAndLanguageCardProps {
  enabledModules: EnabledModulesState;
  isOpen: boolean;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  setEnabledModules: React.Dispatch<React.SetStateAction<EnabledModulesState>>;
  settings: AppSettings;
}

export const SettingsModulesAndLanguageCard: React.FC<SettingsModulesAndLanguageCardProps> = ({
  enabledModules,
  isOpen,
  onUpdateSettings,
  setEnabledModules,
  settings,
}) => {
  const { language, setLanguage, languages, t } = useTranslation();
  const [isNarrowMobileScreen, setIsNarrowMobileScreen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );
  const [workbenchDbStats, setWorkbenchDbStats] = useState<WorkbenchDbStats>(() =>
    getWorkbenchDbStats(null)
  );
  const [easelDbStats, setEaselDbStats] = useState<EaselDbStats>(() => getEaselDbStats(null));
  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleResize = () => {
      setIsNarrowMobileScreen(window.innerWidth < 640);
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);
  React.useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    void loadWorkbenchDb().then((db) => {
      if (!cancelled) {
        setWorkbenchDbStats(getWorkbenchDbStats(db));
      }
    });
    void loadEaselDb().then((edb) => {
      if (!cancelled) {
        setEaselDbStats(getEaselDbStats(edb));
      }
    });
    const unsub = subscribeWorkbenchDbChange((db) => {
      if (!cancelled) {
        setWorkbenchDbStats(getWorkbenchDbStats(db));
      }
    });
    const unsubEasel = subscribeEaselDbChange((edb) => {
      if (!cancelled) {
        setEaselDbStats(getEaselDbStats(edb));
      }
    });
    return () => {
      cancelled = true;
      unsub();
      unsubEasel();
    };
  }, [isOpen]);

  return (
    <>
              {/* Language Switcher (exclusively inside App & Daten) */}
              <div data-hebamme-spot="set-data-lang" className="rounded-2xl border border-black/10 dark:border-white/10 bg-[#F8F9FA] dark:bg-[#131314] px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                <div className="flex items-start gap-2.5 min-w-0">
                  <Globe className="w-4 h-4 shrink-0 text-[var(--lumina-accent-text)] mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                      {t('language.title')}
                    </div>
                    <div className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] leading-snug">
                      {t('language.subtitle')}
                    </div>
                  </div>
                </div>
                <select
                  aria-label={t('language.selectLabel')}
                  value={language}
                  onChange={(e) => {
                    const nextLang = e.target.value as LanguageCode;
                    setLanguage(nextLang);
                    if (isDefaultSystemPrompt(settings.systemPrompt)) {
                      onUpdateSettings({
                        systemPrompt: getLocalizedDefaultSystemPrompt(nextLang),
                      });
                    }
                  }}
                  className="min-h-[40px] sm:w-56 shrink-0 rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#1E1F20] px-3 py-1.5 text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)] cursor-pointer"
                >
                  {languages.map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.flag} {lang.label} ({lang.englishName})
                    </option>
                  ))}
                </select>
              </div>

              {/* 🧩 Erweiterungs-Module (Matrixel Modules Add-ons) */}
              <div data-hebamme-spot="set-data-modules" className="rounded-2xl border border-[var(--lumina-accent)]/30 bg-[#F8F9FA] dark:bg-[#131314] p-4 space-y-3.5">
                <div className="space-y-0.5">
                  <h3 className="text-xs sm:text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                    {t('settings.ui.extensionModulesAddOns')}
                  </h3>
                  <p className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] leading-relaxed">
                    {t('settings.ui.enableOrDisableModular')}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {MATRIXEL_MODULES.map((mod) => {
                    const isEnabled = enabledModules[mod.id];
                    const isMobileLocked = isNarrowMobileScreen && mod.id === 'workbench';
                    const statusLabel =
                      mod.id === 'workbench'
                        ? isEnabled
                          ? workbenchDbStats.isPopulated
                            ? t('settings.ui.databaseActiveBlocksFiles', { v1: workbenchDbStats.blockCount, v2: workbenchDbStats.fileCount })
                            : t('settings.ui.moduleLoadedDatabaseReady')
                          : t('settings.ui.disabled')
                        : mod.id === 'easel'
                          ? isEnabled
                            ? easelDbStats.isPopulated
                              ? t('easel.settings.moduleActiveStats', { v1: easelDbStats.versionCount, v2: easelDbStats.portfolioCount })
                              : t('easel.settings.moduleReady')
                            : t('settings.ui.disabled')
                          : isEnabled
                            ? t('settings.ui.moduleLoadedActive')
                            : t('settings.ui.disabled');

                    return (
                      <div
                        key={mod.id}
                        className={`rounded-xl border p-3.5 flex flex-col justify-between gap-3 transition-colors ${
                          isMobileLocked
                            ? 'border-black/10 dark:border-white/10 bg-white/60 dark:bg-[#1E1F20]/55 opacity-60'
                            : isEnabled
                              ? 'border-[var(--lumina-accent)]/35 bg-white dark:bg-[#1E1F20]'
                              : 'border-black/10 dark:border-white/10 bg-white/60 dark:bg-[#1E1F20]/55 opacity-80'
                        }`}
                      >
                        <div className="space-y-2">
                          <div className="flex items-start justify-between gap-2.5">
                            <div className="min-w-0">
                              <div className="text-xs sm:text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                                {mod.icon} {t(mod.nameKey)}
                              </div>
                              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                <span className="rounded-md border border-black/10 dark:border-white/12 bg-black/4 dark:bg-white/6 px-1.5 py-0.5 text-[10px] font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                                  {t(mod.platformBadgeKey)}
                                </span>
                                {isMobileLocked && (
                                  <span className="rounded-md border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300">
                                    💻 ≥ 640 px (PC / Tablet)
                                  </span>
                                )}
                              </div>
                            </div>

                            <button
                              type="button"
                              role="switch"
                              aria-checked={isEnabled}
                              aria-label={t(mod.nameKey)}
                              disabled={isMobileLocked}
                              onClick={() => {
                                if (isMobileLocked) return;
                                const updated = setModuleEnabled(
                                  mod.id as MatrixelModuleId,
                                  !isEnabled
                                );
                                setEnabledModules(updated);
                              }}
                              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border-2 border-transparent transition-colors duration-200 ${
                                isMobileLocked ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
                              } ${
                                isEnabled
                                  ? 'bg-[var(--lumina-accent)]'
                                  : 'bg-black/20 dark:bg-white/20'
                              }`}
                            >
                              <span
                                className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${
                                  isEnabled ? 'translate-x-5' : 'translate-x-0.5'
                                }`}
                              />
                            </button>
                          </div>

                          <p className="text-[11px] leading-relaxed text-[#5F6368] dark:text-[#9AA0A6]">
                            {t(mod.descriptionKey)}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 pt-2 border-t border-black/6 dark:border-white/8 text-[11px]">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              isEnabled ? 'bg-emerald-500' : 'bg-zinc-400 dark:bg-zinc-600'
                            }`}
                          />
                          <span
                            className={`font-medium truncate ${
                              isEnabled
                                ? 'text-emerald-700 dark:text-emerald-300'
                                : 'text-[#5F6368] dark:text-[#9AA0A6]'
                            }`}
                          >
                            {statusLabel}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

    </>
  );
};
