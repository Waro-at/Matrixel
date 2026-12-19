import { ComposerKiRucksackPill } from './ComposerKiRucksackPill';
import type { ComposerCloudMeta } from './ChatComposerTypes';
import type { ComposerTranslateFn } from './ChatComposerTypes';
import React from 'react';
import type { EngineProfile } from '../../types/chat';
import type { ResolvedLocalRouteInfo } from '../../services/llmClient';

export interface ComposerFooterBarProps {
  simpleMode?: boolean;
  isNoAiMode: boolean;
  activeProfile: EngineProfile;
  activeModel: string;
  activeCloudMeta: ComposerCloudMeta;
  activeLocalRoute: ResolvedLocalRouteInfo | null;
  webEnabled: boolean;
  allowArchiveAccess: boolean;
  draftLength?: number;
  attachmentCount?: number;
  onOpenSettings?: () => void;
  t: ComposerTranslateFn;
}

export const ComposerFooterBar: React.FC<ComposerFooterBarProps> = ({
  simpleMode,
  isNoAiMode,
  activeProfile,
  activeModel,
  activeCloudMeta,
  activeLocalRoute,
  webEnabled,
  allowArchiveAccess,
  draftLength = 0,
  attachmentCount = 0,
  onOpenSettings,
  t,
}) => {
  return (
    <>
      {!simpleMode && !isNoAiMode && (
        <div className="mt-1.5 flex flex-wrap items-center justify-center gap-2 text-[11px] text-[#5F6368] dark:text-[#9AA0A6] px-2 text-center">
          <button
            type="button"
            onClick={onOpenSettings}
            className="hover:underline truncate max-w-full"
          >
            {activeCloudMeta
              ? `${activeCloudMeta.providerLabel ?? 'Cloud'} · ${activeCloudMeta.name}${
                  webEnabled ? ` · ${t('composer.footerWebResearch')}` : ''
                } · ${
                  allowArchiveAccess ? t('composer.archiveOnBtn') : t('composer.archiveOffBtn')
                } · ${t('composer.footerCheckAnswers')}`
              : (() => {
                  const displayLocalProfile =
                    activeProfile.name === 'Ollama (Lokal)'
                      ? t('common.ollamaLocal')
                      : activeProfile.name === 'Cloud KI'
                      ? t('common.cloudAi')
                      : activeProfile.name === 'Lokale KI'
                      ? t('common.localAi')
                      : activeProfile.name;
                  const routeLabel =
                    activeLocalRoute?.route === 'fallback'
                      ? ` · ${t('settings.engines.localFallbackBadge')}`
                      : activeLocalRoute?.route === 'primary' || activeProfile.fallbackBaseUrl?.trim()
                      ? ` · ${t('settings.engines.localHomeBadge')}`
                      : '';
                  const archivePart = ` · ${
                    allowArchiveAccess ? t('composer.archiveOnBtn') : t('composer.archiveOffBtn')
                  } · ${t('composer.footerCheckAnswers')}`;
                  return webEnabled
                    ? `${t('composer.footerLocalWeb', {
                        profile: displayLocalProfile,
                        model: activeModel,
                      })}${routeLabel}${archivePart}`
                    : `${t('composer.footerLocalOffline', {
                        profile: displayLocalProfile,
                        model: activeModel,
                      })}${routeLabel}${archivePart}`;
                })()}
          </button>
          <ComposerKiRucksackPill
            activeProfile={activeProfile}
            activeModel={activeModel}
            draftLength={draftLength}
            attachmentCount={attachmentCount}
            webEnabled={webEnabled}
            allowArchiveAccess={allowArchiveAccess}
            label={t('composer.rucksackPillLabel')}
            tooltip={t('composer.rucksackPillTitle')}
          />
        </div>
      )}
    </>
  );
};
