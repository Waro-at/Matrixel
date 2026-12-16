import React from 'react';
import { Globe, Sparkles, Volume2 } from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext';
import {
  getLocalizedDefaultSystemPrompt,
  isDefaultSystemPrompt,
  localizePaletteName,
  type TranslationKey,
  type LanguageCode,
} from '../../i18n/translations';
import { COLOR_PALETTES } from '../../constants/palettes';
import { getAllAvailableDesigns } from '../../designs/designRegistry';
import type {
  AppSettings,
  CloudProvidersHealth,
  ColorPaletteId,
  EngineProfile,
  ThemePreference,
} from '../../types/chat';
import type { VisionTargetConfig } from '../../constants/visionRouter';
import type { EnabledModulesState } from '../../modules/moduleRegistry';
import { MxSelect } from '../../core/ui/MxSelect';
import { SettingsZoomCard } from './SettingsZoomCard';
import { SettingsBehaviorTab } from './SettingsBehaviorTab';

export interface SettingsAppearanceAndVoiceStageProps {
  branch: 'appearance' | 'voice';
  isLivingRoom: boolean;
  settings: AppSettings;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  behaviorMachineProps?: {
    profiles: EngineProfile[];
    cloudHealth: CloudProvidersHealth;
    visionTarget: VisionTargetConfig;
    onUpdateVisionTarget: (provider: string, model: string) => void;
    enabledModules: EnabledModulesState;
    activeProfile: EngineProfile;
    renderModelDefaultsEditor: (inputIdPrefix: string, attachRef: boolean) => React.ReactNode;
  };
}

export const SettingsAppearanceAndVoiceStage: React.FC<SettingsAppearanceAndVoiceStageProps> = ({
  branch,
  isLivingRoom,
  settings,
  onUpdateSettings,
  behaviorMachineProps,
}) => {
  const { language, setLanguage, languages, t } = useTranslation();
  const allDesigns = getAllAvailableDesigns();
  const activeDesignId = settings.design || 'studio';

  const cardShell = isLivingRoom
    ? 'rounded-[28px] bg-white/65 dark:bg-white/[0.045] backdrop-blur-xl border border-white/70 dark:border-white/10 shadow-[0_12px_36px_rgba(15,23,42,0.06),inset_0_1px_0_rgba(255,255,255,0.82)] dark:shadow-[0_14px_38px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.1)] p-6 sm:p-7 space-y-4'
    : 'rounded-2xl bg-white/75 dark:bg-black/35 backdrop-blur-xl border border-[var(--lumina-accent)]/30 shadow-xs p-5 sm:p-6 space-y-4';

  if (branch === 'appearance') {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          {/* Lichtstimmung & Tageszeit */}
          <div className={cardShell}>
            <div>
              <div className="text-base font-semibold text-[#1F1F1F] dark:text-[#F1F5F9]">
                🌗 {t('settings.simple.themeLabel')}
              </div>
              <p className="text-xs text-[#5F6368] dark:text-[#94A3B8] mt-0.5">
                Helles Milchglas am Tag oder ruhige Tiefe am Abend – live ohne Neustart.
              </p>
            </div>
            <div className="grid grid-cols-3 gap-3">
              {(
                [
                  { id: 'system', label: t('settings.themeSystem') },
                  { id: 'light', label: t('settings.themeLight') },
                  { id: 'dark', label: t('settings.themeDark') },
                ] as Array<{ id: ThemePreference; label: string }>
              ).map((themeOpt) => {
                const active = settings.theme === themeOpt.id;
                return (
                  <button
                    key={themeOpt.id}
                    type="button"
                    onClick={() => onUpdateSettings({ theme: themeOpt.id })}
                    className={`min-h-[48px] rounded-2xl border text-xs sm:text-sm font-semibold transition-all ${
                      active
                        ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)]/55 text-[#1F1F1F] dark:text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.6)]'
                        : 'border-black/10 dark:border-white/10 text-[#5F6368] dark:text-[#94A3B8] hover:bg-black/4 dark:hover:bg-white/5'
                    }`}
                  >
                    {themeOpt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Schriftgröße & Weite */}
          <div data-hebamme="zoom" className={cardShell}>
            <SettingsZoomCard settings={settings} onUpdateSettings={onUpdateSettings} />
          </div>
        </div>

        {/* Farb-Seele (Aqua-Akzentfarben) */}
        <div className={cardShell}>
          <div>
            <div className="text-base font-semibold text-[#1F1F1F] dark:text-[#F1F5F9]">
              🎨 {t('settings.paletteLabel')}
            </div>
            <p className="text-xs text-[#5F6368] dark:text-[#94A3B8] mt-0.5">
              Bestimmt die Leuchtfarbe der Äste, Rahmen und Glas-Lichter im gesamten System.
            </p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {COLOR_PALETTES.map((pal) => {
              const activePalette: ColorPaletteId = settings.palette ?? 'ocean';
              const isChosen = activePalette === pal.id;
              return (
                <button
                  key={pal.id}
                  type="button"
                  onClick={() => {
                    try {
                      window.localStorage.setItem('matrixel_palette_override', '1');
                      document.documentElement.setAttribute('data-palette-override', 'true');
                    } catch {
                      // ignore
                    }
                    onUpdateSettings({ palette: pal.id });
                  }}
                  className={`min-h-[68px] flex flex-col items-start justify-between rounded-2xl border p-3.5 text-left transition-all ${
                    isChosen
                      ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)]/50 shadow-sm'
                      : 'border-black/10 dark:border-white/10 hover:bg-black/4 dark:hover:bg-white/5'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    {pal.swatches.map((hex, idx) => (
                      <span
                        key={idx}
                        className="w-4 h-4 rounded-full border border-white/50 shadow-xs"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                  <div className="text-xs font-semibold text-[#1F1F1F] dark:text-[#F1F5F9] truncate w-full">
                    {localizePaletteName(pal.id, t)}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Design-Welten (alle 12+ modularen Design-Pakete live) */}
        <div className={cardShell}>
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[var(--lumina-accent)]" />
            <div className="text-base font-semibold text-[#1F1F1F] dark:text-[#F1F5F9]">
              ✨ Design-Welt & Material-Gefühl
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
            {allDesigns.map((dsn) => {
              const active = activeDesignId === dsn.id;
              const title = dsn.nameKey ? t(dsn.nameKey as TranslationKey) : dsn.fallbackName;
              const sub = dsn.subtitleKey
                ? t(dsn.subtitleKey as TranslationKey)
                : dsn.fallbackSubtitle;
              return (
                <button
                  key={dsn.id}
                  type="button"
                  onClick={() => {
                    try {
                      window.localStorage.removeItem('matrixel_palette_override');
                      document.documentElement.removeAttribute('data-palette-override');
                    } catch {
                      // ignore
                    }
                    onUpdateSettings({ design: dsn.id });
                  }}
                  className={`rounded-2xl border p-3.5 text-left transition-all ${
                    active
                      ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)]/45 shadow-sm'
                      : 'border-black/10 dark:border-white/10 hover:bg-black/4 dark:hover:bg-white/5'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className="text-base">{dsn.icon}</span>
                    <span className="text-xs sm:text-sm font-semibold text-[#1F1F1F] dark:text-[#F1F5F9] truncate">
                      {title}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#5F6368] dark:text-[#94A3B8] truncate mt-1">
                    {sub}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // Ast 2: Sprache & Klang (+ im Cockpit KI-Charakter & Denktiefe)
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div data-hebamme-spot="set-data-lang" className={cardShell}>
          <div className="flex items-start gap-3">
            <Globe className="w-5 h-5 text-[var(--lumina-accent)] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="text-base font-semibold text-[#1F1F1F] dark:text-[#F1F5F9]">
                {t('language.title')}
              </div>
              <p className="text-xs text-[#5F6368] dark:text-[#94A3B8] mt-0.5 leading-relaxed">
                {t('language.subtitle')}
              </p>
            </div>
          </div>
          <MxSelect
            value={language}
            onChange={(next) => {
              const nextLang = next as LanguageCode;
              setLanguage(nextLang);
              if (isDefaultSystemPrompt(settings.systemPrompt)) {
                onUpdateSettings({
                  systemPrompt: getLocalizedDefaultSystemPrompt(nextLang),
                });
              }
            }}
            options={languages.map((lang) => ({
              value: lang.code,
              label: `${lang.flag} ${lang.label}`,
              subtitle: lang.englishName,
            }))}
            compact={false}
            width={280}
            align="left"
            className="w-full sm:w-72"
          />
        </div>

        <div data-hebamme="vorlesen" className={cardShell}>
          <div className="flex items-start gap-3">
            <Volume2 className="w-5 h-5 text-[var(--lumina-accent)] shrink-0 mt-0.5" />
            <div>
              <div className="text-base font-semibold text-[#1F1F1F] dark:text-[#F1F5F9]">
                🔊 Stimme & Vorlesen
              </div>
              <p className="text-xs text-[#5F6368] dark:text-[#94A3B8] mt-0.5">
                Lass dir KI-Antworten entspannt im Wohnzimmer vorlesen.
              </p>
            </div>
          </div>

          <label className="flex items-center justify-between gap-4 rounded-2xl border border-black/10 dark:border-white/10 px-4 py-3 cursor-pointer">
            <span className="text-xs sm:text-sm font-medium text-[#1F1F1F] dark:text-[#F1F5F9]">
              {t('settings.simple.autoSpeakTitle')}
            </span>
            <input
              type="checkbox"
              checked={settings.autoSpeak}
              onChange={(e) => onUpdateSettings({ autoSpeak: e.target.checked })}
              className="h-5 w-5 rounded accent-[var(--lumina-accent)]"
            />
          </label>
        </div>
      </div>

      {!isLivingRoom && behaviorMachineProps && (
        <div data-hebamme-spot="set-behavior-overview" className={cardShell}>
          <SettingsBehaviorTab
            settings={settings}
            onUpdateSettings={onUpdateSettings}
            profiles={behaviorMachineProps.profiles}
            cloudHealth={behaviorMachineProps.cloudHealth}
            visionTarget={behaviorMachineProps.visionTarget}
            onUpdateVisionTarget={behaviorMachineProps.onUpdateVisionTarget}
            enabledModules={behaviorMachineProps.enabledModules}
            activeProfile={behaviorMachineProps.activeProfile}
            renderModelDefaultsEditor={behaviorMachineProps.renderModelDefaultsEditor}
          />
        </div>
      )}
    </div>
  );
};
