import { OllamaVramStatusBadge } from '../OllamaVramStatusBadge';
import React from 'react';
import { EaselIcon } from '../EaselIcon';
import { buildAllAssistantModelGroups, checkMemoryHealthWarning, checkVisionTargetWarning, humanizeModelError, isEmbeddingOnlyModel } from '../../utils/modelHealth';
import { Capacitor } from '@capacitor/core';
import {
  Ban,
  Brain,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Cloud,
  Cpu,
  Download,
  Folder,
  KeyRound,
  Lock,
  Menu,
  Moon,
  PanelLeftOpen,
  Crosshair,
  PenTool,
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
import { WakePcIcon } from '../../components/WakePcIcon';
import { ct } from '../../i18n/translations';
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
  getStoredP2PBoundConvId,
  getStoredP2PRoomCode,
  isP2PAutoConnectEnabled,
  p2pSync,
  type P2PPeerLifecycleEvent,
  type P2PStatusSnapshot,
} from '../../services/p2pSync';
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
  loadEnabledModules,
  saveEnabledModules,
  subscribeModuleRegistryChange,
  type EnabledModulesState,
} from '../../modules/moduleRegistry';
import { Sidebar } from '../../components/Sidebar';
import {
  DEFAULT_USER_AVATAR,
  DEFAULT_USER_NAME,
  getOrCreateMatrixelDeviceId,
  getProviderDisplayMeta,
  loadLocalUserProfile,
  MATRIXEL_LOGO_PATH,
  resolveAssistantSenderInfo,
  saveLocalUserProfile,
  stripLeadingAssistantPrefixes,
  type LocalUserProfile,
} from '../../constants/avatars';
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
} from '../../i18n/translations';
import { HeaderModelBadgeButton } from './HeaderModelBadgeButton';
import { HeaderModelPickerPopover } from './HeaderModelPickerPopover';
import { HeaderDesignPalettePopover } from './HeaderDesignPalettePopover';
import { HeaderCollapseEdgeBtn, HeaderRestoreFloatingBtn } from './HeaderCollapseToggle';
import { HeaderOpenWorkspacesBar, type MatrixelCenterStageId } from './HeaderOpenWorkspacesBar';
import { HebammeWindowHelpButton } from '../../modules/hebamme/HebammeWindowHelpButton';
import { getOpenTodoStats, subscribeNotesTodoChanges } from '../../services/notesTodoStorage';

export interface AppTopHeaderBarProps {
  activeConvProjectId: any;
  activeConversation: Conversation | null | undefined;
  activeMemory: ConversationMemory;
  activePaletteId: any;
  activeProfile: EngineProfile;
  activeThinkingMode: any;
  appLockActive: any;
  baseDefaultProfile: any;
  chatParamSnapshot: any;
  chatParamsHighlightTimerRef: any;
  chatParamsHighlighted: any;
  chatParamsSectionRef: any;
  cloudCategoryFilter: any;
  cloudHealth: CloudProvidersHealth;
  cloudUser: any;
  defaultAi: any;
  defaultAiToast: any;
  desktopSidebarCollapsed: any;
  e2eeActive: any;
  enabledModules: EnabledModulesState;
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
  handleExportMarkdown: any;
  handleLoadLiveGeminiModels: any;
  handleNewChat: any;
  handleResetChatParamsToDefault: any;
  handleSaveCurrentAsModelDefault: any;
  handleSelectEngineProfile: any;
  handleSelectModel: any;
  handleSelectNoAiMode: any;
  handleSetDefaultAi: any;
  handleToggleNoAiMode: any;
  handleWakeHomePc: any;
  isNoAiMode: any;
  isWorkbenchRunning: any;
  language: any;
  lastActiveAi: any;
  liveGeminiModels: Array<{ id: string; name: string; contextLength?: number; description?: string }>;
  localRouteVersion: any;
  locale: any;
  manualGeminiId: any;
  memoryError: any;
  modelPickerOpen: any;
  modelPickerRef: any;
  openSettings: any;
  setActiveConversationId?: (id: string | null) => void;
  p2pDisconnectedAlert: any;
  p2pStatus: P2PStatusSnapshot;
  palettePickerOpen: any;
  palettePickerRef: any;
  profiles: EngineProfile[];
  savedDefaultToast: any;
  setChatParamSnapshot: any;
  setChatParamsHighlighted: any;
  setCloudCategoryFilter: any;
  setDesktopSidebarCollapsed: React.Dispatch<React.SetStateAction<boolean>>;
  setIsAppLocked: any;
  setLiveGeminiModels: any;
  setManualGeminiId: any;
  setMemoryInspectorInitialTab: any;
  setMemoryModalOpen: any;
  setMobileMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setModelPickerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setPalettePickerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setProfileModalOpen: any;
  setSettings: React.Dispatch<React.SetStateAction<AppSettings>>;
  setShowManualGeminiInput: React.Dispatch<React.SetStateAction<boolean>>;
  setWorkbenchPanelOpen: React.Dispatch<React.SetStateAction<boolean>>;
  settings: AppSettings;
  showManualGeminiInput: any;
  simpleMode: any;
  syncProvider: any;
  t: any;
  toggleTheme: any;
  userProfile: any;
  wolButtonState: any;
  wolConfig: any;
  workbenchDbStats: any;
  workbenchPanelOpen: any;
  easelPanelOpen?: boolean;
  setEaselPanelOpen?: React.Dispatch<React.SetStateAction<boolean>>;
  easelVersionCount?: number;
  isNotesOpen?: boolean;
  activeBackdropStage?: 'whiteboard' | 'notes-todo';
  onToggleNotes?: () => void;
  activeCenterStage?: MatrixelCenterStageId;
  easelStageOpen?: boolean;
  whiteboardStageOpen?: boolean;
  notesTodoStageOpen?: boolean;
  onSelectCenterStage?: (stage: MatrixelCenterStageId) => void;
  onCloseWorkspaceStage?: (stage: 'easel' | 'whiteboard' | 'notes-todo' | 'workbench') => void;
}

export function AppTopHeaderBar({ activeConvProjectId, activeConversation, activeMemory, activePaletteId, activeProfile, activeThinkingMode, appLockActive, baseDefaultProfile, chatParamSnapshot, chatParamsHighlightTimerRef, chatParamsHighlighted, chatParamsSectionRef, cloudCategoryFilter, cloudHealth, cloudUser, defaultAi, defaultAiToast, desktopSidebarCollapsed, e2eeActive, enabledModules, fetchingGeminiLive, formatCtxShortLocalized, formatProfileDisplayName, geminiConfigured, geminiLiveError, handleActivateLiveOrManualGeminiModel, handleChangeChatNumCtx, handleChangeChatTemperature, handleChangeThinkingMode, handleClearDefaultAi, handleExportMarkdown, handleLoadLiveGeminiModels, handleNewChat, handleResetChatParamsToDefault, handleSaveCurrentAsModelDefault, handleSelectEngineProfile, handleSelectModel, handleSelectNoAiMode, handleSetDefaultAi, handleToggleNoAiMode, handleWakeHomePc, isNoAiMode, isWorkbenchRunning, language, lastActiveAi, liveGeminiModels, localRouteVersion, locale, manualGeminiId, memoryError, modelPickerOpen, modelPickerRef, openSettings, setActiveConversationId, p2pDisconnectedAlert, p2pStatus, palettePickerOpen, palettePickerRef, profiles, savedDefaultToast, setChatParamSnapshot, setChatParamsHighlighted, setCloudCategoryFilter, setDesktopSidebarCollapsed, setIsAppLocked, setLiveGeminiModels, setManualGeminiId, setMemoryInspectorInitialTab, setMemoryModalOpen, setMobileMenuOpen, setModelPickerOpen, setPalettePickerOpen, setProfileModalOpen, setSettings, setShowManualGeminiInput, setWorkbenchPanelOpen, settings, showManualGeminiInput, simpleMode, syncProvider, t, toggleTheme, userProfile, wolButtonState, wolConfig, workbenchDbStats, workbenchPanelOpen, easelPanelOpen, setEaselPanelOpen, easelVersionCount, isNotesOpen, activeBackdropStage, onToggleNotes, activeCenterStage, easelStageOpen, whiteboardStageOpen, notesTodoStageOpen, onSelectCenterStage, onCloseWorkspaceStage }: AppTopHeaderBarProps) {
  const [hebammeActiveSpot, setHebammeActiveSpot] = React.useState<string | null>(null);
  const [isHeaderCollapsed, setIsHeaderCollapsed] = React.useState(false);
  const [todoStats, setTodoStats] = React.useState(() => getOpenTodoStats());

  React.useEffect(() => {
    return subscribeNotesTodoChanges((cats) => {
      setTodoStats(getOpenTodoStats(cats));
    });
  }, []);

  React.useEffect(() => {
    const onSpot = (e: Event) => setHebammeActiveSpot((e as CustomEvent<string | null>).detail ?? null);
    window.addEventListener('matrixel:hebamme-active-spot', onSpot);
    return () => window.removeEventListener('matrixel:hebamme-active-spot', onSpot);
  }, []);

  React.useEffect(() => {
    const onToggleHeader = (e: Event) => {
      const detail = (e as CustomEvent<{ collapsed?: boolean } | undefined>).detail;
      if (typeof detail?.collapsed === 'boolean') {
        setIsHeaderCollapsed(detail.collapsed);
      } else {
        setIsHeaderCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('matrixel:toggle-top-header', onToggleHeader);
    return () => window.removeEventListener('matrixel:toggle-top-header', onToggleHeader);
  }, []);

  React.useEffect(() => {
    if (!isHeaderCollapsed) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setIsHeaderCollapsed(false);
        window.dispatchEvent(new CustomEvent('matrixel:whiteboard-zen-mode', { detail: { active: false } }));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isHeaderCollapsed]);

  const headerScrollRef = React.useRef<HTMLDivElement | null>(null);
  const [hdrCanScrollLeft, setHdrCanScrollLeft] = React.useState(false);
  const [hdrCanScrollRight, setHdrCanScrollRight] = React.useState(false);

  const updateHeaderScrollFade = React.useCallback(() => {
    const el = headerScrollRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    const nextLeft = el.scrollLeft > 4;
    const nextRight = maxScroll - el.scrollLeft > 4;
    setHdrCanScrollLeft((prev) => (prev === nextLeft ? prev : nextLeft));
    setHdrCanScrollRight((prev) => (prev === nextRight ? prev : nextRight));
  }, []);

  React.useEffect(() => {
    if (isHeaderCollapsed) return;
    const el = headerScrollRef.current;
    if (!el) return;
    let rafId: number | null = null;
    const scheduleUpdate = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        updateHeaderScrollFade();
      });
    };
    scheduleUpdate();
    window.addEventListener('resize', scheduleUpdate);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => scheduleUpdate());
      ro.observe(el);
      if (el.firstElementChild) ro.observe(el.firstElementChild);
    }
    const t = window.setTimeout(scheduleUpdate, 180);
    return () => {
      window.removeEventListener('resize', scheduleUpdate);
      window.clearTimeout(t);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      ro?.disconnect();
    };
  }, [isHeaderCollapsed, updateHeaderScrollFade, simpleMode, isNoAiMode, desktopSidebarCollapsed]);

  if (isHeaderCollapsed) {
    return (
      <HeaderRestoreFloatingBtn
        onRestore={() => {
          setIsHeaderCollapsed(false);
          window.dispatchEvent(new CustomEvent('matrixel:whiteboard-zen-mode', { detail: { active: false } }));
        }}
        rightPanelOpen={Boolean(easelPanelOpen || workbenchPanelOpen)}
        label="Obere Leiste einblenden"
        title="Oberes Menü & Kopfleiste wieder einblenden (Esc)"
      />
    );
  }

  const headerEdgeFadeClass = modelPickerOpen
    ? ''
    : hdrCanScrollLeft && hdrCanScrollRight
    ? 'swipe-fade-both'
    : hdrCanScrollLeft
    ? 'swipe-fade-left'
    : hdrCanScrollRight
    ? 'swipe-fade-right'
    : '';

  return (
    <>
        {/* Compact Top Bar (extra top padding clears Android status bar on phones AND tablets; KI-Auswahl protected against horizontal squeeze) */}
        <header
          className={`mx-header relative z-40 shrink-0 min-h-14 ${
            Capacitor.isNativePlatform()
              ? 'pt-7 pb-1.5 sm:pb-2'
              : 'pt-7 pb-1.5 sm:pt-2.5 sm:pb-2'
          } flex items-center justify-between gap-x-1.5 sm:gap-x-2 px-2 sm:px-5 border-b border-black/6 dark:border-white/6 bg-[var(--lumina-bg)]/90 backdrop-blur-md`}
          style={
            Capacitor.isNativePlatform()
              ? { paddingTop: 'max(1.75rem, env(safe-area-inset-top))' }
              : undefined
          }
        >
          <div className="flex items-center gap-1 shrink-0">
            {/* Mobile Hamburger */}
            <button
              data-mx-hdr-btn="true"
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden min-h-[40px] min-w-[40px] shrink-0 flex items-center justify-center rounded-full hover:bg-black/6 dark:hover:bg-white/8 text-[#444746] dark:text-[#C4C7C5]"
              aria-label={t('app.headerOpenMenu')}
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Desktop Expand Sidebar */}
            {desktopSidebarCollapsed && (
              <button
                data-mx-hdr-btn="true"
                type="button"
                onClick={() => setDesktopSidebarCollapsed(false)}
                className="hidden lg:flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-xl hover:bg-black/6 dark:hover:bg-white/8 text-[#444746] dark:text-[#C4C7C5]"
                title={t('app.headerOpenSidebar')}
                aria-label={t('app.headerOpenSidebar')}
              >
                <PanelLeftOpen className="w-5 h-5" />
              </button>
            )}

          </div>

          <div
            ref={headerScrollRef}
            onScroll={updateHeaderScrollFade}
            className={`flex-1 min-w-0 py-0.5 ${modelPickerOpen ? 'overflow-visible' : `overflow-x-auto no-scrollbar ${headerEdgeFadeClass}`}`}
            style={{ WebkitOverflowScrolling: 'touch', touchAction: 'pan-x' }}
            onWheel={(e) => {
              if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                e.currentTarget.scrollLeft += e.deltaY;
              }
              updateHeaderScrollFade();
            }}
          >
            <div className="flex items-center gap-1 sm:gap-1.5 min-w-full w-max px-1.5">
              <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            {/* Quick Model & Engine Switcher (calm brand title in Simple Mode) */}
            {simpleMode ? (
              <div className="min-h-[42px] flex items-center gap-2.5 px-2 min-w-0">
                <img
                  src={MATRIXEL_LOGO_PATH}
                  alt={t('modal.app.logoAlt')}
                  className="w-8 h-8 rounded-full object-cover border-2 border-amber-400/70 shadow-sm shrink-0 bg-[#0f172a]"
                />
                <span className="font-display text-base font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] truncate">
                  {t('modal.app.brandName')}
                </span>
              </div>
            ) : (
            <div className="sm:relative flex flex-1 sm:flex-initial shrink-0 items-center gap-1 min-w-0" ref={modelPickerRef}>
              <HeaderModelBadgeButton
                activeProfile={activeProfile}
                activeThinkingMode={activeThinkingMode}
                desktopSidebarCollapsed={Boolean(desktopSidebarCollapsed)}
                formatCtxShortLocalized={formatCtxShortLocalized}
                isNoAiMode={Boolean(isNoAiMode)}
                language={language}
                modelPickerOpen={Boolean(modelPickerOpen)}
                onToggleOpen={() =>
                  setModelPickerOpen((prev) => {
                    const next = !prev;
                    if (next) {
                      setChatParamSnapshot({
                        profileId: activeProfile.id,
                        model: activeProfile.selectedModel,
                        temperature: activeProfile.temperature,
                        numCtx: activeProfile.numCtx,
                      });
                    }
                    return next;
                  })
                }
                settings={settings}
                t={t}
              />

              {modelPickerOpen && (
                <HeaderModelPickerPopover
                  activeConversation={activeConversation}
                  activeProfile={activeProfile}
                  activeThinkingMode={activeThinkingMode}
                  baseDefaultProfile={baseDefaultProfile}
                  chatParamSnapshot={chatParamSnapshot}
                  chatParamsHighlightTimerRef={chatParamsHighlightTimerRef}
                  chatParamsHighlighted={chatParamsHighlighted}
                  chatParamsSectionRef={chatParamsSectionRef}
                  cloudCategoryFilter={cloudCategoryFilter}
                  cloudHealth={cloudHealth}
                  defaultAi={defaultAi}
                  defaultAiToast={defaultAiToast}
                  fetchingGeminiLive={fetchingGeminiLive}
                  formatCtxShortLocalized={formatCtxShortLocalized}
                  formatProfileDisplayName={formatProfileDisplayName}
                  geminiConfigured={geminiConfigured}
                  geminiLiveError={geminiLiveError}
                  handleActivateLiveOrManualGeminiModel={handleActivateLiveOrManualGeminiModel}
                  handleChangeChatNumCtx={handleChangeChatNumCtx}
                  handleChangeChatTemperature={handleChangeChatTemperature}
                  handleChangeThinkingMode={handleChangeThinkingMode}
                  handleClearDefaultAi={handleClearDefaultAi}
                  handleLoadLiveGeminiModels={handleLoadLiveGeminiModels}
                  handleResetChatParamsToDefault={handleResetChatParamsToDefault}
                  handleSaveCurrentAsModelDefault={handleSaveCurrentAsModelDefault}
                  handleSelectEngineProfile={handleSelectEngineProfile}
                  handleSelectModel={handleSelectModel}
                  handleSelectNoAiMode={handleSelectNoAiMode}
                  handleSetDefaultAi={handleSetDefaultAi}
                  isNoAiMode={isNoAiMode}
                  language={language}
                  liveGeminiModels={liveGeminiModels}
                  localRouteVersion={localRouteVersion}
                  locale={locale}
                  manualGeminiId={manualGeminiId}
                  openSettings={openSettings}
                  profiles={profiles}
                  savedDefaultToast={savedDefaultToast}
                  setChatParamsHighlighted={setChatParamsHighlighted}
                  setCloudCategoryFilter={setCloudCategoryFilter}
                  setLiveGeminiModels={setLiveGeminiModels}
                  setManualGeminiId={setManualGeminiId}
                  setModelPickerOpen={setModelPickerOpen}
                  setShowManualGeminiInput={setShowManualGeminiInput}
                  settings={settings}
                  showManualGeminiInput={showManualGeminiInput}
                  t={t}
                />
              )}
            </div>
            )}

              {/* Quick 1-click Pause / Reiner-Chat Toggle (Ban) - fest bei der Modell-Wahl */}
              <button
                data-hebamme-spot="main-hdr-pause"
                data-mx-hdr-btn="true"
                type="button"
                onClick={handleToggleNoAiMode}
                aria-pressed={Boolean(isNoAiMode)}
                className={`min-h-[38px] min-w-[38px] flex items-center justify-center rounded-full transition-colors shrink-0 ${
                  isNoAiMode
                    ? 'bg-white text-rose-700 border-2 border-rose-600 font-bold shadow-sm hover:bg-rose-50'
                    : 'text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/6 dark:hover:bg-white/8 hover:text-rose-600 dark:hover:text-rose-400'
                }`}
                title={
                  isNoAiMode
                    ? t('app.resumeAiTooltip', { model: lastActiveAi.model })
                    : t('app.pauseAiTooltip')
                }
                aria-label={
                  isNoAiMode
                    ? t('app.resumeAiTooltip', { model: lastActiveAi.model })
                    : t('app.pauseAiTooltip')
                }
              >
                <Ban className="w-4 h-4" />
              </button>

              {!isNoAiMode && (() => {
                const isHeaderModelDefault = isSameDefaultAi(
                  defaultAi,
                  activeProfile.id,
                  activeProfile.selectedModel
                );
                return (
                  <button
                    data-hebamme-spot="main-hdr-star"
                    data-mx-hdr-btn="true"
                    data-active={isHeaderModelDefault ? 'true' : undefined}
                    type="button"
                    onClick={() => {
                      if (isHeaderModelDefault) {
                        handleClearDefaultAi();
                      } else {
                        handleSetDefaultAi(activeProfile.id, activeProfile.selectedModel);
                      }
                    }}
                    className={`min-h-[38px] min-w-[38px] flex items-center justify-center rounded-full transition-colors shrink-0 ${
                      isHeaderModelDefault
                        ? 'text-amber-500 dark:text-amber-400 bg-amber-500/12 hover:bg-amber-500/20'
                        : 'text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/6 dark:hover:bg-white/8 hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3]'
                    }`}
                    title={
                      defaultAiToast
                        ? t('app.defaultAiSavedToast')
                        : isHeaderModelDefault
                        ? t('app.defaultAiActiveTooltip')
                        : t('settings.engines.defaultAiSetBtn')
                    }
                    aria-label={
                      isHeaderModelDefault
                        ? t('app.defaultAiActiveTooltip')
                        : t('settings.engines.defaultAiSetBtn')
                    }
                    aria-pressed={isHeaderModelDefault}
                  >
                    <Star className={`w-4 h-4 ${isHeaderModelDefault ? 'fill-current' : ''}`} />
                  </button>
                );
              })()}
              </div>
              {onSelectCenterStage && onCloseWorkspaceStage && (
                <div className="flex items-center mx-1 sm:mx-2 shrink-0">
                  <HeaderOpenWorkspacesBar
                    activeCenterStage={activeCenterStage || 'desktop'}
                    easelStageOpen={Boolean(easelStageOpen)}
                    whiteboardOpen={Boolean(whiteboardStageOpen)}
                    notesTodoOpen={Boolean(notesTodoStageOpen)}
                    workbenchOpen={Boolean(workbenchPanelOpen && enabledModules.workbench)}
                    onSelectCenterStage={onSelectCenterStage}
                    onCloseStage={onCloseWorkspaceStage}
                  />
                </div>
              )}
              <div className="h-5 w-px bg-black/10 dark:bg-white/12 shrink-0 sm:hidden mx-0.5" aria-hidden="true" />
              <div className="flex items-center gap-0.5 sm:gap-1 shrink-0 sm:ml-auto pr-2">
            {(wolConfig.enabled || hebammeActiveSpot === 'main-hdr-wol') && (
              <button
                data-hebamme-spot="main-hdr-wol"
                data-mx-hdr-btn="true"
                data-active={wolButtonState === 'awake' || wolButtonState === 'waking' ? 'true' : undefined}
                type="button"
                onClick={() => void handleWakeHomePc()}
                disabled={wolButtonState === 'waking'}
                className={`min-h-[38px] min-w-[38px] sm:min-h-[44px] sm:min-w-[44px] inline-flex items-center justify-center gap-1 rounded-full transition-colors shrink-0 ${
                  wolButtonState === 'awake'
                    ? 'px-2.5 text-emerald-600 dark:text-emerald-400 bg-emerald-500/12 hover:bg-emerald-500/18'
                    : wolButtonState === 'waking'
                    ? 'px-2.5 text-[var(--lumina-accent-text)] bg-[var(--lumina-accent-soft)]/50 cursor-wait'
                    : 'text-[var(--lumina-accent-text)] hover:bg-[var(--lumina-accent-soft)]/45'
                }`}
                title={wolButtonState === 'waking' ? t('app.wolWakingTitle') : wolButtonState === 'awake' ? t('app.wolAwakeTitle') : t('app.wolIdleTitle')}
                aria-label={t('app.wolAriaLabel')}
              >
                {wolButtonState === 'idle' && <WakePcIcon className="w-5 h-5 shrink-0" />}
                {wolButtonState === 'waking' && (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin shrink-0" />
                    <span className="hidden sm:inline text-[11px] font-semibold">
                      {t('app.wolWakingShort')}
                    </span>
                  </>
                )}
                {wolButtonState === 'awake' && (
                  <>
                    <Check className="w-4 h-4 shrink-0" />
                    <span className="hidden sm:inline text-[11px] font-semibold">
                      {t('app.wolAwakeShort')}
                    </span>
                  </>
                )}
              </button>
            )}
            {(enabledModules.conference || hebammeActiveSpot === 'main-hdr-conf') && (() => {
              const rememberedRoom =
                p2pStatus.roomCode ||
                p2pSync.getLastRoomCode() ||
                activeConversation?.conferenceRoomCode ||
                '';
              const showConferenceBarBelow = Boolean(
                p2pStatus.roomCode ||
                  p2pStatus.connectedPeers.length > 0 ||
                  p2pStatus.connectionState === 'signaling' ||
                  p2pStatus.connectionState === 'connecting' ||
                  p2pStatus.connectionState === 'error' ||
                  (p2pDisconnectedAlert && rememberedRoom)
              );
              if (showConferenceBarBelow && hebammeActiveSpot !== 'main-hdr-conf') return null;
              return (
                <button
                  data-hebamme-spot="main-hdr-conf"
                  data-mx-hdr-btn="true"
                  type="button"
                  onClick={() => openSettings('conference')}
                  className="min-h-[38px] min-w-[38px] sm:min-h-[44px] sm:min-w-[44px] flex items-center justify-center rounded-full text-[var(--lumina-accent-text)] hover:bg-[var(--lumina-accent-soft)]/45 transition-colors shrink-0"
                  title={ct(language, 'barStartTooltip')}
                  aria-label={ct(language, 'tabConference')}
                >
                  <Users className="w-5 h-5" />
                </button>
              );
            })()}
            {e2eeActive &&
              ((cloudUser && (syncProvider === 'firebase' || syncProvider === 'supabase')) ||
                Boolean(p2pStatus.roomCode || p2pStatus.connectedPeers.length > 0)) && (
              <button
                data-mx-hdr-btn="true"
                data-active="true"
                type="button"
                onClick={() => openSettings('data')}
                className="inline-flex items-center gap-1 min-h-[32px] rounded-full border border-[var(--lumina-accent)]/30 bg-[var(--lumina-accent-soft)]/45 px-2.5 py-0.5 text-[11px] font-semibold text-[var(--lumina-accent-text)] hover:bg-[var(--lumina-accent-soft)]/70 transition-colors shrink-0 mr-0.5"
                title={t('app.e2eeHeaderTitle')}
                aria-label={t('app.e2eeHeaderTitle')}
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>{t('modal.app.e2eeBadgeShort')}</span>
              </button>
            )}
            {((!simpleMode && enabledModules.workbench) || hebammeActiveSpot === 'main-hdr-wb') && (
              <button
                data-hebamme-spot="main-hdr-wb"
                data-mx-hdr-btn="true"
                data-active={workbenchPanelOpen ? 'true' : undefined}
                type="button"
                onClick={() =>
                  setWorkbenchPanelOpen((prev) => {
                    const next = !prev;
                    if (next && easelPanelOpen) {
                      const MIN_CHAT_STAGE_WIDTH = 420;
                      const APPROX_DUAL_PANELS_WIDTH = 860;
                      const APPROX_LEFT_SIDEBAR_WIDTH = 300;
                      const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1440;
                      if (viewportW >= 1280) {
                        if (
                          !desktopSidebarCollapsed &&
                          viewportW - APPROX_DUAL_PANELS_WIDTH - APPROX_LEFT_SIDEBAR_WIDTH < MIN_CHAT_STAGE_WIDTH
                        ) {
                          setDesktopSidebarCollapsed(true);
                        }
                      } else if (setEaselPanelOpen) {
                        setEaselPanelOpen(false);
                      }
                    }
                    return next;
                  })
                }
                className={`min-h-[38px] min-w-[38px] sm:min-h-[44px] sm:min-w-[44px] inline-flex items-center justify-center gap-1.5 rounded-full px-2 sm:px-2.5 transition-colors ${
                  workbenchPanelOpen || workbenchDbStats.isPopulated
                    ? 'text-[var(--lumina-accent-text)] hover:bg-[var(--lumina-accent-soft)]/45'
                    : 'text-[var(--lumina-accent-text)]/45 hover:text-[var(--lumina-accent-text)] hover:bg-[var(--lumina-accent-soft)]/35'
                }`}
                title={
                  t('app.wbToggleTitle')
                }
                aria-label={t('app.wbToggleAria')}
                aria-pressed={Boolean(workbenchPanelOpen)}
              >
                <Wrench className={`w-5 h-5 shrink-0 ${isWorkbenchRunning ? 'animate-pulse' : ''}`} />
                {Boolean(activeConvProjectId) && workbenchDbStats.blockCount > 0 && (
                  <span className="text-[11px] font-mono font-semibold tabular-nums">
                    {workbenchDbStats.blockCount}
                  </span>
                )}
              </button>
            )}
            {((!simpleMode && enabledModules.easel) || hebammeActiveSpot === 'main-hdr-easel') && setEaselPanelOpen && (
              <button
                data-hebamme-spot="main-hdr-easel"
                data-mx-hdr-btn="true"
                data-active={easelPanelOpen ? 'true' : undefined}
                type="button"
                onClick={() =>
                  setEaselPanelOpen((prev) => {
                    const next = !prev;
                    if (next && workbenchPanelOpen) {
                      const MIN_CHAT_STAGE_WIDTH = 420;
                      const APPROX_DUAL_PANELS_WIDTH = 860;
                      const APPROX_LEFT_SIDEBAR_WIDTH = 300;
                      const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1440;
                      if (viewportW >= 1280) {
                        if (
                          !desktopSidebarCollapsed &&
                          viewportW - APPROX_DUAL_PANELS_WIDTH - APPROX_LEFT_SIDEBAR_WIDTH < MIN_CHAT_STAGE_WIDTH
                        ) {
                          setDesktopSidebarCollapsed(true);
                        }
                      } else {
                        setWorkbenchPanelOpen(false);
                      }
                    }
                    return next;
                  })
                }
                className={`min-h-[38px] min-w-[38px] sm:min-h-[44px] sm:min-w-[44px] inline-flex items-center justify-center gap-1.5 rounded-full px-2 sm:px-2.5 transition-colors ${
                  easelPanelOpen || (easelVersionCount ?? 0) > 0
                    ? 'text-[var(--lumina-accent-text)] hover:bg-[var(--lumina-accent-soft)]/45'
                    : 'text-[var(--lumina-accent-text)]/45 hover:text-[var(--lumina-accent-text)] hover:bg-[var(--lumina-accent-soft)]/35'
                }`}
                title={t('app.easelToggleTitle')}
                aria-label={t('app.easelToggleTitle')}
                aria-pressed={Boolean(easelPanelOpen)}
              >
                <EaselIcon className="w-5 h-5 shrink-0" />
                {(easelVersionCount ?? 0) > 0 && (
                  <span className="text-[11px] font-mono font-semibold tabular-nums">
                    {easelVersionCount}
                  </span>
                )}
              </button>
            )}
            {onToggleNotes && (
              <button
                data-hebamme-spot="main-hdr-notes"
                data-mx-hdr-btn="true"
                data-active={activeCenterStage ? (activeCenterStage === 'whiteboard' ? 'true' : undefined) : (isNotesOpen && activeBackdropStage !== 'notes-todo' ? 'true' : undefined)}
                type="button"
                onClick={onToggleNotes}
                className={`min-h-[38px] min-w-[38px] sm:min-h-[44px] sm:min-w-[44px] inline-flex items-center justify-center rounded-full px-2 sm:px-2.5 transition-colors ${
                  (activeCenterStage ? activeCenterStage === 'whiteboard' : Boolean(isNotesOpen && activeBackdropStage !== 'notes-todo'))
                    ? 'text-[var(--lumina-accent-text)] bg-[var(--lumina-accent-soft)]/45'
                    : 'text-[var(--lumina-accent-text)]/65 hover:text-[var(--lumina-accent-text)] hover:bg-[var(--lumina-accent-soft)]/45'
                }`}
                title="Skizzenblock & Notizleinwand"
                aria-label="Skizzenblock & Notizleinwand"
                aria-pressed={Boolean(activeCenterStage ? activeCenterStage === 'whiteboard' : (isNotesOpen && activeBackdropStage !== 'notes-todo'))}
              >
                <PenTool className="w-5 h-5 shrink-0" />
              </button>
            )}
            {enabledModules.inspector !== false && (
              <>
                <button
                  data-mx-hdr-btn="true"
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    window.dispatchEvent(new CustomEvent('matrixel:toggle-screen-capture', { detail: { clientX: e.clientX, clientY: e.clientY } }));
                  }}
                  className="min-h-[38px] min-w-[38px] sm:min-h-[44px] sm:min-w-[44px] inline-flex items-center justify-center p-2 rounded-full transition-all duration-200 text-[var(--lumina-accent-text)] hover:bg-[var(--lumina-accent-soft)]/45 focus:outline-none focus-visible:outline-none focus:ring-0"
                  title="Screenshot aufnehmen (Ganzes Fenster oder Rechteck-Auswahl · Kompakt JPG / Original PNG)"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2.1} viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                    <circle cx="12" cy="13" r="3.2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
                <button
                  data-mx-hdr-btn="true"
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    window.dispatchEvent(new CustomEvent('matrixel:toggle-ui-inspector'));
                  }}
                  className="min-h-[38px] min-w-[38px] sm:min-h-[44px] sm:min-w-[44px] inline-flex items-center justify-center p-2 rounded-full transition-all duration-200 text-[var(--lumina-accent-text)] hover:bg-[var(--lumina-accent-soft)]/45 focus:outline-none focus-visible:outline-none focus:ring-0"
                  title="Bauteil- & Quellcode-Inspektor (.tsx-Datei + Diagnose-Screenshot für die KI)"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2.1} viewBox="0 0 24 24">
                    <circle cx="12" cy="12" r="7" strokeLinecap="round" strokeLinejoin="round" />
                    <circle cx="12" cy="12" r="2" strokeLinecap="round" strokeLinejoin="round" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 2v3m0 14v3M2 12h3m14 0h3" />
                  </svg>
                </button>
              </>
            )}
            <OllamaVramStatusBadge baseUrl={activeProfile?.baseUrl} />
            <button
              data-mx-hdr-btn="true"
              data-active={activeCenterStage ? (activeCenterStage === 'notes-todo' ? 'true' : undefined) : (isNotesOpen && activeBackdropStage === 'notes-todo' ? 'true' : undefined)}
              type="button"
              onClick={() =>
                window.dispatchEvent(
                  new CustomEvent('matrixel:open-backdrop-stage', {
                    detail: { stage: 'notes-todo' },
                  })
                )
              }
              className={`relative min-h-[38px] min-w-[38px] sm:min-h-[44px] sm:min-w-[44px] inline-flex items-center justify-center rounded-full px-2 sm:px-2.5 transition-colors ${
                (activeCenterStage ? activeCenterStage === 'notes-todo' : Boolean(isNotesOpen && activeBackdropStage === 'notes-todo'))
                  ? 'text-[var(--lumina-accent-text)] bg-[var(--lumina-accent-soft)]/45'
                  : 'text-[var(--lumina-accent-text)]/70 hover:text-[var(--lumina-accent-text)] hover:bg-[var(--lumina-accent-soft)]/45'
              }`}
              title={
                todoStats.openTotal > 0
                  ? `Notizen & To-Do-Listen öffnen (${todoStats.openTotal} offene Aufgaben)`
                  : 'Notizen & To-Do-Listen öffnen'
              }
              aria-label="Notizen & To-Do-Listen öffnen"
              aria-pressed={Boolean(activeCenterStage ? activeCenterStage === 'notes-todo' : (isNotesOpen && activeBackdropStage === 'notes-todo'))}
            >
              <ClipboardList className="w-5 h-5 shrink-0" />
              {todoStats.openTotal > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[17px] h-[17px] px-1 rounded-full bg-[var(--lumina-accent)] text-white text-[10px] font-bold flex items-center justify-center shadow-sm">
                  {todoStats.openTotal > 99 ? '99+' : todoStats.openTotal}
                </span>
              )}
            </button>
            {(!simpleMode || hebammeActiveSpot === 'main-hdr-memory') && (
              <button
                data-hebamme-spot="main-hdr-memory"
                data-mx-hdr-btn="true"
                type="button"
                onClick={() => {
                  setMemoryInspectorInitialTab('conversation');
                  setMemoryModalOpen(true);
                }}
                className={(() => {
                  const uncomp = getUncompressedMessages(activeConversation?.messages ?? [], activeMemory);
                  const dueCnt = uncomp.length >= activeMemory.windowSize + activeMemory.chunkSize
                    ? Math.floor((uncomp.length - activeMemory.windowSize) / activeMemory.chunkSize)
                    : 0;
                  const brainWarn = activeMemory.enabled
                    ? checkMemoryHealthWarning({ utilityModel: settings.utilityModel, memoryError, dueChunkCount: dueCnt, cloudHealth })
                    : null;
                  if (brainWarn) {
                    return 'min-h-[38px] min-w-[38px] sm:min-h-[44px] sm:min-w-[44px] inline-flex items-center justify-center gap-1.5 rounded-full px-2 sm:px-2.5 bg-rose-500/15 text-rose-600 dark:text-rose-400 ring-2 ring-rose-500/70 animate-pulse transition-all';
                  }
                  return `min-h-[38px] min-w-[38px] sm:min-h-[44px] sm:min-w-[44px] inline-flex items-center justify-center gap-1.5 rounded-full px-2 sm:px-2.5 transition-colors ${
                    activeMemory.enabled
                      ? 'text-[var(--lumina-accent-text)] hover:bg-[var(--lumina-accent-soft)]/45'
                      : 'text-[var(--lumina-accent-text)]/45 hover:text-[var(--lumina-accent-text)] hover:bg-[var(--lumina-accent-soft)]/35'
                  }`;
                })()}
                title={(() => {
                  const uncomp = getUncompressedMessages(activeConversation?.messages ?? [], activeMemory);
                  const dueCnt = uncomp.length >= activeMemory.windowSize + activeMemory.chunkSize
                    ? Math.floor((uncomp.length - activeMemory.windowSize) / activeMemory.chunkSize)
                    : 0;
                  return (activeMemory.enabled
                    ? checkMemoryHealthWarning({ utilityModel: settings.utilityModel, memoryError, dueChunkCount: dueCnt, cloudHealth })
                    : null) || t('app.memoryHeaderTitle');
                })()}
                aria-label={t('app.headerMemoryTitle')}
              >
                <Brain className="w-5 h-5" />
                {activeMemory.summaryBlocks.length > 0 && (
                  <span className="text-[11px] font-mono font-semibold tabular-nums">
                    {activeMemory.summaryBlocks.length}
                  </span>
                )}
              </button>
            )}

            {((!simpleMode && activeConversation && activeConversation.messages.length > 0) || hebammeActiveSpot === 'main-hdr-export') && (
              <button
                data-hebamme-spot="main-hdr-export"
                data-mx-hdr-btn="true"
                type="button"
                onClick={handleExportMarkdown}
                className="hidden sm:flex min-h-[38px] min-w-[38px] sm:min-h-[44px] sm:min-w-[44px] items-center justify-center rounded-full text-[var(--lumina-accent-text)] hover:bg-[var(--lumina-accent-soft)]/45 transition-colors"
                title={t('app.exportMarkdownTitle')}
                aria-label={t('app.exportMarkdownTitle')}
              >
                <Download className="w-5 h-5" />
              </button>
            )}

            <button
              data-mx-hdr-btn="true"
              type="button"
              onClick={() => handleNewChat()}
              className="lg:hidden min-h-[38px] min-w-[38px] flex items-center justify-center rounded-full text-[var(--lumina-accent-text)] hover:bg-[var(--lumina-accent-soft)]/45 transition-colors"
              title={t('sidebar.newChat')}
              aria-label={t('sidebar.newChat')}
            >
              <Plus className="w-5 h-5" />
            </button>

            {/* Quick Color Palette Picker */}
            <HeaderDesignPalettePopover
              palettePickerRef={palettePickerRef}
              palettePickerOpen={palettePickerOpen}
              setPalettePickerOpen={setPalettePickerOpen}
              settings={settings}
              setSettings={setSettings}
              activePaletteId={activePaletteId}
              t={t}
              language={language}
            />

            <button
              data-hebamme-spot="main-hdr-settings"
              data-mx-hdr-btn="true"
              type="button"
              onClick={() => openSettings('engines')}
              className="min-h-[38px] min-w-[38px] sm:min-h-[44px] sm:min-w-[44px] flex items-center justify-center rounded-full text-[var(--lumina-accent-text)] hover:bg-[var(--lumina-accent-soft)]/45 transition-colors"
              title={t('app.settingsHeaderTitle')}
              aria-label={t('app.headerSettingsBtn')}
            >
              <Settings className="w-5 h-5" />
            </button>

            <HebammeWindowHelpButton windowId="main" />

            {appLockActive && (
              <button
                data-mx-hdr-btn="true"
                type="button"
                onClick={() => setIsAppLocked(true)}
                className="min-h-[38px] min-w-[38px] sm:min-h-[44px] sm:min-w-[44px] flex items-center justify-center rounded-full text-[var(--lumina-accent-text)] hover:bg-[var(--lumina-accent-soft)]/45 transition-colors"
                title={t('appLock.headerLockTitle')}
                aria-label={t('appLock.headerLockAria')}
              >
                <Lock className="w-5 h-5" />
              </button>
            )}

            {(() => {
              const displayUserName =
                userProfile.userName === DEFAULT_USER_NAME
                  ? t('profile.userFallback')
                  : userProfile.userName;
              const profileLabel = t('app.myProfileTitle', { name: displayUserName });
              return (
                <button
                  data-hebamme-spot="main-hdr-profile"
                  data-mx-hdr-btn="true"
                  type="button"
                  onClick={() => setProfileModalOpen(true)}
                  className="min-h-[38px] min-w-[38px] sm:min-h-[44px] sm:min-w-[44px] flex items-center justify-center rounded-full hover:bg-[var(--lumina-accent-soft)]/45 transition-colors p-0.5 sm:p-1"
                  title={profileLabel}
                  aria-label={profileLabel}
                >
                  <img
                    src={userProfile.userAvatar}
                    alt={displayUserName}
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).src = DEFAULT_USER_AVATAR;
                    }}
                    className="w-7 h-7 sm:w-8 sm:h-8 rounded-full object-cover border-2 border-[var(--lumina-accent)]/75 shadow-sm bg-[#0f172a]"
                  />
                </button>
              );
            })()}
              </div>
            </div>
          </div>

          <HeaderCollapseEdgeBtn
            onCollapse={() => setIsHeaderCollapsed(true)}
            title="Oberes Menü ausblenden"
          />
        </header>
    </>
  );
}
