import React from 'react';
import { Ban, Cloud, Home } from 'lucide-react';
import type { AppSettings, EngineProfile, ThinkingMode } from '../../types/chat';
import { getCloudModelCatalogItem } from '../../services/llmClient';
import { formatThinkingModeLabel } from '../../services/memoryService';
import { MATRIXEL_LOGO_PATH } from '../../constants/avatars';
import { localizeModelRole } from '../../i18n/translations';
import { ModelRegistry } from '../../core/models/ModelRegistry';
import { MxPillButton } from '../../core/ui/MxPillButton';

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
      const cleanTitle = ModelRegistry.cleanDisplayName(meta.name || activeProfile.selectedModel);
      const parts: string[] = [meta.providerLabel || 'Cloud'];
      if (meta.category === 'image') {
        parts.push(localizeModelRole(meta.roleLabel, t));
      } else {
        if (meta.supportsTemperature) parts.push(`T ${activeProfile.temperature.toFixed(1)}`);
        if (meta.supportsThinking) parts.push(formatThinkingModeLabel(activeThinkingMode, language));
      }
      return { primaryTitle: cleanTitle, secondarySubtitle: parts.filter(Boolean).join(' · ') };
    }

    const localModel = (activeProfile.selectedModel || '').trim() || 'Lokales Modell';
    const engineLabel = activeProfile.provider === 'ollama' ? 'Ollama' : 'LM Studio';
    const localParts: string[] = [engineLabel];
    if (activeProfile.provider === 'ollama') localParts.push(formatCtxShortLocalized(activeProfile.numCtx));
    localParts.push(`T ${activeProfile.temperature.toFixed(1)}`);
    return { primaryTitle: localModel, secondarySubtitle: localParts.filter(Boolean).join(' · ') };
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
    <MxPillButton
      isHeaderButton
      className="max-w-[180px] sm:max-w-[240px] md:max-w-none"
      hebammeSpot="main-hdr-model"
      active={modelPickerOpen}
      danger={isNoAiMode}
      avatarSrc={MATRIXEL_LOGO_PATH}
      avatarAlt={t('modal.app.logoAlt')}
      hideAvatarOnDesktopExpanded={!desktopSidebarCollapsed}
      title={isNoAiMode ? t('common.noAi') : primaryTitle}
      subtitle={isNoAiMode ? undefined : secondarySubtitle}
      ariaLabel={t('app.modelSelectAria')}
      leadingIcon={
        isNoAiMode ? (
          <Ban className="w-4 h-4" />
        ) : isCloud ? (
          <Cloud className="w-4 h-4 opacity-90 text-[var(--lumina-accent-text)]" />
        ) : (
          <Home className="w-4 h-4 opacity-90 text-[var(--lumina-accent-text)]" />
        )
      }
      onClick={onToggleOpen}
    />
  );
};
