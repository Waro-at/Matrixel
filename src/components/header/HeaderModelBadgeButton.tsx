import React from 'react';
import { Ban, ChevronDown, Cloud, Home } from 'lucide-react';
import type { AppSettings, EngineProfile, ThinkingMode } from '../../types/chat';
import { getCloudModelCatalogItem } from '../../services/llmClient';
import { formatThinkingModeLabel } from '../../services/memoryService';
import { MATRIXEL_LOGO_PATH } from '../../constants/avatars';
import { localizeModelRole } from '../../i18n/translations';

export interface HeaderModelBadgeButtonProps {
  activeProfile: EngineProfile;
  activeThinkingMode: ThinkingMode;
  desktopSidebarCollapsed: boolean;
  formatCtxShortLocalized: (ctx: number) => string;
  isNoAiMode: boolean;
  language: any;
  modelPickerOpen: boolean;
  onToggleOpen: () => void;
  settings: AppSettings;
  t: any;
}

function cleanDisplayModelName(rawName: string): string {
  const trimmed = (rawName || '').trim();
  if (!trimmed) return 'KI-Modell';
  const colonIdx = trimmed.indexOf(':');
  // Falls ein Anbieter-Präfix wie "Google: Gemini 4 Carbon" oder "OpenAI: GPT-5" davor steht,
  // kürzen wir für die Hauptzeile auf den echten Modellnamen dahinter (außer bei Ollama-Tags wie "gemma3:12b" ohne Leerzeichen).
  if (colonIdx > 0 && trimmed[colonIdx + 1] === ' ') {
    const rest = trimmed.slice(colonIdx + 1).trim();
    if (rest.length >= 2) return rest;
  }
  return trimmed;
}

export const HeaderModelBadgeButton: React.FC<HeaderModelBadgeButtonProps> = ({
  activeProfile,
  activeThinkingMode,
  desktopSidebarCollapsed,
  formatCtxShortLocalized,
  isNoAiMode,
  language,
  modelPickerOpen,
  onToggleOpen,
  settings,
  t,
}) => {
  const isCloud = activeProfile.provider === 'gemini';

  const { primaryTitle, secondarySubtitle } = React.useMemo(() => {
    if (isCloud) {
      const meta = getCloudModelCatalogItem(
        activeProfile.selectedModel,
        settings.customCloudModels
      );
      const cleanTitle = cleanDisplayModelName(meta.name || activeProfile.selectedModel);
      const parts: string[] = [];
      if (meta.providerLabel) {
        parts.push(meta.providerLabel);
      } else {
        parts.push('Cloud');
      }
      if (meta.category === 'image') {
        parts.push(localizeModelRole(meta.roleLabel, t));
      } else {
        if (meta.supportsTemperature) {
          parts.push(`T ${activeProfile.temperature.toFixed(1)}`);
        }
        if (meta.supportsThinking) {
          parts.push(formatThinkingModeLabel(activeThinkingMode, language));
        }
      }
      return {
        primaryTitle: cleanTitle,
        secondarySubtitle: parts.filter(Boolean).join(' · '),
      };
    }

    const localModel = (activeProfile.selectedModel || '').trim() || 'Lokales Modell';
    const engineLabel = activeProfile.provider === 'ollama' ? 'Ollama' : 'LM Studio';
    const localParts: string[] = [engineLabel];
    if (activeProfile.provider === 'ollama') {
      localParts.push(formatCtxShortLocalized(activeProfile.numCtx));
    }
    localParts.push(`T ${activeProfile.temperature.toFixed(1)}`);

    return {
      primaryTitle: localModel,
      secondarySubtitle: localParts.filter(Boolean).join(' · '),
    };
  }, [
    isCloud,
    activeProfile.selectedModel,
    activeProfile.temperature,
    activeProfile.provider,
    activeProfile.numCtx,
    settings.customCloudModels,
    activeThinkingMode,
    language,
    formatCtxShortLocalized,
    t,
  ]);

  return (
    <button
      data-hebamme-spot="main-hdr-model"
      data-mx-hdr-btn="true"
      data-active={modelPickerOpen ? 'true' : undefined}
      type="button"
      onClick={onToggleOpen}
      aria-label={t('app.modelSelectAria')}
      aria-expanded={modelPickerOpen}
      className={`min-h-[40px] sm:min-h-[42px] flex-1 sm:flex-initial shrink-0 min-w-[120px] sm:min-w-[190px] flex items-center gap-1.5 sm:gap-2 rounded-2xl px-2 sm:px-2.5 py-1 transition-colors max-w-full sm:max-w-xs cursor-pointer ${
        isNoAiMode
          ? 'border-2 border-rose-600/70 bg-rose-50 dark:bg-rose-950/45 text-rose-700 dark:text-rose-300 shadow-xs'
          : 'hover:bg-black/5 dark:hover:bg-white/6'
      }`}
    >
      <img
        src={MATRIXEL_LOGO_PATH}
        alt={t('modal.app.logoAlt')}
        className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full object-cover border-2 border-amber-400/70 shadow-sm shrink-0 bg-[#0f172a] ${
          desktopSidebarCollapsed ? '' : 'lg:hidden'
        }`}
      />
      {isNoAiMode ? (
        <div className="min-w-0 flex items-center gap-1.5 text-rose-700 dark:text-rose-300">
          <Ban className="w-4 h-4 shrink-0" />
          <span className="font-display text-[13.5px] sm:text-[15px] font-bold tracking-tight truncate">
            {t('common.noAi')}
          </span>
          <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-80" />
        </div>
      ) : (
        <div className="min-w-0 text-left leading-tight">
          <div className="flex items-center gap-1.5 min-w-0">
            {isCloud ? (
              <Cloud className="w-4 h-4 shrink-0 opacity-90 text-[var(--lumina-accent-text)]" aria-hidden="true" />
            ) : (
              <Home className="w-4 h-4 shrink-0 opacity-90 text-[var(--lumina-accent-text)]" aria-hidden="true" />
            )}
            <span className="font-display text-[13.5px] sm:text-[15px] font-bold tracking-tight text-[#1F1F1F] dark:text-[#F3F4F6] truncate">
              {primaryTitle}
            </span>
            <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-80 text-[#5F6368] dark:text-[#9AA0A6]" />
          </div>
          {secondarySubtitle && (
            <div className="hidden sm:block text-[10.5px] font-medium opacity-85 text-[#5F6368] dark:text-[#9AA0A6] truncate mt-0.5">
              {secondarySubtitle}
            </div>
          )}
        </div>
      )}
    </button>
  );
};