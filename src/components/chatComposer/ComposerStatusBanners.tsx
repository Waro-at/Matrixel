import type { CacheCompressionPrefs, PearlThermalStatus } from '../../utils/cacheManager';
import type { MemoryBlocksLimit } from '../../services/memoryService';
import type { ComposerCloudMeta } from './ChatComposerTypes';
import type { ComposerTranslateFn } from './ChatComposerTypes';
import React from 'react';
import {
  AlertCircle,
  BookOpen,
  Brain,
  ExternalLink,
  FileAudio,
  Loader2,
  Globe,
  Mic,
  Upload,
  X,
} from 'lucide-react';
import { ComposerMemoryLimitPopover } from '.././chat/ComposerMemoryLimitPopover';
import { ComposerKiRucksackPill } from './ComposerKiRucksackPill';
import { ComposerTerminalWarnPill } from './ComposerTerminalWarnPill';
import { terminalBrueckeClient } from '../../modules/terminalBruecke/TerminalBrueckeClient';
import type { Conversation, EngineProfile } from '../../types/chat';
import { setMemoryBlocksLimit } from '../../services/memoryService';
import { setManualHelpActive } from '../../utils/systemManualMemory';
import { formatRecordingDuration, isEmbeddedFrame, type MicIssueKind } from './ChatComposerSpeechAndDraftHelper';
import { p2pSync } from '../../services/p2pSync';
import type { ComposerThinkingSelection, WebSearchDepth } from '../ChatComposer';
import type { ThinkingMode } from '../../types/chat';

export interface ComposerStatusBannersProps {
  fileError: string | null;
  setFileError: React.Dispatch<React.SetStateAction<string | null>>;
  micIssue: MicIssueKind | null;
  setMicIssue: React.Dispatch<React.SetStateAction<MicIssueKind | null>>;
  isListening: boolean;
  isTranscribing: boolean;
  listeningMode: 'webspeech' | 'recorder' | null;
  audioCaptureInputRef: React.RefObject<HTMLInputElement | null>;
  forceRecorderRef: React.MutableRefObject<boolean>;
  recordingSeconds: number;
  startMediaRecorderCapture: (silent?: boolean) => Promise<void>;
  toggleVoice: () => void;
  simpleMode?: boolean;
  isNoAiMode: boolean;
  imageMode: boolean;
  manualHelpOn: boolean;
  warnerPrefs: { archive: boolean; web: boolean; thinking: boolean };
  allowArchiveAccess: boolean;
  onToggleArchive?: () => void;
  webEnabled: boolean;
  webSearchDepth: WebSearchDepth;
  onToggleWeb?: () => void;
  onChangeWebSearch?: (enabled: boolean, depth: WebSearchDepth) => void;
  activeProfile: EngineProfile;
  activeModel: string;
  activeConversation?: Conversation | null;
  draftLength: number;
  attachmentCount: number;
  activeCloudMeta: ComposerCloudMeta;
  effectiveThinkingSelection: ComposerThinkingSelection;
  thinkingModeOptions: Array<{ id: ComposerThinkingSelection; label: string; shortLabel: string; description: string }>;
  onChangeThinkingMode?: (mode: ThinkingMode) => void;
  onChangeThinkingSelection?: (val: ComposerThinkingSelection) => void;
  hebammeActiveSpot?: string | null;
  cachePrefs: CacheCompressionPrefs;
  pearlStatus: PearlThermalStatus;
  isCompressingMemory?: boolean;
  isMemoryLimitPopoverOpen: boolean;
  setIsMemoryLimitPopoverOpen: React.Dispatch<React.SetStateAction<boolean>>;
  memoryBlocksLimit: MemoryBlocksLimit;
  setMemoryBlocksLimitState: React.Dispatch<React.SetStateAction<MemoryBlocksLimit>>;
  onOpenMemoryInspector?: () => void;
  onOpenSettings?: () => void;
  t: ComposerTranslateFn;
}

export const ComposerStatusBanners: React.FC<ComposerStatusBannersProps> = ({

  fileError,
  setFileError,
  micIssue,
  setMicIssue,
  isListening,
  isTranscribing,
  listeningMode,
  audioCaptureInputRef,
  forceRecorderRef,
  recordingSeconds,
  startMediaRecorderCapture,
  toggleVoice,
  simpleMode,
  isNoAiMode,
  imageMode,
  manualHelpOn,
  warnerPrefs,
  allowArchiveAccess,
  onToggleArchive,
  webEnabled,
  webSearchDepth,
  onToggleWeb,
  onChangeWebSearch,
  activeProfile,
  activeModel,
  activeConversation,
  draftLength,
  attachmentCount,
  activeCloudMeta,
  effectiveThinkingSelection,
  thinkingModeOptions,
  onChangeThinkingMode,
  onChangeThinkingSelection,
  hebammeActiveSpot,
  cachePrefs,
  pearlStatus,
  isCompressingMemory,
  isMemoryLimitPopoverOpen,
  setIsMemoryLimitPopoverOpen,
  memoryBlocksLimit,
  setMemoryBlocksLimitState,
  onOpenMemoryInspector,
  onOpenSettings,
  t,
}) => {
  const [, setTermLockRev] = React.useState(0);
  React.useEffect(() => terminalBrueckeClient.abonniere(() => setTermLockRev((r) => r + 1)), []);
  const activeConvId = activeConversation?.id ?? null;
  const showTermWarn = !isNoAiMode && (terminalBrueckeClient.istChatAutopilotFreigegeben(activeConvId) || terminalBrueckeClient.hatEinmalFreigabe);
  return (
    <>
      {fileError && (
        <div className="mb-2 rounded-2xl border border-rose-500/25 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
          <div className="flex items-start justify-between gap-2">
            <span className="leading-relaxed">{fileError}</span>
            <button
              type="button"
              onClick={() => {
                setFileError(null);
                setMicIssue(null);
              }}
              className="rounded-full p-1 hover:bg-rose-500/15 shrink-0"
              aria-label={t('common.close')}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {micIssue && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {micIssue === 'gesture-retry' && (
                <button
                  type="button"
                  onClick={() => {
                    setFileError(null);
                    setMicIssue(null);
                    forceRecorderRef.current = true;
                    void startMediaRecorderCapture(false);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 text-white px-3 py-1.5 text-[11px] font-medium hover:opacity-90 transition-opacity"
                >
                  <Mic className="w-3.5 h-3.5" />
                  <span>{t('composer.recordDirectBtn')}</span>
                </button>
              )}
              {isEmbeddedFrame() && (
                <a
                  href={typeof window !== 'undefined' ? window.location.href : '/'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#1F1F1F] dark:bg-[#E3E3E3] text-white dark:text-[#131314] px-3 py-1.5 text-[11px] font-medium hover:opacity-90 transition-opacity"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{t('composer.openOwnTabBtn')}</span>
                </a>
              )}
              <button
                type="button"
                onPointerDown={() => p2pSync.enterFilePickerOrBackgroundGrace(180_000, true)}
                onClick={() => audioCaptureInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-white/60 dark:bg-black/25 px-3 py-1.5 text-[11px] font-medium text-rose-800 dark:text-rose-200 hover:bg-white/85 dark:hover:bg-black/40 transition-colors"
              >
                <FileAudio className="w-3.5 h-3.5" />
                <span>{t('composer.voiceNoteBtn')}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {(isListening || isTranscribing) && (
        <div className="mb-2 flex items-center justify-between gap-2 rounded-2xl border border-[var(--lumina-accent)]/35 bg-[var(--lumina-accent-soft)]/35 px-3.5 py-2 text-xs text-[#1F1F1F] dark:text-[#E3E3E3]">
          <div className="flex items-center gap-2 min-w-0">
            {isTranscribing ? (
              <Loader2 className="w-3.5 h-3.5 text-[var(--lumina-accent-text)] animate-spin shrink-0" />
            ) : (
              <Mic className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
            )}
            <span className="truncate font-medium">
              {isTranscribing
                ? t('composer.voiceTranscribingBanner')
                : listeningMode === 'recorder'
                ? t('composer.voiceRecorderBanner')
                : t('composer.voiceActiveBanner')}
            </span>
          </div>
          {isListening && (
            <div className="flex items-center gap-2 shrink-0 tabular-nums font-mono">
              <span>{formatRecordingDuration(recordingSeconds)}</span>
              <button
                type="button"
                onClick={toggleVoice}
                className="rounded-lg bg-rose-600 text-white px-2.5 py-1 text-[11px] font-sans font-medium hover:opacity-90"
              >
                {t('composer.stopShort')}
              </button>
            </div>
          )}
        </div>
      )}

      {!simpleMode && isCompressingMemory && (
        <div data-mx-composer="box" className="mb-2 flex items-center gap-2 rounded-2xl border border-black/8 dark:border-white/8 bg-[var(--lumina-surface)] px-3.5 py-1.5 text-xs text-[#5F6368] dark:text-[#9AA0A6]">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--lumina-accent-text)] shrink-0" />
          <span>{t('composer.compressingMemoryBanner')}</span>
        </div>
      )}

      {(() => {
        const isDemoWarn = hebammeActiveSpot === 'main-cmp-warners';
        const canShowWarners = (!simpleMode && !isNoAiMode) || isDemoWarn;
        const showArc = canShowWarners && (isDemoWarn || Boolean(warnerPrefs.archive && allowArchiveAccess && onToggleArchive));
        const showWeb = canShowWarners && (isDemoWarn || Boolean(warnerPrefs.web && webEnabled && !imageMode && activeCloudMeta?.category !== 'image' && (onChangeWebSearch || onToggleWeb)));
        const showWb = false;
        const showThink = canShowWarners && (isDemoWarn || Boolean(warnerPrefs.thinking && activeProfile.provider === 'gemini' && !imageMode && activeCloudMeta?.category !== 'image' && activeCloudMeta?.supportsThinking && (effectiveThinkingSelection === 'medium' || effectiveThinkingSelection === 'high')));
        const showHelpWarn = canShowWarners && manualHelpOn;
        const hasAnyWarner = showTermWarn || showArc || showWeb || showWb || showThink || showHelpWarn;
        const showPearls = !simpleMode && !isNoAiMode && cachePrefs.showComposerPearls;
        const showRucksack = !simpleMode && !isNoAiMode;
        if (!hasAnyWarner && !showPearls && !showRucksack) return null;

        const warnerBtnClass = 'mx-btn h-6 inline-flex items-center gap-1 px-2 text-xs transition-all hover:scale-[1.03] active:scale-95 matrixel-conf-breathe';
        const thinkLvl = thinkingModeOptions.find((o) => o.id === effectiveThinkingSelection)?.shortLabel ?? effectiveThinkingSelection;
        const timeStr = `${Math.floor(pearlStatus.remainingSec / 60)}:${String(pearlStatus.remainingSec % 60).padStart(2, '0')} min`;
        const hitStr = pearlStatus.cachedPct && pearlStatus.cachedPct > 0 ? ` · ⚡ ${pearlStatus.cachedPct}% Cache` : '';
        const pearlTip = isCompressingMemory
          ? t('composer.cachePearlsCompressing')
          : pearlStatus.isWarm
          ? t('composer.cachePearlsWarm', { time: timeStr, lit: pearlStatus.litPearls, hit: hitStr })
          : t('composer.cachePearlsCold', { hit: hitStr });

        return (
          <div className="mb-1.5 px-2 flex flex-wrap items-center justify-between gap-2">
            <div data-hebamme-spot="main-cmp-warners" className="flex flex-wrap items-center gap-1.5">
              {showTermWarn && <ComposerTerminalWarnPill conversationId={activeConvId} />}
              {showArc && (
                <button
                  type="button"
                  data-shape="pill"
                  data-variant="accent-soft"
                  onClick={onToggleArchive}
                  title={t('composer.pillTurnOffTitle', { name: t('composer.pillArchiveActive') })}
                  aria-label={t('composer.pillTurnOffTitle', { name: t('composer.pillArchiveActive') })}
                  className={warnerBtnClass}
                >
                  <BookOpen className="w-3.5 h-3.5 shrink-0" />
                  <X className="w-3 h-3 opacity-75 shrink-0" />
                </button>
              )}
              {showWeb && (
                <button
                  type="button"
                  data-shape="pill"
                  data-variant="accent-soft"
                  onClick={() => {
                    if (onChangeWebSearch) onChangeWebSearch(false, webSearchDepth);
                    else onToggleWeb?.();
                  }}
                  title={t('composer.pillTurnOffTitle', { name: t('composer.pillWebActive') })}
                  aria-label={t('composer.pillTurnOffTitle', { name: t('composer.pillWebActive') })}
                  className={warnerBtnClass}
                >
                  <Globe className="w-3.5 h-3.5 shrink-0" />
                  <X className="w-3 h-3 opacity-75 shrink-0" />
                </button>
              )}
              {showHelpWarn && (
                <button
                  type="button"
                  data-shape="pill"
                  data-variant="accent-soft"
                  onClick={() => setManualHelpActive(false)}
                  title="Matrixel-Handbuch im Prompt aktiv – klicken zum Ausschalten"
                  className={warnerBtnClass}
                >
                  <span className="text-xs font-extrabold leading-none">?</span>
                  <X className="w-3 h-3 opacity-75" />
                </button>
              )}
              {showThink && (
                <button
                  type="button"
                  data-shape="pill"
                  data-variant="accent-soft"
                  onClick={() => {
                    if (onChangeThinkingSelection) onChangeThinkingSelection('auto');
                    else onChangeThinkingMode?.('auto');
                  }}
                  title={t('composer.pillTurnOffTitle', { name: t('composer.pillThinkingActive', { level: thinkLvl }) })}
                  aria-label={t('composer.pillTurnOffTitle', { name: t('composer.pillThinkingActive', { level: thinkLvl }) })}
                  className={warnerBtnClass}
                >
                  <Brain className="w-3.5 h-3.5 shrink-0" />
                  <X className="w-3 h-3 opacity-75 shrink-0" />
                </button>
              )}
            </div>

            {(showPearls || showRucksack) && (
              <div className="ml-auto inline-flex items-center gap-1.5">
                {showRucksack && (
                  <ComposerKiRucksackPill
                    activeProfile={activeProfile}
                    activeModel={activeModel}
                    activeConversation={activeConversation}
                    draftLength={draftLength}
                    attachmentCount={attachmentCount}
                    webEnabled={webEnabled}
                    allowArchiveAccess={allowArchiveAccess}
                    label={t('composer.rucksackPillLabel')}
                    tooltip={t('composer.rucksackPillTitle')}
                  />
                )}
                {showPearls && (
                  <div className="relative inline-flex items-center">
                <button
                  type="button"
                  data-hebamme-spot="main-cmp-pearls"
                  data-shape="pill"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setIsMemoryLimitPopoverOpen((v: boolean) => !v);
                  }}
                  title={pearlTip}
                  aria-label={pearlTip}
                  className="mx-btn whitespace-nowrap h-6 inline-flex items-center gap-1 px-2.5 py-0.5 transition-all active:scale-95"
                >
                  <span className="whitespace-nowrap inline-flex items-center gap-[3px]" aria-hidden="true">
                    {Array.from({ length: pearlStatus.totalPearls }).map((_, idx) => {
                      const isLit = pearlStatus.isWarm && idx < pearlStatus.litPearls;
                      return (
                        <span
                          key={idx}
                          style={isLit || isCompressingMemory ? { backgroundColor: 'var(--lumina-accent)' } : undefined}
                          className={`w-1.5 h-1.5 rounded-full transition-all duration-500 ${
                            isCompressingMemory
                              ? 'animate-pulse opacity-85'
                              : isLit
                              ? pearlStatus.isCoolingSoon
                                ? 'opacity-65 animate-pulse'
                                : 'opacity-95 shadow-[0_0_4px_var(--lumina-accent)]'
                              : 'bg-black/15 dark:bg-white/18 opacity-55'
                          }`}
                        />
                      );
                    })}
                  </span>
                  {pearlStatus.isWarm && pearlStatus.cachedPct !== undefined && pearlStatus.cachedPct > 0 && (
                    <span className="whitespace-nowrap ml-0.5 text-[9.5px] font-mono font-semibold tabular-nums leading-none text-[var(--lumina-accent-text)]">
                      ⚡{pearlStatus.cachedPct}%
                    </span>
                  )}
                  <span className="ml-1 text-[10px] font-bold tracking-tight whitespace-nowrap shrink-0">
                    · {memoryBlocksLimit === 'all' ? 'Alle' : memoryBlocksLimit} ▾
                  </span>
                </button>
                {isMemoryLimitPopoverOpen && (
                  <ComposerMemoryLimitPopover
                    memoryBlocksLimit={memoryBlocksLimit}
                    onSelectLimit={(opt) => {
                      setMemoryBlocksLimit(opt);
                      setMemoryBlocksLimitState(opt);
                    }}
                    onClose={() => setIsMemoryLimitPopoverOpen(false)}
                    onOpenMemoryInspector={onOpenMemoryInspector}
                  />
                )}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })()}

    </>
  );
};
