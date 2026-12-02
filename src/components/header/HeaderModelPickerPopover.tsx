import React from 'react';
import {
  Ban,
  Brain,
  Check,
  ChevronDown,
  Cloud,
  Cpu,
  Download,
  Folder,
  KeyRound,
  Lock,
  Menu,
  Moon,
  Palette,
  PanelLeftOpen,
  Plus,
  RefreshCw,
  RotateCcw,
  Settings,
  ShieldCheck,
  Sparkles,
  Star,
  Sun,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import type {
  ActivityStep,
  AppSettings,
  Attachment,
  ChatMessage,
  CloudProvidersHealth,
  CloudUser,
  ColorPaletteId,
  Conversation,
  ConversationMemory,
  EngineProfile,
  MemorySummaryBlock,
  RecalledRangeMetadata,
  ResolvedThinkingTier,
  SyncProvider,
  ThinkingDepth,
  ThinkingMode,
  ThinkingRoutedBy,
} from '../../types/chat';
import {
  checkCloudHealth,
  clearLocalRouteCache,
  CONTEXT_WINDOW_OPTIONS,
  DEFAULT_PROFILES,
  discoverLocalModels,
  fetchCloudProviderModels,
  formatNumCtxShort,
  GEMINI_CLOUD_MODELS,
  getActiveLocalRouteInfo,
  getCloudModelCatalogItem,
  getCloudModelDefaultThinking,
  getEnabledCloudModelsList,
  getModelDefaults,
  isCloudProviderConfigured,
  loadWolConfig,
  OLLAMA_FALLBACK_URL_STORAGE_KEY,
  OLLAMA_PRIMARY_URL_STORAGE_KEY,
  parseCloudModelKey,
  streamChatCompletion,
  subscribeLocalRouteChange,
  subscribeWolConfigChange,
  triggerWakePc,
  type ResolvedLocalRouteInfo,
  type WolConfig,
} from '../../services/llmClient';
import {
  adjustMemoryForDeletedMessage,
  analyzeArchiveRecallDemand,
  buildMemoryPayload,
  classifyThinkingRoute,
  compressMemoryChunk,
  createDefaultMemory,
  ensureMessageIndices,
  formatResolvedThinkingShort,
  formatThinkingModeLabel,
  getNextChunkToCompress,
  getUncompressedMessages,
  hasGlobalMemoryContent,
  loadGlobalMemory,
  mapTierToThinkingDepth,
  recalcLastCompressedIndex,
  saveGlobalMemory,
  subscribeGlobalMemoryChange,
  truncateMemoryAfterIndex,
  type GlobalCrossChatMemory,
} from '../../services/memoryService';
import {
  clearDefaultAi,
  isSameDefaultAi,
  loadDefaultAi,
  normalizeDefaultAiModel,
  saveDefaultAi,
  type DefaultAiConfig,
} from '../../constants/defaultAi';
import {
  getLocalizedDefaultSystemPrompt,
  isDefaultSystemPrompt,
  localizeModelCapability,
  localizeModelContext,
  localizeModelRole,
  localizeModelSpeed,
  localizeModelTagline,
  localizePaletteName,
  localizePaletteSubtitle,
} from '../../i18n/translations';

export interface HeaderModelPickerPopoverProps {
  activeConversation: Conversation | null | undefined;
  activeProfile: EngineProfile;
  activeThinkingMode: any;
  baseDefaultProfile: any;
  chatParamSnapshot: any;
  chatParamsHighlightTimerRef: any;
  chatParamsHighlighted: any;
  chatParamsSectionRef: any;
  cloudCategoryFilter: any;
  cloudHealth: CloudProvidersHealth;
  defaultAi: any;
  defaultAiToast: any;
  fetchingGeminiLive: any;
  formatCtxShortLocalized: any;
  formatProfileDisplayName: any;
  geminiConfigured: any;
  geminiLiveError: any;
  handleActivateLiveOrManualGeminiModel: any;
  handleChangeChatNumCtx: any;
  handleChangeChatTemperature: any;
  handleChangeThinkingMode: any;
  handleClearDefaultAi: any;
  handleLoadLiveGeminiModels: any;
  handleResetChatParamsToDefault: any;
  handleSaveCurrentAsModelDefault: any;
  handleSelectEngineProfile: any;
  handleSelectModel: any;
  handleSelectNoAiMode: any;
  handleSetDefaultAi: any;
  isNoAiMode: any;
  language: any;
  liveGeminiModels: Array<{ id: string; name: string; contextLength?: number; description?: string }>;
  localRouteVersion: any;
  locale: any;
  manualGeminiId: any;
  openSettings: any;
  profiles: EngineProfile[];
  savedDefaultToast: any;
  setChatParamsHighlighted: any;
  setCloudCategoryFilter: any;
  setLiveGeminiModels: any;
  setManualGeminiId: any;
  setModelPickerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setShowManualGeminiInput: React.Dispatch<React.SetStateAction<boolean>>;
  settings: AppSettings;
  showManualGeminiInput: any;
  t: any;
}

export function HeaderModelPickerPopover({ activeConversation, activeProfile, activeThinkingMode, baseDefaultProfile, chatParamSnapshot, chatParamsHighlightTimerRef, chatParamsHighlighted, chatParamsSectionRef, cloudCategoryFilter, cloudHealth, defaultAi, defaultAiToast, fetchingGeminiLive, formatCtxShortLocalized, formatProfileDisplayName, geminiConfigured, geminiLiveError, handleActivateLiveOrManualGeminiModel, handleChangeChatNumCtx, handleChangeChatTemperature, handleChangeThinkingMode, handleClearDefaultAi, handleLoadLiveGeminiModels, handleResetChatParamsToDefault, handleSaveCurrentAsModelDefault, handleSelectEngineProfile, handleSelectModel, handleSelectNoAiMode, handleSetDefaultAi, isNoAiMode, language, liveGeminiModels, localRouteVersion, locale, manualGeminiId, openSettings, profiles, savedDefaultToast, setChatParamsHighlighted, setCloudCategoryFilter, setLiveGeminiModels, setManualGeminiId, setModelPickerOpen, setShowManualGeminiInput, settings, showManualGeminiInput, t }: HeaderModelPickerPopoverProps) {
  return (
                <div className="absolute left-2 right-2 sm:left-0 sm:right-auto top-full mt-1.5 sm:w-[26rem] max-w-[calc(100vw-1rem)] max-h-[75vh] overflow-y-auto rounded-2xl bg-[var(--lumina-surface-elevated)] border border-black/10 dark:border-white/10 shadow-2xl p-2.5 z-50 space-y-2.5">
                  {/* First Entry: Red "🚫 Keine KI" option */}
                  <button
                    type="button"
                    onClick={handleSelectNoAiMode}
                    className={`w-full min-h-[42px] flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-colors ${
                      isNoAiMode
                        ? 'border-rose-500/60 bg-rose-500/15 text-rose-700 dark:text-rose-300'
                        : 'border-rose-500/35 bg-rose-500/8 hover:bg-rose-500/14 text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Ban className="w-4 h-4 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">
                          {t('common.noAiBadge')}
                        </div>
                        <div className="text-[10px] opacity-85 truncate">
                          {t('app.noAiOptionSubtitle')}
                        </div>
                      </div>
                    </div>
                    {isNoAiMode && <Check className="w-4 h-4 shrink-0" />}
                  </button>

                  {/* Engine Tabs */}
                  <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[var(--lumina-surface)] border border-black/6 dark:border-white/6">
                    {profiles.map((p) => {
                      const isSelected = !isNoAiMode && p.id === activeProfile.id;
                      const shortLabel =
                        p.provider === 'gemini'
                          ? t('common.cloudAi')
                          : p.id === 'ollama-local'
                          ? t('modal.engine.ollamaShort')
                          : t('modal.engine.lmStudioShort');
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => handleSelectEngineProfile(p.id)}
                          className={`min-h-[34px] rounded-lg px-2 py-1 text-xs font-medium transition-colors truncate ${
                            isSelected
                              ? 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-soft-fg)] shadow-xs'
                              : 'text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3]'
                          }`}
                        >
                          {shortLabel}
                        </button>
                      );
                    })}
                  </div>

                  {/* Quick Standard-KI bar inside picker */}
                  {!isNoAiMode && (() => {
                    const isPickerModelDefault = isSameDefaultAi(
                      defaultAi,
                      activeProfile.id,
                      activeProfile.selectedModel
                    );
                    return (
                      <div className="flex items-center justify-between gap-2 rounded-xl bg-[var(--lumina-surface)] border border-black/6 dark:border-white/6 px-2.5 py-1.5">
                        <span className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] truncate">
                          {defaultAiToast
                            ? t('app.defaultAiSavedToast')
                            : isPickerModelDefault
                            ? t('app.activeIsDefaultAi')
                            : t('app.saveForNewChats')}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            if (isPickerModelDefault) {
                              handleClearDefaultAi();
                            } else {
                              handleSetDefaultAi(activeProfile.id, activeProfile.selectedModel);
                            }
                          }}
                          className={`min-h-[28px] inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors shrink-0 ${
                            isPickerModelDefault
                              ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              : 'bg-[var(--lumina-accent-soft)]/70 hover:bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-soft-fg)]'
                          }`}
                        >
                          <Star
                            className={`w-3 h-3 ${
                              isPickerModelDefault ? 'fill-current text-amber-500' : ''
                            }`}
                          />
                          <span>
                            {isPickerModelDefault
                              ? t('settings.engines.defaultAiIsActive')
                              : t('settings.engines.defaultAiSetBtn')}
                          </span>
                        </button>
                      </div>
                    );
                  })()}

                  {isNoAiMode ? (
                    <div className="rounded-xl border border-rose-500/25 bg-rose-500/[0.06] px-3 py-2.5 text-xs text-rose-700 dark:text-rose-300 space-y-1">
                      <div className="font-semibold">{t('app.noAiActiveBoxTitle')}</div>
                      <p className="text-[11px] opacity-85 leading-snug">
                        {t('app.noAiActiveBoxDesc')}
                      </p>
                    </div>
                  ) : activeProfile.provider === 'gemini' ? (() => {
                    const enabledCloudList = getEnabledCloudModelsList(
                      settings.enabledCloudModels,
                      settings.customCloudModels,
                      activeProfile.selectedModel
                    );
                    const showCategoryTabs = enabledCloudList.length > 6;
                    const filteredCloudList = showCategoryTabs
                      ? enabledCloudList.filter(
                          (m) =>
                            cloudCategoryFilter === 'all' || m.category === cloudCategoryFilter
                        )
                      : enabledCloudList;
                    const selectedCloudMeta = getCloudModelCatalogItem(
                      activeProfile.selectedModel,
                      settings.customCloudModels
                    );
                    const showCloudParams =
                      selectedCloudMeta.category !== 'image' &&
                      (selectedCloudMeta.supportsThinking ||
                        selectedCloudMeta.supportsTemperature);

                    return (
                    <div className="space-y-2.5">
                      {/* Quick Category Filter (only when user enabled > 6 Cloud models) */}
                      {showCategoryTabs && (
                        <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-black/4 dark:bg-white/5">
                          {(
                            [
                              { id: 'all', label: t('settings.engines.catAll') },
                              { id: 'text', label: t('settings.engines.catText') },
                              { id: 'reasoning', label: t('app.catProShort') },
                              { id: 'image', label: t('settings.engines.catImage') },
                            ] as const
                          ).map((tab) => (
                            <button
                              key={tab.id}
                              type="button"
                              onClick={() => setCloudCategoryFilter(tab.id)}
                              className={`min-h-[30px] rounded-lg px-1.5 py-1 text-[11px] font-medium whitespace-nowrap truncate transition-colors ${
                                cloudCategoryFilter === tab.id
                                  ? 'bg-[var(--lumina-surface-elevated)] text-[#1F1F1F] dark:text-[#E3E3E3] shadow-xs'
                                  : 'text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3]'
                              }`}
                            >
                              {tab.label}
                            </button>
                          ))}
                        </div>
                      )}

                      {/* Quick Gemini Live-Liste & Manual Model ID */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-1.5">
                          <button
                            type="button"
                            disabled={!cloudHealth.geminiConfigured || fetchingGeminiLive}
                            onClick={() => void handleLoadLiveGeminiModels()}
                            className="min-h-[30px] inline-flex items-center gap-1.5 rounded-lg border border-black/10 dark:border-white/10 bg-[var(--lumina-surface)] px-2.5 py-1 text-[11px] font-medium text-[#1F1F1F] dark:text-[#E3E3E3] hover:border-[var(--lumina-accent)] disabled:opacity-40 disabled:pointer-events-none transition-colors"
                            title={
                              cloudHealth.geminiConfigured
                                ? t('app.loadGeminiLiveTitle')
                                : t('app.enterGeminiKeyFirst')
                            }
                          >
                            <RefreshCw
                              className={`w-3 h-3 ${fetchingGeminiLive ? 'animate-spin' : ''}`}
                            />
                            <span>
                              {liveGeminiModels.length > 0
                                ? t('app.reloadGeminiLive', { count: liveGeminiModels.length })
                                : t('app.loadGeminiLive')}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setShowManualGeminiInput((prev) => !prev)}
                            className={`min-h-[30px] inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors ${
                              showManualGeminiInput
                                ? 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-soft-fg)]'
                                : 'text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/6 hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3]'
                            }`}
                            title={t('app.modelIdBtn')}
                          >
                            <Plus className="w-3 h-3" />
                            <span>{t('app.modelIdBtn')}</span>
                          </button>
                        </div>

                        {showManualGeminiInput && (
                          <div className="flex gap-1.5">
                            <input
                              type="text"
                              value={manualGeminiId}
                              onChange={(e) => setManualGeminiId(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleActivateLiveOrManualGeminiModel(manualGeminiId);
                                  setManualGeminiId('');
                                  setShowManualGeminiInput(false);
                                }
                              }}
                              placeholder={t('modal.app.manualGeminiPlaceholder')}
                              className="flex-1 min-h-[32px] rounded-lg border border-black/12 dark:border-white/12 bg-[var(--lumina-surface)] px-2.5 text-[11px] font-mono text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
                            />
                            <button
                              type="button"
                              disabled={!manualGeminiId.trim()}
                              onClick={() => {
                                handleActivateLiveOrManualGeminiModel(manualGeminiId);
                                setManualGeminiId('');
                                setShowManualGeminiInput(false);
                              }}
                              className="min-h-[32px] rounded-lg bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] px-2.5 text-[11px] font-medium hover:opacity-90 disabled:opacity-40 shrink-0"
                            >
                              {t('common.choose')}
                            </button>
                          </div>
                        )}

                        {geminiLiveError && (
                          <div className="rounded-lg bg-rose-500/10 border border-rose-500/20 px-2.5 py-1.5 text-[11px] text-rose-700 dark:text-rose-300">
                            {geminiLiveError}
                          </div>
                        )}

                        {liveGeminiModels.length > 0 && (
                          <div className="rounded-xl border border-black/8 dark:border-white/8 bg-[var(--lumina-surface)] p-2 space-y-1">
                            <div className="flex items-center justify-between text-[10px] font-medium text-[#5F6368] dark:text-[#9AA0A6] px-1">
                              <span>
                                {t('app.liveFromGeminiHeader', { count: liveGeminiModels.length })}
                              </span>
                              <button
                                type="button"
                                onClick={() => setLiveGeminiModels([])}
                                className="hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3]"
                              >
                                {t('settings.data.dangerCollapse')}
                              </button>
                            </div>
                            <div className="max-h-36 overflow-y-auto divide-y divide-black/6 dark:divide-white/6">
                              {liveGeminiModels.map((gm) => {
                                const isChosenLive = activeProfile.selectedModel === gm.id;
                                return (
                                  <button
                                    key={gm.id}
                                    type="button"
                                    onClick={() => {
                                      handleActivateLiveOrManualGeminiModel(gm.id, gm.name);
                                      setModelPickerOpen(false);
                                    }}
                                    className={`w-full flex items-center justify-between gap-2 px-1.5 py-1.5 text-left rounded-lg text-[11px] transition-colors ${
                                      isChosenLive
                                        ? 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-soft-fg)] font-semibold'
                                        : 'hover:bg-black/5 dark:hover:bg-white/6'
                                    }`}
                                  >
                                    <span className="font-mono truncate">{gm.id}</span>
                                    {isChosenLive && <Check className="w-3.5 h-3.5 shrink-0" />}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Enabled Cloud Model List (Quick Switcher) */}
                      <div className="space-y-1 max-h-60 overflow-y-auto pr-0.5">
                        {filteredCloudList.map((m) => {
                          const isChosen = activeProfile.selectedModel === m.id;
                          const baseCloudProfile =
                            profiles.find((p) => p.id === activeProfile.id) ?? baseDefaultProfile;
                          const modelDefs = getModelDefaults(baseCloudProfile, m.id);
                          const defaultThinking =
                            getCloudModelDefaultThinking(baseCloudProfile, m.id) ?? 'auto';
                          const isImageModel = m.category === 'image';
                          const providerReady = isCloudProviderConfigured(
                            cloudHealth,
                            m.provider ?? 'gemini'
                          );
                          const hasThinkingOverride =
                            !isImageModel &&
                            Boolean(m.supportsThinking) &&
                            isChosen &&
                            activeThinkingMode !== defaultThinking;
                          const hasTempOverride =
                            !isImageModel &&
                            Boolean(m.supportsTemperature) &&
                            isChosen &&
                            Math.abs(activeProfile.temperature - modelDefs.temperature) > 0.01;
                          const hasParamGear =
                            !isImageModel &&
                            Boolean(m.supportsThinking || m.supportsTemperature);

                          const metaParts = [
                            localizeModelContext(m.contextLabel, t),
                            localizeModelSpeed(m.speedLabel, t),
                          ];
                          if (isImageModel) {
                            metaParts.push(
                              ...m.capabilities
                                .slice(0, 2)
                                .map((cap) => localizeModelCapability(cap, t))
                            );
                          } else {
                            if (m.supportsThinking) {
                              metaParts.push(
                                hasThinkingOverride
                                  ? t('modal.app.chatThinkingOverride', {
                                      mode: formatThinkingModeLabel(activeThinkingMode, language),
                                    })
                                  : `${t('common.standard')}: ${formatThinkingModeLabel(defaultThinking, language)}`
                              );
                            }
                            if (m.supportsTemperature) {
                              metaParts.push(
                                hasTempOverride
                                  ? t('modal.app.chatTempOverride', {
                                      temp: activeProfile.temperature.toFixed(1),
                                    })
                                  : `T ${modelDefs.temperature.toFixed(1)}`
                              );
                            }
                          }
                          if (!providerReady) {
                            metaParts.push(t('settings.engines.keyMissing'));
                          }

                          return (
                            <div
                              key={m.id}
                              className={`w-full min-h-[54px] flex items-center justify-between gap-1 rounded-xl transition-colors ${
                                isChosen
                                  ? 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-soft-fg)]'
                                  : 'hover:bg-black/5 dark:hover:bg-white/6'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  handleSelectModel(activeProfile.id, m.id);
                                  setModelPickerOpen(false);
                                }}
                                className="flex-1 min-w-0 flex items-start justify-between gap-2 px-2.5 py-2 text-left"
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="text-xs font-semibold truncate">
                                      {m.name}
                                    </span>
                                    <span className="text-[10px] font-medium opacity-75 shrink-0">
                                      · {m.providerLabel ?? t('modal.provider.geminiShort')} ·{' '}
                                      {localizeModelRole(m.roleLabel, t)}
                                    </span>
                                    {m.recommended && (
                                      <span className="text-[10px] font-medium text-[var(--lumina-accent-text)] shrink-0">
                                        · {t('common.recommended')}
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] opacity-80 line-clamp-1 mt-0.5">
                                    {localizeModelTagline(m, t)}
                                  </div>
                                  <div
                                    className={`text-[10px] font-mono tabular-nums truncate mt-0.5 ${
                                      !providerReady ? 'text-amber-600 dark:text-amber-400' : 'opacity-75'
                                    }`}
                                  >
                                    {metaParts.join(' · ')}
                                  </div>
                                </div>
                                {isChosen && <Check className="w-4 h-4 shrink-0 mt-0.5" />}
                              </button>

                              {(() => {
                                const isStdItem = isSameDefaultAi(
                                  defaultAi,
                                  activeProfile.id,
                                  m.id
                                );
                                return (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (isStdItem) {
                                        handleClearDefaultAi();
                                      } else {
                                        handleSetDefaultAi(activeProfile.id, m.id);
                                      }
                                    }}
                                    className={`${
                                      hasParamGear ? '' : 'mr-1.5 '
                                    }min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg transition-colors shrink-0 ${
                                      isStdItem
                                        ? 'text-amber-500 dark:text-amber-400 bg-amber-500/12'
                                        : 'hover:bg-black/8 dark:hover:bg-white/10 opacity-75 hover:opacity-100'
                                    }`}
                                    title={
                                      isStdItem
                                        ? t('app.modelIsDefaultTooltip', { name: m.name })
                                        : t('app.setModelAsDefaultTooltip', { name: m.name })
                                    }
                                    aria-label={
                                      isStdItem
                                        ? t('app.modelIsDefaultTooltip', { name: m.name })
                                        : t('app.setModelAsDefaultTooltip', { name: m.name })
                                    }
                                    aria-pressed={isStdItem}
                                  >
                                    <Star className={`w-3.5 h-3.5 ${isStdItem ? 'fill-current' : ''}`} />
                                  </button>
                                );
                              })()}

                              {hasParamGear && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    handleSelectModel(activeProfile.id, m.id);
                                    setChatParamsHighlighted(true);
                                    if (chatParamsHighlightTimerRef.current !== null) {
                                      window.clearTimeout(chatParamsHighlightTimerRef.current);
                                    }
                                    chatParamsHighlightTimerRef.current = window.setTimeout(() => {
                                      setChatParamsHighlighted(false);
                                      chatParamsHighlightTimerRef.current = null;
                                    }, 1200);
                                    window.requestAnimationFrame(() => {
                                      chatParamsSectionRef.current?.scrollIntoView({
                                        behavior: 'smooth',
                                        block: 'nearest',
                                      });
                                    });
                                  }}
                                  className="mr-1.5 min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg hover:bg-black/8 dark:hover:bg-white/10 transition-colors shrink-0"
                                  title={t('app.modelParamsGearTitle', { name: m.name })}
                                  aria-label={t('app.modelParamsGearTitle', { name: m.name })}
                                >
                                  <Settings className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {/* Per-Chat Thinking & Temperature Control with Undo & Save-as-Default */}
                      {showCloudParams && (() => {
                        const baseCloudProf =
                          profiles.find((p) => p.id === activeProfile.id) ?? baseDefaultProfile;
                        const modelDefs = getModelDefaults(
                          baseCloudProf,
                          activeProfile.selectedModel
                        );
                        const defaultThinking =
                          getCloudModelDefaultThinking(
                            baseCloudProf,
                            activeProfile.selectedModel
                          ) ?? 'auto';
                        const maxTemp = selectedCloudMeta.provider === 'anthropic' ? 1.0 : 1.5;
                        const clampedTemp = Math.min(maxTemp, activeProfile.temperature);
                        const snapshot =
                          chatParamSnapshot &&
                          chatParamSnapshot.profileId === activeProfile.id &&
                          chatParamSnapshot.model === activeProfile.selectedModel
                            ? chatParamSnapshot
                            : {
                                profileId: activeProfile.id,
                                model: activeProfile.selectedModel,
                                temperature: modelDefs.temperature,
                                numCtx: modelDefs.numCtx,
                                thinkingMode: defaultThinking,
                              };
                        const canUndoThinking =
                          Boolean(selectedCloudMeta.supportsThinking) &&
                          Boolean(snapshot.thinkingMode) &&
                          activeThinkingMode !== snapshot.thinkingMode;
                        const canUndoTemp =
                          Boolean(selectedCloudMeta.supportsTemperature) &&
                          Math.abs(activeProfile.temperature - snapshot.temperature) > 0.01;
                        const differsFromDefault =
                          (Boolean(selectedCloudMeta.supportsThinking) &&
                            activeThinkingMode !== defaultThinking) ||
                          (Boolean(selectedCloudMeta.supportsTemperature) &&
                            Math.abs(activeProfile.temperature - modelDefs.temperature) > 0.01);

                        const thinkingOptions: Array<{ id: ThinkingMode; label: string }> = [
                          { id: 'auto', label: t('composer.thinkingShortAuto') },
                          { id: 'off_min', label: t('composer.thinkingShortOff') },
                          { id: 'medium', label: t('composer.thinkingShortMedium') },
                          { id: 'high', label: t('composer.thinkingShortHigh') },
                        ];

                        return (
                          <div
                            ref={chatParamsSectionRef}
                            className={`pt-2.5 border-t border-black/8 dark:border-white/8 px-1.5 pb-1 space-y-2 rounded-xl transition-colors ${
                              chatParamsHighlighted
                                ? 'bg-[var(--lumina-accent-soft)]/25'
                                : ''
                            }`}
                          >
                            <div className="space-y-0.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[11px] font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] truncate">
                                  {activeConversation
                                    ? t('app.paramsForThisChat', { name: selectedCloudMeta.name })
                                    : t('app.paramsForNewChat', { name: selectedCloudMeta.name })}
                                </span>
                                {canUndoThinking && snapshot.thinkingMode && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleChangeThinkingMode(snapshot.thinkingMode!)
                                    }
                                    className="p-1 rounded-lg text-[var(--lumina-accent-text)] hover:bg-black/6 dark:hover:bg-white/10 transition-colors shrink-0"
                                    title={t('app.restoreSavedValue', {
                                      value: formatThinkingModeLabel(snapshot.thinkingMode, language),
                                    })}
                                    aria-label={t('common.undo')}
                                  >
                                    <RotateCcw className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                              <p className="text-[10px] text-[#5F6368] dark:text-[#9AA0A6] leading-snug">
                                {t('app.paramsPerChatHint')}
                              </p>
                            </div>

                            {selectedCloudMeta.supportsThinking && (
                              <div className="space-y-1">
                                <div className="flex items-center justify-between text-[11px]">
                                  <span className="text-[#444746] dark:text-[#C4C7C5]">
                                    {t('settings.engines.thinkingLabel')}
                                  </span>
                                  <span className="font-mono font-semibold text-[var(--lumina-accent-text)]">
                                    {thinkingOptions.find((o) => o.id === activeThinkingMode)?.label ?? t('composer.thinkingShortAuto')}
                                  </span>
                                </div>
                                <p className="text-[10px] text-[#5F6368] dark:text-[#9AA0A6] leading-snug">
                                  {t('settings.engines.thinkingHint')}
                                </p>
                              <div
                                className={`grid gap-1 ${
                                  thinkingOptions.length === 4 ? 'grid-cols-4' : 'grid-cols-3'
                                }`}
                              >
                                {thinkingOptions.map((opt) => (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => handleChangeThinkingMode(opt.id)}
                                    className={`min-h-[32px] rounded-lg border text-[11px] font-medium transition-colors ${
                                      activeThinkingMode === opt.id
                                        ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)]/50 text-[#1F1F1F] dark:text-[#E3E3E3]'
                                        : 'border-black/10 dark:border-white/10 text-[#5F6368] dark:text-[#9AA0A6]'
                                    }`}
                                  >
                                    {opt.label}
                                  </button>
                                ))}
                              </div>
                              </div>
                            )}

                            {selectedCloudMeta.supportsTemperature && (
                              <div className="space-y-1">
                                <div className="flex items-center justify-between text-[11px]">
                                  <span className="text-[#444746] dark:text-[#C4C7C5]">
                                    {t('app.temperatureShort')}
                                  </span>
                                  <div className="flex items-center gap-1.5">
                                    {canUndoTemp && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleChangeChatTemperature(snapshot.temperature)
                                        }
                                        className="p-1 rounded-lg text-[var(--lumina-accent-text)] hover:bg-black/6 dark:hover:bg-white/10 transition-colors"
                                        title={t('app.restoreSavedValue', {
                                          value: snapshot.temperature.toFixed(1),
                                        })}
                                        aria-label={t('common.undo')}
                                      >
                                        <RotateCcw className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                    <span className="font-mono font-semibold tabular-nums text-[var(--lumina-accent-text)]">
                                      {clampedTemp.toFixed(1)}
                                    </span>
                                  </div>
                                </div>
                                <input
                                  type="range"
                                  min={0}
                                  max={maxTemp}
                                  step={0.1}
                                  value={clampedTemp}
                                  onChange={(e) =>
                                    handleChangeChatTemperature(Number(e.target.value))
                                  }
                                  className="w-full accent-[var(--lumina-accent)] cursor-pointer"
                                />
                              </div>
                            )}

                            <div className="flex items-center justify-between gap-2 pt-0.5">
                              <button
                                type="button"
                                disabled={!differsFromDefault}
                                onClick={handleResetChatParamsToDefault}
                                className="min-h-[30px] inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium border border-black/10 dark:border-white/10 text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/6 disabled:opacity-40 disabled:pointer-events-none transition-colors"
                                title={t('app.resetToModelDefaultTitle')}
                              >
                                <RotateCcw className="w-3 h-3 shrink-0" />
                                <span>
                                  {t('common.standard')} (
                                  {selectedCloudMeta.supportsThinking
                                    ? formatThinkingModeLabel(defaultThinking, language)
                                    : `T ${modelDefs.temperature.toFixed(1)}`}
                                  )
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={handleSaveCurrentAsModelDefault}
                                className="min-h-[30px] rounded-lg px-2 py-1 text-[11px] font-medium bg-[var(--lumina-accent-soft)]/70 hover:bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-soft-fg)] transition-colors"
                              >
                                {savedDefaultToast
                                  ? t('app.savedCheck')
                                  : t('settings.engines.saveAsDefault')}
                              </button>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                    );
                  })() : (
                    <div className="space-y-2.5">
                      <div className="space-y-1.5">
                        {(() => {
                          void localRouteVersion;
                          const routeInfo: ResolvedLocalRouteInfo | null =
                            getActiveLocalRouteInfo(activeProfile.id);
                          const displayUrl = routeInfo?.url || activeProfile.baseUrl;
                          const routeBadge =
                            routeInfo?.route === 'fallback'
                              ? t('settings.engines.localFallbackBadge')
                              : routeInfo?.route === 'primary' || activeProfile.fallbackBaseUrl?.trim()
                              ? t('settings.engines.localHomeBadge')
                              : '';
                          return (
                            <div className="px-2 flex flex-wrap items-center justify-between gap-1 text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                              <span className="truncate">
                                {formatProfileDisplayName(activeProfile)} · {displayUrl}
                              </span>
                              {routeBadge && (
                                <span
                                  className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] ${
                                    routeInfo?.route === 'fallback'
                                      ? 'bg-sky-500/12 text-sky-700 dark:text-sky-300'
                                      : 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                                  }`}
                                >
                                  {routeBadge}
                                </span>
                              )}
                            </div>
                          );
                        })()}
                        {activeProfile.discoveredModels.length > 0 ? (
                          <div className="space-y-1 max-h-44 overflow-y-auto">
                            {activeProfile.discoveredModels.map((m) => {
                              const isChosen = activeProfile.selectedModel === m.id;
                              const modelDefs = getModelDefaults(activeProfile, m.id);
                              const hasChatOverride =
                                isChosen &&
                                (Math.abs(activeProfile.temperature - modelDefs.temperature) > 0.01 ||
                                  (activeProfile.provider === 'ollama' &&
                                    activeProfile.numCtx !== modelDefs.numCtx));
                              return (
                                <div
                                  key={m.id}
                                  className={`w-full min-h-[40px] flex items-center justify-between gap-1 rounded-xl transition-colors ${
                                    isChosen
                                      ? 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-soft-fg)]'
                                      : 'hover:bg-black/5 dark:hover:bg-white/6'
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={() => {
                                      handleSelectModel(activeProfile.id, m.id);
                                      setModelPickerOpen(false);
                                    }}
                                    className="flex-1 min-w-0 flex items-center justify-between gap-2 px-2.5 py-1.5 text-left"
                                  >
                                    <div className="min-w-0 flex-1">
                                      <div className="text-xs font-mono truncate">{m.name}</div>
                                      <div className="text-[10px] font-mono tabular-nums opacity-75 truncate">
                                        {hasChatOverride
                                          ? `${t('modal.app.chatPrefix')}: T ${activeProfile.temperature.toFixed(1)}${
                                              activeProfile.provider === 'ollama'
                                                ? ` · ${formatCtxShortLocalized(activeProfile.numCtx)}`
                                                : ''
                                            } (${t('common.standard')}: T ${modelDefs.temperature.toFixed(1)}${
                                              activeProfile.provider === 'ollama'
                                                ? ` · ${formatCtxShortLocalized(modelDefs.numCtx)}`
                                                : ''
                                            })`
                                          : `${t('common.standard')}: T ${modelDefs.temperature.toFixed(1)}${
                                              activeProfile.provider === 'ollama'
                                                ? ` · ${formatCtxShortLocalized(modelDefs.numCtx)}`
                                                : ''
                                            }`}
                                      </div>
                                    </div>
                                    {isChosen && <Check className="w-4 h-4 shrink-0" />}
                                  </button>
                                  {(() => {
                                    const isStdLocalItem = isSameDefaultAi(
                                      defaultAi,
                                      activeProfile.id,
                                      m.id
                                    );
                                    return (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (isStdLocalItem) {
                                            handleClearDefaultAi();
                                          } else {
                                            handleSetDefaultAi(activeProfile.id, m.id);
                                          }
                                        }}
                                        className={`min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg transition-colors shrink-0 ${
                                          isStdLocalItem
                                            ? 'text-amber-500 dark:text-amber-400 bg-amber-500/12'
                                            : 'hover:bg-black/8 dark:hover:bg-white/10 opacity-75 hover:opacity-100'
                                        }`}
                                        title={
                                          isStdLocalItem
                                            ? t('app.modelIsDefaultTooltip', { name: m.name })
                                            : t('app.setModelAsDefaultTooltip', { name: m.name })
                                        }
                                        aria-label={
                                          isStdLocalItem
                                            ? t('app.modelIsDefaultTooltip', { name: m.name })
                                            : t('app.setModelAsDefaultTooltip', { name: m.name })
                                        }
                                        aria-pressed={isStdLocalItem}
                                      >
                                        <Star
                                          className={`w-3.5 h-3.5 ${
                                            isStdLocalItem ? 'fill-current' : ''
                                          }`}
                                        />
                                      </button>
                                    );
                                  })()}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      handleSelectModel(activeProfile.id, m.id);
                                      setChatParamsHighlighted(true);
                                      if (chatParamsHighlightTimerRef.current !== null) {
                                        window.clearTimeout(chatParamsHighlightTimerRef.current);
                                      }
                                      chatParamsHighlightTimerRef.current = window.setTimeout(() => {
                                        setChatParamsHighlighted(false);
                                        chatParamsHighlightTimerRef.current = null;
                                      }, 1200);
                                      window.requestAnimationFrame(() => {
                                        chatParamsSectionRef.current?.scrollIntoView({
                                          behavior: 'smooth',
                                          block: 'nearest',
                                        });
                                      });
                                    }}
                                    className="mr-1.5 min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg hover:bg-black/8 dark:hover:bg-white/10 transition-colors shrink-0"
                                    title={t('app.modelParamsGearTitle', { name: m.name })}
                                    aria-label={t('app.modelParamsGearTitle', { name: m.name })}
                                  >
                                    <Settings className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="px-2.5 py-3 rounded-xl bg-[var(--lumina-surface)] text-xs text-[#5F6368] dark:text-[#9AA0A6]">
                            {t('app.localSelectedHint', { model: activeProfile.selectedModel })}
                          </div>
                        )}
                      </div>

                      {/* Per-Chat Parameter Controls (isolated from global model defaults) */}
                      {(() => {
                        const baseProf =
                          profiles.find((p) => p.id === activeProfile.id) ?? baseDefaultProfile;
                        const modelDefs = getModelDefaults(baseProf, activeProfile.selectedModel);
                        const differs =
                          Math.abs(activeProfile.temperature - modelDefs.temperature) > 0.01 ||
                          (activeProfile.provider === 'ollama' &&
                            activeProfile.numCtx !== modelDefs.numCtx);
                        const hasCustomCtx =
                          activeProfile.provider === 'ollama' &&
                          !CONTEXT_WINDOW_OPTIONS.some((o) => o.value === activeProfile.numCtx);
                        const snapshot =
                          chatParamSnapshot &&
                          chatParamSnapshot.profileId === activeProfile.id &&
                          chatParamSnapshot.model === activeProfile.selectedModel
                            ? chatParamSnapshot
                            : {
                                profileId: activeProfile.id,
                                model: activeProfile.selectedModel,
                                temperature: modelDefs.temperature,
                                numCtx: modelDefs.numCtx,
                              };
                        const canUndoTemp =
                          Math.abs(activeProfile.temperature - snapshot.temperature) > 0.01;
                        const canUndoCtx =
                          activeProfile.provider === 'ollama' &&
                          activeProfile.numCtx !== snapshot.numCtx;
                        return (
                          <div
                            ref={chatParamsSectionRef}
                            className={`pt-2.5 border-t border-black/8 dark:border-white/8 px-1.5 pb-1 space-y-2.5 rounded-xl transition-colors ${
                              chatParamsHighlighted
                                ? 'bg-[var(--lumina-accent-soft)]/25'
                                : ''
                            }`}
                          >
                            <div className="space-y-0.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[11px] font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] truncate">
                                  {activeConversation
                                    ? t('app.paramsForThisChat', { name: activeProfile.selectedModel })
                                    : t('app.paramsForNewChat', { name: activeProfile.selectedModel })}
                                </span>
                              </div>
                              <p className="text-[10px] text-[#5F6368] dark:text-[#9AA0A6] leading-snug">
                                {t('app.paramsPerChatHint')}
                              </p>
                            </div>

                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="text-[#444746] dark:text-[#C4C7C5]">
                                  {t('app.temperatureShort')}
                                </span>
                                <div className="flex items-center gap-1.5">
                                  {canUndoTemp && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleChangeChatTemperature(snapshot.temperature)
                                      }
                                      className="p-1 rounded-lg text-[var(--lumina-accent-text)] hover:bg-black/6 dark:hover:bg-white/10 transition-colors"
                                      title={t('app.restoreSavedValue', {
                                        value: snapshot.temperature.toFixed(1),
                                      })}
                                      aria-label={t('common.undo')}
                                    >
                                      <RotateCcw className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                  <span className="font-mono font-semibold tabular-nums text-[var(--lumina-accent-text)]">
                                    {activeProfile.temperature.toFixed(1)}
                                  </span>
                                </div>
                              </div>
                              <input
                                type="range"
                                min={0}
                                max={1.5}
                                step={0.1}
                                value={activeProfile.temperature}
                                onChange={(e) =>
                                  handleChangeChatTemperature(Number(e.target.value))
                                }
                                className="w-full accent-[var(--lumina-accent)] cursor-pointer"
                              />
                            </div>

                            {activeProfile.provider === 'ollama' && (
                              <div className="space-y-1">
                                <div className="flex items-center justify-between text-[11px]">
                                  <span className="text-[#444746] dark:text-[#C4C7C5]">
                                    {t('composer.contextWindow')}
                                  </span>
                                  <div className="flex items-center gap-1.5">
                                    {canUndoCtx && (
                                      <button
                                        type="button"
                                        onClick={() => handleChangeChatNumCtx(snapshot.numCtx)}
                                        className="p-1 rounded-lg text-[var(--lumina-accent-text)] hover:bg-black/6 dark:hover:bg-white/10 transition-colors"
                                        title={t('app.restoreSavedValue', {
                                          value: formatCtxShortLocalized(snapshot.numCtx),
                                        })}
                                        aria-label={t('common.undo')}
                                      >
                                        <RotateCcw className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                    <span className="font-mono tabular-nums text-[#5F6368] dark:text-[#9AA0A6]">
                                      {formatCtxShortLocalized(activeProfile.numCtx)}
                                    </span>
                                  </div>
                                </div>
                                <select
                                  value={activeProfile.numCtx}
                                  onChange={(e) =>
                                    handleChangeChatNumCtx(Number(e.target.value))
                                  }
                                  className="w-full min-h-[34px] rounded-xl bg-[var(--lumina-surface)] border border-black/10 dark:border-white/10 px-2.5 py-1 text-xs font-mono tabular-nums outline-none focus:border-[var(--lumina-accent)]"
                                >
                                  {hasCustomCtx && (
                                    <option value={activeProfile.numCtx}>
                                      {t('modal.ctx.tokensCount', {
                                        count: activeProfile.numCtx.toLocaleString(locale),
                                      })}
                                    </option>
                                  )}
                                  {CONTEXT_WINDOW_OPTIONS.map((opt) => (
                                    <option key={opt.value} value={opt.value}>
                                      {opt.value === 0
                                        ? t('modal.ctx.defaultModelfile')
                                        : t('modal.ctx.tokensCount', {
                                            count: opt.value.toLocaleString(locale),
                                          })}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            )}

                            <div className="flex items-center justify-between gap-2 pt-0.5">
                              <button
                                type="button"
                                disabled={!differs}
                                onClick={handleResetChatParamsToDefault}
                                className="min-h-[30px] inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium border border-black/10 dark:border-white/10 text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/6 disabled:opacity-40 disabled:pointer-events-none transition-colors"
                                title={t('app.resetToModelDefaultTitle')}
                              >
                                <RotateCcw className="w-3 h-3 shrink-0" />
                                <span>
                                  {t('common.standard')} ({modelDefs.temperature.toFixed(1)}
                                  {activeProfile.provider === 'ollama'
                                    ? ` · ${formatCtxShortLocalized(modelDefs.numCtx)}`
                                    : ''}
                                  )
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={handleSaveCurrentAsModelDefault}
                                className="min-h-[30px] rounded-lg px-2 py-1 text-[11px] font-medium bg-[var(--lumina-accent-soft)]/70 hover:bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-soft-fg)] transition-colors"
                              >
                                {savedDefaultToast
                                  ? t('app.savedCheck')
                                  : t('settings.engines.saveAsDefault')}
                              </button>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  )}

                  <div className="pt-2 border-t border-black/8 dark:border-white/8">
                    <button
                      type="button"
                      onClick={() => {
                        setModelPickerOpen(false);
                        openSettings('engines');
                      }}
                      className="w-full min-h-[40px] flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-medium text-[var(--lumina-accent-text)] hover:bg-black/5 dark:hover:bg-white/6"
                    >
                      <Cpu className="w-4 h-4" />
                      <span>
                        {activeProfile.provider === 'gemini'
                          ? t('app.manageProvidersAndModels')
                          : t('app.manageLocalEngines')}
                      </span>
                    </button>
                  </div>
                </div>
  );
}
