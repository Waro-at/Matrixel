import React from 'react';
import { Check, Copy, Star, Terminal } from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext';
import { getCloudModelCatalogItem } from '../../services/llmClient';
import { formatDefaultAiDisplay, isSameDefaultAi, type DefaultAiConfig } from '../../constants/defaultAi';
import type { AppSettings, EngineProfile } from '../../types/chat';

export interface SettingsEnginesOverviewHeaderProps {
  profiles: EngineProfile[];
  activeProfile: EngineProfile;
  settings: AppSettings;
  defaultAi: DefaultAiConfig | null;
  onSelectProfile: (profileId: string) => void;
  onSetDefaultAi: (providerId: string, modelId: string) => void;
  onClearDefaultAi: () => void;
}

export const SettingsEnginesOverviewHeader: React.FC<SettingsEnginesOverviewHeaderProps> = ({
  profiles,
  activeProfile,
  settings,
  defaultAi,
  onSelectProfile,
  onSetDefaultAi,
  onClearDefaultAi,
}) => {
  const { t } = useTranslation();

  const defaultAiDisplay = formatDefaultAiDisplay(
    defaultAi,
    profiles,
    settings.customCloudModels
  );
  const currentIsDefault = isSameDefaultAi(
    defaultAi,
    activeProfile.id,
    activeProfile.selectedModel
  );

  return (
    <>
      {/* Engine Selector */}
      <div data-hebamme-spot="set-engine-switch" className="space-y-2.5 rounded-2xl p-1 -m-1">
        <label className="block text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6]">
          {t('settings.engines.selectActive')}
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {profiles.map((p) => {
            const selected = p.id === activeProfile.id;
            const displayProfileName =
              p.provider === 'gemini'
                ? t('common.cloudAi')
                : p.provider === 'ollama'
                ? t('common.ollamaLocal')
                : p.name;
            const activeLabel =
              p.provider === 'gemini'
                ? getCloudModelCatalogItem(p.selectedModel, settings.customCloudModels).name
                : p.selectedModel;
            return (
              <button
                key={p.id}
                type="button"
                data-hebamme-spot={
                  p.provider === 'ollama'
                    ? 'set-engine-ollama'
                    : p.provider === 'gemini'
                    ? 'set-engine-cloud'
                    : 'set-engine-lmstudio'
                }
                onClick={() => onSelectProfile(p.id)}
                className={`min-h-[60px] flex flex-col items-start justify-center rounded-2xl border p-3.5 text-left transition-colors ${
                  selected
                    ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)]/45'
                    : 'border-black/10 dark:border-white/10 hover:bg-black/4 dark:hover:bg-white/4'
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <span className="text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                    {displayProfileName}
                  </span>
                </div>
                <span className="mt-0.5 text-[11px] text-[#5F6368] dark:text-[#9AA0A6] truncate w-full font-mono">
                  {activeLabel}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Standard-KI für neue Chats */}
      <div
        data-hebamme-spot="set-default-ai"
        className="rounded-2xl border border-black/10 dark:border-white/10 bg-white/60 dark:bg-white/[0.04] px-4 py-3 flex flex-wrap items-center justify-between gap-3"
      >
        <div className="min-w-0 flex items-center gap-2.5">
          <div
            className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
              defaultAi
                ? 'bg-amber-500/15 text-amber-500 dark:text-amber-400'
                : 'bg-black/5 dark:bg-white/6 text-[#5F6368] dark:text-[#9AA0A6]'
            }`}
          >
            <Star className={`w-4 h-4 ${defaultAi ? 'fill-current' : ''}`} />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
              {t('settings.engines.defaultAiTitle')}
            </div>
            <div className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] truncate">
              {defaultAiDisplay ? defaultAiDisplay : t('settings.engines.defaultAiEmpty')}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {defaultAi && (
            <button
              type="button"
              onClick={onClearDefaultAi}
              className="min-h-[34px] rounded-xl border border-black/10 dark:border-white/10 px-2.5 py-1 text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/6 transition-colors"
              title={t('settings.engines.defaultAiResetTitle')}
            >
              {t('common.reset')}
            </button>
          )}
          <button
            type="button"
            disabled={!activeProfile.selectedModel.trim()}
            onClick={() => onSetDefaultAi(activeProfile.id, activeProfile.selectedModel)}
            className={`min-h-[34px] inline-flex items-center gap-1.5 rounded-xl px-3 py-1 text-[11px] font-medium transition-colors disabled:opacity-40 ${
              currentIsDefault
                ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30'
                : 'bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] hover:opacity-90'
            }`}
          >
            <Star className={`w-3.5 h-3.5 ${currentIsDefault ? 'fill-current' : ''}`} />
            <span>
              {currentIsDefault
                ? t('settings.engines.defaultAiIsActive')
                : t('settings.engines.defaultAiSetBtn')}
            </span>
          </button>
        </div>
      </div>
    </>
  );
};

const OLLAMA_SERVE_CMD = 'OLLAMA_ORIGINS="*" OLLAMA_HOST=0.0.0.0 ollama serve';

export interface SettingsLocalSetupGuideProps {
  hebammeActiveSpot: string | null;
  copiedCmd: string | null;
  onCopyCommand: (cmd: string) => void;
}

export const SettingsLocalSetupGuideCard: React.FC<SettingsLocalSetupGuideProps> = ({
  hebammeActiveSpot,
  copiedCmd,
  onCopyCommand,
}) => {
  const { t } = useTranslation();

  return (
    <details
      data-hebamme-spot="set-local-guide"
      open={hebammeActiveSpot === 'set-local-guide' ? true : undefined}
      className="rounded-2xl border border-black/10 dark:border-white/10 p-4"
    >
      <summary className="cursor-pointer flex items-center gap-2 text-sm font-medium text-[#1F1F1F] dark:text-[#E3E3E3] select-none">
        <Terminal className="w-4 h-4 text-[var(--lumina-accent-text)]" />
        <span>{t('settings.engines.localGuideSummary')}</span>
      </summary>
      <div className="mt-3 space-y-3 text-xs leading-relaxed text-[#444746] dark:text-[#C4C7C5]">
        <div>
          <div className="font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
            {t('settings.engines.localGuideStep1')}
          </div>
          <div className="mt-1 flex items-center justify-between gap-2 rounded-xl bg-black/[0.04] dark:bg-black/30 px-3 py-2 font-mono">
            <code className="overflow-x-auto">{OLLAMA_SERVE_CMD}</code>
            <button
              type="button"
              onClick={() => onCopyCommand(OLLAMA_SERVE_CMD)}
              className="shrink-0 p-1.5 rounded-lg hover:bg-black/8 dark:hover:bg-white/10"
              aria-label={t('settings.engines.copyCmdAria')}
            >
              {copiedCmd === OLLAMA_SERVE_CMD ? (
                <Check className="w-3.5 h-3.5 text-emerald-500" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>
        <div>
          <div className="font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
            {t('settings.engines.localGuideStep2')}
          </div>
          <div className="mt-0.5">
            • {t('settings.engines.localGuideStep2Wifi')}
            <br />• {t('settings.engines.localGuideStep2Termux')}
          </div>
        </div>
      </div>
    </details>
  );
};