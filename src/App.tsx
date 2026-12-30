import { defaultChatSendScrollLotse } from './modules/chatNavigation/ChatSendScrollLotse';
import { MxDateiDialogHost } from './modules/fileManager/MxDateiDialog';
import { MxGlobalerRechtsklickSchutz } from './modules/fileManager/MxGlobalerRechtsklickSchutz';
import { loadSingleChatFromVault, hydrateMessagesMediaForLlm } from './services/localDiskVault';
import { OsTigerentenOverlay } from './components/os/OsTigerentenOverlay';
import { OsGlasSnakeOverlay } from './components/os/OsGlasSnakeOverlay';
import { AppFrame } from './core/apps/AppFrame';
import { skizzenRollerBruecke, type SkizzenRollerStartAuftrag } from './modules/skizzenatelier/SkizzenRollerBruecke';
import { SKIZZEN_GESPRÄCHE_ORDNER } from './modules/skizzenatelier/SkizzenModelle';
import { compressImageFileForAi } from './utils/imageCompressor';
import { MxGlobalTooltip } from './core/ui/MxGlobalTooltip';
import { modelRegistry } from './core/models/ModelRegistry';
import { defaultModelCapabilityRegistry } from './core/models/ModelCapabilityRegistry';
import { defaultKiStimmbuchClient } from './core/orchester/KiStimmbuchClient';
import { UiInspectorOverlay } from './components/UiInspectorOverlay';
import { ScreenCaptureToolModal } from './components/ScreenCaptureToolModal';
import { saveEnabledModules } from './modules/moduleRegistry';
import { LazyEaselPane } from './components/modals/AppModalsAndWorkbench';
import { SkizzenAtelierBuehne as WorkbenchWhiteboardStage } from './modules/skizzenatelier/SkizzenAtelierBuehne';
import { setModuleEnabled } from './modules/moduleRegistry';
import { getEaselDbStats, loadEaselDb, saveEaselEngineConfig, subscribeEaselDbChange } from './modules/easel/easelDb';
import { readLocalMediaBase64 } from './modules/easel/easelRuntimeClient';
import { type ExternalEaselImportPayload } from './modules/easel/easelTypes';
import { HebammeSpotlightBanner } from './modules/hebamme/HebammeSpotlightBanner';
import { HebammeGuideOverlay } from './modules/hebamme/HebammeGuideOverlay';
import { HebammeWelcomeCard } from './modules/hebamme/HebammeWelcomeCard';
import { dispatchHebammeGuideCommand } from './modules/hebamme/hebammeTourCatalog';
import {
  HEBAMME_SPEECH_PART_1,
  getHebammeIntroStrings,
  HEBAMME_SPEECH_PART_2,
  HEBAMME_WELCOMED_KEY,
  type HebammeOpenEventDetail,
} from './modules/hebamme/hebammeService';
import { terminalBrueckeClient } from './modules/terminalBruecke/TerminalBrueckeClient';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { installGlobalFlightRecorder, logFlightEvent } from './utils/flightRecorder';
import './services/notesTodoStorage';
import { fetchAttachmentFromCloudVaultSupabase } from './services/supabaseChatSync';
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
import { onIdTokenChanged, type User as FirebaseUser } from 'firebase/auth';
import { ct } from './i18n/translations';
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
} from './types/chat';
import {
  getDefaultVisionTarget,
  isVisionSameAsActive,
  loadVisionTarget,
  resolveVisionEngineProfile,
  saveVisionTarget,
  type VisionTargetConfig,
} from './constants/visionRouter';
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
} from './services/llmClient';
import { isNativeApp } from './services/secureKeyStore';
import {
  auth,
  formatCloudSyncErrorMessage,
  GoogleSignInError,
  isFirebaseConfigured,
  isFirestoreQuotaError,
  refreshCurrentUserAuth,
  resendVerificationEmail,
  signInWithGoogle,
  signOutFromCloud,
} from './firebase';
import {
  cancelAllDebouncedCloudTasks,
  clearFirestoreQuotaMute,
  deleteConversationInCloud,
  deleteMessageInCloud,
  deleteMessagesInCloud,
  fetchAllRemainingOlderMessages,
  fetchConversationMessagesDeltaOnce,
  fetchConversationMessagesFromProvider,
  fetchConversationMessagesOnce,
  fetchConversationsOnce,
  fetchOlderConversationMessages,
  getConversationSyncWatermark,
  getFirestoreQuotaMutedUntil,
  getQuotaMuteRemainingMinutes,
  getSyncProvider,
  INITIAL_MESSAGE_PAGE_SIZE,
  isCloudSyncEnabled,
  isFirestoreQuotaMuted,
  isLoadLimit30Enabled,
  isQuotaGuardEnabled,
  loadOfflineConversationsMirror,
  renameConversationInCloud,
  saveConversationMemoryToCloud,
  saveConversationSettingsToCloud,
  saveOfflineConversationsMirror,
  saveTurnMessageToCloud,
  scheduleDebouncedCloudTask,
  setCloudSyncEnabled,
  setConversationCategoryInCloud,
  setLoadLimit30Enabled,
  setQuotaGuardEnabled,
  setSyncProvider,
  batchSetConversationsCategoryInCloud,
  subscribeConversationMessages,
  subscribeConversations,
  subscribeQuotaMute,
  subscribeSyncConfigChange,
  toggleArchiveConversationInCloud,
  togglePinConversationInCloud,
  toSafeFirestoreId,
  transferAllConversationsToCloud,
  uploadLocalConversationsToCloud,
  type CloudConversationMeta,
  type ConversationMessagesDelta,
} from './services/chatSync';
import {
  hasEncryptedOrLockedPrefix,
  hydrateE2EEPersistentStorage,
  isE2EEActive,
  isE2EELockedPlaceholder,
  reDecryptConversationsInMemory,
  subscribeE2EEConfigChange,
} from './services/cryptoService';
import {
  getAppLockTimeout,
  hydrateAppLockPersistentStorage,
  isAppLockActive,
  shouldStartLocked,
  subscribeAppLockConfigChange,
  type AppLockTimeout,
} from './services/appLockService';
import {
  buildSupabaseRoomCloudUser,
  getCurrentSupabaseUser,
  getSupabaseClient,
  getSupabaseRoomId,
  hydrateSupabasePersistentStorage,
  isSupabaseConfigured,
  loadSupabaseServerConfig,
  mapSupabaseUserToCloudUser,
  setSupabaseRoomId,
  signOutFromSupabase,
  subscribeSupabaseConfigChange,
} from './supabase';
import {
  getStoredP2PBoundConvId,
  getStoredP2PRoomCode,
  isP2PAutoConnectEnabled,
  p2pSync,
  type P2PPeerLifecycleEvent,
  type P2PStatusSnapshot,
} from './services/p2pSync';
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
} from './services/memoryService';
import { Sidebar } from './components/Sidebar';
import { ChatMessageList } from './components/ChatMessageList';
import { ChatPerlenZeitleiste } from './modules/chatNavigation/ChatPerlenZeitleiste';
import { ChatAbspaltungsHost } from './modules/chatNavigation/ChatAbspaltungsHost';
import {
  ChatComposer,
  type ComposerThinkingSelection,
  type WebSearchDepth,
} from './components/ChatComposer';
import { OfflineIndicator } from './components/OfflineIndicator';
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
} from './constants/avatars';
import {
  clearDefaultAi,
  isSameDefaultAi,
  loadDefaultAi,
  normalizeDefaultAiModel,
  saveDefaultAi,
  type DefaultAiConfig,
} from './constants/defaultAi';
import { startHybridSpeech, startTwoStageIntroSpeech, type TtsPlaybackController } from './services/ttsService';
import { translateGlobal, useTranslation } from './i18n/LanguageContext';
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
} from './i18n/translations';
import { mapFirebaseUserToCloudUser, STORAGE_KEYS, loadDeviceChatConfigs, saveDeviceChatConfigs, DEFAULT_SETTINGS, safeLoadJSON, makeTitleFromPrompt, buildDraftConfigFromDefaultAi, NO_AI_PROFILE, isNoAiConfig, LAST_ACTIVE_AI_KEYS } from './app/appConfigHelpers';
import type { DeviceChatConfig, DraftChatConfig } from './app/appConfigHelpers';
import { AppTopHeaderBar } from './components/header/AppTopHeaderBar';
import type { MatrixelCenterStageId } from './components/header/HeaderOpenWorkspacesBar';
import { DesktopKioskSurface } from './modules/desktop/DesktopKioskSurface';
import { ChatRollerGripBar, ChatRollerRestorePill } from './components/chat/ChatRollerGripBar';
import { NotesTodoBoardModal } from './components/NotesTodoBoardModal';
import { ConferenceStatusBar } from './components/header/ConferenceStatusBar';
import { AppModalsHost } from './components/modals/AppModalsAndWorkbench';
import { useAppPersistenceAndAuth } from './hooks/useAppPersistenceAndAuth';
import { useCloudSyncEngine } from './hooks/useCloudSyncEngine';
import { useConferenceP2PEngine } from './hooks/useConferenceP2PEngine';
import { useMemoryAndModelActions } from './hooks/useMemoryAndModelActions';
import { useRunGeneration } from './hooks/useRunGeneration';
import { useChatSendAndRetry } from './hooks/useChatSendAndRetry';
import { useConversationManager } from './hooks/useConversationManager';
import { OsDockProvider } from './modules/osDock/OsDockContext';
import {
  dispatchOpenOsTerminal,
  OsDockEventListener,
  OsDesktopGridStage, OsDockSideColumn, dispatchOpenOsNotesTodo,
} from './modules/osDock/osDockWorkspaceBridge';
import { OsFensterDragOverlay } from './modules/osDock/OsFensterDragOverlay';
import { MATRIXEL_WINDOW_TO_CHAT_EVENT, defaultOsFensterKiKontextSammler, type IOsFensterKiKontext } from './modules/osDock/OsFensterKiKontext';

export default function App() {
  const { language, locale, t } = useTranslation();
  const languageRef = useRef(language);
  languageRef.current = language;

  // Keep HTML lang attribute, localStorage, and optional Electron spellchecker in sync with display language
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = language;
    }
    try {
      window.localStorage.setItem('matrixel_language', language);
    } catch {
      // Ignore storage errors
    }
    if (typeof window !== 'undefined') {
      const electronWin = window as unknown as {
        electronAPI?: {
          setSpellCheckerLanguage?: (lang: string) => void;
          setSpellCheckLanguages?: (langs: string[]) => void;
        };
        matrixelElectron?: {
          setSpellCheckerLanguage?: (lang: string) => void;
          setSpellCheckLanguages?: (langs: string[]) => void;
        };
        require?: (mod: string) => {
          ipcRenderer?: { send?: (channel: string, ...args: unknown[]) => void };
        };
      };
      const spellLangs = language === 'en' ? ['en-US', 'en'] : [locale || language, language, 'en-US'];
      try {
        electronWin.electronAPI?.setSpellCheckerLanguage?.(language);
        electronWin.electronAPI?.setSpellCheckLanguages?.(spellLangs);
        electronWin.matrixelElectron?.setSpellCheckerLanguage?.(language);
        electronWin.matrixelElectron?.setSpellCheckLanguages?.(spellLangs);
        electronWin.require?.('electron')?.ipcRenderer?.send?.('matrixel:set-spellcheck-language', {
          language,
          locale,
          languages: spellLangs,
        });
      } catch {
        // Not running inside Electron or IPC bridge unavailable
      }
      window.dispatchEvent(
        new CustomEvent('matrixel:language-changed', {
          detail: { language, locale, languages: spellLangs },
        })
      );
    }
  }, [language, locale]);

  const formatProfileDisplayName = (p: EngineProfile): string => {
    if (p.provider === 'none' || p.id === 'none') return t('common.noAi');
    if (p.provider === 'gemini' || p.name === 'Cloud KI') return t('common.cloudAi');
    if (p.id === 'ollama-local' || p.name === 'Ollama (Lokal)') return t('common.ollamaLocal');
    if (p.name === 'Lokale KI') return t('common.localAi');
    return p.name;
  };

  const formatCtxShortLocalized = (numCtx: number): string =>
    numCtx <= 0 ? t('modal.ctx.stdShort') : formatNumCtxShort(numCtx);

  const starterPrompts = useMemo(
    () => [
      { title: t('starter.full.1.title'), prompt: t('starter.full.1.prompt') },
      { title: t('starter.full.2.title'), prompt: t('starter.full.2.prompt') },
      { title: t('starter.full.3.title'), prompt: t('starter.full.3.prompt') },
      { title: t('starter.full.4.title'), prompt: t('starter.full.4.prompt') },
    ],
    [t]
  );

  const simpleStarterPrompts = useMemo(
    () => [
      { title: t('starter.simple.1.title'), prompt: t('starter.simple.1.prompt') },
      { title: t('starter.simple.2.title'), prompt: t('starter.simple.2.prompt') },
      { title: t('starter.simple.3.title'), prompt: t('starter.simple.3.prompt') },
      { title: t('starter.simple.4.title'), prompt: t('starter.simple.4.prompt') },
    ],
    [t]
  );
  const [profiles, setProfiles] = useState<EngineProfile[]>(() => {
    const loaded = safeLoadJSON(STORAGE_KEYS.profiles, DEFAULT_PROFILES);
    if (loaded.length === 0) return DEFAULT_PROFILES;
    let shouldMigrateNumCtx = false;
    try {
      if (!window.localStorage.getItem('matrixel.migrated.numctx.v1')) {
        shouldMigrateNumCtx = true;
        window.localStorage.setItem('matrixel.migrated.numctx.v1', '1');
      }
    } catch {
      // Ignore storage errors
    }
    let savedOllamaPrimary = '';
    let savedOllamaFallback = '';
    try {
      savedOllamaPrimary = window.localStorage.getItem(OLLAMA_PRIMARY_URL_STORAGE_KEY) || '';
      savedOllamaFallback = window.localStorage.getItem(OLLAMA_FALLBACK_URL_STORAGE_KEY) || '';
    } catch {
      // Ignore storage errors
    }
    return loaded.map((p) => {
      if (p.id === 'gemini-cloud') {
        const ghostRe = /^(gemini-1\.|gemini-2\.0|gemini-pro$|gemini-4-(hydrogen|argon|neon|carbon)$|gemini-nano-banana-2\.1$|gemini-3\.1-flash-lite-image$|gemini-3\.8-)/i;
        const cleanDiscovered = Array.isArray(p.discoveredModels)
          ? p.discoveredModels.filter((m) => typeof m?.id === 'string' && !ghostRe.test(m.id))
          : [];
        const cleanSelected = typeof p.selectedModel === 'string' && ghostRe.test(p.selectedModel) ? '' : p.selectedModel;
        return { ...p, name: 'Cloud KI', discoveredModels: cleanDiscovered, selectedModel: cleanSelected };
      }
      if (p.id === 'ollama-local') {
        const nextNumCtx = shouldMigrateNumCtx && p.numCtx === 8192 ? 0 : p.numCtx;
        const nextBaseUrl =
          savedOllamaPrimary.trim() || p.baseUrl || 'http://localhost:11434';
        const nextFallback =
          p.fallbackBaseUrl !== undefined ? p.fallbackBaseUrl : savedOllamaFallback;
        return {
          ...p,
          baseUrl: nextBaseUrl,
          ...(nextFallback ? { fallbackBaseUrl: nextFallback } : {}),
          numCtx: nextNumCtx,
        };
      }
      if (shouldMigrateNumCtx && p.id === 'ollama-local' && p.numCtx === 8192) {
        return { ...p, numCtx: 0 };
      }
      return p;
    });
  });
  const [settings, setSettings] = useState<AppSettings>(() => {
    const loaded = safeLoadJSON(STORAGE_KEYS.settings, DEFAULT_SETTINGS);
    const migratedPrompt =
      typeof loaded.systemPrompt === 'string' && /Du bist Lumina\b/i.test(loaded.systemPrompt)
        ? loaded.systemPrompt.replace(/Du bist Lumina\b/gi, 'Du bist Matrixel')
        : loaded.systemPrompt || DEFAULT_SETTINGS.systemPrompt;
    const effectivePrompt = isDefaultSystemPrompt(migratedPrompt)
      ? getLocalizedDefaultSystemPrompt(language)
      : migratedPrompt;
    return {
      ...DEFAULT_SETTINGS,
      ...loaded,
      systemPrompt: effectivePrompt,
    };
  });
  const [conversations, setConversations] = useState<Conversation[]>(() => {
    try {
      window.localStorage.removeItem(STORAGE_KEYS.conversations);
    } catch {}
    const loaded: Conversation[] = [];
    return loaded.map((c) => {
      const rawMsgs = Array.isArray(c.messages) ? c.messages : [];
      const sanitizedMsgs: ChatMessage[] = rawMsgs.map((m) => {
        const isOrphanedEmptyAssistant =
          m.role === 'assistant' &&
          m.type !== 'system_notice' &&
          !m.content.trim() &&
          !(m.attachments && m.attachments.length > 0) &&
          !m.isError;
        if (isOrphanedEmptyAssistant) {
          return {
            ...m,
            content: t('messageList.stoppedBeforeOutput'),
            isError: true,
            statusText: undefined,
            activitySteps: undefined,
            startedAt: undefined,
          };
        }
        if (
          m.statusText !== undefined ||
          m.activitySteps !== undefined ||
          m.startedAt !== undefined
        ) {
          return {
            ...m,
            statusText: undefined,
            activitySteps: undefined,
            startedAt: undefined,
          };
        }
        return m;
      });
      const firstRealMsgIndex = sanitizedMsgs.find((m) => m.type !== 'system_notice')?.msgIndex;
      const isPartial =
        (c.messageCount ?? 0) > sanitizedMsgs.length ||
        (typeof firstRealMsgIndex === 'number' && firstRealMsgIndex > 1);
      return {
        ...c,
        messages: ensureMessageIndices(sanitizedMsgs, { preserveBaseOffset: isPartial }),
      };
    });
  });
  const [activeConversationId, setActiveConversationId] = useState<string | null>(() => {
    try {
      const saved = window.localStorage.getItem('matrixel_last_active_chat_id_v1');
      if (saved === '__new__') return null;
      if (saved && saved.trim()) return saved.trim();
    } catch {}
    return null;
  });

  const [cloudHealth, setCloudHealth] = useState<CloudProvidersHealth>({
    geminiConfigured: true,
    openaiConfigured: false,
    anthropicConfigured: false,
    openrouterConfigured: false,
    mistralConfigured: false,
    accessControlRequired: false,
  });
  const geminiConfigured = cloudHealth.geminiConfigured;
  const [syncProvider, setSyncProviderState] = useState<SyncProvider>(() => getSyncProvider());
  const [cloudSyncEnabled, setCloudSyncEnabledState] = useState<boolean>(() =>
    isCloudSyncEnabled()
  );
  const [supabaseConfigVersion, setSupabaseConfigVersion] = useState(0);
  const [rawFirebaseUser, setRawFirebaseUser] = useState<FirebaseUser | null>(null);
  const [firebaseAuthEmailVerified, setFirebaseAuthEmailVerified] = useState(false);
  const [firebaseAuthReady, setFirebaseAuthReady] = useState(
    () => !isFirebaseConfigured || !auth
  );
  const [rawSupabaseUser, setRawSupabaseUser] = useState<CloudUser | null>(null);
  const [supabaseRoomIdState, setSupabaseRoomIdState] = useState<string>(() => getSupabaseRoomId());
  const [supabaseAuthReady, setSupabaseAuthReady] = useState(false);

  const supabaseConfiguredState = useMemo(() => {
    void supabaseConfigVersion;
    return isSupabaseConfigured();
  }, [supabaseConfigVersion]);

  const activeSupabaseUser: CloudUser | null = useMemo(() => {
    if (rawSupabaseUser) return rawSupabaseUser;
    if (supabaseConfiguredState && supabaseRoomIdState) {
      return buildSupabaseRoomCloudUser(supabaseRoomIdState);
    }
    return null;
  }, [rawSupabaseUser, supabaseConfiguredState, supabaseRoomIdState]);

  const activeFirebaseMappedUser = useMemo(
    () => mapFirebaseUserToCloudUser(rawFirebaseUser),
    [rawFirebaseUser]
  );

  const cloudSyncAvailable =
    syncProvider === 'firebase'
      ? isFirebaseConfigured
      : syncProvider === 'supabase'
      ? supabaseConfiguredState
      : false;

  const authReady =
    syncProvider === 'firebase'
      ? firebaseAuthReady
      : syncProvider === 'supabase'
      ? supabaseAuthReady
      : true;

  const rawActiveUser: CloudUser | null =
    syncProvider === 'firebase'
      ? activeFirebaseMappedUser
      : syncProvider === 'supabase'
      ? activeSupabaseUser
      : null;

  const effectiveEmailVerified =
    syncProvider === 'firebase'
      ? firebaseAuthEmailVerified
      : rawActiveUser
      ? rawActiveUser.emailVerified
      : false;

  const cloudUser: CloudUser | null =
    rawActiveUser && effectiveEmailVerified ? rawActiveUser : null;
  const pendingVerificationUser: CloudUser | null =
    rawActiveUser && !effectiveEmailVerified ? rawActiveUser : null;

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [quotaGuardEnabled, setQuotaGuardEnabledState] = useState<boolean>(() =>
    isQuotaGuardEnabled()
  );
  const [quotaMutedUntil, setQuotaMutedUntil] = useState<number | null>(() =>
    isQuotaGuardEnabled() ? getFirestoreQuotaMutedUntil() : null
  );
  const [p2pStatus, setP2pStatus] = useState<P2PStatusSnapshot>(() => p2pSync.getStatus());
  const [p2pDisconnectedAlert, setP2pDisconnectedAlert] = useState(false);
  const [isReconnectingP2P, setIsReconnectingP2P] = useState(false);
  const [latestP2PNotice, setLatestP2PNotice] = useState<{
    id: string;
    text: string;
    kind: 'connected' | 'disconnected';
  } | null>(null);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<
    'idle' | 'syncing' | 'synced' | 'paused' | 'error'
  >(() => {
    const initialProv = getSyncProvider();
    if (!isCloudSyncEnabled() || initialProv === 'none' || initialProv === 'p2p') return 'paused';
    return isQuotaGuardEnabled() && isFirestoreQuotaMuted() ? 'paused' : 'idle';
  });
  const [cloudSyncError, setCloudSyncError] = useState<string | null>(() => {
    if (!isQuotaGuardEnabled()) return null;
    const mins = getQuotaMuteRemainingMinutes();
    return mins > 0 ? t('modal.app.quotaGuardPaused', { mins }) : null;
  });
  const [hasMoreOlderByConv, setHasMoreOlderByConv] = useState<Record<string, boolean>>({});
  const [loadingOlderConvId, setLoadingOlderConvId] = useState<string | null>(null);
  const [cloudTransferProgress, setCloudTransferProgress] = useState<{
    active: boolean;
    current: number;
    total: number;
    title: string;
    doneMessage?: string;
    errorMessage?: string;
  } | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [desktopSidebarCollapsed, setDesktopSidebarCollapsed] = useState(false);
  const desktopSidebarCollapsedLiveRef = useRef(desktopSidebarCollapsed);
  desktopSidebarCollapsedLiveRef.current = desktopSidebarCollapsed;
  const hebammeGuideModeRef = useRef<'idle' | 'tour' | 'inspect'>('idle');
  const tourWasDesktopCollapsedRef = useRef<boolean | null>(null);

  useEffect(() => {
    const onGuideState = (ev: Event) => {
      const d = (ev as CustomEvent<{ windowId: string | null; mode: 'idle' | 'tour' | 'inspect' }>).detail;
      const nextMode = d?.mode || 'idle';
      const prevMode = hebammeGuideModeRef.current;
      hebammeGuideModeRef.current = nextMode;

      if (prevMode !== 'tour' && nextMode === 'tour') {
        tourWasDesktopCollapsedRef.current = desktopSidebarCollapsedLiveRef.current;
      } else if (prevMode === 'tour' && nextMode !== 'tour') {
        if (window.innerWidth < 1024) {
          setMobileMenuOpen(false);
        } else if (tourWasDesktopCollapsedRef.current !== null) {
          setDesktopSidebarCollapsed(tourWasDesktopCollapsedRef.current);
        }
        tourWasDesktopCollapsedRef.current = null;
      }
    };

    const onActiveSpot = (ev: Event) => {
      const spotId = (ev as CustomEvent<string | null>).detail;
      if (hebammeGuideModeRef.current !== 'tour') return;
      if (!spotId) return;

      const isSidebarSpot = spotId.startsWith('main-sb-');
      const isDrawerViewport = window.innerWidth < 1024;

      if (isDrawerViewport) {
        // Handy & Tablet (< 1024px): Seitenleiste ist eine überlagernde Schublade ->
        // bei Seitenleisten-Feldern öffnen, bei Hauptteil-Feldern sofort schließen!
        setMobileMenuOpen(isSidebarSpot);
      } else {
        // Großes Tablet / PC (>= 1024px): Wenn Seitenleiste geschlossen war, für Seitenleisten-Felder öffnen
        // und beim Wechsel zurück in den Hauptteil automatisch wieder schließen!
        if (isSidebarSpot) {
          if (desktopSidebarCollapsedLiveRef.current) {
            if (tourWasDesktopCollapsedRef.current === null) {
              tourWasDesktopCollapsedRef.current = true;
            }
            setDesktopSidebarCollapsed(false);
          }
        } else if (tourWasDesktopCollapsedRef.current === true) {
          setDesktopSidebarCollapsed(true);
        }
      }
    };

    window.addEventListener('matrixel:hebamme-guide-state', onGuideState);
    window.addEventListener('matrixel:hebamme-active-spot', onActiveSpot);
    return () => {
      window.removeEventListener('matrixel:hebamme-guide-state', onGuideState);
      window.removeEventListener('matrixel:hebamme-active-spot', onActiveSpot);
    };
  }, []);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<
    'engines' | 'behavior' | 'data' | 'conference'
  >('engines');
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [memoryModalOpen, setMemoryModalOpen] = useState(false);
  const [draftMemory, setDraftMemory] = useState<ConversationMemory>(() => createDefaultMemory());
  const [isCompressingMemory, setIsCompressingMemory] = useState(false);
  const [compressingBlockId, setCompressingBlockId] = useState<string | null>(null);
  const [memoryError, setMemoryError] = useState<string | null>(null);
  const [modelPickerOpen, setModelPickerOpen] = useState(false);
  const [cloudCategoryFilter, setCloudCategoryFilter] = useState<
    'all' | 'text' | 'reasoning' | 'image'
  >('all');
  const [defaultAi, setDefaultAi] = useState<DefaultAiConfig | null>(() => loadDefaultAi());
  const [defaultAiToast, setDefaultAiToast] = useState(false);
  const [liveGeminiModels, setLiveGeminiModels] = useState<
    Array<{ id: string; name: string; contextLength?: number }>
  >([]);
  const [fetchingGeminiLive, setFetchingGeminiLive] = useState(false);
  const [geminiLiveError, setGeminiLiveError] = useState<string | null>(null);
  const [showManualGeminiInput, setShowManualGeminiInput] = useState(false);
  const [manualGeminiId, setManualGeminiId] = useState('');
  const [draftChatConfig, setDraftChatConfig] = useState<DraftChatConfig | null>(() =>
    buildDraftConfigFromDefaultAi(profiles, loadDefaultAi())
  );
  const [draftCategory, setDraftCategory] = useState<string | undefined>(undefined);
  const [savedDefaultToast, setSavedDefaultToast] = useState(false);
  const [chatParamSnapshot, setChatParamSnapshot] = useState<{
    profileId: string;
    model: string;
    temperature: number;
    numCtx: number;
    thinkingMode?: ThinkingMode;
  } | null>(null);
  const [chatParamsHighlighted, setChatParamsHighlighted] = useState(false);
  const [palettePickerOpen, setPalettePickerOpen] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  useEffect(() => {
    installGlobalFlightRecorder();
  }, []);
  useEffect(() => {
    if (!isGenerating || typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
    let sentinel: { release: () => Promise<void> } | null = null;
    let cancelled = false;
    void (navigator as unknown as { wakeLock: { request: (tp: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock
      .request('screen')
      .then((s) => {
        if (cancelled) { void s.release().catch(() => {}); return; }
        sentinel = s;
        logFlightEvent('WAKE', 'screen WakeLock acquired');
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      if (sentinel) {
        void sentinel.release().catch(() => {});
        logFlightEvent('WAKE', 'screen WakeLock released');
      }
    };
  }, [isGenerating]);
  const [localWebEnabled, setLocalWebEnabled] = useState(false);
  const [webSearchDepth, setWebSearchDepth] = useState<WebSearchDepth>('fast');
  const [lowThinkingByConv, setLowThinkingByConv] = useState<Record<string, boolean>>(() => {
    try {
      const raw = window.localStorage.getItem("matrixel_low_thinking_by_conv_v1");
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? (parsed as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });
  useEffect(() => {
    try {
      window.localStorage.setItem("matrixel_low_thinking_by_conv_v1", JSON.stringify(lowThinkingByConv));
    } catch {
      // Speicherfehler ignorieren
    }
  }, [lowThinkingByConv]);
  const [allowArchiveAccess, setAllowArchiveAccess] = useState(false);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [loadingSpeechMessageId, setLoadingSpeechMessageId] = useState<string | null>(null);
  const [speechError, setSpeechError] = useState<string | null>(null);
  const [quoteInsert, setQuoteInsert] = useState<{ id: number; text: string } | null>(null);
  const [userProfile, setUserProfile] = useState<LocalUserProfile>(() => loadLocalUserProfile());
  const [matrixelDeviceId] = useState<string>(() => getOrCreateMatrixelDeviceId());
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const visionWasExplicitlySavedRef = useRef<boolean>(
    typeof window !== 'undefined' &&
      window.localStorage.getItem('visionProvider') !== null &&
      window.localStorage.getItem('visionModel') !== null
  );
  const [visionTarget, setVisionTarget] = useState<VisionTargetConfig>(() =>
    loadVisionTarget(profiles).config
  );
  const [localRouteVersion, setLocalRouteVersion] = useState(0);
  const [wolConfig, setWolConfig] = useState<WolConfig>(() => loadWolConfig());
  const [wolButtonState, setWolButtonState] = useState<'idle' | 'waking' | 'awake'>('idle');
  const wolPollIntervalRef = useRef<number | null>(null);
  const wolAwakeTimeoutRef = useRef<number | null>(null);
  const [e2eeActive, setE2eeActive] = useState<boolean>(() => isE2EEActive());
  const [e2eeConfigVersion, setE2eeConfigVersion] = useState(0);
  const [isAppLocked, setIsAppLocked] = useState<boolean>(() => shouldStartLocked());
  const [appLockActive, setAppLockActive] = useState<boolean>(() => isAppLockActive());
  const [appLockTimeout, setAppLockTimeoutState] = useState<AppLockTimeout>(() =>
    getAppLockTimeout()
  );
  const lastUserActivityAtRef = useRef<number>(Date.now());
  const hiddenSinceAtRef = useRef<number | null>(null);

  useEffect(() => {
    return subscribeLocalRouteChange(() => {
      setLocalRouteVersion((v) => v + 1);
    });
  }, []);

  useEffect(() => {
    const unsubWol = subscribeWolConfigChange(() => {
      setWolConfig(loadWolConfig());
    });
    return () => {
      unsubWol();
      if (wolPollIntervalRef.current !== null) {
        window.clearInterval(wolPollIntervalRef.current);
        wolPollIntervalRef.current = null;
      }
      if (wolAwakeTimeoutRef.current !== null) {
        window.clearTimeout(wolAwakeTimeoutRef.current);
        wolAwakeTimeoutRef.current = null;
      }
    };
  }, []);

  const handleWakeHomePc = async (targetMacs?: string[]) => {
    if (wolButtonState === 'waking') return;
    if (wolPollIntervalRef.current !== null) {
      window.clearInterval(wolPollIntervalRef.current);
      wolPollIntervalRef.current = null;
    }
    if (wolAwakeTimeoutRef.current !== null) {
      window.clearTimeout(wolAwakeTimeoutRef.current);
      wolAwakeTimeoutRef.current = null;
    }

    setWolButtonState('waking');
    void triggerWakePc(targetMacs && targetMacs.length > 0 ? { ...wolConfig, targetMacs } : wolConfig);

    const startedAt = Date.now();
    const MAX_WAIT_MS = 60_000;
    let probeInFlight = false;

    const markPcAwake = (targetProfileId: string, models: EngineProfile['discoveredModels']) => {
      if (wolPollIntervalRef.current !== null) {
        window.clearInterval(wolPollIntervalRef.current);
        wolPollIntervalRef.current = null;
      }
      setProfiles((prev) =>
        prev.map((p) => {
          if (p.id !== targetProfileId) return p;
          const nextSelected =
            p.selectedModel && models.some((m) => m.id === p.selectedModel)
              ? p.selectedModel
              : models[0]?.id || p.selectedModel;
          return {
            ...p,
            discoveredModels: models,
            selectedModel: nextSelected,
          };
        })
      );
      setWolButtonState('awake');
      wolAwakeTimeoutRef.current = window.setTimeout(() => {
        setWolButtonState('idle');
        wolAwakeTimeoutRef.current = null;
      }, 10_000);
    };

    const runBootCheck = async () => {
      if (probeInFlight) return;
      if (Date.now() - startedAt >= MAX_WAIT_MS) {
        if (wolPollIntervalRef.current !== null) {
          window.clearInterval(wolPollIntervalRef.current);
          wolPollIntervalRef.current = null;
        }
        setWolButtonState('idle');
        return;
      }

      const targetProfile =
        profilesRef.current.find((p) => p.provider === 'ollama') ??
        profilesRef.current.find((p) => p.provider === 'openai-compatible');
      if (!targetProfile) {
        if (wolPollIntervalRef.current !== null) {
          window.clearInterval(wolPollIntervalRef.current);
          wolPollIntervalRef.current = null;
        }
        setWolButtonState('idle');
        return;
      }

      probeInFlight = true;
      try {
        clearLocalRouteCache(targetProfile.id);
        const result = await discoverLocalModels(targetProfile, { forceProbe: true });
        markPcAwake(targetProfile.id, result.models);
      } catch {
        if (Date.now() - startedAt >= MAX_WAIT_MS) {
          if (wolPollIntervalRef.current !== null) {
            window.clearInterval(wolPollIntervalRef.current);
            wolPollIntervalRef.current = null;
          }
          setWolButtonState('idle');
        }
      } finally {
        probeInFlight = false;
      }
    };

    wolPollIntervalRef.current = window.setInterval(() => {
      void runBootCheck();
    }, 3000);
    // Run an initial check after 2.5s in case the PC is already awake or waking quickly
    window.setTimeout(() => {
      if (wolPollIntervalRef.current !== null) {
        void runBootCheck();
      }
    }, 2500);
  };

  const [lastActiveAi, setLastActiveAi] = useState<{ providerId: string; model: string }>(() => {
    try {
      const storedProvider = window.localStorage.getItem(LAST_ACTIVE_AI_KEYS.provider)?.trim();
      const storedModel = window.localStorage.getItem(LAST_ACTIVE_AI_KEYS.model)?.trim();
      if (storedProvider && storedProvider !== 'none' && storedModel && storedModel !== 'none') {
        return { providerId: storedProvider, model: storedModel };
      }
    } catch {
      // Ignore storage errors
    }
    const savedDef = loadDefaultAi();
    if (savedDef && savedDef.providerId !== 'none' && savedDef.model !== 'none') {
      return { providerId: savedDef.providerId, model: savedDef.model };
    }
    const fallbackProf =
      profiles.find((p) => p.id === settings.activeProfileId) ?? profiles[0];
    return {
      providerId: fallbackProf?.id || 'gemini-cloud',
      model: fallbackProf?.selectedModel || 'gemini-3.1-flash-lite',
    };
  });
  const lastActiveAiRef = useRef(lastActiveAi);
  lastActiveAiRef.current = lastActiveAi;

  const userProfileRef = useRef<LocalUserProfile>(userProfile);
  userProfileRef.current = userProfile;
  const deviceChatConfigsRef = useRef<Record<string, DeviceChatConfig>>(loadDeviceChatConfigs());
  const [deviceCfgTick, setDeviceCfgTick] = useState(0);
  const persistDeviceChatConfig = (convId: string, patch: Partial<DeviceChatConfig>) => {
    const nextMap = {
      ...deviceChatConfigsRef.current,
      [convId]: {
        ...(deviceChatConfigsRef.current[convId] ?? {}),
        ...patch,
      },
    };
    deviceChatConfigsRef.current = nextMap;
    saveDeviceChatConfigs(nextMap);
    setDeviceCfgTick((n) => n + 1);
  };
  const abortControllerRef = useRef<AbortController | null>(null);
  const mainScrollRef = useRef<HTMLElement>(null);
  const isNearBottomRef = useRef(true);
  const lastScrolledConvIdRef = useRef<string | null>(null);
  const pendingUserActionScrollRef = useRef(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const modelPickerRef = useRef<HTMLDivElement>(null);
  const chatParamsSectionRef = useRef<HTMLDivElement>(null);
  const chatParamsHighlightTimerRef = useRef<number | null>(null);
  const palettePickerRef = useRef<HTMLDivElement>(null);
  const conversationsRef = useRef<Conversation[]>(conversations);
  conversationsRef.current = conversations;
  const activeConversationIdRef = useRef<string | null>(activeConversationId);
  activeConversationIdRef.current = activeConversationId;
  useEffect(() => {
    terminalBrueckeClient.setzeAktivenChatId(activeConversationId);
  }, [activeConversationId]);
  const profilesRef = useRef<EngineProfile[]>(profiles);
  profilesRef.current = profiles;
  const settingsRef = useRef<AppSettings>(settings);
  settingsRef.current = settings;
  const cloudUserRef = useRef<CloudUser | null>(cloudUser);
  cloudUserRef.current = cloudUser;
  const localWebEnabledRef = useRef(localWebEnabled);
  localWebEnabledRef.current = localWebEnabled;
  const webSearchDepthRef = useRef<WebSearchDepth>(webSearchDepth);
  webSearchDepthRef.current = webSearchDepth;
  const lowThinkingByConvRef = useRef<Record<string, boolean>>(lowThinkingByConv);
  lowThinkingByConvRef.current = lowThinkingByConv;
  const allowArchiveAccessRef = useRef(allowArchiveAccess);
  allowArchiveAccessRef.current = allowArchiveAccess;
  const activeStreamingMsgIdRef = useRef<string | null>(null);
  const activeTurnRef = useRef<{
    conversationId: string;
    userMessage: ChatMessage;
    assistantMessageId: string;
  } | null>(null);
  const protectedTurnUserMsgsRef = useRef<
    Map<
      string,
      {
        conversationId: string;
        userMessage: ChatMessage;
        assistantMessageId?: string;
      }
    >
  >(new Map());
  const cloudWriteQueueRef = useRef<Promise<void>>(Promise.resolve());
  const migratedUidsRef = useRef<Set<string>>(new Set());
  const knownCloudIdsByTargetRef = useRef<Map<string, Set<string>>>(new Map());
  const explicitlyDeletedIdsRef = useRef<Set<string>>(new Set());
  const pendingLocalIdsRef = useRef<Set<string>>(new Set());
  const stoppedSavedMsgIdsRef = useRef<Set<string>>(new Set());
  const compressingConvIdsRef = useRef<Set<string>>(new Set());
  const pendingRecompressQueueRef = useRef<Map<string, Set<string>>>(new Map());
  const pendingRecompressTimersRef = useRef<Map<string, number>>(new Map());
  const savedDefaultTimerRef = useRef<number | null>(null);
  const defaultAiToastTimerRef = useRef<number | null>(null);
  const geminiConfiguredRef = useRef(geminiConfigured);
  geminiConfiguredRef.current = geminiConfigured;
  const hasMoreOlderMapRef = useRef<Record<string, boolean>>(hasMoreOlderByConv);
  hasMoreOlderMapRef.current = hasMoreOlderByConv;
  const loadingOlderConvIdRef = useRef<string | null>(loadingOlderConvId);
  loadingOlderConvIdRef.current = loadingOlderConvId;
  const lastExplicitDeleteAtRef = useRef<number>(0);
  const ttsControllerRef = useRef<TtsPlaybackController | null>(null);

  const hasUnloadedCloudHistory = (conv?: Conversation | null): boolean => {
    if (!conv) return false;
    if (hasMoreOlderMapRef.current[conv.id]) return true;
    const uid = cloudUserRef.current?.uid;
    if (uid) {
      const wm = getConversationSyncWatermark(uid, conv.id);
      if (wm?.hasMoreOlder) return true;
    }
    const firstRealMsg = conv.messages.find((m) => m.type !== 'system_notice');
    if (typeof firstRealMsg?.msgIndex === 'number' && firstRealMsg.msgIndex > 1) {
      return true;
    }
    return (conv.messageCount ?? 0) > conv.messages.length;
  };

  useEffect(() => {
    const timers = pendingRecompressTimersRef.current;
    if (!isQuotaGuardEnabled()) {
      clearFirestoreQuotaMute();
      setQuotaMutedUntil(null);
    }
    const unsubQuota = subscribeQuotaMute((until) => {
      if (!isQuotaGuardEnabled()) {
        setQuotaMutedUntil(null);
        return;
      }
      setQuotaMutedUntil(until);
      if (until && until > Date.now()) {
        const mins = Math.max(1, Math.ceil((until - Date.now()) / 60_000));
        setCloudSyncStatus('paused');
        setCloudSyncError(t('modal.app.quotaGuardPaused', { mins }));
      } else {
        setCloudSyncStatus((prev) => (prev === 'paused' ? 'idle' : prev));
        setCloudSyncError(null);
      }
    });
    return () => {
      unsubQuota();
      cancelAllDebouncedCloudTasks();
      ttsControllerRef.current?.stop();
      ttsControllerRef.current = null;
      if (savedDefaultTimerRef.current !== null) {
        window.clearTimeout(savedDefaultTimerRef.current);
        savedDefaultTimerRef.current = null;
      }
      if (defaultAiToastTimerRef.current !== null) {
        window.clearTimeout(defaultAiToastTimerRef.current);
        defaultAiToastTimerRef.current = null;
      }
      if (chatParamsHighlightTimerRef.current !== null) {
        window.clearTimeout(chatParamsHighlightTimerRef.current);
        chatParamsHighlightTimerRef.current = null;
      }
      for (const timerId of timers.values()) {
        window.clearTimeout(timerId);
      }
      timers.clear();
    };
  }, []);

  // Automatically lift the 15-minute quota pause when its timer expires
  useEffect(() => {
    if (!quotaMutedUntil) return;
    if (!isQuotaGuardEnabled()) {
      clearFirestoreQuotaMute();
      setQuotaMutedUntil(null);
      return;
    }
    const remainingMs = quotaMutedUntil - Date.now();
    if (remainingMs <= 0) {
      setQuotaMutedUntil(null);
      return;
    }
    const timer = window.setTimeout(() => {
      setQuotaMutedUntil(getFirestoreQuotaMutedUntil());
    }, remainingMs + 250);
    return () => window.clearTimeout(timer);
  }, [quotaMutedUntil]);

  const handleCloudSyncFailure = (err: unknown, fallback: string) => {
    const guardActive = isQuotaGuardEnabled();
    if (guardActive && (isFirestoreQuotaError(err) || isFirestoreQuotaMuted())) {
      const mins = getQuotaMuteRemainingMinutes() || 15;
      setQuotaMutedUntil(getFirestoreQuotaMutedUntil());
      setCloudSyncStatus('paused');
      setCloudSyncError(t('modal.app.quotaGuardPaused', { mins }));
      return;
    }
    setCloudSyncStatus('error');
    setCloudSyncError(formatCloudSyncErrorMessage(err, fallback, guardActive));
  };

  const enqueueCloudWrite = (task: () => Promise<void>) => {
    if (syncProvider === 'none' || syncProvider === 'p2p' || !isCloudSyncEnabled()) {
      setCloudSyncStatus('paused');
      return;
    }
    if (syncProvider === 'firebase' && isFirestoreQuotaMuted()) {
      setCloudSyncStatus('paused');
      return;
    }
    setCloudSyncStatus('syncing');
    cloudWriteQueueRef.current = cloudWriteQueueRef.current
      .then(async () => {
        const currentProv = getSyncProvider();
        if (currentProv === 'none' || currentProv === 'p2p' || !isCloudSyncEnabled()) {
          setCloudSyncStatus('paused');
          return;
        }
        if (currentProv === 'firebase' && isFirestoreQuotaMuted()) return;
        await task();
        setCloudSyncStatus('synced');
        setCloudSyncError(null);
      })
      .catch((err: unknown) => {
        console.warn('Cloud-Sync error:', err);
        handleCloudSyncFailure(err, t('app.syncFailed'));
      });
  };

  const enqueueDebouncedCloudWrite = (
    key: string,
    task: () => Promise<void>,
    delayMs = 1500
  ) => {
    if (syncProvider === 'none' || syncProvider === 'p2p' || !isCloudSyncEnabled()) {
      setCloudSyncStatus('paused');
      return;
    }
    if (syncProvider === 'firebase' && isFirestoreQuotaMuted()) {
      setCloudSyncStatus('paused');
      return;
    }
    scheduleDebouncedCloudTask(
      key,
      delayMs,
      () =>
        new Promise<void>((resolve, reject) => {
          cloudWriteQueueRef.current = cloudWriteQueueRef.current
            .then(async () => {
              const currentProv = getSyncProvider();
              if (currentProv === 'none' || currentProv === 'p2p' || !isCloudSyncEnabled()) {
                setCloudSyncStatus('paused');
                resolve();
                return;
              }
              if (currentProv === 'firebase' && isFirestoreQuotaMuted()) {
                resolve();
                return;
              }
              await task();
              setCloudSyncStatus('synced');
              setCloudSyncError(null);
              resolve();
            })
            .catch((err: unknown) => {
              console.warn('Cloud-Sync error (debounce):', err);
              handleCloudSyncFailure(err, t('app.syncFailed'));
              reject(err);
            });
        })
    );
  };


  const releaseProtectedTurnUserMsg = (msgId?: string | null) => {
    if (!msgId) return;
    if (activeTurnRef.current?.userMessage.id === msgId) return;
    protectedTurnUserMsgsRef.current.delete(msgId);
  };

  const toggleTheme = () => {
    const isCurrentlyDark = document.documentElement.classList.contains('dark');
    setSettings((prev) => ({ ...prev, theme: isCurrentlyDark ? 'light' : 'dark' }));
  };

  const openSettings = (
    tab: 'engines' | 'behavior' | 'data' | 'conference' = 'engines'
  ) => {
    setSettingsTab(tab);
    setSettingsOpen(true);
  };

  const activePaletteId: ColorPaletteId = settings.palette ?? 'ocean';
  const simpleMode = settings.uiMode === 'simple';
  const [draftWorkbenchSettings, setDraftWorkbenchSettings] = useState<import('./types/chat').ConversationWorkbenchSettings>({});
  const [draftWorkbenchId, setDraftWorkbenchId] = useState<string | null>(null);

  const {
    enabledModules,
    setEnabledModules,
    workbenchDbStats,
    setWorkbenchDbStats,
    workbenchPanelOpen,
    setWorkbenchPanelOpen,
    pendingExternalWbOrder,
    setPendingExternalWbOrder,
    workbenchAutoWrite,
    setWorkbenchAutoWrite,
    isWorkbenchRunning,
    setIsWorkbenchRunning,
    workbenchElapsedSec,
    memoryInspectorInitialTab,
    setMemoryInspectorInitialTab,
    workbenchAbortRef,
    refreshCloudHealth,
  } = useAppPersistenceAndAuth({
    activeConversationId,
    activeConversationIdRef,
    activePaletteId,
    appLockActive,
    appLockTimeout,
    cloudUserRef,
    conversations,
    conversationsRef,
    e2eeConfigVersion,
    geminiConfigured,
    hiddenSinceAtRef,
    isAppLocked,
    language,
    lastUserActivityAtRef,
    modelPickerOpen,
    modelPickerRef,
    palettePickerOpen,
    palettePickerRef,
    profiles,
    setActiveConversationId,
    setAppLockActive,
    setAppLockTimeoutState,
    setCloudHealth,
    setCloudSyncEnabledState,
    setCloudSyncError,
    setCloudSyncStatus,
    setConversations,
    setE2eeActive,
    setE2eeConfigVersion,
    setFirebaseAuthEmailVerified,
    setFirebaseAuthReady,
    setIsAppLocked,
    setModelPickerOpen,
    setPalettePickerOpen,
    setProfiles,
    setRawFirebaseUser,
    setRawSupabaseUser,
    setSettings,
    setSupabaseAuthReady,
    setSupabaseConfigVersion,
    setSupabaseRoomIdState,
    setSyncProviderState,
    setVisionTarget,
    settings,
    settingsRef,
    supabaseConfigVersion,
    t,
    visionWasExplicitlySavedRef,
  });

  const {
    ensureProtectedTurnMessagesForConv,
    handleLoadOlderMessages,
    handleLoadAllOlderMessages,
    handleToggleQuotaGuard,
    loadMissingArchiveForRecall,
    handleChangeSyncProvider,
    handleToggleCloudSyncEnabled,
    handleTransferAllChatsToCloud,
    handleManualSyncNow,
  } = useCloudSyncEngine({
    activeConversationId,
    activeStreamingMsgIdRef,
    activeSupabaseUser,
    activeTurnRef,
    authReady,
    cloudSyncEnabled,
    cloudUser,
    cloudUserRef,
    conversations,
    conversationsRef,
    deviceChatConfigsRef,
    e2eeConfigVersion,
    enqueueCloudWrite,
    explicitlyDeletedIdsRef,
    firebaseAuthEmailVerified,
    handleCloudSyncFailure,
    hasMoreOlderMapRef,
    hasUnloadedCloudHistory,
    knownCloudIdsByTargetRef,
    lastExplicitDeleteAtRef,
    loadingOlderConvIdRef,
    migratedUidsRef,
    pendingLocalIdsRef,
    protectedTurnUserMsgsRef,
    quotaGuardEnabled,
    quotaMutedUntil,
    rawFirebaseUser,
    setCloudSyncEnabledState,
    setCloudSyncError,
    setCloudSyncStatus,
    setCloudTransferProgress,
    setConversations,
    setHasMoreOlderByConv,
    setLoadingOlderConvId,
    setQuotaGuardEnabledState,
    setQuotaMutedUntil,
    setSyncProviderState,
    settings,
    supabaseConfigVersion,
    supabaseConfiguredState,
    syncProvider,
    t,
  });

  useEffect(() => {
    const syncDraftWithDefault = () => {
      if (activeConversationId !== null) return;
      const fresh = buildDraftConfigFromDefaultAi(profilesRef.current, loadDefaultAi());
      if (fresh && fresh.modelOverride) {
        setDraftChatConfig((prev) =>
          prev?.profileId === fresh.profileId && prev?.modelOverride === fresh.modelOverride ? prev : fresh
        );
      }
    };
    syncDraftWithDefault();
    const unsubReg = modelRegistry.subscribe(syncDraftWithDefault);
    window.addEventListener('matrixel:default-ai-changed', syncDraftWithDefault);
    return () => {
      unsubReg();
      window.removeEventListener('matrixel:default-ai-changed', syncDraftWithDefault);
    };
  }, [activeConversationId]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) ?? null,
    [conversations, activeConversationId]
  );

  const baseDefaultProfile = useMemo(
    () => profiles.find((p) => p.id === settings.activeProfileId) ?? profiles[0],
    [profiles, settings.activeProfileId]
  );

  // Pure read-only resolution: switching chats never mutates global model defaults or other chats.
  const activeProfile: EngineProfile = useMemo(() => {
    if (activeConversation) {
      const devCfg = deviceChatConfigsRef.current[activeConversation.id];
      const effProfileId = devCfg?.profileId ?? activeConversation.profileId;
      const effModelOverride =
        devCfg?.profileId !== undefined ? devCfg.modelOverride : activeConversation.modelOverride;
      if (isNoAiConfig(effProfileId, effModelOverride)) {
        return { ...NO_AI_PROFILE };
      }
      const base =
        (effProfileId
          ? profiles.find((p) => p.id === effProfileId)
          : undefined) ?? baseDefaultProfile;
      const effectiveModel = effModelOverride ?? base.selectedModel;
      const defs = getModelDefaults(base, effectiveModel);
      const effTemp = devCfg?.temperatureOverride ?? activeConversation.temperatureOverride;
      const effCtx = devCfg?.numCtxOverride ?? activeConversation.numCtxOverride;
      return {
        ...base,
        selectedModel: effectiveModel,
        temperature: typeof effTemp === 'number' ? effTemp : defs.temperature,
        numCtx: typeof effCtx === 'number' ? effCtx : defs.numCtx,
      };
    }

    const draftProfileId = draftChatConfig?.profileId ?? settings.activeProfileId;
    if (isNoAiConfig(draftProfileId, draftChatConfig?.modelOverride)) {
      return { ...NO_AI_PROFILE };
    }
    const base = profiles.find((p) => p.id === draftProfileId) ?? baseDefaultProfile;
    const effectiveModel = draftChatConfig?.modelOverride ?? base.selectedModel;
    const defs = getModelDefaults(base, effectiveModel);
    return {
      ...base,
      selectedModel: effectiveModel,
      temperature:
        typeof draftChatConfig?.temperatureOverride === 'number'
          ? draftChatConfig.temperatureOverride
          : defs.temperature,
      numCtx:
        typeof draftChatConfig?.numCtxOverride === 'number'
          ? draftChatConfig.numCtxOverride
          : defs.numCtx,
    };
  }, [activeConversation, baseDefaultProfile, draftChatConfig, profiles, settings.activeProfileId, deviceCfgTick]);

  const isNoAiMode =
    activeProfile.provider === 'none' ||
    activeProfile.id === 'none' ||
    activeProfile.selectedModel === 'none';

  useEffect(() => {
    if (
      activeProfile.provider !== 'none' &&
      activeProfile.id !== 'none' &&
      activeProfile.selectedModel &&
      activeProfile.selectedModel !== 'none'
    ) {
      const next = { providerId: activeProfile.id, model: activeProfile.selectedModel };
      setLastActiveAi((prev) =>
        prev.providerId === next.providerId && prev.model === next.model ? prev : next
      );
      try {
        window.localStorage.setItem(LAST_ACTIVE_AI_KEYS.provider, next.providerId);
        window.localStorage.setItem(LAST_ACTIVE_AI_KEYS.model, next.model);
      } catch {
        // Ignore storage errors
      }
    }
  }, [activeProfile.id, activeProfile.provider, activeProfile.selectedModel]);

  const modelDefaultThinking =
    isNoAiMode
      ? undefined
      : getCloudModelDefaultThinking(activeProfile, activeProfile.selectedModel);
  const activeThinkingMode: ThinkingMode = activeConversation
    ? activeConversation.thinkingMode ?? modelDefaultThinking ?? settings.thinkingMode ?? 'auto'
    : draftChatConfig?.thinkingMode ?? modelDefaultThinking ?? settings.thinkingMode ?? 'auto';
  const activeConvThinkingKey = activeConversationId || '__draft__';
  const activeThinkingSelection: ComposerThinkingSelection =
    activeThinkingMode === 'off_min'
      ? lowThinkingByConv[activeConvThinkingKey]
        ? 'low'
        : 'off'
      : activeThinkingMode;

  const defaultChatMemory = useMemo(() => createDefaultMemory(), []);

  const activeMemory: ConversationMemory = useMemo(
    () => (activeConversation ? activeConversation.memory ?? defaultChatMemory : draftMemory),
    [activeConversation, defaultChatMemory, draftMemory]
  );

  const scrollContainerToBottom = (behavior: ScrollBehavior = 'auto') => {
    defaultChatSendScrollLotse.scrolleAnsEnde(
      mainScrollRef.current,
      messagesEndRef.current,
      behavior
    );
  };

  const lastAssistantMsg = useMemo(() => {
    const msgs = activeConversation?.messages;
    if (!msgs || msgs.length === 0) return null;
    for (let i = msgs.length - 1; i >= 0; i--) {
      if (msgs[i].role === 'assistant' && msgs[i].type !== 'system_notice') return msgs[i];
      if (msgs[i].role === 'user') break;
    }
    return null;
  }, [activeConversation?.messages]);

  const streamingGrowthSignature = isGenerating
    ? `${lastAssistantMsg?.id ?? ''}:${lastAssistantMsg?.content?.length ?? 0}:${lastAssistantMsg?.thinking?.length ?? 0}`
    : `idle:${lastAssistantMsg?.id ?? ''}`;

  useEffect(() => {
    const msgCount = activeConversation?.messages.length ?? 0;
    const convId = activeConversation?.id ?? null;

    if (convId !== lastScrolledConvIdRef.current) {
      if (msgCount > 0) {
        lastScrolledConvIdRef.current = convId;
        isNearBottomRef.current = true;
        window.requestAnimationFrame(() => {
          defaultChatSendScrollLotse.beimChatWechsel(mainScrollRef.current, messagesEndRef.current);
        });
      }
      return;
    }

    if (pendingUserActionScrollRef.current) {
      pendingUserActionScrollRef.current = false;
      isNearBottomRef.current = true;
      defaultChatSendScrollLotse.beimSendenStarten(mainScrollRef.current, messagesEndRef.current);
      return;
    }

    defaultChatSendScrollLotse.synchronisiereAntwortWachstum(
      mainScrollRef.current,
      messagesEndRef.current,
      lastAssistantMsg?.id ?? null,
      isGenerating
    );
  }, [activeConversation?.id, activeConversation?.messages.length, isGenerating, streamingGrowthSignature, lastAssistantMsg?.id]);

  const stopSpeech = () => {
    ttsControllerRef.current?.stop();
    ttsControllerRef.current = null;
    setSpeakingMessageId(null);
    setLoadingSpeechMessageId(null);
  };

  const skipConvChangeStopSpeechRef = useRef(false);
  const hebammeIntroSeqRef = useRef(0);
  useEffect(() => {
    if (skipConvChangeStopSpeechRef.current) {
      skipConvChangeStopSpeechRef.current = false;
      return;
    }
    hebammeIntroSeqRef.current++;
    stopSpeech();
    setSpeechError(null);
  }, [activeConversationId]);

  const speakText = (msg: ChatMessage) => {
    const wasActive = speakingMessageId === msg.id || loadingSpeechMessageId === msg.id;
    stopSpeech();
    setSpeechError(null);
    if (wasActive) return;

    ttsControllerRef.current = startHybridSpeech({
      rawText: msg.content,
      geminiConfigured: geminiConfiguredRef.current,
      onLoading: () => {
        setLoadingSpeechMessageId(msg.id);
      },
      onPlaying: () => {
        setLoadingSpeechMessageId(null);
        setSpeakingMessageId(msg.id);
      },
      onFinished: () => {
        ttsControllerRef.current = null;
        setLoadingSpeechMessageId(null);
        setSpeakingMessageId(null);
      },
      onError: (errMsg) => {
        ttsControllerRef.current = null;
        setLoadingSpeechMessageId(null);
        setSpeakingMessageId(null);
        setSpeechError(errMsg);
      },
    });
  };

  const handleStop = () => {
    const streamingId = activeStreamingMsgIdRef.current;
    const activeTurnSnapshot =
      activeTurnRef.current?.assistantMessageId === streamingId ? activeTurnRef.current : null;
    const targetConv =
      (activeConversationId
        ? conversationsRef.current.find((c) => c.id === activeConversationId)
        : undefined) ??
      (streamingId
        ? conversationsRef.current.find((c) => c.messages.some((m) => m.id === streamingId))
        : undefined);

    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    activeStreamingMsgIdRef.current = null;
    activeTurnRef.current = null;
    setIsGenerating(false);

    if (targetConv && streamingId) {
      const partialMsg = targetConv.messages.find((m) => m.id === streamingId);
      if (partialMsg) {
        const cleanedRawPartial = stripLeadingAssistantPrefixes(partialMsg.content);
        const hasOutput = Boolean(
          cleanedRawPartial.trim() || (partialMsg.attachments && partialMsg.attachments.length > 0)
        );
        const opens = (cleanedRawPartial.match(/<think>/g) ?? []).length;
        const closes = (cleanedRawPartial.match(/<\/think>/g) ?? []).length;
        const closedContent =
          hasOutput && opens > closes ? `${cleanedRawPartial}\n</think>` : cleanedRawPartial;

        const cleanedMsg: ChatMessage = hasOutput
          ? {
              ...partialMsg,
              content: closedContent,
              statusText: undefined,
              activitySteps: undefined,
              startedAt: undefined,
            }
          : {
              ...partialMsg,
              content: t('messageList.stoppedBeforeOutput'),
              isError: true,
              statusText: undefined,
              activitySteps: undefined,
              startedAt: undefined,
            };

        const targetConvId = targetConv.id;
        const turnUserMsg = activeTurnSnapshot?.userMessage;
        const applyStopUpdate = (c: Conversation): Conversation => {
          const mapped = c.messages.map((m) => (m.id === streamingId ? cleanedMsg : m));
          const safeguarded = ensureProtectedTurnMessagesForConv(c, mapped, {
            userMessage: turnUserMsg,
            assistantMessageId: streamingId,
          });
          return {
            ...c,
            messages: safeguarded,
            messageCount: Math.max(c.messageCount ?? 0, safeguarded.length),
          };
        };

        const nextConvForCloud = applyStopUpdate(targetConv);
        conversationsRef.current = conversationsRef.current.map((c) =>
          c.id === targetConvId ? applyStopUpdate(c) : c
        );
        setConversations((prev) =>
          prev.map((c) => (c.id === targetConvId ? applyStopUpdate(c) : c))
        );

        if (cloudUser && hasOutput) {
          stoppedSavedMsgIdsRef.current.add(streamingId);
          const stopAssistantIdx = nextConvForCloud.messages.findIndex((m) => m.id === streamingId);
          const stopUserMsg =
            (turnUserMsg
              ? nextConvForCloud.messages.find((m) => m.id === turnUserMsg.id) ?? turnUserMsg
              : undefined) ??
            [...(stopAssistantIdx >= 0 ? nextConvForCloud.messages.slice(0, stopAssistantIdx) : nextConvForCloud.messages)]
              .reverse()
              .find((m) => m.role === 'user' && m.type !== 'system_notice');
          const stopMsgCount = Math.max(
            nextConvForCloud.messageCount ?? 0,
            nextConvForCloud.messages.length
          );
          const stopConvMeta = {
            id: targetConv.id,
            title: targetConv.title,
            profileId: targetConv.profileId || activeProfile.id,
            modelOverride:
              targetConv.modelOverride || partialMsg.modelLabel || activeProfile.selectedModel,
            temperatureOverride: targetConv.temperatureOverride ?? activeProfile.temperature,
            numCtxOverride: targetConv.numCtxOverride ?? activeProfile.numCtx,
            thinkingMode: targetConv.thinkingMode,
            messageCount: stopMsgCount,
          };
          enqueueCloudWrite(async () => {
            try {
              if (stopUserMsg && !isE2EELockedPlaceholder(stopUserMsg.content)) {
                await saveTurnMessageToCloud({
                  uid: cloudUser.uid,
                  conversation: {
                    ...stopConvMeta,
                    messageCount: Math.max(1, stopMsgCount - 1),
                  },
                  isNewConversation: false,
                  message: stopUserMsg,
                  isNewMessage: true,
                });
              }
              await saveTurnMessageToCloud({
                uid: cloudUser.uid,
                conversation: stopConvMeta,
                isNewConversation: false,
                message: cleanedMsg,
                isNewMessage: true,
              });
            } finally {
              releaseProtectedTurnUserMsg(stopUserMsg?.id);
            }
          });
        } else {
          releaseProtectedTurnUserMsg(turnUserMsg?.id);
        }
      } else {
        releaseProtectedTurnUserMsg(activeTurnSnapshot?.userMessage.id);
      }
    } else {
      releaseProtectedTurnUserMsg(activeTurnSnapshot?.userMessage.id);
    }
  };

  const resolveConversationMessages = async (conv: Conversation): Promise<ChatMessage[]> => {
    let best: ChatMessage[] = Array.isArray(conv.messages) ? conv.messages : [];
    try {
      const vaultConv = await loadSingleChatFromVault(conv.id);
      if (vaultConv && Array.isArray(vaultConv.messages) && vaultConv.messages.length > best.length) {
        best = await hydrateMessagesMediaForLlm(vaultConv.messages);
      }
    } catch {
      // Fallback auf RAM / Cloud
    }
    if (cloudUser && (conv.messageCount ?? 0) > best.length) {
      try {
        const cloudMsgs = await fetchConversationMessagesOnce(cloudUser.uid, conv.id);
        if (Array.isArray(cloudMsgs) && cloudMsgs.length > best.length) {
          best = cloudMsgs;
        }
      } catch {
        // behalte best
      }
    }
    return best;
  };

  const isLoadingCloudMessages = Boolean(
    (syncProvider === 'firebase' || syncProvider === 'supabase') &&
      cloudSyncEnabled &&
      cloudUser &&
      !(syncProvider === 'firebase' && quotaMutedUntil) &&
      cloudSyncStatus !== 'error' &&
      activeConversation &&
      activeConversation.messages.length === 0 &&
      (activeConversation.messageCount ?? 0) > 0
  );
  const isEmptyChat =
    !activeConversation ||
    (activeConversation.messages.length === 0 && !isLoadingCloudMessages);


  const {
    handleStartConferenceForActiveChat,
    handleStopConference,
    handleReconnectConference,
    handleSignInGoogle,
    handleRefreshEmailVerification,
    handleResendEmailVerification,
    handleSignOutGoogle,
  } = useConferenceP2PEngine({
    activeConversation,
    activeConversationIdRef,
    activeProfile,
    activeThinkingMode,
    cloudUser,
    conversationsRef,
    draftCategory,
    draftMemory,
    languageRef,
    matrixelDeviceId,
    migratedUidsRef,
    openSettings,
    p2pStatus,
    rawSupabaseUser,
    setActiveConversationId,
    setCloudSyncError,
    setCloudSyncStatus,
    setConversations,
    setFirebaseAuthEmailVerified,
    setIsReconnectingP2P,
    setLatestP2PNotice,
    setP2pDisconnectedAlert,
    setP2pStatus,
    setRawFirebaseUser,
    setRawSupabaseUser,
    setSupabaseRoomIdState,
    syncProvider,
    t,
    userProfile,
    userProfileRef,
  });

  const {
    maybeCompressMemory,
    handleUpdateMemory,
    handleDeleteMemoryBlocks,
    handleCompressNow,
    handleRecompressBlock,
    scheduleAutoRecompressBlock,
    applyActiveChatConfigChange,
    handleSelectNoAiMode,
    handleToggleNoAiMode,
    handleChangeThinkingMode,
    handleChangeThinkingSelection,
    handleSelectEngineProfile,
    handleSelectModel,
    handleLoadLiveGeminiModels,
    handleActivateLiveOrManualGeminiModel,
    handleChangeChatTemperature,
    handleChangeChatNumCtx,
    handleResetChatParamsToDefault,
    handleSaveCurrentAsModelDefault,
    handleSetDefaultAi,
    handleClearDefaultAi,
    handleUpdateVisionTarget,
  } = useMemoryAndModelActions({
    activeConversation,
    activeConversationId,
    activeProfile,
    activeThinkingMode,
    baseDefaultProfile,
    cloudUser,
    cloudUserRef,
    compressingConvIdsRef,
    conversationsRef,
    defaultAiToastTimerRef,
    enqueueCloudWrite,
    enqueueDebouncedCloudWrite,
    formatCtxShortLocalized,
    geminiConfiguredRef,
    handleStop,
    isGenerating,
    isNoAiMode,
    language,
    lastActiveAiRef,
    lowThinkingByConvRef,
    pendingRecompressQueueRef,
    pendingRecompressTimersRef,
    persistDeviceChatConfig,
    profilesRef,
    resolveConversationMessages,
    savedDefaultTimerRef,
    setChatParamSnapshot,
    setCompressingBlockId,
    setConversations,
    setDefaultAi,
    setDefaultAiToast,
    setDraftChatConfig,
    setDraftMemory,
    setFetchingGeminiLive,
    setGeminiLiveError,
    setIsCompressingMemory,
    setLastActiveAi,
    setLiveGeminiModels,
    setLowThinkingByConv,
    setMemoryError,
    setModelPickerOpen,
    setProfiles,
    setSavedDefaultToast,
    setSettings,
    setVisionTarget,
    settings,
    settingsRef,
    t,
    visionWasExplicitlySavedRef,
  });

  const {
    runGeneration,
  } = useRunGeneration({
    abortControllerRef,
    activeProfile,
    activeStreamingMsgIdRef,
    activeTurnRef,
    allowArchiveAccess,
    allowArchiveAccessRef,
    cloudHealth,
    cloudUser,
    conversationsRef,
    enqueueCloudWrite,
    ensureProtectedTurnMessagesForConv,
    geminiConfigured,
    hasUnloadedCloudHistory,
    language,
    loadMissingArchiveForRecall,
    localWebEnabledRef,
    lowThinkingByConvRef,
    maybeCompressMemory,
    pendingLocalIdsRef,
    protectedTurnUserMsgsRef,
    releaseProtectedTurnUserMsg,
    setConversations,
    setIsGenerating,
    settingsRef,
    speakText,
    stoppedSavedMsgIdsRef,
    t,
    webSearchDepthRef,
  });

  const {
    handleSend,
    handleSendWithVisionModel,
    handleRegenerate,
    handleEscalateThinking,
    handleSwitchToFastGemini,
  } = useChatSendAndRetry({
    abortControllerRef,
    activeConversation,
    activeConversationId,
    activeProfile,
    activeStreamingMsgIdRef,
    activeThinkingMode,
    activeTurnRef,
    applyActiveChatConfigChange,
    cloudUser,
    conversationsRef,
    draftCategory,
    draftMemory,
    draftWorkbenchId,
    enqueueCloudWrite,
    hasUnloadedCloudHistory,
    isGenerating,
    isNoAiMode,
    lowThinkingByConvRef,
    matrixelDeviceId,
    pendingLocalIdsRef,
    pendingUserActionScrollRef,
    persistDeviceChatConfig,
    profiles,
    profilesRef,
    protectedTurnUserMsgsRef,
    releaseProtectedTurnUserMsg,
    runGeneration,
    scheduleAutoRecompressBlock,
    setActiveConversationId,
    setConversations,
    setDraftCategory,
    setDraftChatConfig,
    setDraftMemory,
    setLowThinkingByConv,
    settingsRef,
    t,
    userProfileRef,
    visionTarget,
  });

  const {
    resetNewChatCleanState,
    handleNewChat,
    handleSetConversationCategory,
    handleCreateCategory,
    handleRenameCategory,
    handleDeleteCategory,
    handleDeleteConversation,
    handleRenameConversation,
    handleTogglePinConversation,
    handleToggleArchiveConversation,
    handleBulkArchiveOlderThan,
    handleDuplicateConversation,
    handleExportConversation,
    handleExportConversationJson,
    handleExportConversationPdf,
    handleImportSingleChatJSON,
    handleExportMarkdown,
    handleQuoteMessage,
    handleDeleteMessages,
    handleDeleteMessage,
    handleBranchFromMessage,
    persistSplitConversation,
    handleRegenerateFromMessage,
    workbenchModelOptions,
    handleExportAllJSON,
    handleImportJSON,
  } = useConversationManager({
    abortControllerRef,
    activeConversation,
    activeConversationId,
    activeConversationIdRef,
    activeProfile,
    activeStreamingMsgIdRef,
    activeTurnRef,
    cloudUser,
    conversations,
    conversationsRef,
    deviceChatConfigsRef,
    draftCategory,
    enabledModules,
    enqueueCloudWrite,
    explicitlyDeletedIdsRef,
    handleStop,
    hasUnloadedCloudHistory,
    isGenerating,
    isNoAiMode,
    lastExplicitDeleteAtRef,
    pendingLocalIdsRef,
    profiles,
    profilesRef,
    protectedTurnUserMsgsRef,
    resolveConversationMessages,
    runGeneration,
    scheduleAutoRecompressBlock,
    setActiveConversationId,
    setAllowArchiveAccess,
    setConversations,
    setDraftCategory,
    setDraftChatConfig,
    setDraftMemory,
    setDraftWorkbenchId,
    setDraftWorkbenchSettings,
    setEnabledModules,
    setIsGenerating,
    setLocalWebEnabled,
    setProfiles,
    setQuoteInsert,
    setSettings,
    settings,
    settingsRef,
    t,
  });



  const updateConversationWbSettings = (_patch: any) => {};
  const resolveChatWorkbenchProfile = (_conv?: any) => activeProfile;
  const activeConvProjectId: string | null = null;
  const projectChatCounts: Record<string, number> = {};
  const markConversationWorkbenchLinked = (_convId: string, _wbId?: string | null) => {};
  const linkConversationToProject = (_convId: string, _wbId: string | null) => {};
  const createNewProjectForConversation = (_convId: string, _name: string) => {};
  const unlinkProjectFromConversation = (_convId: string) => {};
  const handleStopWorkbenchRun = () => {};
  const runWorkbenchHandoff = async (_order: any) => {};
  const handleExecuteInWorkbench = async (_msg?: any) => {};

  const [easelPanelOpen, setEaselPanelOpen] = useState(false);
  // tabletStudioAutoCollapseEffect: Auf Tablets (< 1220px) Seitenleiste einklappen, wenn rechts ein Studio öffnet
  React.useEffect(() => {
    if ((workbenchPanelOpen || easelPanelOpen) && typeof window !== 'undefined' && window.innerWidth < 1220) {
      setDesktopSidebarCollapsed(true);
    }
  }, [workbenchPanelOpen, easelPanelOpen]);
  const [easelBackdropMode, setEaselBackdropMode] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem('matrixel.easel.engine.v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof document !== 'undefined' && parsed.panelWidthPx) {
          const initW = Math.max(320, Math.min(760, Number(parsed.panelWidthPx) || 390));
          document.documentElement.style.setProperty('--mx-easel-rail-w', `${initW}px`);
        }
        return (parsed.workspaceLayout || 'backdrop') === 'backdrop';
      }
    } catch {}
    return true;
  });
  const [chatSheetCollapsed, setChatSheetCollapsed] = useState(false);

  // Schreibtisch-Kachel -> Datei-Seitenleiste garantiert aufklappen (Mobil & Desktop)
  useEffect(() => {
    const onOpenFilesEnsureSidebar = () => {
      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
        setMobileMenuOpen(true);
      }
    };
    window.addEventListener('matrixel:open-sidebar-files', onOpenFilesEnsureSidebar);
    return () => window.removeEventListener('matrixel:open-sidebar-files', onOpenFilesEnsureSidebar);
  }, []);

  // Skizzenatelier <-> Roller-Chat Bruecke (Variante B: 🌿 Skizzen-Gespraeche)
  const pendingSkizzenRollerRef = useRef<{
    auftrag: SkizzenRollerStartAuftrag;
    readyToSend: boolean;
  } | null>(null);
  const [skizzenRollerSeq, setSkizzenRollerSeq] = useState(0);
  const activeSkizzenWatchRef = useRef<{ pageId: string; convId: string } | null>(null);

  const wendeSkizzenKiModellAn = (rawKey: string): EngineProfile | undefined => {
    const mKey = (rawKey || '').trim();
    const applyTarget = (prof: EngineProfile, selectedModel: string): EngineProfile => {
      if (activeConversation) {
        applyActiveChatConfigChange({ profileId: prof.id, model: selectedModel });
      } else {
        setDraftChatConfig({
          profileId: prof.id,
          modelOverride: selectedModel,
          temperatureOverride: prof.temperature,
          numCtxOverride: prof.numCtx,
        });
      }
      return { ...prof, selectedModel };
    };

    // 1) Explizite KI-Auswahl im Gedankenbuch (OpenRouter, Claude, OpenAI, Gemini, Ollama, LM Studio)
    if (mKey && mKey !== 'auto') {
      const entry = modelRegistry.resolveEntry(mKey);
      if (entry && entry.capability !== 'image') {
        const targetProf =
          profiles.find((p) => p.id === entry.profileId) ??
          profiles.find((p) =>
            entry.source === 'local'
              ? p.provider === (entry.providerId === 'ollama' ? 'ollama' : 'openai-compatible')
              : p.provider === 'gemini'
          );
        if (targetProf) {
          return applyTarget(targetProf, entry.selectModelId);
        }
      }
      if (
        mKey.startsWith('ollama::') ||
        mKey.startsWith('lmstudio::') ||
        mKey.startsWith('openai-compatible::')
      ) {
        const [prov, ...rest] = mKey.split('::');
        const modelId = rest.join('::');
        const targetProf = profiles.find((p) =>
          prov === 'ollama' ? p.provider === 'ollama' : p.provider === 'openai-compatible'
        );
        if (targetProf && modelId) return applyTarget(targetProf, modelId);
      }
    }

    // 2) Modus 'auto': Aktive Hauptchat-KI nutzen – aber NIEMALS ein reines Bildmodell (wie Nano Banana)!
    const currentIsImageOnly =
      defaultModelCapabilityRegistry.isImageGenerationModel(activeProfile.selectedModel) ||
      /nano[- ]banana/i.test(activeProfile.selectedModel);
    if (!currentIsImageOnly && activeProfile.provider !== 'none' && activeProfile.selectedModel !== 'none') {
      return applyTarget(activeProfile, activeProfile.selectedModel);
    }

    // Schutz-Fallback: Erstes verfügbares Text-/Vision-Modell aus der Registry wählen
    const fallbackText =
      modelRegistry.query({ capability: 'text' }).find((e) => e.supportsVision) ??
      modelRegistry.query({ capability: 'text' })[0];
    if (fallbackText) {
      const fbProf =
        profiles.find((p) => p.id === fallbackText.profileId) ??
        profiles.find((p) => p.provider === (fallbackText.source === 'local' ? 'ollama' : 'gemini'));
      if (fbProf) return applyTarget(fbProf, fallbackText.selectModelId);
    }
    return undefined;
  };

  useEffect(() => {
    const unsubStart = skizzenRollerBruecke.abonniereStart((auftrag) => {
      setChatSheetCollapsed(false);
      setChatSheetHeightPct((h) => (h < 45 ? 58 : h));
      const existing = auftrag.linkedConversationId
        ? conversationsRef.current.find((c) => c.id === auftrag.linkedConversationId)
        : null;

      if (existing) {
        setActiveConversationId(existing.id);
      } else {
        handleNewChat(SKIZZEN_GESPRÄCHE_ORDNER);
      }
      pendingSkizzenRollerRef.current = { auftrag, readyToSend: true };
      setSkizzenRollerSeq((n) => n + 1);
    });

    const unsubOpen = skizzenRollerBruecke.abonniereOeffnen((convId) => {
      if (conversationsRef.current.some((c) => c.id === convId)) {
        setChatSheetCollapsed(false);
        setChatSheetHeightPct((h) => (h < 45 ? 58 : h));
        setActiveConversationId(convId);
      }
    });

    const unsubPull = skizzenRollerBruecke.abonnierePull(({ pageId, conversationId }) => {
      const conv = conversationsRef.current.find((c) => c.id === conversationId);
      if (!conv) return;
      const lastAi = [...conv.messages].reverse().find((m) => m.role === 'assistant' && m.content.trim());
      if (lastAi) {
        skizzenRollerBruecke.meldeAntwortAnBlatt({
          pageId,
          conversationId,
          latestAssistantText: lastAi.content.trim(),
          autoApplyIfEmpty: false,
        });
      }
    });

    return () => {
      unsubStart();
      unsubOpen();
      unsubPull();
    };
  }, [handleNewChat, setActiveConversationId]);

  useEffect(() => {
    const pending = pendingSkizzenRollerRef.current;
    if (!pending || !pending.readyToSend || isGenerating) return;
    const expectedExisting = pending.auftrag.linkedConversationId;
    if (
      expectedExisting &&
      conversationsRef.current.some((c) => c.id === expectedExisting) &&
      activeConversationId !== expectedExisting
    ) {
      return;
    }
    if (!expectedExisting && activeConversationId !== null) {
      return;
    }
    pending.readyToSend = false;
    const auftrag = pending.auftrag;
    pendingSkizzenRollerRef.current = null;

    const skizzenZielProfil = wendeSkizzenKiModellAn(auftrag.selectedModelKey);

    void (async () => {
      try {
        const compressed = await compressImageFileForAi(auftrag.sketchFile);
        const dataUrl: string = await new Promise((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result || ''));
          r.onerror = () => reject(new Error('Lesefehler'));
          r.readAsDataURL(compressed.file);
        });
        const comma = dataUrl.indexOf(',');
        const base64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
        const att: Attachment = {
          id: 'sk-' + Date.now(),
          name: compressed.file.name,
          mimeType: compressed.file.type || 'image/png',
          dataBase64: base64,
          previewUrl: dataUrl,
          byteSize: compressed.file.size,
        };
        activeSkizzenWatchRef.current = {
          pageId: auftrag.pageId,
          convId: activeConversationId || '',
        };
        await handleSend(
          auftrag.prompt,
          [att],
          skizzenZielProfil ? { oneTimeProfile: skizzenZielProfil } : undefined
        );
      } catch (err) {
        console.error('[SkizzenRoller] Senden fehlgeschlagen:', err);
      }
    })();
  }, [skizzenRollerSeq, activeConversationId, draftCategory, isGenerating, handleSend, profiles, applyActiveChatConfigChange]);

  useEffect(() => {
    if (isGenerating || !activeSkizzenWatchRef.current) return;
    const watch = activeSkizzenWatchRef.current;
    const conv =
      (watch.convId && conversations.find((c) => c.id === watch.convId)) ||
      activeConversation;
    if (!conv || conv.messages.length === 0) return;
    const lastAi = [...conv.messages].reverse().find((m) => m.role === 'assistant' && m.content.trim());
    if (!lastAi) return;
    activeSkizzenWatchRef.current = null;
    skizzenRollerBruecke.meldeAntwortAnBlatt({
      pageId: watch.pageId,
      conversationId: conv.id,
      latestAssistantText: lastAi.content.trim(),
      autoApplyIfEmpty: true,
    });
  }, [isGenerating, conversations, activeConversation]);

  const [chatSheetHeightPct, setChatSheetHeightPct] = useState(64);
  const prevChatSheetCollapsedRef = useRef(chatSheetCollapsed);
  const [isNotesOpen, setIsNotesOpen] = useState(false);
  const [activeBackdropStage, setActiveBackdropStage] = useState<'whiteboard' | 'notes-todo'>('whiteboard');
  const [activeCenterStage, setActiveCenterStage] = useState<MatrixelCenterStageId>('desktop');
  const [openStages, setOpenStages] = useState<{ whiteboard: boolean; notesTodo: boolean }>({
    whiteboard: false,
    notesTodo: false,
  });
  const zenRestoreLayoutRef = useRef<{
    desktopSidebarCollapsed: boolean;
    workbenchPanelOpen: boolean;
    chatSheetCollapsed: boolean;
  } | null>(null);

  useEffect(() => {
    const wasCollapsed = prevChatSheetCollapsedRef.current;
    prevChatSheetCollapsedRef.current = chatSheetCollapsed;
    if (wasCollapsed && !chatSheetCollapsed && isNearBottomRef.current) {
      scrollContainerToBottom('auto');
      const raf1 = window.requestAnimationFrame(() => {
        scrollContainerToBottom('auto');
        window.requestAnimationFrame(() => {
          scrollContainerToBottom('auto');
        });
      });
      return () => window.cancelAnimationFrame(raf1);
    }
  }, [chatSheetCollapsed]);

  const handleAttachNotesToChat = ({ file, dataUrl, noteText }: { file: File; dataUrl: string; noteText: string }) => {
    setChatSheetCollapsed(false);
    window.dispatchEvent(
      new CustomEvent('matrixel:composer-attach-file', {
        detail: {
          file,
          dataUrl,
          appendText: noteText,
        },
      })
    );
  };

  useEffect(() => {
    const onEaselLayout = (ev: Event) => {
      const mode = (ev as CustomEvent<string>).detail;
      if (mode === 'backdrop') {
        setEaselBackdropMode(true);
        setActiveCenterStage('easel');
      } else if (mode === 'split' || mode === 'closed') {
        if (mode === 'split') setEaselBackdropMode(false);
        // When Studio Stage is turned off (split) or closed, fall cleanly back to Desktop Kiosk!
        setActiveCenterStage((prev) => (prev === 'easel' ? 'desktop' : prev));
      }
    };
    /* tablet-studio-autocolapse */ window.addEventListener('matrixel:easel-layout', onEaselLayout);
    return () => window.removeEventListener('matrixel:easel-layout', onEaselLayout);
  }, []);

  const prevEaselPanelOpenRef = useRef(easelPanelOpen);
  useEffect(() => {
    const justOpened = easelPanelOpen && !prevEaselPanelOpenRef.current;
    prevEaselPanelOpenRef.current = easelPanelOpen;
    if (justOpened && Boolean(enabledModules.easel)) {
      setEaselBackdropMode(true);
      setActiveCenterStage((prev) => (prev === 'desktop' ? 'easel' : prev));
    } else if (!easelPanelOpen || !enabledModules.easel || !easelBackdropMode) {
      setActiveCenterStage((prev) => (prev === 'easel' ? 'desktop' : prev));
    }
  }, [easelPanelOpen, enabledModules.easel, easelBackdropMode]);
  const [workbenchBackdropMode, setWorkbenchBackdropMode] = useState<boolean>(() => {
    try {
      const v = localStorage.getItem('matrixel.workbench.backdrop.v1');
      if (v === '0') return false;
      if (v === '1') return true;
      return typeof window !== 'undefined' ? window.innerWidth >= 1024 : true;
    } catch {
      return true;
    }
  });
  useEffect(() => {
    const onWbLayout = (ev: Event) => {
      const mode = (ev as CustomEvent<string>).detail;
      const next = mode === 'backdrop';
      setWorkbenchBackdropMode(next);
      try { localStorage.setItem('matrixel.workbench.backdrop.v1', next ? '1' : '0'); } catch {}
    };
    window.addEventListener('matrixel:workbench-layout', onWbLayout);
    return () => window.removeEventListener('matrixel:workbench-layout', onWbLayout);
  }, []);
  const isRightDockOpen = (workbenchPanelOpen && Boolean(enabledModules.workbench)) || (easelPanelOpen && Boolean(enabledModules.easel));
  const easelStageAvailable = Boolean(easelPanelOpen && enabledModules.easel && easelBackdropMode);
  const effectiveCenterStage: MatrixelCenterStageId =
    activeCenterStage === 'easel' && easelStageAvailable
      ? 'easel'
      : activeCenterStage === 'whiteboard' && openStages.whiteboard
      ? 'whiteboard'
      : activeCenterStage === 'notes-todo' && openStages.notesTodo
      ? 'notes-todo'
      : 'desktop';
  const effectiveEaselBackdrop = effectiveCenterStage === 'easel';
  const isWorkbenchBackdropActive = effectiveCenterStage === 'whiteboard' || effectiveCenterStage === 'notes-todo';
  // Permanent Chat-Roller over Desktop, Studio Stage, Sketchboard & Notes-Todo!
  const isEaselBackdropActive = true;

  const handleSelectCenterStage = (stage: MatrixelCenterStageId) => {
    if (stage === 'desktop') {
      setActiveCenterStage('desktop');
      return;
    }
    if (stage === 'easel') {
      if (!enabledModules.easel) {
        const nextMods = setModuleEnabled('easel', true);
        setEnabledModules(nextMods);
      }
      setEaselPanelOpen(true);
      if (!easelBackdropMode) {
        setEaselBackdropMode(true);
        saveEaselEngineConfig({ workspaceLayout: 'backdrop' });
        window.dispatchEvent(new CustomEvent('matrixel:easel-layout', { detail: 'backdrop' }));
      }
      setActiveCenterStage('easel');
      return;
    }
    if (stage === 'whiteboard') {
      setOpenStages((prev) => ({ ...prev, whiteboard: true }));
      setActiveBackdropStage('whiteboard');
      setIsNotesOpen(true);
      setActiveCenterStage('whiteboard');
      return;
    }
    if (stage === 'notes-todo') {
      dispatchOpenOsNotesTodo(false);
      return;
    }
  };

  const handleCloseWorkspaceStage = (stage: 'easel' | 'whiteboard' | 'notes-todo' | 'workbench') => {
    if (stage === 'workbench') {
      setWorkbenchPanelOpen(false);
      return;
    }
    if (stage === 'easel') {
      setEaselBackdropMode(false);
      saveEaselEngineConfig({ workspaceLayout: 'split' });
      window.dispatchEvent(new CustomEvent('matrixel:easel-layout', { detail: 'split' }));
      setActiveCenterStage((prev) => (prev === 'easel' ? 'desktop' : prev));
      return;
    }
    if (stage === 'whiteboard') {
      setOpenStages((prev) => {
        const next = { ...prev, whiteboard: false };
        if (!next.notesTodo) setIsNotesOpen(false);
        return next;
      });
      setActiveCenterStage((prev) => (prev === 'whiteboard' ? 'desktop' : prev));
      return;
    }
    if (stage === 'notes-todo') {
      setOpenStages((prev) => {
        const next = { ...prev, notesTodo: false };
        if (!next.whiteboard) setIsNotesOpen(false);
        return next;
      });
      setActiveCenterStage((prev) => (prev === 'notes-todo' ? 'desktop' : prev));
    }
  };

  const applyChatSheetMode = (mode: 'full' | 'mid' | 'min') => {
    if (mode === 'full') {
      setChatSheetCollapsed(false);
      setChatSheetHeightPct(100);
    } else if (mode === 'mid') {
      setChatSheetCollapsed(false);
      setChatSheetHeightPct((h) => (h < 38 || h > 72 ? 54 : h));
    } else {
      setChatSheetCollapsed(true);
    }
  };

  useEffect(() => {
    const onOpenBackdropStage = (ev: Event) => {
      const detail = (ev as CustomEvent<{ stage?: 'desktop' | 'easel' | 'whiteboard' | 'notes-todo'; forceOpen?: boolean; collapseChat?: boolean } | undefined>).detail;
      const stage = detail?.stage;
      const forceOpen = Boolean(detail?.forceOpen);
      const collapseChat = Boolean(detail?.collapseChat);
      if (stage === 'desktop') {
        setActiveCenterStage('desktop');
        if (collapseChat) {
          setChatSheetCollapsed(true);
        } else if (forceOpen && !chatSheetCollapsed && chatSheetHeightPct >= 80) {
          setChatSheetHeightPct(44);
        }
        return;
      }
      if (stage === 'easel') {
        if (!enabledModules.easel) {
          setEnabledModules(setModuleEnabled('easel', true));
        }
        setEaselPanelOpen(true);
        setEaselBackdropMode(true);
        saveEaselEngineConfig({ workspaceLayout: 'backdrop' });
        window.dispatchEvent(new CustomEvent('matrixel:easel-layout', { detail: 'backdrop' }));
        setActiveCenterStage('easel');
        return;
      }
      if (stage === 'notes-todo') {
        dispatchOpenOsNotesTodo(!forceOpen);
        return;
      }
      if (stage !== 'whiteboard') return;

      const isAlreadyFront = effectiveCenterStage === stage;
      if (!forceOpen && isAlreadyFront) {
        handleCloseWorkspaceStage(stage);
      } else {
        setOpenStages((prev) => ({
          ...prev,
          whiteboard: true,
        }));
        setActiveBackdropStage(stage);
        setIsNotesOpen(true);
        setActiveCenterStage(stage);
        if (!chatSheetCollapsed && chatSheetHeightPct >= 92) {
          setChatSheetHeightPct(54);
        }
      }
    };
    const onWindowDroppedToChat = (ev: Event) => {
      const kontext = (ev as CustomEvent<IOsFensterKiKontext>).detail;
      if (!kontext) return;
      const formatted = defaultOsFensterKiKontextSammler.formatiereFuerChatEingabe(kontext);
      setChatSheetCollapsed(false);
      setChatSheetHeightPct((h) => (h < 42 ? 58 : h > 85 ? 64 : h));
      setQuoteInsert({ id: Date.now(), text: formatted });
    };
    const onRequestShowChat = () => {
      setChatSheetCollapsed(false);
      setChatSheetHeightPct((h) => (h < 42 ? 58 : h));
    };
    window.addEventListener('matrixel:open-backdrop-stage', onOpenBackdropStage);
    window.addEventListener(MATRIXEL_WINDOW_TO_CHAT_EVENT, onWindowDroppedToChat);
    window.addEventListener('matrixel:request-show-chat', onRequestShowChat);
    return () => {
      window.removeEventListener('matrixel:open-backdrop-stage', onOpenBackdropStage);
      window.removeEventListener(MATRIXEL_WINDOW_TO_CHAT_EVENT, onWindowDroppedToChat);
      window.removeEventListener('matrixel:request-show-chat', onRequestShowChat);
    };
  }, [effectiveCenterStage, chatSheetCollapsed, chatSheetHeightPct]);

  const liveZenStateRef = useRef({
    desktopSidebarCollapsed,
    workbenchPanelOpen,
    chatSheetCollapsed,
  });
  liveZenStateRef.current = {
    desktopSidebarCollapsed,
    workbenchPanelOpen,
    chatSheetCollapsed,
  };

  useEffect(() => {
    const onWhiteboardZenMode = (ev: Event) => {
      const detail = (ev as CustomEvent<{ active?: boolean } | undefined>).detail;
      if (detail?.active) {
        zenRestoreLayoutRef.current = {
          desktopSidebarCollapsed: liveZenStateRef.current.desktopSidebarCollapsed,
          workbenchPanelOpen: liveZenStateRef.current.workbenchPanelOpen,
          chatSheetCollapsed: liveZenStateRef.current.chatSheetCollapsed,
        };
        setOpenStages((prev) => ({ ...prev, whiteboard: true }));
        setActiveBackdropStage('whiteboard');
        setActiveCenterStage('whiteboard');
        setIsNotesOpen(true);
        setChatSheetCollapsed(true);
        setDesktopSidebarCollapsed(true);
        setMobileMenuOpen(false);
        setWorkbenchPanelOpen(false);
      } else {
        const snapshot = zenRestoreLayoutRef.current;
        if (snapshot) {
          setDesktopSidebarCollapsed(snapshot.desktopSidebarCollapsed);
          setWorkbenchPanelOpen(snapshot.workbenchPanelOpen);
          zenRestoreLayoutRef.current = null;
        }
      }
    };
    window.addEventListener('matrixel:whiteboard-zen-mode', onWhiteboardZenMode);
    return () => window.removeEventListener('matrixel:whiteboard-zen-mode', onWhiteboardZenMode);
  }, []);
  const [easelVersionCount, setEaselVersionCount] = useState(0);
  const [pendingEaselImport, setPendingEaselImport] = useState<ExternalEaselImportPayload | null>(null);

  useEffect(() => {
    void loadEaselDb().then((edb) => setEaselVersionCount(getEaselDbStats(edb).versionCount));
    const unsub = subscribeEaselDbChange((edb) => setEaselVersionCount(getEaselDbStats(edb).versionCount));
    const onSendToEasel = (ev: Event) => {
      const detail = (ev as CustomEvent<ExternalEaselImportPayload>).detail;
      if (!detail) return;
      if (!enabledModules.easel) {
        const nextMods = setModuleEnabled('easel', true);
        setEnabledModules(nextMods);
      }
      setWorkbenchPanelOpen(false);
      setPendingEaselImport(detail);
      setEaselPanelOpen(true);
    };
    window.addEventListener('matrixel:send-to-easel', onSendToEasel);
    return () => {
      unsub();
      window.removeEventListener('matrixel:send-to-easel', onSendToEasel);
    };
  }, [enabledModules.easel]);

  // 🤱 MATRIXEL-HEBAMME: Türöffner, Themen-Wahl & einmalige gesprochene Begrüßung nach KI-Einrichtung
  const runHebammeSpokenIntro = React.useCallback(() => {
    const seq = ++hebammeIntroSeqRef.current;
    try {
      window.localStorage.setItem(HEBAMME_WELCOMED_KEY, '1');
    } catch {
      // ignore
    }
    if (ttsControllerRef.current) {
      ttsControllerRef.current.stop();
      ttsControllerRef.current = null;
    }
    setSettingsOpen(false);
    setSettings((prev) => ({ ...prev, autoSpeak: true }));

    wasSettingsOpenForIntroRef.current = false;
    setSettingsOpen(false);
    const introSpeechId = `hebamme-welcome-${Date.now()}`;

    if (activeConversation && activeConversation.messages.length > 0) {
      skipConvChangeStopSpeechRef.current = true;
      resetNewChatCleanState();
    }

    const revealVoiceMenu = () => {
      if (hebammeIntroSeqRef.current !== seq) return;
      window.setTimeout(() => {
        document.querySelector('[data-hebamme-welcome-card="1"]')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 120);
    };

    ttsControllerRef.current = startTwoStageIntroSpeech({
      part1: getHebammeIntroStrings(language).part1, part2: getHebammeIntroStrings(language).part2,
      geminiConfigured: geminiConfiguredRef.current,
      onLoading: () => setLoadingSpeechMessageId(introSpeechId),
      onPart1Playing: () => {
        setLoadingSpeechMessageId(null);
        setSpeakingMessageId(introSpeechId);
      },
      onTransitionToPart2: () => {
        revealVoiceMenu();
      },
      onFinished: () => {
        ttsControllerRef.current = null;
        setLoadingSpeechMessageId(null);
        setSpeakingMessageId(null);
      },
      onError: (errMsg) => {
        console.warn('[Hebamme Intro TTS]', errMsg);
        ttsControllerRef.current = null;
        setLoadingSpeechMessageId(null);
        setSpeakingMessageId(null);
        setSpeechError(errMsg);
        window.setTimeout(revealVoiceMenu, 4500);
      },
    });
  }, [activeConversation, resetNewChatCleanState]);

  const wasSettingsOpenForIntroRef = useRef(false);
  useEffect(() => {
    const anyAiReady = Boolean(
      !isNoAiMode &&
        ((activeProfile.provider === 'gemini' &&
          (cloudHealth.geminiConfigured ||
            cloudHealth.openaiConfigured ||
            cloudHealth.anthropicConfigured ||
            cloudHealth.openrouterConfigured ||
            cloudHealth.mistralConfigured)) ||
          (activeProfile.provider !== 'gemini' && activeProfile.selectedModel.trim().length > 0))
    );

    if (wasSettingsOpenForIntroRef.current && !settingsOpen && anyAiReady && settings.audioGreetingEnabled !== false) {
      let alreadyWelcomed = false;
      try {
        alreadyWelcomed = window.localStorage.getItem(HEBAMME_WELCOMED_KEY) === '1';
      } catch {
        alreadyWelcomed = true;
      }
      if (!alreadyWelcomed && conversations.every((c) => c.messages.length === 0)) {
        runHebammeSpokenIntro();
      }
    }
    wasSettingsOpenForIntroRef.current = settingsOpen;
  }, [
    settingsOpen,
    isNoAiMode,
    activeProfile,
    cloudHealth,
    settings.audioGreetingEnabled,
    conversations,
    runHebammeSpokenIntro,
  ]);

  useEffect(() => {
    const onManualStart = () => runHebammeSpokenIntro();
    const onChoice = (ev: Event) => {
      const text = (ev as CustomEvent<string>).detail;
      if (text && text.trim()) {
        void handleSend(text.trim(), []);
      }
    };
    const onDoor = (ev: Event) => {
      const d = (ev as CustomEvent<HebammeOpenEventDetail>).detail;
      if (!d) return;
      const openTab = (tab: 'engines' | 'behavior' | 'data' | 'conference', forceFull = true) => {
        setSettingsTab(tab);
        setSettingsOpen(true);
        window.setTimeout(() => {
          window.dispatchEvent(new CustomEvent('matrixel:hebamme-tab', { detail: { tab, forceFull } }));
          window.dispatchEvent(
            new CustomEvent('matrixel:hebamme-spotlight', {
              detail: {
                door: d.door,
                bannerText: d.bannerText,
                showBackToChatButton: d.showBackToChatButton,
              },
            })
          );
        }, 100);
      };

      switch (d.door) {
        case 'lokale-ki': {
          const localProf =
            profiles.find((p) => p.provider === 'ollama') ??
            profiles.find((p) => p.provider === 'openai-compatible');
          if (localProf) {
            if (d.ollamaUrlToApply) {
              setProfiles((prev) =>
                prev.map((p) => (p.id === localProf.id ? { ...p, baseUrl: d.ollamaUrlToApply! } : p))
              );
            }
            setSettings((prev) => ({ ...prev, activeProfileId: localProf.id }));
          }
          openTab('engines', true);
          break;
        }
        case 'modelle':
          openTab('engines', true);
          break;
        case 'verhalten':
        case 'vorlesen':
        case 'audio-begruessung':
        case 'zoom':
        case 'ansicht':
          openTab('behavior', d.door === 'ansicht');
          break;
        case 'daten':
        case 'tresor':
        case 'sync':
          openTab('data', true);
          break;
        case 'konferenz': {
          if (!enabledModules.conference) {
            const nextMods = { ...enabledModules, conference: true };
            saveEnabledModules(nextMods);
            setEnabledModules(nextMods);
          }
          openTab('conference', true);
          break;
        }
        case 'werkbank': {
          if (window.innerWidth >= 640) {
            if (!enabledModules.workbench) {
              const nextMods = { ...enabledModules, workbench: true };
              saveEnabledModules(nextMods);
              setEnabledModules(nextMods);
            }
            setWorkbenchPanelOpen(true);
          } else {
            openTab('data', true);
          }
          break;
        }
        case 'gedächtnis':
          setMemoryInspectorInitialTab('conversation');
          setMemoryModalOpen(true);
          if (d.startTour) {
            window.setTimeout(() => {
              dispatchHebammeGuideCommand({ windowId: 'memory-inspector', mode: 'tour' });
            }, 180);
          }
          break;
        case 'profil':
          setProfileModalOpen(true);
          break;
      }
    };

    const onWorkbenchCallDirector = (ev: Event) => {
      const d = (ev as CustomEvent<{ orderId: number; conversationId: string }>).detail;
      if (!d || !d.orderId) return;
      const reported = (window as any)._wbReportedOrders || new Set<number>();
      (window as any)._wbReportedOrders = reported;
      if (reported.has(d.orderId)) return;
      reported.add(d.orderId);
      if (!isGenerating) {
        void handleSend('📞 [Werkbank ruft Chefbüro]: Die Arbeiter melden ein Problem beim letzten Bauauftrag (siehe Schutzmeldung direkt darüber). Bitte prüfe kurz die Ursache und sag mir auf Deutsch, wie wir vorgehen.', []);
      }
    };

    window.addEventListener('matrixel:start-hebamme-intro', onManualStart);
    window.addEventListener('matrixel:hebamme-choice', onChoice);
    window.addEventListener('matrixel:hebamme-open', onDoor);
    window.addEventListener('matrixel:workbench-call-director', onWorkbenchCallDirector);
    return () => {
      window.removeEventListener('matrixel:start-hebamme-intro', onManualStart);
      window.removeEventListener('matrixel:hebamme-choice', onChoice);
      window.removeEventListener('matrixel:hebamme-open', onDoor);
      window.removeEventListener('matrixel:workbench-call-director', onWorkbenchCallDirector);
    };
  }, [profiles, enabledModules, setEnabledModules, handleSend, runHebammeSpokenIntro, isGenerating]);

  useEffect(() => {
    modelRegistry.syncSnapshot({ profiles, settings, cloudHealth });
  }, [profiles, settings, cloudHealth]);

  useEffect(() => {
    void defaultKiStimmbuchClient.ladeVomServer();
  }, []);

  useEffect(() => {
    if (!cloudHealth?.geminiConfigured) return;
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch('/api/gemini/models');
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          models?: Array<{ id: string; name: string; tags?: string[] }>;
        };
        const liveList = Array.isArray(data.models) ? data.models : [];
        if (liveList.length === 0 || cancelled) return;
        const liveIdSet = new Set(liveList.map((m) => m.id));
        const liveCatalogItems = liveList.map((lm) =>
          getCloudModelCatalogItem(lm.id, [
            ...(settings.customCloudModels ?? []),
            { provider: 'gemini', modelId: lm.id, name: lm.name },
          ])
        );

        const coreLiveGemini = liveList
          .filter((m) => {
            const l = m.id.toLowerCase();
            if (!l.startsWith('gemini-')) return false;
            if (l.includes('tts') || l.includes('robotics') || l.includes('computer-use') || l.includes('transcribe')) return false;
            return (
              l === 'gemini-2.5-flash' ||
              l === 'gemini-2.5-pro' ||
              l === 'gemini-2.5-flash-lite' ||
              l === 'gemini-3-flash-preview' ||
              l === 'gemini-3-pro-preview' ||
              l === 'gemini-3.1-pro-preview' ||
              l === 'gemini-2.5-flash-image' ||
              l === 'gemini-3.1-flash-image'
            );
          })
          .map((m) => m.id);
        const fallbackFirstChat =
          coreLiveGemini.find((id) => !id.includes('image')) ||
          liveList.find((m) => m.id.startsWith('gemini-') && !(m.tags || []).includes('image') && !m.id.includes('tts'))?.id ||
          liveList[0].id;

        setSettings((prev) => {
          const prevEnabled = prev.enabledCloudModels ?? [];
          const keptEnabled = prevEnabled.filter((k) => {
            if (k.includes(':')) return true;
            return liveIdSet.has(k);
          });
          const hasAnyLiveGemini = keptEnabled.some((k) => !k.includes(':') && liveIdSet.has(k));
          const seeds = coreLiveGemini.length > 0 ? coreLiveGemini : [fallbackFirstChat];
          const nextEnabled = hasAnyLiveGemini
            ? keptEnabled
            : [...keptEnabled, ...seeds.filter((id) => !keptEnabled.includes(id))];

          const existingCustom = prev.customCloudModels ?? [];
          const customMap = new Map(existingCustom.map((c) => [c.provider + ':' + c.modelId, c]));
          for (const id of nextEnabled) {
            if (!id.includes(':')) {
              const lm = liveList.find((x) => x.id === id);
              if (lm && !customMap.has('gemini:' + id)) {
                customMap.set('gemini:' + id, { provider: 'gemini', modelId: id, name: lm.name });
              }
            }
          }
          const nextCustom = Array.from(customMap.values());
          const nextUtil =
            prev.utilityModel && !prev.utilityModel.includes(':') && prev.utilityModel !== 'auto' && !liveIdSet.has(prev.utilityModel)
              ? 'auto'
              : prev.utilityModel;

          if (
            nextEnabled.length === prevEnabled.length &&
            nextEnabled.every((v, idx) => v === prevEnabled[idx]) &&
            nextCustom.length === existingCustom.length &&
            nextUtil === prev.utilityModel
          ) {
            return prev;
          }
          return {
            ...prev,
            enabledCloudModels: nextEnabled,
            customCloudModels: nextCustom,
            utilityModel: nextUtil,
          };
        });

        setProfiles((prev) =>
          prev.map((p) => {
            if (p.id !== 'gemini-cloud') return p;
            const curSel = (p.selectedModel || '').trim();
            const selValid =
              curSel.includes(':') || (curSel.length > 0 && liveIdSet.has(curSel));
            return {
              ...p,
              discoveredModels: liveCatalogItems,
              selectedModel: selValid ? curSel : fallbackFirstChat,
            };
          })
        );
      } catch {}
    })();
    return () => {
      cancelled = true;
    };
  }, [cloudHealth?.geminiConfigured]);
  return (
    <div className="mx-left-wing flex h-[100dvh] w-full overflow-hidden bg-[var(--lumina-bg)] text-[#1F1F1F] dark:text-[#E3E3E3] transition-colors duration-200">
      <OfflineIndicator />

      <Sidebar
        isOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        isDesktopCollapsed={desktopSidebarCollapsed}
        onToggleDesktopCollapse={() => setDesktopSidebarCollapsed(true)}
        conversations={conversations}
        activeConversationId={activeConversationId}
        onSelectConversation={(id) => {
          if (isGenerating) handleStop();
          setDraftChatConfig(null);
          setDraftCategory(undefined);
          try { window.localStorage.setItem('matrixel_last_active_chat_id_v1', id); } catch {}
          activeConversationIdRef.current = id;
          setActiveConversationId(id);
        }}
        onNewChat={() => handleNewChat()}
        onNewChatInCategory={(category) => handleNewChat(category)}
        customCategories={settings.customCategories ?? []}
        draftCategory={!activeConversationId ? draftCategory : undefined}
        onSetConversationCategory={handleSetConversationCategory}
        onCreateCategory={handleCreateCategory}
        onRenameCategory={handleRenameCategory}
        onDeleteCategory={handleDeleteCategory}
        onRenameConversation={handleRenameConversation}
        onDeleteConversation={handleDeleteConversation}
        onTogglePinConversation={handleTogglePinConversation}
        onDuplicateConversation={(id) => void handleDuplicateConversation(id)}
        onExportConversation={(id) => void handleExportConversation(id)}
        onExportConversationJson={(id) => void handleExportConversationJson(id)}
        onExportConversationPdf={(id) => void handleExportConversationPdf(id)}
        onImportSingleChatJson={(file, targetCategory) => handleImportSingleChatJSON(file, targetCategory)}
        onToggleArchiveConversation={handleToggleArchiveConversation}
        onOpenArchive={() => setArchiveOpen(true)}
        activeProfile={activeProfile}
        onOpenSettings={openSettings}
        cloudUser={cloudUser}
        pendingVerificationUser={pendingVerificationUser}
        cloudSyncAvailable={cloudSyncAvailable}
        cloudSyncStatus={cloudSyncStatus}
        cloudSyncError={cloudSyncError}
        syncMode={settings.syncMode ?? 'auto'}
        onManualSync={() => void handleManualSyncNow()}
        onSignInGoogle={() => setAuthModalOpen(true)}
        onSignOutGoogle={() => void handleSignOutGoogle()}
        e2eeActive={e2eeActive}
        simpleMode={simpleMode}
        workbenchModuleEnabled={enabledModules.workbench}
        workbenchBadgeActive={enabledModules.workbench && workbenchDbStats.isPopulated}
        workbenchBlockCount={workbenchDbStats.blockCount}
        onOpenWorkbenchForConversation={(convId) => {
          if (isGenerating) handleStop();
          setDraftChatConfig(null);
          setDraftCategory(undefined);
          setActiveConversationId(convId);
          markConversationWorkbenchLinked(convId);
          setWorkbenchPanelOpen(true);
        }}
        onUnlinkWorkbenchForConversation={(convId) => unlinkProjectFromConversation(convId)}
      />

      {/* Main Column */}
      <div data-hebamme-spot="main-overview" className="flex flex-1 flex-col min-w-0 h-full relative">
        <AppTopHeaderBar
          activeConvProjectId={activeConvProjectId}
          activeConversation={activeConversation}
          activeMemory={activeMemory}
          activePaletteId={activePaletteId}
          activeProfile={activeProfile}
          activeThinkingMode={activeThinkingMode}
          appLockActive={appLockActive}
          baseDefaultProfile={baseDefaultProfile}
          chatParamSnapshot={chatParamSnapshot}
          chatParamsHighlightTimerRef={chatParamsHighlightTimerRef}
          chatParamsHighlighted={chatParamsHighlighted}
          chatParamsSectionRef={chatParamsSectionRef}
          cloudCategoryFilter={cloudCategoryFilter}
          cloudHealth={cloudHealth}
          cloudUser={cloudUser}
          defaultAi={defaultAi}
          defaultAiToast={defaultAiToast}
          desktopSidebarCollapsed={desktopSidebarCollapsed}
          e2eeActive={e2eeActive}
          enabledModules={enabledModules}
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
          handleExportMarkdown={handleExportMarkdown}
          handleLoadLiveGeminiModels={handleLoadLiveGeminiModels}
          handleNewChat={handleNewChat}
          handleResetChatParamsToDefault={handleResetChatParamsToDefault}
          handleSaveCurrentAsModelDefault={handleSaveCurrentAsModelDefault}
          handleSelectEngineProfile={handleSelectEngineProfile}
          handleSelectModel={handleSelectModel}
          handleSelectNoAiMode={handleSelectNoAiMode}
          handleSetDefaultAi={handleSetDefaultAi}
          handleToggleNoAiMode={handleToggleNoAiMode}
          handleWakeHomePc={handleWakeHomePc}
          isNoAiMode={isNoAiMode}
          isWorkbenchRunning={isWorkbenchRunning}
          language={language}
          lastActiveAi={lastActiveAi}
          liveGeminiModels={liveGeminiModels}
          localRouteVersion={localRouteVersion}
          locale={locale}
          manualGeminiId={manualGeminiId}
          memoryError={memoryError}
          modelPickerOpen={modelPickerOpen}
          modelPickerRef={modelPickerRef}
          openSettings={openSettings}
          p2pDisconnectedAlert={p2pDisconnectedAlert}
          p2pStatus={p2pStatus}
          palettePickerOpen={palettePickerOpen}
          palettePickerRef={palettePickerRef}
          profiles={profiles}
          savedDefaultToast={savedDefaultToast}
          setChatParamSnapshot={setChatParamSnapshot}
          setChatParamsHighlighted={setChatParamsHighlighted}
          setCloudCategoryFilter={setCloudCategoryFilter}
          setDesktopSidebarCollapsed={setDesktopSidebarCollapsed}
          setIsAppLocked={setIsAppLocked}
          setLiveGeminiModels={setLiveGeminiModels}
          setManualGeminiId={setManualGeminiId}
          setMemoryInspectorInitialTab={setMemoryInspectorInitialTab}
          setMemoryModalOpen={setMemoryModalOpen}
          setMobileMenuOpen={setMobileMenuOpen}
          setModelPickerOpen={setModelPickerOpen}
          setPalettePickerOpen={setPalettePickerOpen}
          setProfileModalOpen={setProfileModalOpen}
          setSettings={setSettings}
          setShowManualGeminiInput={setShowManualGeminiInput}
          setWorkbenchPanelOpen={setWorkbenchPanelOpen}
          settings={settings}
          showManualGeminiInput={showManualGeminiInput}
          simpleMode={simpleMode}
          syncProvider={syncProvider}
          t={t}
          toggleTheme={toggleTheme}
          setActiveConversationId={setActiveConversationId}
          userProfile={userProfile}
          wolButtonState={wolButtonState}
          wolConfig={wolConfig}
          workbenchDbStats={workbenchDbStats}
          workbenchPanelOpen={workbenchPanelOpen}
          easelPanelOpen={easelPanelOpen}
          setEaselPanelOpen={setEaselPanelOpen}
          easelVersionCount={easelVersionCount}
          isNotesOpen={isNotesOpen}
          activeBackdropStage={activeBackdropStage}
          activeCenterStage={effectiveCenterStage}
          easelStageOpen={easelStageAvailable}
          whiteboardStageOpen={openStages.whiteboard}
          notesTodoStageOpen={openStages.notesTodo}
          onSelectCenterStage={handleSelectCenterStage}
          onCloseWorkspaceStage={handleCloseWorkspaceStage}
          onToggleNotes={() => {
            if (effectiveCenterStage === 'whiteboard') {
              handleCloseWorkspaceStage('whiteboard');
            } else {
              setOpenStages((prev) => ({ ...prev, whiteboard: true }));
              setActiveBackdropStage('whiteboard');
              setIsNotesOpen(true);
              setActiveCenterStage('whiteboard');
              if (!chatSheetCollapsed && chatSheetHeightPct >= 92) {
                setChatSheetHeightPct(54);
              }
            }
          }}
        />
        <ConferenceStatusBar
          activeConversation={activeConversation}
          enabledModules={enabledModules}
          handleReconnectConference={handleReconnectConference}
          handleStopConference={handleStopConference}
          isReconnectingP2P={isReconnectingP2P}
          language={language}
          matrixelDeviceId={matrixelDeviceId}
          openSettings={openSettings}
          p2pDisconnectedAlert={p2pDisconnectedAlert}
          p2pStatus={p2pStatus}
          setActiveConversationId={setActiveConversationId}
        />

        {/* Split-Screen Workspace: Permanent Desktop Kiosk Ground Floor + Center Stage + Right Docks */}
        <OsDockProvider
          availableZones={{
            'center-bottom': true,
            'center-top': true,
            'center-left': true,
            'center-right': true,
          }}
        >
        <OsDockEventListener />
        <div data-mx-layer="chat-roller" className="mx-chat-roller flex flex-1 min-h-0 overflow-hidden relative">
          <OsDockSideColumn side="left" />
          <div className="flex flex-1 flex-col min-w-0 min-h-0 relative overflow-hidden">
          <OsFensterDragOverlay />
          {/* Überlappungsfreies 2D-Kachel-Raster am Schreibtisch (im Skizzenbrett/Atelier/Board automatisch ausgeblendet) */}
          {effectiveCenterStage === 'desktop' && <OsDesktopGridStage />}

          {/* Layer 0: Permanent Matrixel OS Desktop (File Kiosk) */}
          <div className="absolute inset-0 z-0">
            <AppFrame appId="desktop" titel="Matrixel Schreibtisch" icon="🖥️">
            <DesktopKioskSurface
              onOpenEaselStage={() => handleSelectCenterStage('easel')}
              onOpenWhiteboardStage={() => handleSelectCenterStage('whiteboard')}
              onOpenNotesTodoStage={() => handleSelectCenterStage('notes-todo')}
              onOpenTerminal={dispatchOpenOsTerminal}
              onShowChat={() => setChatSheetCollapsed(false)}
              isChatCollapsed={chatSheetCollapsed}
            />
            </AppFrame>
          </div>

          {/* Layer 1a: Studio Center Stage (positioned inside center column so Workbench never covers its 390px rail!) */}
          {effectiveEaselBackdrop && (
            <div className="absolute inset-0 z-10 flex overflow-hidden">
              <AppFrame appId="easel" titel="Bild-Atelier" icon="🎨" onClose={() => setEaselPanelOpen(false)}>
              <LazyEaselPane
                isOpen={easelPanelOpen}
                enabled={Boolean(enabledModules.easel)}
                forceColumnMode={false}
                onClose={() => setEaselPanelOpen(false)}
                onOpenLocalSettings={() => openSettings('engines')}
                activeHomeRouteUrl={activeProfile.baseUrl}
                activeOllamaModel={activeProfile.provider === 'ollama' ? activeProfile.selectedModel : ''}
                pendingImport={pendingEaselImport}
                onConsumePendingImport={() => setPendingEaselImport(null)}
                onSendImageToChat={async ({ mediaId, previewUrl, mimeType, title, engineLabel }) => {
                  const now = Date.now();
                  const loaded = await readLocalMediaBase64(mediaId, previewUrl).catch(() => null);
                  const imgMsg = {
                    id: `msg-easel-${now}-${Math.random().toString(36).slice(2, 6)}`,
                    role: 'assistant' as const,
                    content: `🎨 **Staffelei-Werk:** ${title} *(${engineLabel})*`,
                    createdAt: now,
                    modelLabel: engineLabel,
                    attachments: [
                      {
                        id: `att-easel-${now}`,
                        name: `${title.slice(0, 32).replace(/[^a-zA-Z0-9äöüß_-]+/g, '-') || 'staffelei'}.png`,
                        mimeType: loaded?.mimeType || mimeType,
                        dataBase64: loaded?.base64 || '',
                        mediaId,
                        previewUrl,
                      },
                    ],
                  };
                  if (activeConversation) {
                    setConversations((prev) =>
                      prev.map((c) =>
                        c.id === activeConversation.id
                          ? {
                              ...c,
                              messages: [...c.messages, imgMsg],
                              updatedAt: now,
                              hasImages: true,
                              messageCount: (c.messageCount ?? c.messages.length) + 1,
                            }
                          : c
                      )
                    );
                  }
                }}
              />
              </AppFrame>
            </div>
          )}

          {/* Layer 1b: Sketchboard or Notes-Todo Stage */}
          {isWorkbenchBackdropActive && (
            <div className="absolute inset-0 z-10">
              {effectiveCenterStage === 'notes-todo' ? (
                <AppFrame appId="notes-todo" titel="Notizen & To-Do" icon="📋" onClose={() => handleCloseWorkspaceStage('notes-todo')}>
                <NotesTodoBoardModal
                  isOpen={true}
                  embeddedStage={true}
                  onRequestChatSheet={applyChatSheetMode}
                  onClose={() => {
                    handleCloseWorkspaceStage('notes-todo');
                  }}
                />
                </AppFrame>
              ) : (
                <AppFrame appId="whiteboard" titel="Skizzenatelier" icon="✒️" onClose={() => handleCloseWorkspaceStage('whiteboard')}>
                <WorkbenchWhiteboardStage
                  onSendToChatReady={() => {
                    setChatSheetCollapsed(false);
                    setChatSheetHeightPct((h) => (h < 45 ? 56 : h));
                  }}
                />
                </AppFrame>
              )}
            </div>
          )}

          {/* Layer 2: Floating Chat Sheet Roller (ALWAYS topmost z-30 over Desktop, Docks & Stages) */}
          <div
            style={
              effectiveEaselBackdrop
                ? { right: 'var(--mx-easel-rail-w, 390px)' }
                : undefined
            }
            className="pointer-events-none absolute inset-y-0 left-0 right-0 z-30 max-md:!right-0"
          >
            {isEaselBackdropActive && chatSheetCollapsed && (
              <div className="pointer-events-auto">
                <ChatRollerRestorePill
                  onRestore={() => setChatSheetCollapsed(false)}
                  label="💬 Chat einblenden"
                  title="Chat über die Fläche hochholen"
                />
              </div>
            )}

          <div
            style={isEaselBackdropActive && !chatSheetCollapsed ? { height: `${chatSheetHeightPct}%` } : undefined}
            className={
              !isEaselBackdropActive
                ? 'pointer-events-auto flex flex-1 flex-col min-w-0 min-h-0 h-full'
                : chatSheetCollapsed
                  ? 'pointer-events-none opacity-0 fixed -bottom-full left-0 w-0 h-0 overflow-hidden'
                  : "pointer-events-auto absolute bottom-0 left-0 right-0 z-20 flex flex-col min-w-0 min-h-0 rounded-t-3xl border-t border-x border-white/30 dark:border-gray-700/80 easel-frosted-chat backdrop-blur-xl shadow-[0_-18px_50px_rgba(0,0,0,0.5)]"
            }
          >
            {/* Zieh-Griff & runde ↑ / ↓ Steuerkugeln am oberen Rand des Milchglas-Chats */}
            {isEaselBackdropActive && !chatSheetCollapsed && (
              <ChatRollerGripBar
                heightPct={chatSheetHeightPct}
                statusLabel={`💬 ${
                  effectiveCenterStage === 'notes-todo'
                    ? 'Chat über Notizen & To-Do-Board'
                    : effectiveCenterStage === 'whiteboard'
                    ? 'Chat über Werkbank-Skizzenbrett'
                    : effectiveCenterStage === 'easel'
                    ? 'Chat über Atelier-Leinwand'
                    : 'Chat über Matrixel-Schreibtisch'
                } · Griff ziehen (${chatSheetHeightPct}%)`}
                expandTitle={chatSheetHeightPct < 78 ? 'Chat höher ziehen' : 'Chat halbhoch (Fläche dahinter sichtbar)'}
                collapseTitle="Chat nach unten versenken (100 % freie Sicht auf Schreibtisch / Bühne!)"
                onDragResize={(next, shouldCollapse) => {
                  if (shouldCollapse) {
                    setChatSheetCollapsed(true);
                  } else {
                    setChatSheetHeightPct(next);
                  }
                }}
                onStepHeight={() => setChatSheetHeightPct((h) => (h < 68 ? 78 : h < 98 ? 100 : 52))}
                onCollapse={() => {
                  setChatSheetCollapsed(true);
                }}
              />
            )}
        {/* Scrollable Chat Viewport + mitstauchende Perlen-Leiste */}
        <div className="relative flex-1 flex flex-col min-h-0 overflow-hidden">
        <ChatAbspaltungsHost
          activeConversation={activeConversation}
          activeProfile={activeProfile}
          resolveConversationMessages={resolveConversationMessages}
          onPersistSplitConversation={persistSplitConversation}
        />
        {!isEmptyChat && activeConversation && !(isEaselBackdropActive && chatSheetCollapsed) && (
          <ChatPerlenZeitleiste
            conversationId={activeConversation.id}
            messages={activeConversation.messages}
            hasMoreOlderMessages={Boolean(
              cloudUser &&
                activeConversation &&
                hasUnloadedCloudHistory(activeConversation)
            )}
            onLoadAllOlderMessages={handleLoadAllOlderMessages}
          />
        )}
        <main
          ref={mainScrollRef}
          onWheel={(e) => {
            if (e.deltaY < -2) {
              defaultChatSendScrollLotse.brichFokusDurchNutzerAb();
              isNearBottomRef.current = false;
            }
          }}
          onTouchStart={(e) => {
            if (e.touches.length > 0) {
              defaultChatSendScrollLotse.merkeTouchStart(e.touches[0].clientY);
            }
          }}
          onTouchMove={(e) => {
            if (e.touches.length > 0 && defaultChatSendScrollLotse.pruefeTouchMove(e.touches[0].clientY)) {
              isNearBottomRef.current = false;
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowUp' || e.key === 'PageUp' || e.key === 'Home') {
              defaultChatSendScrollLotse.brichFokusDurchNutzerAb();
              isNearBottomRef.current = false;
            }
          }}
          onScroll={(e) => {
            const el = e.currentTarget;
            if (el.clientHeight < 120) return;
            isNearBottomRef.current = defaultChatSendScrollLotse.verarbeiteContainerScroll(el, isGenerating);
          }}
          className="flex-1 overflow-y-auto relative"
        >
          {latestP2PNotice &&
            isEmptyChat &&
            (!p2pStatus.boundConversationId ||
              p2pStatus.boundConversationId === activeConversation?.id) && (
            <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-3">
              <div className="flex items-center gap-3 py-1 select-none" role="status">
                <div className="h-px flex-1 bg-[var(--lumina-accent)]/35" />
                <div
                  className={`inline-flex flex-wrap items-center justify-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold shadow-xs transition-all ${
                    latestP2PNotice.kind === 'connected'
                      ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                      : 'border-rose-500/35 bg-rose-500/10 text-rose-800 dark:text-rose-200'
                  }`}
                >
                  <span className="text-center">{latestP2PNotice.text}</span>
                  {latestP2PNotice.kind === 'disconnected' && (
                    <button
                      type="button"
                      disabled={isReconnectingP2P}
                      onClick={() => void handleReconnectConference()}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/45 bg-emerald-600 hover:bg-emerald-500 text-white px-2.5 py-1 text-[11px] font-semibold shadow-xs disabled:opacity-65 transition-colors shrink-0"
                    >
                      <RefreshCw
                        className={`w-3 h-3 shrink-0 ${isReconnectingP2P ? 'animate-spin' : ''}`}
                      />
                      <span>
                        {isReconnectingP2P
                          ? ct(language, 'confConnectingBtn')
                          : ct(language, 'confReconnectBtn')}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setLatestP2PNotice(null)}
                    className="ml-0.5 -mr-1 inline-flex items-center justify-center w-5 h-5 rounded-md opacity-75 hover:opacity-100 hover:bg-black/10 dark:hover:bg-white/15 transition-all"
                    aria-label={ct(language, 'barDismissNotice')}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
                <div className="h-px flex-1 bg-[var(--lumina-accent)]/35" />
              </div>
            </div>
          )}
          {isLoadingCloudMessages ? (
            <div className="min-h-full flex flex-col items-center justify-center gap-3 px-4 text-sm text-[#5F6368] dark:text-[#9AA0A6]">
              <Cloud className="w-6 h-6 text-[var(--lumina-accent-text)] animate-pulse" />
              <span>{t('app.loadingCloudChat')}</span>
            </div>
          ) : isEmptyChat ? (
            <div className="relative min-h-full flex flex-col justify-center max-w-3xl mx-auto px-4 sm:px-6 py-8">
              <div
                className="pointer-events-none absolute inset-x-0 top-6 h-56 -z-10 blur-3xl opacity-80"
                style={{
                  background:
                    'radial-gradient(circle at 22% 35%, var(--lumina-glow-a), transparent 55%), radial-gradient(circle at 78% 25%, var(--lumina-glow-b), transparent 55%)',
                }}
              />
              <div className="space-y-3 mb-5">
                <div className="inline-flex flex-wrap items-center gap-3">
                  <img
                    src={MATRIXEL_LOGO_PATH}
                    alt={t('modal.app.brandName')}
                    className="w-16 h-16 sm:w-20 sm:h-20 rounded-full object-cover border-2 border-amber-400/70 shadow-lg bg-[#0f172a]"
                  />
                  {!simpleMode && (
                    <span
                      className={`text-xs font-medium ${
                        isNoAiMode
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-[#5F6368] dark:text-[#9AA0A6]'
                      }`}
                    >
                      {isNoAiMode
                        ? t('app.emptyStatusNoAi')
                        : activeProfile.provider === 'gemini'
                        ? (() => {
                            const meta = getCloudModelCatalogItem(
                              activeProfile.selectedModel,
                              settings.customCloudModels
                            );
                            return `${meta.providerLabel ?? t('common.cloudAi')} · ${meta.name}`;
                          })()
                        : t('app.emptyStatusLocal', {
                            profile: formatProfileDisplayName(activeProfile),
                            model: activeProfile.selectedModel,
                          })}
                    </span>
                  )}
                  {!simpleMode && !activeConversation && draftCategory && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--lumina-accent-soft)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--lumina-accent-soft-fg)]">
                      <Folder className="w-3 h-3 shrink-0" />
                      <span>{t('sidebar.folderBadge', { folder: draftCategory })}</span>
                      <button
                        type="button"
                        onClick={() => setDraftCategory(undefined)}
                        className="rounded-full p-0.5 hover:bg-black/10 dark:hover:bg-white/10"
                        title={t('app.clearDraftFolderTitle')}
                        aria-label={t('app.clearDraftFolderTitle')}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  )}
                </div>
                <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight [text-wrap:balance] bg-gradient-to-r from-[var(--lumina-accent-text)] to-[var(--lumina-accent-2)] bg-clip-text text-transparent">
                  {simpleMode ? t('app.welcomeTitleSimple') : t('app.welcomeTitleFull')}
                </h1>
                <p className="text-sm sm:text-base text-[#5F6368] dark:text-[#9AA0A6] max-w-xl">
                  {simpleMode ? t('app.welcomeDescSimple') : t('app.welcomeDescFull')}
                </p>
              </div>

              {Boolean(activeConversation && ((activeConversation.messageCount ?? 0) > 0 || (activeConversation.memory?.summaryBlocks?.length ?? 0) > 0)) ? (
                <div className="mb-6 rounded-2xl border border-[var(--lumina-accent)]/30 bg-[var(--lumina-surface)] p-5 text-center space-y-3">
                  <div className="inline-flex items-center justify-center gap-2 text-sm font-semibold text-[var(--lumina-accent-text)]">
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Chat-Verlauf wird aus dem Cloud-Tresor geladen…</span>
                  </div>
                  <p className="text-xs text-[#5F6368] dark:text-[#9AA0A6]">
                    {activeConversation?.title} · {activeConversation?.memory?.summaryBlocks?.length ? `🧠 ${activeConversation.memory.summaryBlocks.length} Gedächtnis-Blöcke bereit` : 'Synchronisiere Nachrichten'}
                  </p>
                  <div>
                    <button
                      type="button"
                      onClick={() => void handleManualSyncNow()}
                      className="px-3.5 py-1.5 rounded-xl bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] text-xs font-semibold hover:opacity-90 transition-opacity"
                    >
                      🔄 Jetzt Nachrichten abrufen
                    </button>
                  </div>
                </div>
              ) : (
                <HebammeWelcomeCard onBeforeAction={stopSpeech} />
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-6">
                {(simpleMode ? simpleStarterPrompts : starterPrompts).map((item) => (
                  <button
                    key={item.title}
                    type="button"
                    onClick={() => handleSend(item.prompt, [])}
                    className="min-h-[76px] flex flex-col justify-between rounded-2xl bg-[var(--lumina-surface)] hover:bg-[var(--lumina-surface-hover)] border border-black/6 dark:border-white/6 p-4 text-left transition-colors"
                  >
                    <span className="text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                      {item.title}
                    </span>
                    <span className="mt-1 text-xs text-[#5F6368] dark:text-[#9AA0A6] line-clamp-2">
                      {item.prompt}
                    </span>
                  </button>
                ))}
              </div>

              {cloudHealth.accessControlRequired && authReady && !cloudUser ? (
                <div className="max-w-xl rounded-2xl border border-[var(--lumina-accent)]/30 bg-[var(--lumina-surface)] p-4 space-y-3">
                  <div className="flex items-start gap-2.5">
                    <Cloud className="w-5 h-5 text-[var(--lumina-accent-text)] shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <div className="text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                        {t('app.protectedServerTitle')}
                      </div>
                      <p className="text-xs text-[#5F6368] dark:text-[#9AA0A6] leading-relaxed">
                        {t('app.protectedServerDesc')}
                      </p>
                    </div>
                  </div>
                  {cloudSyncAvailable && syncProvider !== 'none' ? (
                    <button
                      type="button"
                      onClick={() => setAuthModalOpen(true)}
                      className="inline-flex items-center justify-center gap-2 min-h-[44px] rounded-xl bg-[var(--lumina-accent)] px-4 py-2 text-xs font-semibold text-white hover:opacity-95 transition-opacity"
                    >
                      <Cloud className="w-4 h-4" />
                      <span>{t('sidebar.signIn')}</span>
                    </button>
                  ) : (
                    <p className="text-xs text-amber-700 dark:text-amber-300">
                      {t('app.cloudAuthUnconfiguredNote')}
                    </p>
                  )}
                  {cloudSyncError && (
                    <div className="rounded-xl bg-rose-500/12 border border-rose-500/20 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                      {cloudSyncError}
                    </div>
                  )}
                </div>
              ) : (
                !simpleMode && (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {isNativeApp() &&
                        !(
                          cloudHealth.geminiConfigured ||
                          cloudHealth.openaiConfigured ||
                          cloudHealth.anthropicConfigured ||
                          cloudHealth.openrouterConfigured ||
                          cloudHealth.mistralConfigured
                        ) && (
                          <button
                            type="button"
                            onClick={() => openSettings('engines')}
                            className="inline-flex items-center gap-2 min-h-[44px] rounded-xl bg-[var(--lumina-accent-soft)]/70 px-3.5 py-2 text-xs font-medium text-[var(--lumina-accent-soft-fg)] hover:bg-[var(--lumina-accent-soft)] transition-colors"
                          >
                            <KeyRound className="w-4 h-4" />
                            <span>{t('app.setupDeviceApiKeyBtn')}</span>
                          </button>
                        )}
                      <button
                        type="button"
                        onClick={() => openSettings('engines')}
                        className="inline-flex items-center gap-2 min-h-[44px] rounded-xl px-3 py-2 text-xs font-medium text-[var(--lumina-accent-text)] hover:bg-[var(--lumina-accent-soft)]/45 transition-colors"
                      >
                        <Sparkles className="w-4 h-4" />
                        <span>{t('app.connectLocalModelBtn')}</span>
                      </button>
                      {cloudSyncAvailable && syncProvider !== 'none' && authReady && !cloudUser && (
                        <button
                          type="button"
                          onClick={() => setAuthModalOpen(true)}
                          className="inline-flex items-center gap-2 min-h-[44px] rounded-xl px-3 py-2 text-xs font-medium text-[var(--lumina-accent-text)] hover:bg-[var(--lumina-accent-soft)]/45 transition-colors"
                        >
                          <Cloud className="w-4 h-4" />
                          <span>
                            {pendingVerificationUser
                              ? t('app.verifyEmailSyncBtn')
                              : t('app.syncAllDevicesSignInBtn')}
                          </span>
                        </button>
                      )}
                    </div>
                    {cloudSyncError && !cloudUser && (
                      <div className="max-w-xl rounded-xl bg-rose-500/12 border border-rose-500/20 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                        {cloudSyncError}
                      </div>
                    )}
                  </div>
                )
              )}
            </div>
          ) : (
            <>
              <ChatMessageList
                messages={activeConversation.messages}
                isGenerating={isGenerating}
                speakingMessageId={speakingMessageId}
                loadingSpeechMessageId={loadingSpeechMessageId}
                canSpeak={
                  geminiConfigured ||
                  (typeof window !== 'undefined' && 'speechSynthesis' in window)
                }
                userProfile={userProfile}
                chatUserName={activeConversation.chatUserName}
                chatUserAvatar={activeConversation.chatUserAvatar}
                onUpdateChatUserIdentity={(uName, uAvatar) => {
                  const targetId = activeConversation.id;
                  const now = Date.now();
                  setConversations((prev) =>
                    prev.map((c) =>
                      c.id !== targetId
                        ? c
                        : {
                            ...c,
                            chatUserName: uName || undefined,
                            chatUserAvatar: uAvatar || undefined,
                            updatedAt: now,
                            messages: c.messages.map((m) =>
                              m.role === 'user' && (uName || uAvatar)
                                ? {
                                    ...m,
                                    ...(uName ? { senderName: uName } : {}),
                                    ...(uAvatar ? { senderAvatar: uAvatar } : {}),
                                  }
                                : m
                            ),
                          }
                    )
                  );
                }}
                scrollContainerRef={mainScrollRef}
                onScrollToBottom={() => {
                  isNearBottomRef.current = true;
                  defaultChatSendScrollLotse.aktiviereSendeFokus(700);
                  scrollContainerToBottom('smooth');
                }}
                onToggleSpeak={speakText}
                onRegenerate={() => handleRegenerate()}
                onEscalateThinking={handleEscalateThinking}
                onOpenEngines={() => openSettings('engines')}
                onSwitchToFastGemini={handleSwitchToFastGemini}
                onQuoteMessage={handleQuoteMessage}
                onDeleteMessage={handleDeleteMessage}
                onDeleteMessages={handleDeleteMessages}
                onBranchFromMessage={(msgId) => void handleBranchFromMessage(msgId)}
                onRegenerateFromMessage={handleRegenerateFromMessage}
                onFetchMissingAttachment={
                  cloudUser && activeConversation
                    ? async (msgId, attId) => {
                        const targetConvId = activeConversation.id;
                        const res = await fetchAttachmentFromCloudVaultSupabase({
                          uid: cloudUser.uid,
                          conversationId: targetConvId,
                          attachmentId: attId,
                          messageId: msgId,
                        });
                        if (!res || !res.dataBase64) return false;
                        setConversations((prev) =>
                          prev.map((c) =>
                            c.id !== targetConvId
                              ? c
                              : {
                                  ...c,
                                  messages: c.messages.map((m) =>
                                    m.id !== msgId
                                      ? m
                                      : {
                                          ...m,
                                          attachments: m.attachments?.map((a) =>
                                            a.id !== attId
                                              ? a
                                              : { ...a, dataBase64: res.dataBase64, mimeType: res.mimeType || a.mimeType }
                                          ),
                                        }
                                  ),
                                }
                          )
                        );
                        return true;
                      }
                    : undefined
                }
                simpleMode={simpleMode}
                hasMoreOlderMessages={Boolean(
                  cloudUser &&
                    activeConversation &&
                    hasUnloadedCloudHistory(activeConversation)
                )}
                isLoadingOlderMessages={loadingOlderConvId === activeConversation?.id}
                unloadedMessagesHintCount={Math.max(
                  0,
                  (activeConversation?.messageCount ?? 0) - activeConversation.messages.length
                )}
                onLoadOlderMessages={() => void handleLoadOlderMessages(activeConversation?.id)}
                onLoadAllOlderMessages={() =>
                  void handleLoadAllOlderMessages(activeConversation?.id)
                }
                isCloudQuotaPaused={Boolean(quotaGuardEnabled && quotaMutedUntil)}
                onReconnectP2P={() => void handleReconnectConference()}
                isReconnectingP2P={isReconnectingP2P}
                workbenchModuleEnabled={enabledModules.workbench}
                isWorkbenchRunning={isWorkbenchRunning}
                onExecuteInWorkbench={(msg) => {
                  if (!activeConversation) return;
                  void runWorkbenchHandoff({
                    conversationId: activeConversation.id,
                    conversationTitle: activeConversation.title,
                    historyMessages: activeConversation.messages,
                    targetAssistantMessage: msg,
                    reportBackToMainChat: true,
                  });
                }}
              />
              <div ref={messagesEndRef} className="shrink-0 pointer-events-none" style={{ height: "32px" }} />
            </>
          )}
        </main>
        </div>

        {/* Sticky Floating Composer */}
        <footer className="shrink-0 bg-[var(--lumina-bg)]">
          {cloudHealth.accessControlRequired &&
            authReady &&
            !cloudUser &&
            !isEmptyChat && (
              <div className="max-w-3xl mx-auto px-4 sm:px-6 pb-2">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--lumina-accent)]/30 bg-[var(--lumina-surface)] px-3 py-2 text-xs">
                  <span className="text-[#444746] dark:text-[#C4C7C5]">
                    {t('app.protectedServerFooter')}
                  </span>
                  {cloudSyncAvailable && syncProvider !== 'none' && (
                    <button
                      type="button"
                      onClick={() => setAuthModalOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--lumina-accent)] px-3 py-1.5 font-semibold text-white hover:opacity-95 transition-opacity shrink-0"
                    >
                      <Cloud className="w-3.5 h-3.5" />
                      <span>{t('sidebar.signIn')}</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          {speechError && (
            <div className="max-w-3xl mx-auto px-4 sm:px-6 pb-2">
              <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                <span>{speechError}</span>
                <button
                  type="button"
                  onClick={() => setSpeechError(null)}
                  className="underline shrink-0 font-medium"
                >
                  {t('common.close')}
                </button>
              </div>
            </div>
          )}
          {isWorkbenchRunning && (
            <div className="max-w-3xl mx-auto px-4 sm:px-6 pb-2">
              <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--lumina-accent)]/40 bg-[var(--lumina-accent-soft)]/50 px-3.5 py-2 text-xs font-semibold text-[var(--lumina-accent-text)] animate-pulse">
                <div className="flex items-center gap-2 min-w-0">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                  <span className="truncate">
                    {t('app.wbWorkingBanner', { sec: workbenchElapsedSec })}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {!workbenchPanelOpen && (
                    <button
                      type="button"
                      onClick={() => setWorkbenchPanelOpen(true)}
                      className="rounded-lg border border-[var(--lumina-accent)]/35 bg-white/80 dark:bg-black/30 px-2 py-0.5 text-[11px] font-semibold hover:opacity-90"
                    >
                      {t('app.wbOpenBtn')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleStopWorkbenchRun}
                    className="rounded-lg bg-rose-600 hover:bg-rose-500 text-white px-2 py-0.5 text-[11px] font-semibold"
                  >
                    {t('app.wbStopBtn')}
                  </button>
                </div>
              </div>
            </div>
          )}
          <ChatComposer
            conversationId={activeConversationId}
            activeConversation={activeConversation}
            onSend={handleSend}
            onSendWithVisionModel={handleSendWithVisionModel}
            visionTarget={{
              provider: visionTarget.provider,
              model: visionTarget.model,
              showButton: Boolean(
                !isNoAiMode &&
                  visionTarget.provider &&
                  visionTarget.model &&
                  !isVisionSameAsActive(
                    visionTarget.provider,
                    visionTarget.model,
                    activeProfile,
                    activeProfile.selectedModel
                  )
              ),
            }}
            onStop={handleStop}
            isGenerating={isGenerating}
            activeProfile={activeProfile}
            activeModel={activeProfile.selectedModel}
            customCloudModels={settings.customCloudModels}
            thinkingMode={activeThinkingMode}
            onChangeThinkingMode={handleChangeThinkingMode}
            thinkingSelection={activeThinkingSelection}
            onChangeThinkingSelection={handleChangeThinkingSelection}
            webEnabled={localWebEnabled}
            webSearchDepth={webSearchDepth}
            onToggleWeb={() => setLocalWebEnabled((prev) => !prev)}
            onChangeWebSearch={(enabled, depth) => {
              setLocalWebEnabled(enabled);
              setWebSearchDepth(depth);
            }}
            allowArchiveAccess={allowArchiveAccess}
            onToggleArchive={() => setAllowArchiveAccess((prev) => !prev)}
            autoSpeak={settings.autoSpeak}
            isSpeakingAny={Boolean(speakingMessageId || loadingSpeechMessageId)}
            onToggleAutoSpeak={() => {
              setSettings((prev) => {
                const next = !prev.autoSpeak;
                if (!next) {
                  hebammeIntroSeqRef.current++;
                }
                if (!next && ttsControllerRef.current) {
                  ttsControllerRef.current.stop();
                  ttsControllerRef.current = null;
                  setLoadingSpeechMessageId(null);
                  setSpeakingMessageId(null);
                }
                return { ...prev, autoSpeak: next };
              });
            }}
            isCompressingMemory={isCompressingMemory}
            simpleMode={simpleMode}
            onOpenSettings={() => openSettings('engines')}
            quoteInsert={quoteInsert}
            showWorkbenchToggle={enabledModules.workbench}
            onSendToWorkbench={handleExecuteInWorkbench}
            isWorkbenchRunning={isWorkbenchRunning}
            onOpenMemoryInspector={() => { setMemoryInspectorInitialTab('conversation'); setMemoryModalOpen(true); }}
          />
        </footer>
          </div>
          </div>
          </div>

          <OsDockSideColumn side="right" />

          {!effectiveEaselBackdrop && (
            <div className="relative h-full flex shrink-0">
              <LazyEaselPane
                isOpen={easelPanelOpen}
                enabled={Boolean(enabledModules.easel)}
                forceColumnMode={true}
                onClose={() => setEaselPanelOpen(false)}
                onOpenLocalSettings={() => openSettings('engines')}
                activeHomeRouteUrl={activeProfile.baseUrl}
                activeOllamaModel={activeProfile.provider === 'ollama' ? activeProfile.selectedModel : ''}
                pendingImport={pendingEaselImport}
                onConsumePendingImport={() => setPendingEaselImport(null)}
                onSendImageToChat={async ({ mediaId, previewUrl, mimeType, title, engineLabel }) => {
                  const now = Date.now();
                  const loaded = await readLocalMediaBase64(mediaId, previewUrl).catch(() => null);
                  const imgMsg = {
                    id: `msg-easel-${now}-${Math.random().toString(36).slice(2, 6)}`,
                    role: 'assistant' as const,
                    content: `🎨 **Staffelei-Werk:** ${title} *(${engineLabel})*`,
                    createdAt: now,
                    modelLabel: engineLabel,
                    attachments: [
                      {
                        id: `att-easel-${now}`,
                        name: `${title.slice(0, 32).replace(/[^a-zA-Z0-9äöüß_-]+/g, '-') || 'staffelei'}.png`,
                        mimeType: loaded?.mimeType || mimeType,
                        dataBase64: loaded?.base64 || '',
                        mediaId,
                        previewUrl,
                      },
                    ],
                  };
                  if (activeConversation) {
                    setConversations((prev) =>
                      prev.map((c) =>
                        c.id === activeConversation.id
                          ? {
                              ...c,
                              messages: [...c.messages, imgMsg],
                              updatedAt: now,
                              hasImages: true,
                              messageCount: (c.messageCount ?? c.messages.length) + 1,
                            }
                          : c
                      )
                    );
                  }
                }}
              />
            </div>
          )}
        </div>
        </OsDockProvider>
      </div>

      <AppModalsHost
        activeConversation={activeConversation}
        activeConversationId={activeConversationId}
        activeFirebaseMappedUser={activeFirebaseMappedUser}
        activeMemory={activeMemory}
        activeProfile={activeProfile}
        activeSupabaseUser={activeSupabaseUser}
        archiveOpen={archiveOpen}
        authModalOpen={authModalOpen}
        cloudHealth={cloudHealth}
        cloudSyncAvailable={cloudSyncAvailable}
        cloudSyncEnabled={cloudSyncEnabled}
        cloudSyncError={cloudSyncError}
        cloudSyncStatus={cloudSyncStatus}
        cloudTransferProgress={cloudTransferProgress}
        cloudUser={cloudUser}
        compressingBlockId={compressingBlockId}
        conversations={conversations}
        conversationsRef={conversationsRef}
        defaultAi={defaultAi}
        enqueueCloudWrite={enqueueCloudWrite}
        explicitlyDeletedIdsRef={explicitlyDeletedIdsRef}
        handleBulkArchiveOlderThan={handleBulkArchiveOlderThan}
        handleChangeSyncProvider={handleChangeSyncProvider}
        handleClearDefaultAi={handleClearDefaultAi}
        handleCompressNow={handleCompressNow}
        handleDeleteConversation={handleDeleteConversation}
        handleDeleteMemoryBlocks={handleDeleteMemoryBlocks}
        handleExportAllJSON={handleExportAllJSON}
        handleExportConversation={handleExportConversation}
        handleExportConversationPdf={handleExportConversationPdf}
        handleImportJSON={handleImportJSON}
        handleLoadAllOlderMessages={handleLoadAllOlderMessages}
        handleManualSyncNow={handleManualSyncNow}
        handleRecompressBlock={handleRecompressBlock}
        handleRefreshEmailVerification={handleRefreshEmailVerification}
        handleResendEmailVerification={handleResendEmailVerification}
        handleSetDefaultAi={handleSetDefaultAi}
        handleSignInGoogle={handleSignInGoogle}
        handleSignOutGoogle={handleSignOutGoogle}
        handleStartConferenceForActiveChat={handleStartConferenceForActiveChat}
        handleStop={handleStop}
        handleStopConference={handleStopConference}
        handleToggleArchiveConversation={handleToggleArchiveConversation}
        handleToggleCloudSyncEnabled={handleToggleCloudSyncEnabled}
        handleToggleQuotaGuard={handleToggleQuotaGuard}
        handleTransferAllChatsToCloud={handleTransferAllChatsToCloud}
        handleUpdateMemory={handleUpdateMemory}
        handleUpdateVisionTarget={handleUpdateVisionTarget}
        hasUnloadedCloudHistory={hasUnloadedCloudHistory}
        hiddenSinceAtRef={hiddenSinceAtRef}
        isAppLocked={isAppLocked}
        isCompressingMemory={isCompressingMemory}
        isGenerating={isGenerating}
        lastExplicitDeleteAtRef={lastExplicitDeleteAtRef}
        lastUserActivityAtRef={lastUserActivityAtRef}
        loadingOlderConvId={loadingOlderConvId}
        matrixelDeviceId={matrixelDeviceId}
        memoryError={memoryError}
        memoryInspectorInitialTab={memoryInspectorInitialTab}
        memoryModalOpen={memoryModalOpen}
        openSettings={openSettings}
        pendingVerificationUser={pendingVerificationUser}
        profileModalOpen={profileModalOpen}
        profiles={profiles}
        quotaGuardEnabled={quotaGuardEnabled}
        refreshCloudHealth={refreshCloudHealth}
        resetNewChatCleanState={resetNewChatCleanState}
        setActiveConversationId={setActiveConversationId}
        setArchiveOpen={setArchiveOpen}
        setAuthModalOpen={setAuthModalOpen}
        setConversations={setConversations}
        setDraftChatConfig={setDraftChatConfig}
        setIsAppLocked={setIsAppLocked}
        setMemoryError={setMemoryError}
        setMemoryModalOpen={setMemoryModalOpen}
        setProfileModalOpen={setProfileModalOpen}
        setProfiles={setProfiles}
        setSettings={setSettings}
        setSettingsOpen={setSettingsOpen}
        setUserProfile={setUserProfile}
        settings={settings}
        settingsOpen={settingsOpen}
        settingsTab={settingsTab}
        supabaseConfiguredState={supabaseConfiguredState}
        syncProvider={syncProvider}
        t={t}
        userProfile={userProfile}
        visionTarget={visionTarget}
      />
          <HebammeSpotlightBanner isSettingsOpen={settingsOpen} onCloseSettingsAndReturnToChat={() => setSettingsOpen(false)} />
          <HebammeGuideOverlay
            isMemoryModalOpen={memoryModalOpen}
            isSettingsModalOpen={settingsOpen}
            isWorkbenchOpen={workbenchPanelOpen}
            workbenchModuleEnabled={Boolean(enabledModules.workbench)}
            conferenceModuleEnabled={Boolean(enabledModules.conference)}
            geminiConfigured={true}
          />
          <UiInspectorOverlay />
      <ScreenCaptureToolModal />
          <OsGlasSnakeOverlay />
          <OsTigerentenOverlay />
          <MxDateiDialogHost />
          <MxGlobalerRechtsklickSchutz />
          <MxGlobalTooltip />
    </div>
  );
}


