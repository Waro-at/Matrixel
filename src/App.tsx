import { fetchAttachmentFromCloudVaultSupabase } from './services/supabaseChatSync';
import { buildAllAssistantModelGroups, checkMemoryHealthWarning, checkVisionTargetWarning, humanizeModelError, isEmbeddingOnlyModel } from './utils/modelHealth';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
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
import { WakePcIcon } from './components/WakePcIcon';
import { onIdTokenChanged, type User as FirebaseUser } from 'firebase/auth';
import { ct } from './i18n/conferenceTranslations';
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
import { COLOR_PALETTES } from './constants/palettes';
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
  setWorkbenchCloudSyncUid,
  syncConversationWorkbenchLinkToCloud,
} from './modules/workbench/workbenchCloudSync';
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
import {
  countMessagesInVaultConversations,
  loadStateFromLocalVault,
  saveStateToLocalVault,
} from './services/localDiskVault';
import {
  loadEnabledModules,
  saveEnabledModules,
  subscribeModuleRegistryChange,
  type EnabledModulesState,
} from './modules/moduleRegistry';
import { getWorkbenchDbStats,
  loadWorkbenchDb,
  subscribeWorkbenchDbChange,
  type WorkbenchDbStats, setActiveWorkbenchId, saveWorkbenchDb, createEmptyWorkbenchDb, MATRIXEL_CORE_WORKBENCH_ID, exportAllWorkbenchProjects, importAllWorkbenchProjects } from './modules/workbench/workbenchDb';
import {
  executeWorkbenchTask,
  getWorkbenchAgentSettings,
  extractDistilledRequirement,
} from './modules/workbench/workbenchAgent';
import { WorkbenchPanel } from './modules/workbench/WorkbenchPanel';
import { exportFileCrossPlatform } from './utils/exportFile';
import { Sidebar } from './components/Sidebar';
import { ChatMessageList } from './components/ChatMessageList';
import {
  ChatComposer,
  type ComposerThinkingSelection,
  type WebSearchDepth,
} from './components/ChatComposer';
import { SettingsModal } from './components/SettingsModal';
import { AuthModal } from './components/AuthModal';
import { ArchiveModal } from './components/ArchiveModal';
import { MemoryInspectorModal } from './components/MemoryInspectorModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ProfileModal } from './components/ProfileModal';
import { AppLockOverlay } from './components/AppLockOverlay';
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
import { exportConversationToPdf } from './services/pdfExport';
import { startHybridSpeech, type TtsPlaybackController } from './services/ttsService';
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
} from './i18n/modalTranslations';

function mapFirebaseUserToCloudUser(user: FirebaseUser | null): CloudUser | null {
  if (!user) return null;
  return {
    uid: user.uid,
    email: user.email ?? null,
    displayName: user.displayName ?? user.email ?? null,
    emailVerified: Boolean(user.emailVerified),
    provider: 'firebase',
    hasPasswordProvider: user.providerData.some((p) => p.providerId === 'password'),
  };
}

const STORAGE_KEYS = {
  conversations: 'lumina.conversations.v1',
  profiles: 'lumina.profiles.v1',
  settings: 'lumina.settings.v1',
  deviceChatConfigs: 'matrixel.deviceChatConfigs.v1',
};

interface DeviceChatConfig {
  profileId?: string;
  modelOverride?: string;
  temperatureOverride?: number;
  numCtxOverride?: number;
  thinkingMode?: ThinkingMode;
}

function loadDeviceChatConfigs(): Record<string, DeviceChatConfig> {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.deviceChatConfigs);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, DeviceChatConfig>)
      : {};
  } catch {
    return {};
  }
}

function saveDeviceChatConfigs(map: Record<string, DeviceChatConfig>): void {
  try {
    localStorage.setItem(STORAGE_KEYS.deviceChatConfigs, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  palette: 'ocean',
  uiMode: 'full',
  thinkingLevel: 'MEDIUM',
  thinkingMode: 'auto',
  utilityModel: 'gemini-3.1-flash-lite',
  systemPrompt:
    'Du bist Matrixel, ein präziser, hilfsbereiter KI-Assistent. Antworte klar, strukturiert und auf Deutsch, sofern der Nutzer keine andere Sprache verwendet.',
  activeProfileId: 'gemini-cloud',
  autoSpeak: false,
  syncMode: 'auto',
};

function safeLoadJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as unknown;
    if (parsed === null || parsed === undefined) return fallback;
    if (Array.isArray(fallback) && !Array.isArray(parsed)) return fallback;
    if (!Array.isArray(fallback) && typeof fallback === 'object' && (typeof parsed !== 'object' || Array.isArray(parsed))) {
      return fallback;
    }
    return parsed as T;
  } catch {
    return fallback;
  }
}

function makeTitleFromPrompt(
  text: string,
  fallbackTitle = translateGlobal('common.untitled')
): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return fallbackTitle;
  return clean.length > 42 ? `${clean.slice(0, 42)}…` : clean;
}

interface DraftChatConfig {
  profileId?: string;
  modelOverride?: string;
  temperatureOverride?: number;
  numCtxOverride?: number;
  thinkingMode?: ThinkingMode;
}

function buildDraftConfigFromDefaultAi(
  profilesList: EngineProfile[],
  savedDefault: DefaultAiConfig | null = loadDefaultAi()
): DraftChatConfig | null {
  if (!savedDefault) return null;
  const target = profilesList.find(
    (p) => p.id === savedDefault.providerId || p.provider === savedDefault.providerId
  );
  if (!target) return null;
  const defs = getModelDefaults(target, savedDefault.model);
  return {
    profileId: target.id,
    modelOverride: savedDefault.model,
    temperatureOverride: defs.temperature,
    numCtxOverride: defs.numCtx,
    ...(defs.thinkingMode ? { thinkingMode: defs.thinkingMode } : {}),
  };
}

const NO_AI_PROFILE: EngineProfile = {
  id: 'none',
  name: 'Keine KI',
  provider: 'none',
  baseUrl: '',
  transport: 'browser-direct',
  selectedModel: 'none',
  discoveredModels: [],
  temperature: 0.7,
  numCtx: 0,
};

function isNoAiConfig(profileId?: string | null, model?: string | null): boolean {
  return profileId === 'none' || model === 'none';
}

const LAST_ACTIVE_AI_KEYS = {
  provider: 'matrixel.lastActiveProvider',
  model: 'matrixel.lastActiveModel',
} as const;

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
        return { ...p, name: 'Cloud KI', discoveredModels: GEMINI_CLOUD_MODELS };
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
    const primary = safeLoadJSON<Conversation[]>(STORAGE_KEYS.conversations, []);
    const loaded = primary.length > 0 ? primary : loadOfflineConversationsMirror();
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
    const primary = safeLoadJSON<Conversation[]>(STORAGE_KEYS.conversations, []);
    const loaded = primary.length > 0 ? primary : loadOfflineConversationsMirror();
    const firstActive = loaded.find((c) => !c.archived) ?? loaded[0] ?? null;
    return firstActive?.id ?? null;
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
  const [loadLimit30Enabled, setLoadLimit30EnabledState] = useState<boolean>(() =>
    isLoadLimit30Enabled()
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
  const [localWebEnabled, setLocalWebEnabled] = useState(false);
  const [webSearchDepth, setWebSearchDepth] = useState<WebSearchDepth>('fast');
  const [lowThinkingByConv, setLowThinkingByConv] = useState<Record<string, boolean>>({});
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

  const handleWakeHomePc = async () => {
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
    void triggerWakePc(wolConfig);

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
  const profilesRef = useRef<EngineProfile[]>(profiles);
  profilesRef.current = profiles;
  const settingsRef = useRef<AppSettings>(settings);
  settingsRef.current = settings;
  const cloudUserRef = useRef<CloudUser | null>(cloudUser);
  cloudUserRef.current = cloudUser;
  setWorkbenchCloudSyncUid(cloudUser?.uid ?? null);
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

  // Persist to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.profiles, JSON.stringify(profiles));
      const ollamaProfile = profiles.find((p) => p.id === 'ollama-local' || p.provider === 'ollama');
      if (ollamaProfile) {
        localStorage.setItem(OLLAMA_PRIMARY_URL_STORAGE_KEY, ollamaProfile.baseUrl || '');
        if (ollamaProfile.fallbackBaseUrl && ollamaProfile.fallbackBaseUrl.trim()) {
          localStorage.setItem(
            OLLAMA_FALLBACK_URL_STORAGE_KEY,
            ollamaProfile.fallbackBaseUrl.trim()
          );
        } else {
          localStorage.removeItem(OLLAMA_FALLBACK_URL_STORAGE_KEY);
        }
      }
    } catch {
      // Ignore quota errors
    }
    if (!visionWasExplicitlySavedRef.current) {
      const nextDefault = getDefaultVisionTarget(profiles);
      setVisionTarget((prev) => {
        if (prev.provider === nextDefault.provider && prev.model === nextDefault.model) {
          return prev;
        }
        return saveVisionTarget(nextDefault.provider, nextDefault.model);
      });
    }
  }, [profiles]);

  useEffect(() => {
    setSettings((prev) => {
      if (!isDefaultSystemPrompt(prev.systemPrompt)) return prev;
      const localized = getLocalizedDefaultSystemPrompt(language);
      return prev.systemPrompt === localized ? prev : { ...prev, systemPrompt: localized };
    });
  }, [language]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
    } catch {
      // Ignore quota errors
    }
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.conversations, JSON.stringify(conversations));
    } catch {
      // Fallback: strip large binary base64 blobs if storage quota is exceeded
      try {
        const compact = (conversations ?? []).map((c) => ({
          ...c,
          messages: (c?.messages ?? []).map((m) => ({
            ...m,
            attachments: m?.attachments?.map((a) => ({
              ...a,
              dataBase64: (a?.dataBase64 ?? '').length > 100000 ? '' : (a?.dataBase64 ?? ''),
              previewUrl: undefined,
            })),
          })),
        }));
        localStorage.setItem(STORAGE_KEYS.conversations, JSON.stringify(compact));
      } catch {
        // Ignore if storage unavailable
      }
    }
    saveOfflineConversationsMirror(cloudUserRef.current?.uid ?? null, conversations);
  }, [conversations]);

  // Unlimited Local Disk & IndexedDB Offline Vault (bypasses 5 MB localStorage quota)
  const localVaultHydratedRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const vault = await loadStateFromLocalVault();
        if (cancelled) return;

        const currentConvs = conversationsRef.current;
        const currentMsgCount = countMessagesInVaultConversations(currentConvs);
        const vaultConvs = Array.isArray(vault?.conversations)
          ? (vault.conversations as Conversation[])
          : [];
        const vaultMsgCount = countMessagesInVaultConversations(vaultConvs);

        if (
          vaultConvs.length > 0 &&
          (vaultMsgCount > currentMsgCount ||
            (currentConvs.length === 0 && vaultConvs.length > 0))
        ) {
          const restored = vaultConvs.map((c) => {
            const rawMsgs = Array.isArray(c?.messages) ? c.messages : [];
            const sanitizedMsgs: ChatMessage[] = rawMsgs.map((m) => {
              const isOrphanedEmptyAssistant =
                m.role === 'assistant' &&
                m.type !== 'system_notice' &&
                !(m.content ?? '').trim() &&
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
            const firstRealMsgIndex = sanitizedMsgs.find(
              (m) => m.type !== 'system_notice'
            )?.msgIndex;
            const isPartial =
              (c.messageCount ?? 0) > sanitizedMsgs.length ||
              (typeof firstRealMsgIndex === 'number' && firstRealMsgIndex > 1);
            return {
              ...c,
              messages: ensureMessageIndices(sanitizedMsgs, {
                preserveBaseOffset: isPartial,
              }),
            };
          });

          conversationsRef.current = restored;
          setConversations(restored);

          const targetActiveId =
            (() => { try { const id = window.localStorage.getItem("matrixel_last_active_chat_id_v1"); if (id && restored.some((c) => c.id === id)) return id; } catch {} return vault?.activeConvId && restored.some((c) => c.id === vault.activeConvId) ? vault.activeConvId : null; })() ??
              (restored.find((c) => !c.archived)?.id ?? restored[0]?.id ?? null);
          if (targetActiveId) {
            activeConversationIdRef.current = targetActiveId;
            setActiveConversationId(targetActiveId);
          }
        } else if (currentMsgCount > vaultMsgCount && currentMsgCount > 1) {
          saveStateToLocalVault({
            conversations: currentConvs,
            activeConvId: activeConversationIdRef.current,
            globalMemory: loadGlobalMemory(),
            settings: settingsRef.current,
          });
        }

        if (vault?.globalMemory && typeof vault.globalMemory === 'object') {
          const vaultGlobal = vault.globalMemory as GlobalCrossChatMemory;
          const currentGlobal = loadGlobalMemory();
          if (
            hasGlobalMemoryContent(vaultGlobal) &&
            (!hasGlobalMemoryContent(currentGlobal) ||
              (vaultGlobal.updatedAt ?? 0) > (currentGlobal.updatedAt ?? 0))
          ) {
            saveGlobalMemory(vaultGlobal);
          }
        }
      } catch {
        // Offline vault hydration is best-effort
      } finally {
        if (!cancelled) {
          localVaultHydratedRef.current = true;
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!localVaultHydratedRef.current) return;
    saveStateToLocalVault({
      conversations,
      activeConvId: activeConversationId,
      globalMemory: loadGlobalMemory(),
      settings,
    });
  }, [conversations, activeConversationId, settings]);

  useEffect(() => {
    return subscribeGlobalMemoryChange(() => {
      if (!localVaultHydratedRef.current) return;
      saveStateToLocalVault({
        conversations: conversationsRef.current,
        activeConvId: activeConversationIdRef.current,
        globalMemory: loadGlobalMemory(),
        settings: settingsRef.current,
      });
    });
  }, []);

  // Matrixel OS Modular Add-on Registry & Workbench Split-Screen State
  const [enabledModules, setEnabledModules] = useState<EnabledModulesState>(() =>
    loadEnabledModules()
  );
  const [workbenchDbStats, setWorkbenchDbStats] = useState<WorkbenchDbStats>(() =>
    getWorkbenchDbStats(null)
  );
  const [workbenchPanelOpen, setWorkbenchPanelOpen] = useState(false);
  const [pendingExternalWbOrder, setPendingExternalWbOrder] = useState<{
    id: number;
    requirement: string;
    conversationId?: string;
    reportBack?: boolean;
  } | null>(null);
  const [workbenchAutoWrite, setWorkbenchAutoWrite] = useState<boolean>(() => {
    try {
      return localStorage.getItem('matrixel_workbench_autowrite_v1') === 'true';
    } catch {
      return false;
    }
  });
  const [isWorkbenchRunning, setIsWorkbenchRunning] = useState(false);
  const [workbenchElapsedSec, setWorkbenchElapsedSec] = useState(0);
  const [memoryInspectorInitialTab, setMemoryInspectorInitialTab] = useState<
    'conversation' | 'workbench'
  >('conversation');
  const workbenchAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!isWorkbenchRunning) {
      setWorkbenchElapsedSec(0);
      return;
    }
    setWorkbenchElapsedSec(0);
    const timer = window.setInterval(() => {
      setWorkbenchElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isWorkbenchRunning]);

  useEffect(() => {
    try {
      localStorage.setItem('matrixel_workbench_autowrite_v1', String(workbenchAutoWrite));
    } catch {
      // ignore
    }
  }, [workbenchAutoWrite]);

  useEffect(() => {
    return subscribeModuleRegistryChange((next) => {
      setEnabledModules(next);
      if (!next.workbench) {
        setWorkbenchPanelOpen(false);
      }
    });
  }, []);

  useEffect(() => {
    if (!enabledModules.workbench) return;
    let cancelled = false;
    void loadWorkbenchDb().then((db) => {
      if (!cancelled) {
        setWorkbenchDbStats(getWorkbenchDbStats(db));
      }
    });
    const unsub = subscribeWorkbenchDbChange((db) => {
      if (!cancelled) {
        setWorkbenchDbStats(getWorkbenchDbStats(db));
      }
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, [enabledModules.workbench]);

  // Apply theme class & colorful palette attribute to <html>
  useEffect(() => {
    const root = document.documentElement;
    const activePaletteId: ColorPaletteId = settings.palette ?? 'ocean';
    const paletteInfo =
      COLOR_PALETTES.find((p) => p.id === activePaletteId) ?? COLOR_PALETTES[0];

    const applyTheme = () => {
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      const shouldBeDark =
        settings.theme === 'dark' || (settings.theme === 'system' && prefersDark);
      root.classList.toggle('dark', shouldBeDark);
      root.setAttribute('data-palette', activePaletteId);
      const themeMeta = document.querySelector('meta[name="theme-color"]');
      if (themeMeta) {
        themeMeta.setAttribute(
          'content',
          shouldBeDark ? paletteInfo.darkBg : paletteInfo.lightBg
        );
      }
    };

    applyTheme();
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    media.addEventListener('change', applyTheme);
    return () => media.removeEventListener('change', applyTheme);
  }, [settings.theme, settings.palette]);

  const refreshCloudHealth = async (): Promise<void> => {
    const health = await checkCloudHealth();
    setCloudHealth(health);
  };

  // Check Cloud provider readiness on mount
  useEffect(() => {
    void checkCloudHealth().then((health) => {
      setCloudHealth(health);
      const anyCloudConfigured =
        health.geminiConfigured ||
        health.openaiConfigured ||
        health.anthropicConfigured ||
        health.openrouterConfigured ||
        health.mistralConfigured;
      const hasSavedSettings = Boolean(localStorage.getItem(STORAGE_KEYS.settings));
      const hasSavedProfiles = Boolean(localStorage.getItem(STORAGE_KEYS.profiles));
      const hasSavedDefaultAi = Boolean(loadDefaultAi());

      if (!anyCloudConfigured && !hasSavedSettings && !hasSavedDefaultAi && !health.accessControlRequired && !isNativeApp()) {
        setSettings((prev) => ({ ...prev, activeProfileId: 'ollama-local' }));
        return;
      }

      // If Gemini is NOT configured on this server/device, auto-pick configured external providers on fresh start
      if (!health.geminiConfigured && anyCloudConfigured && !hasSavedSettings && !hasSavedProfiles && !hasSavedDefaultAi) {
        const autoEnabled: string[] = [];
        if (health.openrouterConfigured) {
          autoEnabled.push(
            'openrouter:anthropic/claude-sonnet-4.5',
            'openrouter:openai/gpt-5',
            'openrouter:deepseek/deepseek-r1'
          );
        }
        if (health.anthropicConfigured) {
          autoEnabled.push('anthropic:claude-sonnet-5-5', 'anthropic:claude-haiku-5-5');
        }
        if (health.openaiConfigured) {
          autoEnabled.push('openai:gpt-5-mini', 'openai:gpt-5');
        }
        if (health.mistralConfigured) {
          autoEnabled.push('mistral:mistral-large-latest', 'mistral:mistral-small-latest');
        }
        if (autoEnabled.length > 0) {
          const primaryModel = autoEnabled[0];
          setSettings((prev) => ({
            ...prev,
            enabledCloudModels: autoEnabled,
          }));
          setProfiles((prev) =>
            prev.map((p) =>
              p.id === 'gemini-cloud' ? { ...p, selectedModel: primaryModel } : p
            )
          );
        }
      }
    });
  }, []);

  // Close model & palette pickers on outside click
  useEffect(() => {
    if (!modelPickerOpen && !palettePickerOpen) return;
    const handleClick = (e: MouseEvent) => {
      if (modelPickerRef.current && !modelPickerRef.current.contains(e.target as Node)) {
        setModelPickerOpen(false);
      }
      if (palettePickerRef.current && !palettePickerRef.current.contains(e.target as Node)) {
        setPalettePickerOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [modelPickerOpen, palettePickerOpen]);

  // Load server-provided public Supabase config (.env), hydrate native storage, and listen for runtime config updates
  useEffect(() => {
    void loadSupabaseServerConfig();
    void hydrateSupabasePersistentStorage();
    void hydrateE2EEPersistentStorage();
    void hydrateAppLockPersistentStorage();
    const unsubSync = subscribeSyncConfigChange(() => {
      setSyncProviderState(getSyncProvider());
      setCloudSyncEnabledState(isCloudSyncEnabled());
    });
    const unsubSupaCfg = subscribeSupabaseConfigChange(() => {
      setSupabaseRoomIdState(getSupabaseRoomId());
      setSupabaseConfigVersion((v) => v + 1);
    });
    const unsubE2ee = subscribeE2EEConfigChange(() => {
      setE2eeActive(isE2EEActive());
      setE2eeConfigVersion((v) => v + 1);
    });
    const unsubAppLock = subscribeAppLockConfigChange(() => {
      const nextActive = isAppLockActive();
      setAppLockActive(nextActive);
      setAppLockTimeoutState(getAppLockTimeout());
      if (!nextActive) {
        setIsAppLocked(false);
      }
    });
    return () => {
      unsubSync();
      unsubSupaCfg();
      unsubE2ee();
      unsubAppLock();
    };
  }, []);

  // Live-Selbstheilung & In-Memory-Entschlüsselung (für P2P, Lokal & doppelt verschlüsselte Nachrichten)
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const current = conversationsRef.current;
      if (!current || current.length === 0) return;
      const { conversations: healed, changed } = await reDecryptConversationsInMemory(current);
      if (cancelled || !changed) return;
      conversationsRef.current = healed;
      setConversations(healed);
    })();
    return () => {
      cancelled = true;
    };
  }, [e2eeConfigVersion]);

  // Auto-Lock bei Inaktivität oder Hintergrund-Wechsel (1 / 5 / 15 Minuten)
  useEffect(() => {
    if (isAppLocked || !appLockActive || appLockTimeout === 'start') {
      hiddenSinceAtRef.current = null;
      return;
    }

    const timeoutMs = Number(appLockTimeout) * 60_000;
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) return;

    lastUserActivityAtRef.current = Date.now();
    hiddenSinceAtRef.current =
      typeof document !== 'undefined' && document.visibilityState === 'hidden'
        ? Date.now()
        : null;

    const lockNow = () => {
      setIsAppLocked(true);
    };

    let lastMoveStamp = 0;
    const markActivity = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      lastUserActivityAtRef.current = Date.now();
    };
    const handleMouseMove = () => {
      const now = Date.now();
      if (now - lastMoveStamp < 2000) return;
      lastMoveStamp = now;
      markActivity();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        hiddenSinceAtRef.current = Date.now();
      } else if (document.visibilityState === 'visible') {
        const hiddenAt = hiddenSinceAtRef.current;
        hiddenSinceAtRef.current = null;
        const elapsedHidden = hiddenAt !== null ? Date.now() - hiddenAt : 0;
        const elapsedIdle = Date.now() - lastUserActivityAtRef.current;
        if (elapsedHidden >= timeoutMs || elapsedIdle >= timeoutMs) {
          lockNow();
        }
      }
    };

    window.addEventListener('pointerdown', markActivity, { passive: true });
    window.addEventListener('keydown', markActivity, { passive: true });
    window.addEventListener('touchstart', markActivity, { passive: true });
    window.addEventListener('scroll', markActivity, { passive: true });
    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const intervalId = window.setInterval(() => {
      const now = Date.now();
      const hiddenAt = hiddenSinceAtRef.current;
      if (hiddenAt !== null && now - hiddenAt >= timeoutMs) {
        lockNow();
        return;
      }
      if (now - lastUserActivityAtRef.current >= timeoutMs) {
        lockNow();
      }
    }, 10_000);

    return () => {
      window.removeEventListener('pointerdown', markActivity);
      window.removeEventListener('keydown', markActivity);
      window.removeEventListener('touchstart', markActivity);
      window.removeEventListener('scroll', markActivity);
      window.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.clearInterval(intervalId);
    };
  }, [isAppLocked, appLockActive, appLockTimeout]);

  // Track Firebase authentication state persistently (never auto-sign-out on provider switch)
  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setFirebaseAuthReady(true);
      return;
    }
    const unsub = onIdTokenChanged(auth, (user) => {
      setRawFirebaseUser(user);
      setFirebaseAuthEmailVerified(Boolean(user?.emailVerified));
      setFirebaseAuthReady(true);
      if (!user && getSyncProvider() === 'firebase') {
        setCloudSyncStatus('idle');
        setCloudSyncError(null);
      }
    });
    return () => unsub();
  }, []);

  // Track Supabase authentication state persistently across provider switches
  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) {
      setRawSupabaseUser(null);
      setSupabaseAuthReady(true);
      return;
    }
    let cancelled = false;
    setSupabaseAuthReady(false);
    void getCurrentSupabaseUser()
      .then((u) => {
        if (!cancelled) {
          setRawSupabaseUser(u);
          setSupabaseAuthReady(true);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRawSupabaseUser(null);
          setSupabaseAuthReady(true);
        }
      });

    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((_event, session) => {
      if (cancelled) return;
      const mapped = mapSupabaseUserToCloudUser(session?.user ?? null);
      setRawSupabaseUser(mapped);
      setSupabaseAuthReady(true);
      if (!mapped && !getSupabaseRoomId() && getSyncProvider() === 'supabase') {
        setCloudSyncStatus('idle');
        setCloudSyncError(null);
      }
    });

    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, [supabaseConfigVersion]);

  const releaseProtectedTurnUserMsg = (msgId?: string | null) => {
    if (!msgId) return;
    if (activeTurnRef.current?.userMessage.id === msgId) return;
    protectedTurnUserMsgsRef.current.delete(msgId);
  };

  const ensureTurnUserMessageInList = (
    messages: ChatMessage[],
    userMessage: ChatMessage | undefined,
    assistantMessageId?: string,
    preserveBaseOffset = false
  ): ChatMessage[] => {
    if (!userMessage) return messages;
    const existingUserIdx = messages.findIndex((m) => m.id === userMessage.id);
    const assistantIdx = assistantMessageId
      ? messages.findIndex((m) => m.id === assistantMessageId)
      : -1;

    if (existingUserIdx !== -1 && (assistantIdx === -1 || existingUserIdx < assistantIdx)) {
      const current = messages[existingUserIdx];
      const needsContentRestore =
        isE2EELockedPlaceholder(current.content) && !isE2EELockedPlaceholder(userMessage.content);
      const needsIndexRestore =
        typeof userMessage.msgIndex === 'number' &&
        (typeof current.msgIndex !== 'number' || current.msgIndex < userMessage.msgIndex);
      if (!needsContentRestore && !needsIndexRestore) {
        return messages;
      }
      const patched = messages.map((m, idx) =>
        idx === existingUserIdx
          ? {
              ...m,
              ...(needsContentRestore ? { content: userMessage.content } : {}),
              ...(needsIndexRestore ? { msgIndex: userMessage.msgIndex } : {}),
            }
          : m
      );
      return ensureMessageIndices(patched, { preserveBaseOffset });
    }

    const baseUser: ChatMessage =
      existingUserIdx !== -1 && !isE2EELockedPlaceholder(messages[existingUserIdx].content)
        ? {
            ...messages[existingUserIdx],
            ...(typeof userMessage.msgIndex === 'number' &&
            (typeof messages[existingUserIdx].msgIndex !== 'number' ||
              messages[existingUserIdx].msgIndex! < userMessage.msgIndex)
              ? { msgIndex: userMessage.msgIndex }
              : {}),
          }
        : userMessage;

    const withoutUser = messages.filter((m) => m.id !== userMessage.id);
    const targetAssistantIdx = assistantMessageId
      ? withoutUser.findIndex((m) => m.id === assistantMessageId)
      : -1;

    let nextList: ChatMessage[];
    if (targetAssistantIdx >= 0) {
      const prevReal = [...withoutUser.slice(0, targetAssistantIdx)]
        .reverse()
        .find((m) => m.type !== 'system_notice');
      const targetAssistant = withoutUser[targetAssistantIdx];
      const safeUserMsgIndex =
        typeof prevReal?.msgIndex === 'number'
          ? prevReal.msgIndex + 1
          : typeof targetAssistant.msgIndex === 'number'
          ? Math.max(1, targetAssistant.msgIndex)
          : baseUser.msgIndex;
      const restoredUser: ChatMessage =
        typeof safeUserMsgIndex === 'number'
          ? { ...baseUser, msgIndex: safeUserMsgIndex }
          : baseUser;
      nextList = [
        ...withoutUser.slice(0, targetAssistantIdx),
        restoredUser,
        ...withoutUser.slice(targetAssistantIdx),
      ];
    } else {
      nextList = [...withoutUser, baseUser];
    }
    return ensureMessageIndices(nextList, { preserveBaseOffset });
  };

  const ensureProtectedTurnMessagesForConv = (
    conv: Conversation | undefined,
    messages: ChatMessage[],
    extraTurn?: { userMessage?: ChatMessage; assistantMessageId?: string },
    preserveOffsetOverride?: boolean
  ): ChatMessage[] => {
    if (!conv) return messages;
    const entries: Array<{ userMessage: ChatMessage; assistantMessageId?: string }> = [];
    const seenUserIds = new Set<string>();

    const pushEntry = (userMessage?: ChatMessage, assistantMessageId?: string) => {
      if (!userMessage || seenUserIds.has(userMessage.id)) return;
      seenUserIds.add(userMessage.id);
      entries.push({ userMessage, assistantMessageId });
    };

    for (const entry of protectedTurnUserMsgsRef.current.values()) {
      if (entry.conversationId === conv.id) {
        pushEntry(entry.userMessage, entry.assistantMessageId);
      }
    }
    if (activeTurnRef.current?.conversationId === conv.id) {
      pushEntry(activeTurnRef.current.userMessage, activeTurnRef.current.assistantMessageId);
    }
    if (extraTurn?.userMessage) {
      pushEntry(extraTurn.userMessage, extraTurn.assistantMessageId);
    }

    if (entries.length === 0) return messages;
    const preserveOffset = preserveOffsetOverride ?? hasUnloadedCloudHistory(conv);
    let result = messages;
    for (const entry of entries) {
      result = ensureTurnUserMessageInList(
        result,
        entry.userMessage,
        entry.assistantMessageId,
        preserveOffset
      );
    }
    return result;
  };

  const hydrateMessagesForTransfer = async (conv: Conversation): Promise<ChatMessage[]> => {
    const localMsgs = conv.messages ?? [];
    const expectedCount = conv.messageCount ?? 0;
    const hasLockedLocal = localMsgs.some((m) => isE2EELockedPlaceholder(m.content));
    if (localMsgs.length > 0 && localMsgs.length >= expectedCount && !hasLockedLocal) {
      return localMsgs;
    }

    const activeProvider = getSyncProvider();
    let remoteMsgs: ChatMessage[] = [];

    // Try hydrating missing older messages from the other already-signed-in cloud or active cloud
    try {
      if (
        hasLockedLocal &&
        (activeProvider === 'firebase' || activeProvider === 'supabase') &&
        cloudUserRef.current?.uid
      ) {
        remoteMsgs = await fetchConversationMessagesFromProvider(
          activeProvider,
          cloudUserRef.current.uid,
          conv.id
        );
      } else if (
        activeProvider !== 'firebase' &&
        isFirebaseConfigured &&
        rawFirebaseUser?.uid &&
        firebaseAuthEmailVerified
      ) {
        remoteMsgs = await fetchConversationMessagesFromProvider(
          'firebase',
          rawFirebaseUser.uid,
          conv.id
        );
      } else if (
        activeProvider !== 'supabase' &&
        supabaseConfiguredState &&
        activeSupabaseUser?.uid
      ) {
        remoteMsgs = await fetchConversationMessagesFromProvider(
          'supabase',
          activeSupabaseUser.uid,
          conv.id
        );
      } else if (
        (activeProvider === 'firebase' || activeProvider === 'supabase') &&
        cloudUserRef.current?.uid
      ) {
        remoteMsgs = await fetchConversationMessagesFromProvider(
          activeProvider,
          cloudUserRef.current.uid,
          conv.id
        );
      }
    } catch {
      // Fallback gracefully to locally available messages
    }

    if (remoteMsgs.length === 0 || (remoteMsgs.length <= localMsgs.length && !hasLockedLocal)) {
      return localMsgs;
    }

    const byId = new Map<string, ChatMessage>();
    for (const m of localMsgs) {
      if (!isE2EELockedPlaceholder(m.content)) {
        byId.set(m.id, m);
      }
    }
    for (const m of remoteMsgs) {
      const existing = byId.get(m.id);
      if (!existing || !isE2EELockedPlaceholder(m.content)) {
        byId.set(m.id, m);
      }
    }
    const mergedRaw = ensureMessageIndices(
      Array.from(byId.values()).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))
    );
    const merged = ensureProtectedTurnMessagesForConv(conv, mergedRaw);

    conversationsRef.current = conversationsRef.current.map((c) =>
      c.id === conv.id
        ? { ...c, messages: merged, messageCount: Math.max(c.messageCount ?? 0, merged.length) }
        : c
    );
    setConversations((prev) =>
      prev.map((c) =>
        c.id === conv.id
          ? { ...c, messages: merged, messageCount: Math.max(c.messageCount ?? 0, merged.length) }
          : c
      )
    );
    return merged;
  };

  const applyCloudConversationMetaList = (
    uid: string,
    cloudList: CloudConversationMeta[],
    meta?: { fromCache?: boolean }
  ) => {
    const activeProv = getSyncProvider();
    if (activeProv === 'none' || activeProv === 'p2p') return;
    const targetKey = `${activeProv}:${uid}`;
    const existingCloudIds = new Set(cloudList.map((c) => c.id));
    const prevKnownRemoteIds = knownCloudIdsByTargetRef.current.get(targetKey);
    if (!meta?.fromCache || !prevKnownRemoteIds) {
      knownCloudIdsByTargetRef.current.set(targetKey, new Set(existingCloudIds));
    }

    // Automatically upload local/previous-provider chats missing in the active target cloud
    if (!migratedUidsRef.current.has(targetKey) && (!meta?.fromCache || cloudList.length > 0)) {
      migratedUidsRef.current.add(targetKey);
      const localOnly = conversationsRef.current.filter((c) => {
        const safeId = toSafeFirestoreId(c.id, 'chat');
        if (existingCloudIds.has(safeId) || explicitlyDeletedIdsRef.current.has(safeId)) {
          return false;
        }
        return (
          c.messages.length > 0 ||
          (c.messageCount ?? 0) > 0 ||
          Boolean(c.memory?.summaryBlocks?.length) ||
          Boolean(c.memory?.styleAndFacts?.trim())
        );
      });
      if (localOnly.length > 0) {
        for (const lc of localOnly) {
          pendingLocalIdsRef.current.add(lc.id);
        }
        enqueueCloudWrite(async () => {
          await uploadLocalConversationsToCloud(
            uid,
            localOnly,
            existingCloudIds,
            hydrateMessagesForTransfer
          );
          for (const lc of localOnly) {
            pendingLocalIdsRef.current.delete(lc.id);
          }
        });
      }
    }

    // Offline/Local-First-Schutz: Verhindert, dass ein leerer Cache- oder Offline-Snapshot
    // bestehende lokale Chats überschreibt.
    if (cloudList.length === 0 && conversationsRef.current.length > 0) {
      const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
      const recentExplicitDelete = Date.now() - lastExplicitDeleteAtRef.current < 10_000;
      if (meta?.fromCache || isOffline || !recentExplicitDelete) {
        return;
      }
    }

    setConversations((prev) => {
      if (cloudList.length === 0 && prev.length > 0) {
        const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
        const recentExplicitDelete = Date.now() - lastExplicitDeleteAtRef.current < 10_000;
        if (meta?.fromCache || isOffline || !recentExplicitDelete) {
          return prev;
        }
      }
      const prevById = new Map(prev.map((c) => [c.id, c]));
      const mergedCloud: Conversation[] = cloudList.map((metaItem) => {
        const existing = prevById.get(metaItem.id);
        const deviceCfg = deviceChatConfigsRef.current[metaItem.id];
        const cloudMem = metaItem.memory;
        const localMem = existing?.memory;
        const localMemoryHasLocked = Boolean(
          localMem &&
            (isE2EELockedPlaceholder(localMem.styleAndFacts) ||
              localMem.summaryBlocks.some((b) => isE2EELockedPlaceholder(b.text)))
        );
        const existingMsgs = existing?.messages ?? [];
        const localUpdatedAt = existing?.updatedAt ?? 0;
        const useLocalMeta = localUpdatedAt > metaItem.updatedAt && existingMsgs.length > 0;
        const cloudTitleIsLocked = isE2EELockedPlaceholder(metaItem.title);
        const localTitleIsLocked = isE2EELockedPlaceholder(existing?.title);
        const localHasRealTitle = Boolean(existing?.title && !localTitleIsLocked);
        const pickedTitle =
          cloudTitleIsLocked && localHasRealTitle
            ? existing!.title
            : useLocalMeta && localHasRealTitle
            ? existing!.title
            : metaItem.title;

        const cloudMemoryIsLocked = Boolean(
          metaItem._rawEncryptedMemory !== undefined ||
            (cloudMem &&
              (isE2EELockedPlaceholder(cloudMem.styleAndFacts) ||
                cloudMem.summaryBlocks.some((b) => isE2EELockedPlaceholder(b.text))))
        );
        const pickedMemory =
          cloudMem && localMem
            ? localMemoryHasLocked && !cloudMemoryIsLocked
              ? cloudMem
              : cloudMemoryIsLocked && !localMemoryHasLocked
              ? localMem
              : (localMem.updatedAt ?? 0) > (cloudMem.updatedAt ?? 0)
              ? localMem
              : cloudMem
            : cloudMemoryIsLocked && localMem && !localMemoryHasLocked
            ? localMem
            : cloudMem ?? localMem;

        const pickedPreview =
          metaItem.lastMessagePreview && !isE2EELockedPlaceholder(metaItem.lastMessagePreview)
            ? metaItem.lastMessagePreview
            : existing?.lastMessagePreview && !isE2EELockedPlaceholder(existing.lastMessagePreview)
            ? existing.lastMessagePreview
            : metaItem.lastMessagePreview ?? existing?.lastMessagePreview;

        const safeguardedExistingMsgs = existing
          ? ensureProtectedTurnMessagesForConv(existing, existingMsgs)
          : existingMsgs;

        const remoteIsNoAi = isNoAiConfig(metaItem.profileId, metaItem.modelOverride);
        const localEffectiveProfileId = deviceCfg?.profileId ?? existing?.profileId;
        const localEffectiveModel = deviceCfg?.modelOverride ?? existing?.modelOverride;
        const localIsNoAi = isNoAiConfig(localEffectiveProfileId, localEffectiveModel);
        const shouldSyncRemoteNoAiState =
          (!existing && remoteIsNoAi) ||
          (metaItem.updatedAt > localUpdatedAt && remoteIsNoAi !== localIsNoAi);

        const resolvedProfileId = shouldSyncRemoteNoAiState
          ? metaItem.profileId
          : deviceCfg?.profileId ?? existing?.profileId ?? metaItem.profileId;
        const resolvedModelOverride = shouldSyncRemoteNoAiState
          ? metaItem.modelOverride ?? (remoteIsNoAi ? 'none' : undefined)
          : deviceCfg?.modelOverride ?? existing?.modelOverride ?? metaItem.modelOverride;

        if (shouldSyncRemoteNoAiState) {
          deviceChatConfigsRef.current = {
            ...deviceChatConfigsRef.current,
            [metaItem.id]: {
              ...(deviceChatConfigsRef.current[metaItem.id] ?? {}),
              profileId: resolvedProfileId,
              modelOverride: resolvedModelOverride,
            },
          };
          saveDeviceChatConfigs(deviceChatConfigsRef.current);
        }

        return {
          id: metaItem.id,
          title: pickedTitle,
          updatedAt: Math.max(metaItem.updatedAt, localUpdatedAt),
          profileId: resolvedProfileId,
          modelOverride: resolvedModelOverride,
          temperatureOverride:
            deviceCfg?.temperatureOverride ??
            existing?.temperatureOverride ??
            metaItem.temperatureOverride,
          numCtxOverride:
            deviceCfg?.numCtxOverride ?? existing?.numCtxOverride ?? metaItem.numCtxOverride,
          thinkingMode:
            deviceCfg?.thinkingMode ?? existing?.thinkingMode ?? metaItem.thinkingMode,
          workbenchLinked: existing?.workbenchLinked ?? (metaItem as any).workbenchLinked,
          workbenchId: existing?.workbenchId ?? (metaItem as any).workbenchId,
          workbenchBlockCount: existing?.workbenchBlockCount ?? (metaItem as any).workbenchBlockCount,
          workbenchSettings: existing?.workbenchSettings ?? (metaItem as any).workbenchSettings,
          memory: pickedMemory,
          lastMessagePreview: pickedPreview,
          messageCount: Math.max(
            metaItem.messageCount,
            existing?.messageCount ?? 0,
            safeguardedExistingMsgs.length
          ),
          pinned: useLocalMeta ? existing!.pinned : metaItem.pinned ?? existing?.pinned,
          category: useLocalMeta ? existing!.category : metaItem.category ?? existing?.category,
          archived: useLocalMeta ? existing!.archived : metaItem.archived ?? existing?.archived,
          archivedAt: useLocalMeta
            ? existing!.archivedAt
            : metaItem.archivedAt ?? existing?.archivedAt,
          hasImages: metaItem.hasImages || existing?.hasImages,
          hasDocuments: metaItem.hasDocuments || existing?.hasDocuments,
          messages: safeguardedExistingMsgs,
          ...(metaItem._rawEncryptedTitle
            ? { _rawEncryptedTitle: metaItem._rawEncryptedTitle }
            : cloudTitleIsLocked && existing?._rawEncryptedTitle
            ? { _rawEncryptedTitle: existing._rawEncryptedTitle }
            : {}),
          ...(metaItem._rawEncryptedPreview
            ? { _rawEncryptedPreview: metaItem._rawEncryptedPreview }
            : existing?._rawEncryptedPreview && isE2EELockedPlaceholder(pickedPreview)
            ? { _rawEncryptedPreview: existing._rawEncryptedPreview }
            : {}),
          ...(metaItem._rawEncryptedMemory !== undefined
            ? { _rawEncryptedMemory: metaItem._rawEncryptedMemory }
            : cloudMemoryIsLocked && existing?._rawEncryptedMemory !== undefined
            ? { _rawEncryptedMemory: existing._rawEncryptedMemory }
            : {}),
        };
      });

      const nextOlderMap: Record<string, boolean> = {};
      for (const metaItem of cloudList) {
        const wm = getConversationSyncWatermark(uid, metaItem.id);
        const existing = prevById.get(metaItem.id);
        if (wm?.hasMoreOlder !== undefined) {
          nextOlderMap[metaItem.id] = wm.hasMoreOlder;
        } else if (
          metaItem.messageCount > (existing?.messages.length ?? 0) &&
          (existing?.messages.length ?? 0) > 0
        ) {
          nextOlderMap[metaItem.id] = true;
        }
      }
      if (Object.keys(nextOlderMap).length > 0) {
        setHasMoreOlderByConv((prevMap) => ({ ...prevMap, ...nextOlderMap }));
      }

      // True union merge: preserve ALL local/previous-provider conversations not yet in this cloud target!
      // Only remove a missing conversation if it was explicitly deleted locally or previously existed
      // in this exact cloud target and was deleted remotely on another device.
      const preservedLocal = prev.filter((c) => {
        const safeId = toSafeFirestoreId(c.id, 'chat');
        if (existingCloudIds.has(safeId)) return false;
        if (explicitlyDeletedIdsRef.current.has(safeId)) return false;
        if (pendingLocalIdsRef.current.has(c.id)) return true;
        if (activeTurnRef.current?.conversationId === c.id) return true;
        if (!meta?.fromCache && prevKnownRemoteIds?.has(safeId)) {
          return false;
        }
        return true;
      });

      return [...preservedLocal, ...mergedCloud].sort((a, b) => b.updatedAt - a.updatedAt);
    });
    setCloudSyncStatus('synced');
    setCloudSyncError(null);
  };

  const mergeCloudMessageList = (
    targetConv: Conversation,
    incomingMsgs: ChatMessage[],
    removedIds: string[] = [],
    preserveBaseOffset = false
  ): ChatMessage[] => {
    const localById = new Map(targetConv.messages.map((m) => [m.id, m]));
    const protectedUsersById = new Map<
      string,
      { userMessage: ChatMessage; assistantMessageId?: string }
    >();
    for (const entry of protectedTurnUserMsgsRef.current.values()) {
      if (entry.conversationId === targetConv.id) {
        protectedUsersById.set(entry.userMessage.id, {
          userMessage: entry.userMessage,
          assistantMessageId: entry.assistantMessageId,
        });
      }
    }
    if (activeTurnRef.current?.conversationId === targetConv.id) {
      protectedUsersById.set(activeTurnRef.current.userMessage.id, {
        userMessage: activeTurnRef.current.userMessage,
        assistantMessageId: activeTurnRef.current.assistantMessageId,
      });
    }

    const streamingId = activeStreamingMsgIdRef.current;
    const protectedIds = new Set<string>(protectedUsersById.keys());
    if (streamingId && (localById.has(streamingId) || activeTurnRef.current?.assistantMessageId === streamingId)) {
      protectedIds.add(streamingId);
    }

    const removedSet = new Set(removedIds.filter((id) => !protectedIds.has(id)));
    const mergedById = new Map<string, ChatMessage>();

    for (const lm of targetConv.messages) {
      if (!removedSet.has(lm.id)) {
        mergedById.set(lm.id, lm);
      }
    }

    for (const cm of incomingMsgs) {
      if (removedSet.has(cm.id)) continue;
      const lm = localById.get(cm.id);
      const protectedUser = protectedUsersById.get(cm.id)?.userMessage;
      const baseLocal = lm ?? protectedUser;

      if (!baseLocal) {
        mergedById.set(cm.id, cm);
        continue;
      }

      const cloudMsgLocked = isE2EELockedPlaceholder(cm.content);
      const localMsgLocked = isE2EELockedPlaceholder(baseLocal.content);
      if (cloudMsgLocked && !localMsgLocked) {
        mergedById.set(cm.id, {
          ...baseLocal,
          ...(cm._rawEncryptedContent ? { _rawEncryptedContent: cm._rawEncryptedContent } : {}),
          ...(cm._rawEncryptedAttachments !== undefined
            ? { _rawEncryptedAttachments: cm._rawEncryptedAttachments }
            : {}),
        });
        continue;
      }

      const cmAtts = Array.isArray(cm.attachments) ? cm.attachments : [];
      const lmAtts = Array.isArray(baseLocal.attachments) ? baseLocal.attachments : [];
      const mergedAtts =
        cmAtts.length > 0
          ? cmAtts.map((ca) => {
              const la = lmAtts.find((a) => a.id === ca.id);
              if (la && la.dataBase64 && la.dataBase64.length > (ca.dataBase64?.length ?? 0)) {
                return la;
              }
              return ca;
            })
          : lmAtts.length > 0 && cm._rawEncryptedAttachments !== undefined
          ? lmAtts
          : cm.attachments ?? baseLocal.attachments;

      const preservedMsgIndex =
        protectedUser &&
        typeof protectedUser.msgIndex === 'number' &&
        (typeof cm.msgIndex !== 'number' || cm.msgIndex < protectedUser.msgIndex)
          ? protectedUser.msgIndex
          : cm.msgIndex;

      mergedById.set(cm.id, {
        ...cm,
        ...(preservedMsgIndex !== undefined ? { msgIndex: preservedMsgIndex } : {}),
        ...(mergedAtts ? { attachments: mergedAtts } : {}),
      });
    }

    if (streamingId && !mergedById.has(streamingId)) {
      const streamingLocal = localById.get(streamingId);
      if (streamingLocal) {
        mergedById.set(streamingId, streamingLocal);
      }
    }
    for (const [uidKey, entry] of protectedUsersById.entries()) {
      if (!mergedById.has(uidKey)) {
        mergedById.set(uidKey, localById.get(uidKey) ?? entry.userMessage);
      }
    }

    const sorted = Array.from(mergedById.values()).sort((a, b) => {
      if (
        preserveBaseOffset &&
        typeof a.msgIndex === 'number' &&
        typeof b.msgIndex === 'number' &&
        a.msgIndex !== b.msgIndex
      ) {
        return a.msgIndex - b.msgIndex;
      }
      const timeDiff = (a.createdAt || 0) - (b.createdAt || 0);
      if (timeDiff !== 0) return timeDiff;
      if (
        typeof a.msgIndex === 'number' &&
        typeof b.msgIndex === 'number' &&
        a.msgIndex !== b.msgIndex
      ) {
        return a.msgIndex - b.msgIndex;
      }
      if (a.role !== b.role) {
        return a.role === 'user' ? -1 : 1;
      }
      return a.id.localeCompare(b.id);
    });

    const indexed = ensureMessageIndices(sorted, { preserveBaseOffset });
    return ensureProtectedTurnMessagesForConv(targetConv, indexed, undefined, preserveBaseOffset);
  };

  const applyCloudMessageDelta = (targetConvId: string, delta: ConversationMessagesDelta) => {
    if (delta.hasMoreOlder !== undefined) {
      setHasMoreOlderByConv((prev) =>
        prev[targetConvId] === delta.hasMoreOlder
          ? prev
          : { ...prev, [targetConvId]: Boolean(delta.hasMoreOlder) }
      );
    }

    if (delta.upserted.length === 0 && delta.removedIds.length === 0) {
      return;
    }

    setConversations((prev) => {
      let anyChanged = false;
      const nextList = prev.map((c) => {
        if (c.id !== targetConvId) return c;
        const nextHasMore =
          delta.hasMoreOlder !== undefined
            ? delta.hasMoreOlder
            : hasMoreOlderMapRef.current[targetConvId] ??
              (c.messageCount ?? 0) > Math.max(c.messages.length, delta.upserted.length);
        const firstUpsertedIdx = delta.upserted.find((m) => m.type !== 'system_notice')?.msgIndex;
        const preserveOffset =
          Boolean(nextHasMore) ||
          (typeof firstUpsertedIdx === 'number' && firstUpsertedIdx > 1) ||
          hasUnloadedCloudHistory(c);

        const indexed = mergeCloudMessageList(
          c,
          delta.upserted,
          delta.removedIds,
          preserveOffset
        );
        const same =
          indexed.length === c.messages.length &&
          indexed.every((m, idx) => {
            const cur = c.messages[idx];
            return (
              cur.id === m.id &&
              cur.content === m.content &&
              cur.msgIndex === m.msgIndex &&
              cur.isError === m.isError &&
              cur.senderName === m.senderName &&
              cur.senderAvatar === m.senderAvatar &&
              cur.modelProvider === m.modelProvider &&
              cur.modelName === m.modelName &&
              cur._rawEncryptedContent === m._rawEncryptedContent &&
              (cur.attachments?.length ?? 0) === (m.attachments?.length ?? 0) &&
              (cur.attachments?.[0]?.name ?? '') === (m.attachments?.[0]?.name ?? '') &&
              (cur.attachments?.[0]?.dataBase64 ?? '') === (m.attachments?.[0]?.dataBase64 ?? '') &&
              (cur.attachments?.[0]?.textContent ?? '') === (m.attachments?.[0]?.textContent ?? '')
            );
          });
        if (same) return c;
        anyChanged = true;
        return {
          ...c,
          messages: indexed,
          messageCount: Math.max(c.messageCount ?? 0, indexed.length),
        };
      });
      if (!anyChanged) return prev;
      conversationsRef.current = nextList;
      return nextList;
    });
  };

  const handleLoadOlderMessages = async (targetConvId?: string): Promise<ChatMessage[]> => {
    const convId = targetConvId ?? activeConversationId;
    if (!convId || !cloudUser) return [];
    if (isFirestoreQuotaMuted()) {
      handleCloudSyncFailure(new Error('resource-exhausted'), t('app.errorQuotaReached'));
      return [];
    }
    if (loadingOlderConvIdRef.current === convId) return [];

    const currentConv = conversationsRef.current.find((c) => c.id === convId);
    if (!currentConv) return [];

    const fallbackBeforeMs =
      currentConv.messages[0]?.createdAt && currentConv.messages[0].createdAt > 0
        ? currentConv.messages[0].createdAt
        : undefined;

    loadingOlderConvIdRef.current = convId;
    setLoadingOlderConvId(convId);
    try {
      const res = await fetchOlderConversationMessages(
        cloudUser.uid,
        convId,
        fallbackBeforeMs,
        INITIAL_MESSAGE_PAGE_SIZE
      );
      setHasMoreOlderByConv((prev) => ({ ...prev, [convId]: res.hasMoreOlder }));

      if (res.messages.length > 0) {
        let mergedResult: ChatMessage[] = currentConv.messages;
        const preserveOffset = res.hasMoreOlder;
        const nextUpdated = conversationsRef.current.map((c) => {
          if (c.id !== convId) return c;
          mergedResult = mergeCloudMessageList(c, res.messages, [], preserveOffset);
          return {
            ...c,
            messages: mergedResult,
            messageCount: Math.max(c.messageCount ?? 0, mergedResult.length),
          };
        });
        conversationsRef.current = nextUpdated;
        setConversations((prev) =>
          prev.map((c) => {
            if (c.id !== convId) return c;
            const merged = mergeCloudMessageList(c, res.messages, [], preserveOffset);
            return {
              ...c,
              messages: merged,
              messageCount: Math.max(c.messageCount ?? 0, merged.length),
            };
          })
        );
        return mergedResult;
      }
      return currentConv.messages;
    } catch (err: unknown) {
      handleCloudSyncFailure(err, t('app.errorOlderLoad'));
      return currentConv.messages;
    } finally {
      if (loadingOlderConvIdRef.current === convId) {
        loadingOlderConvIdRef.current = null;
        setLoadingOlderConvId(null);
      }
    }
  };

  const handleLoadAllOlderMessages = async (targetConvId?: string): Promise<ChatMessage[]> => {
    const convId = targetConvId ?? activeConversationId;
    if (!convId || !cloudUser) return [];
    if (isFirestoreQuotaMuted()) {
      handleCloudSyncFailure(new Error('resource-exhausted'), t('app.errorQuotaReached'));
      return [];
    }
    if (loadingOlderConvIdRef.current === convId) return [];

    const currentConv = conversationsRef.current.find((c) => c.id === convId);
    if (!currentConv) return [];

    const fallbackBeforeMs =
      currentConv.messages[0]?.createdAt && currentConv.messages[0].createdAt > 0
        ? currentConv.messages[0].createdAt
        : undefined;

    loadingOlderConvIdRef.current = convId;
    setLoadingOlderConvId(convId);
    try {
      const allOlder = await fetchAllRemainingOlderMessages(
        cloudUser.uid,
        convId,
        fallbackBeforeMs
      );
      setHasMoreOlderByConv((prev) => ({ ...prev, [convId]: false }));

      if (allOlder.length > 0) {
        let mergedResult: ChatMessage[] = currentConv.messages;
        const nextUpdated = conversationsRef.current.map((c) => {
          if (c.id !== convId) return c;
          mergedResult = mergeCloudMessageList(c, allOlder, [], false);
          return {
            ...c,
            messages: mergedResult,
            messageCount: Math.max(c.messageCount ?? 0, mergedResult.length),
          };
        });
        conversationsRef.current = nextUpdated;
        setConversations((prev) =>
          prev.map((c) => {
            if (c.id !== convId) return c;
            const merged = mergeCloudMessageList(c, allOlder, [], false);
            return {
              ...c,
              messages: merged,
              messageCount: Math.max(c.messageCount ?? 0, merged.length),
            };
          })
        );
        return mergedResult;
      }
      return currentConv.messages;
    } catch (err: unknown) {
      handleCloudSyncFailure(err, t('app.errorFullHistoryLoad'));
      return currentConv.messages;
    } finally {
      if (loadingOlderConvIdRef.current === convId) {
        loadingOlderConvIdRef.current = null;
        setLoadingOlderConvId(null);
      }
    }
  };

  const handleToggleQuotaGuard = (enabled: boolean) => {
    setQuotaGuardEnabled(enabled);
    setQuotaGuardEnabledState(enabled);
    if (!enabled) {
      setQuotaMutedUntil(null);
      setCloudSyncError(null);
      setCloudSyncStatus((prev) => (prev === 'paused' ? 'idle' : prev));
    }
  };

  const handleToggleLoadLimit30 = (enabled: boolean) => {
    setLoadLimit30Enabled(enabled);
    setLoadLimit30EnabledState(enabled);
    if (!enabled && activeConversationId && cloudUser) {
      const activeConv = conversationsRef.current.find((c) => c.id === activeConversationId);
      if (hasUnloadedCloudHistory(activeConv)) {
        void handleLoadAllOlderMessages(activeConversationId);
      }
    }
  };

  const loadMissingArchiveForRecall = async (
    convId: string,
    opts?: {
      targetFromMsgIndex?: number;
      desiredOlderCount?: number;
      maxPages?: number;
    }
  ): Promise<Conversation | undefined> => {
    const uid = cloudUserRef.current?.uid;
    let workingConv = conversationsRef.current.find((c) => c.id === convId);
    if (!uid || !workingConv || isFirestoreQuotaMuted()) return workingConv;

    const maxPages = Math.max(1, Math.min(4, opts?.maxPages ?? 3));
    for (let page = 0; page < maxPages; page++) {
      if (!hasUnloadedCloudHistory(workingConv) || isFirestoreQuotaMuted()) break;
      const realMsgs = workingConv.messages.filter((m) => m.type !== 'system_notice' && !m.isError);
      const lowestIdx = realMsgs.reduce(
        (min, m) => (typeof m.msgIndex === 'number' && m.msgIndex < min ? m.msgIndex : min),
        Number.MAX_SAFE_INTEGER
      );
      if (opts?.targetFromMsgIndex && lowestIdx <= opts.targetFromMsgIndex) {
        break;
      }
      const prevLen = workingConv.messages.length;
      const fallbackBeforeMs =
        workingConv.messages[0]?.createdAt && workingConv.messages[0].createdAt > 0
          ? workingConv.messages[0].createdAt
          : undefined;
      const res = await fetchOlderConversationMessages(
        uid,
        convId,
        fallbackBeforeMs,
        INITIAL_MESSAGE_PAGE_SIZE
      );
      setHasMoreOlderByConv((prev) => ({ ...prev, [convId]: res.hasMoreOlder }));
      if (res.messages.length === 0) break;

      const preserveOffset = res.hasMoreOlder;
      const merged = mergeCloudMessageList(workingConv, res.messages, [], preserveOffset);
      workingConv = {
        ...workingConv,
        messages: merged,
        messageCount: Math.max(workingConv.messageCount ?? 0, merged.length),
      };
      conversationsRef.current = conversationsRef.current.map((c) =>
        c.id === convId ? workingConv! : c
      );
      setConversations((prev) =>
        prev.map((c) => {
          if (c.id !== convId) return c;
          const mList = mergeCloudMessageList(c, res.messages, [], preserveOffset);
          return {
            ...c,
            messages: mList,
            messageCount: Math.max(c.messageCount ?? 0, mList.length),
          };
        })
      );
      if (!res.hasMoreOlder || merged.length === prevLen) break;
    }
    return workingConv;
  };

  const handleChangeSyncProvider = (nextProvider: SyncProvider) => {
    cancelAllDebouncedCloudTasks();
    // Never call signOut() on the previous provider: keep all credentials & sessions alive
    // so switching between Firebase, Supabase, and Local stays instant.
    migratedUidsRef.current.clear();
    pendingLocalIdsRef.current.clear();
    setCloudTransferProgress(null);
    setSyncProvider(nextProvider);
    setSyncProviderState(nextProvider);
    setCloudSyncError(null);
    setCloudSyncStatus(
      nextProvider === 'none' || nextProvider === 'p2p' || !cloudSyncEnabled ? 'paused' : 'idle'
    );
  };

  const handleToggleCloudSyncEnabled = (enabled: boolean) => {
    setCloudSyncEnabled(enabled);
    setCloudSyncEnabledState(enabled);
    if (!enabled) {
      cancelAllDebouncedCloudTasks();
      setCloudSyncStatus('paused');
    } else {
      setCloudSyncError(null);
      setCloudSyncStatus(
        syncProvider === 'none' || syncProvider === 'p2p' ? 'paused' : 'idle'
      );
    }
  };

  const handleTransferAllChatsToCloud = async () => {
    if (syncProvider === 'none' || syncProvider === 'p2p') {
      setCloudTransferProgress({
        active: false,
        current: 0,
        total: 0,
        title: '',
        errorMessage: t('app.transferSelectProvider'),
      });
      return;
    }
    if (!cloudSyncEnabled) {
      setCloudTransferProgress({
        active: false,
        current: 0,
        total: 0,
        title: '',
        errorMessage: t('app.transferPaused'),
      });
      return;
    }
    if (!cloudUser) {
      setCloudTransferProgress({
        active: false,
        current: 0,
        total: 0,
        title: '',
        errorMessage: t('app.transferSignInFirst'),
      });
      return;
    }

    const allConvs = conversationsRef.current;
    const eligibleCount = allConvs.filter(
      (c) =>
        c.messages.length > 0 ||
        (c.messageCount ?? 0) > 0 ||
        Boolean(c.memory?.summaryBlocks?.length) ||
        Boolean(c.memory?.styleAndFacts?.trim())
    ).length;

    if (eligibleCount === 0) {
      setCloudTransferProgress({
        active: false,
        current: 0,
        total: 0,
        title: '',
        doneMessage: t('app.transferNoChats'),
      });
      return;
    }

    const uid = cloudUser.uid;
    const providerLabel = syncProvider === 'supabase' ? 'Supabase' : 'Firebase';
    setCloudSyncStatus('syncing');
    setCloudSyncError(null);
    setCloudTransferProgress({
      active: true,
      current: 0,
      total: eligibleCount,
      title: t('app.transferPreparing'),
    });

    try {
      const result = await transferAllConversationsToCloud(uid, allConvs, {
        hydrateMessages: hydrateMessagesForTransfer,
        onProgress: (current, total, title) => {
          setCloudTransferProgress({
            active: true,
            current,
            total,
            title,
          });
        },
      });
      setCloudSyncStatus('synced');
      setCloudTransferProgress({
        active: false,
        current: result.transferredCount,
        total: result.transferredCount,
        title: '',
        doneMessage: t('app.transferDone', {
          chats: result.transferredCount,
          msgs: result.totalMessages,
          provider: providerLabel,
        }),
      });
    } catch (err: unknown) {
      handleCloudSyncFailure(err, t('app.transferFailed', { provider: providerLabel }));
      setCloudTransferProgress({
        active: false,
        current: 0,
        total: eligibleCount,
        title: '',
        errorMessage:
          err instanceof Error
            ? err.message
            : t('app.transferFailed', { provider: providerLabel }),
      });
    }
  };

  const handleManualSyncNow = async () => {
    if (!cloudUser || syncProvider === 'none' || syncProvider === 'p2p' || !cloudSyncEnabled) {
      return;
    }
    if (syncProvider === 'firebase' && isFirestoreQuotaMuted()) {
      handleCloudSyncFailure(new Error('resource-exhausted'), t('app.errorQuotaReached'));
      return;
    }
    const uid = cloudUser.uid;
    setCloudSyncStatus('syncing');
    setCloudSyncError(null);
    try {
      const cloudList = await fetchConversationsOnce(uid);
      applyCloudConversationMetaList(uid, cloudList);
      if (activeConversationId) {
        const currentConv = conversationsRef.current.find((c) => c.id === activeConversationId);
        const delta = await fetchConversationMessagesDeltaOnce(uid, activeConversationId, {
          hasLocalMessages: Boolean(currentConv && currentConv.messages.length > 0),
          loadAll: !loadLimit30Enabled,
        });
        applyCloudMessageDelta(activeConversationId, delta);
      }
      setCloudSyncStatus('synced');
    } catch (err: unknown) {
      handleCloudSyncFailure(err, t('app.syncFailed'));
    }
  };

  // Subscribe (in auto mode) or load once (in manual mode) for conversation list
  useEffect(() => {
    if (syncProvider === 'none' || syncProvider === 'p2p' || !cloudSyncEnabled) {
      setCloudSyncStatus('paused');
      return;
    }
    if (!authReady || !cloudUser) return;
    if (
      syncProvider === 'firebase' &&
      quotaGuardEnabled &&
      quotaMutedUntil &&
      quotaMutedUntil > Date.now()
    ) {
      setCloudSyncStatus('paused');
      return;
    }
    const uid = cloudUser.uid;
    const mode = settings.syncMode ?? 'auto';
    setCloudSyncStatus('syncing');

    if (mode === 'manual') {
      let cancelled = false;
      void fetchConversationsOnce(uid)
        .then((cloudList) => {
          if (cancelled) return;
          applyCloudConversationMetaList(uid, cloudList, { fromCache: false });
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          handleCloudSyncFailure(err, t('app.cloudLoadError'));
        });
      return () => {
        cancelled = true;
      };
    }

    const unsub = subscribeConversations(
      uid,
      (cloudList, meta) => applyCloudConversationMetaList(uid, cloudList, meta),
      (err) => {
        handleCloudSyncFailure(err, t('app.cloudLoadError'));
      }
    );

    return () => unsub();
  }, [
    authReady,
    cloudUser,
    settings.syncMode,
    quotaMutedUntil,
    quotaGuardEnabled,
    syncProvider,
    cloudSyncEnabled,
    supabaseConfigVersion,
    e2eeConfigVersion,
  ]);

  // Subscribe (in auto mode) or delta-fetch once on open (in manual mode) for active conversation messages
  useEffect(() => {
    if (syncProvider === 'none' || syncProvider === 'p2p' || !cloudSyncEnabled) return;
    if (!authReady || !cloudUser || !activeConversationId) return;
    if (
      syncProvider === 'firebase' &&
      quotaGuardEnabled &&
      quotaMutedUntil &&
      quotaMutedUntil > Date.now()
    ) {
      return;
    }
    const uid = cloudUser.uid;
    const targetConvId = activeConversationId;
    const mode = settings.syncMode ?? 'auto';
    const existing = conversationsRef.current.find((c) => c.id === targetConvId);
    const hasLockedLocalMessages = Boolean(
      existing?.messages.some(
        (m) =>
          isE2EELockedPlaceholder(m.content) ||
          m.attachments?.some(
            (a) =>
              isE2EELockedPlaceholder(a.name) ||
              isE2EELockedPlaceholder(a.textContent)
          )
      )
    );
    const hasLocalMessages = Boolean(existing && existing.messages.length > 0 && !hasLockedLocalMessages);
    const loadAll = !loadLimit30Enabled;

    if (mode === 'manual') {
      if (
        existing &&
        (existing.messageCount ?? 0) > 0 &&
        (!hasLocalMessages || loadAll || hasLockedLocalMessages)
      ) {
        let cancelled = false;
        void fetchConversationMessagesDeltaOnce(uid, targetConvId, {
          hasLocalMessages,
          loadAll,
        })
          .then((delta) => {
            if (!cancelled) applyCloudMessageDelta(targetConvId, delta);
          })
          .catch((err: unknown) => {
            if (!cancelled) {
              handleCloudSyncFailure(err, t('app.cloudMessagesLoadError'));
            }
          });
        return () => {
          cancelled = true;
        };
      }
      return;
    }

    const unsub = subscribeConversationMessages(
      uid,
      targetConvId,
      { hasLocalMessages, loadAll },
      (delta) => applyCloudMessageDelta(targetConvId, delta),
      (err) => {
        handleCloudSyncFailure(err, t('app.cloudMessagesLoadError'));
      }
    );

    return () => unsub();
  }, [
    authReady,
    cloudUser,
    activeConversationId,
    settings.syncMode,
    quotaMutedUntil,
    quotaGuardEnabled,
    loadLimit30Enabled,
    syncProvider,
    cloudSyncEnabled,
    supabaseConfigVersion,
    e2eeConfigVersion,
  ]);

  // Keep local profile + Matrixel device ID (MX-XXXX) synced with P2P engine
  useEffect(() => {
    p2pSync.setLocalProfile({
      displayName: userProfile.userName,
      senderName: userProfile.userName,
      senderDeviceId: matrixelDeviceId,
      avatar: userProfile.userAvatar,
      senderAvatar: userProfile.userAvatar,
    });
  }, [userProfile.userName, userProfile.userAvatar, matrixelDeviceId]);

  useEffect(() => {
    return p2pSync.subscribeStatus((snapshot) => {
      setP2pStatus(snapshot);
      if (snapshot.connectedPeers.length > 0) {
        setP2pDisconnectedAlert(false);
      }
    });
  }, []);

  // Auto-reconnect saved single-chat conference if still bound to an existing local conversation
  useEffect(() => {
    const savedRoom = getStoredP2PRoomCode();
    const savedBoundConvId = getStoredP2PBoundConvId();
    if (
      savedRoom &&
      savedBoundConvId &&
      isP2PAutoConnectEnabled() &&
      p2pSync.getStatus().connectionState === 'disconnected' &&
      conversationsRef.current.some((c) => c.id === savedBoundConvId)
    ) {
      void p2pSync
        .joinRoom(
          savedRoom,
          {
            displayName: userProfileRef.current.userName,
            senderName: userProfileRef.current.userName,
            senderDeviceId: matrixelDeviceId,
            avatar: userProfileRef.current.userAvatar,
            senderAvatar: userProfileRef.current.userAvatar,
          },
          { boundConversationId: savedBoundConvId }
        )
        .catch(() => {
          // User can manually reconnect via Conference tab
        });
    }
  }, [matrixelDeviceId]);

  const handleStartConferenceForActiveChat = async (rawRoomCode: string): Promise<void> => {
    const cleanRoom = rawRoomCode.trim();
    const now = Date.now();
    let targetConvId = activeConversationIdRef.current;
    const existingActive = targetConvId
      ? conversationsRef.current.find((c) => c.id === targetConvId)
      : undefined;

    if (!existingActive) {
      const newConvId = `chat-${now}`;
      targetConvId = newConvId;
      const confTitle = cleanRoom ? `Konferenz • ${cleanRoom}` : 'Konferenz-Chat';
      const newConv: Conversation = {
        id: newConvId,
        title: confTitle,
        updatedAt: now,
        messages: [],
        profileId: activeProfile.id,
        modelOverride: activeProfile.selectedModel,
        temperatureOverride: activeProfile.temperature,
        numCtxOverride: activeProfile.numCtx,
        thinkingMode: activeThinkingMode,
        memory: createDefaultMemory(draftMemory),
        category: draftCategory,
        messageCount: 0,
        conferenceRoomCode: cleanRoom,
      };
      conversationsRef.current = [newConv, ...conversationsRef.current];
      setConversations((prev) => [newConv, ...prev]);
      activeConversationIdRef.current = newConvId;
      setActiveConversationId(newConvId);
    } else {
      const markBound = (list: Conversation[]): Conversation[] =>
        list.map((c) =>
          c.id === existingActive.id
            ? { ...c, conferenceRoomCode: cleanRoom }
            : c.conferenceRoomCode
            ? { ...c, conferenceRoomCode: undefined }
            : c
        );
      conversationsRef.current = markBound(conversationsRef.current);
      setConversations((prev) => markBound(prev));
    }

    setP2pDisconnectedAlert(false);
    await p2pSync.joinRoom(
      cleanRoom,
      {
        displayName: userProfileRef.current.userName,
        senderName: userProfileRef.current.userName,
        senderDeviceId: matrixelDeviceId,
        avatar: userProfileRef.current.userAvatar,
        senderAvatar: userProfileRef.current.userAvatar,
      },
      { boundConversationId: targetConvId }
    );
  };

  const handleStopConference = () => {
    p2pSync.leaveRoom();
    setP2pDisconnectedAlert(false);
    setIsReconnectingP2P(false);
    setLatestP2PNotice(null);
    const clearRoomTag = (list: Conversation[]): Conversation[] =>
      list.map((c) => (c.conferenceRoomCode ? { ...c, conferenceRoomCode: undefined } : c));
    conversationsRef.current = clearRoomTag(conversationsRef.current);
    setConversations((prev) => clearRoomTag(prev));
  };

  const handleReconnectConference = async (): Promise<void> => {
    const candidateRoom = (
      p2pStatus.roomCode ||
      p2pSync.getLastRoomCode() ||
      activeConversation?.conferenceRoomCode ||
      getStoredP2PRoomCode() ||
      ''
    ).trim();

    if (!candidateRoom) {
      openSettings('conference');
      return;
    }

    setIsReconnectingP2P(true);
    setP2pDisconnectedAlert(false);
    try {
      const boundId =
        p2pSync.getBoundConversationId() ||
        getStoredP2PBoundConvId() ||
        activeConversationIdRef.current;
      await p2pSync.reconnectRoom(
        {
          displayName: userProfileRef.current.userName,
          senderName: userProfileRef.current.userName,
          senderDeviceId: matrixelDeviceId,
          avatar: userProfileRef.current.userAvatar,
          senderAvatar: userProfileRef.current.userAvatar,
        },
        { boundConversationId: boundId }
      );
    } catch {
      // Status listener handles error reporting if signaling fails
    } finally {
      window.setTimeout(() => {
        setIsReconnectingP2P(false);
      }, 650);
    }
  };

  // Visible P2P Connect / Disconnect System Notices + Single-Chat Isolated Messages & Attachments
  useEffect(() => {
    const unsubLifecycle = p2pSync.onPeerLifecycle((ev: P2PPeerLifecycleEvent) => {
      const freshStatus = p2pSync.getStatus();
      setP2pStatus(freshStatus);

      if (ev.kind === 'connected') {
        setP2pDisconnectedAlert(false);
      } else if (freshStatus.connectedPeers.length === 0) {
        setP2pDisconnectedAlert(true);
      }

      const currentLang = languageRef.current;
      const rawPeerName = (ev.peer?.senderName || ev.peer?.displayName || '').trim();
      const peerName =
        rawPeerName && rawPeerName !== 'Peer'
          ? rawPeerName
          : ct(currentLang, 'confPeerFallback');
      const peerLabel = ev.peer?.senderDeviceId
        ? `${peerName} (${ev.peer.senderDeviceId})`
        : peerName;
      const noticeText =
        ev.kind === 'connected'
          ? ct(currentLang, 'noticePeerConnected', { peer: peerLabel })
          : ct(currentLang, 'noticePeerDisconnected', { peer: peerLabel });

      const nowTs = Date.now();
      const noticeId = `n-p2p-${nowTs}-${Math.random().toString(36).slice(2, 6)}`;
      setLatestP2PNotice({ id: noticeId, text: noticeText, kind: ev.kind });

      // BESUCHSZIMMER-PRINZIP: System-Meldung NUR in den gebundenen Konferenz-Chat einfügen!
      let targetConvId = p2pSync.getBoundConversationId();
      if (!targetConvId && activeConversationIdRef.current) {
        targetConvId = activeConversationIdRef.current;
        if (ev.kind === 'connected') {
          p2pSync.setBoundConversationId(targetConvId);
        }
      }
      if (!targetConvId) return;
      const targetExists = conversationsRef.current.some((c) => c.id === targetConvId);
      if (!targetExists) return;

      const noticeMsg: ChatMessage = {
        id: noticeId,
        role: 'assistant',
        type: 'system_notice',
        content: noticeText,
        senderName: peerName,
        senderDeviceId: ev.peer?.senderDeviceId,
        senderAvatar: ev.peer?.senderAvatar || ev.peer?.avatar,
        createdAt: nowTs,
      };

      const appendNotice = (list: Conversation[]): Conversation[] =>
        list.map((c) => {
          if (c.id !== targetConvId) return c;
          const prevMsgs = c.messages ?? [];
          const lastMsg = prevMsgs[prevMsgs.length - 1];
          if (
            lastMsg &&
            lastMsg.type === 'system_notice' &&
            lastMsg.content === noticeText &&
            nowTs - lastMsg.createdAt < 1500
          ) {
            return c;
          }
          return {
            ...c,
            updatedAt: Math.max(c.updatedAt, nowTs),
            messages: [...prevMsgs, noticeMsg],
          };
        });

      conversationsRef.current = appendNotice(conversationsRef.current);
      setConversations((prev) => appendNotice(prev));
    });

    const unsubMsg = p2pSync.onMessage(
      ({ message, conversationTitle, rawEncryptedTitle, peer }) => {
        if (!message || typeof message !== 'object') return;

        const peerName =
          (peer?.senderName || peer?.displayName || '').trim() || 'Teilnehmer';
        const peerAvatar = peer?.senderAvatar || peer?.avatar;
        const peerDeviceId = peer?.senderDeviceId;

        const isAssistant = message.role === 'assistant';
        const sanitizedContent =
          isAssistant && !isE2EELockedPlaceholder(message.content ?? '')
            ? stripLeadingAssistantPrefixes(message.content ?? '')
            : (message.content ?? '');

        const assistantProviderMeta = isAssistant
          ? getProviderDisplayMeta(
              message.modelProvider,
              message.modelLabel || message.modelName || message.senderName
            )
          : null;

        const normalizedMsg: ChatMessage = {
          ...message,
          content: sanitizedContent,
          senderName: isAssistant
            ? message.senderName ||
              (assistantProviderMeta ? `Matrixel • ${assistantProviderMeta.label}` : 'Matrixel')
            : message.senderName || peerName,
          senderDeviceId: isAssistant
            ? undefined
            : message.senderDeviceId || peerDeviceId,
          senderAvatar: isAssistant
            ? message.senderAvatar || MATRIXEL_LOGO_PATH
            : message.senderAvatar || peerAvatar,
          modelProvider: isAssistant
            ? message.modelProvider ||
              (assistantProviderMeta && assistantProviderMeta.label !== 'KI'
                ? assistantProviderMeta.label.toLowerCase()
                : undefined)
            : message.modelProvider,
          modelName: message.modelName || message.modelLabel,
          attachments: (message.attachments ?? [])
            .filter((att): att is Attachment => Boolean(att && typeof att === 'object'))
            .map((att) => ({
              ...att,
              mimeType: att.mimeType || 'application/octet-stream',
              dataBase64: att.dataBase64 ?? '',
              viewOnly: Boolean(att.viewOnly),
            })),
        };
        if (normalizedMsg.attachments && normalizedMsg.attachments.length === 0) {
          normalizedMsg.attachments = undefined;
        }

        const hasImg = Boolean(
          (normalizedMsg.attachments ?? []).some((a) => Boolean(a?.mimeType?.startsWith('image/')))
        );
        const hasDoc = Boolean(
          (normalizedMsg.attachments ?? []).some((a) => Boolean(a && !a?.mimeType?.startsWith('image/')))
        );

        // BESUCHSZIMMER-PRINZIP: Strikte Einzel-Chat-Isolation!
        // Ignoriere fremde conversationIds und schreibe ausschließlich in den einen Konferenz-Chat.
        let targetConvId = p2pSync.getBoundConversationId();
        if (!targetConvId) {
          targetConvId = activeConversationIdRef.current || `p2p-conf-${Date.now()}`;
          p2pSync.setBoundConversationId(targetConvId);
        }

        const nowTs = Date.now();
        const existsInRef = conversationsRef.current.some((c) => c.id === targetConvId);

        if (existsInRef) {
          const applyUpdate = (list: Conversation[]): Conversation[] =>
            list.map((c) => {
              if (c.id !== targetConvId) return c;
              const prevMsgs = c.messages ?? [];
              const existingIdx = prevMsgs.findIndex((m) => m.id === normalizedMsg.id);
              const nextMsgs =
                existingIdx >= 0
                  ? prevMsgs.map((m, idx) => {
                      if (idx !== existingIdx) return m;
                      // Überschreib-Schutz: bereits entschlüsselten Text niemals durch gesperrten Platzhalter überschreiben
                      if (
                        !hasEncryptedOrLockedPrefix(m.content) &&
                        isE2EELockedPlaceholder(normalizedMsg.content)
                      ) {
                        return m;
                      }
                      return { ...m, ...normalizedMsg };
                    })
                  : [...prevMsgs, normalizedMsg];
              const shouldApplyIncomingTitle =
                (!c.title || prevMsgs.length === 0) && Boolean(conversationTitle);
              return {
                ...c,
                title: shouldApplyIncomingTitle ? conversationTitle! : c.title,
                _rawEncryptedTitle: shouldApplyIncomingTitle
                  ? rawEncryptedTitle
                  : c._rawEncryptedTitle,
                updatedAt: Math.max(c.updatedAt, nowTs),
                messageCount: Math.max(c.messageCount ?? 0, nextMsgs.length),
                hasImages: c.hasImages || hasImg || undefined,
                hasDocuments: c.hasDocuments || hasDoc || undefined,
                conferenceRoomCode: c.conferenceRoomCode || p2pSync.getStatus().roomCode || undefined,
                messages: nextMsgs,
              };
            });

          conversationsRef.current = applyUpdate(conversationsRef.current);
          setConversations((prev) => applyUpdate(prev));
        } else {
          const fallbackTitle =
            conversationTitle ||
            `Konferenz • ${peerName}${
              p2pSync.getStatus().roomCode ? ` (${p2pSync.getStatus().roomCode})` : ''
            }`;
          const newConv: Conversation = {
            id: targetConvId,
            title: fallbackTitle,
            _rawEncryptedTitle: rawEncryptedTitle,
            updatedAt: nowTs,
            messages: [normalizedMsg],
            profileId: 'none',
            modelOverride: 'none',
            temperatureOverride: 0.7,
            numCtxOverride: 0,
            messageCount: 1,
            hasImages: hasImg || undefined,
            hasDocuments: hasDoc || undefined,
            conferenceRoomCode: p2pSync.getStatus().roomCode || undefined,
          };
          p2pSync.setBoundConversationId(targetConvId);
          conversationsRef.current = [
            newConv,
            ...conversationsRef.current.filter((c) => c.id !== targetConvId),
          ];
          setConversations((prev) => [
            newConv,
            ...prev.filter((c) => c.id !== targetConvId),
          ]);
          if (!activeConversationIdRef.current) {
            setActiveConversationId(targetConvId);
          }
        }
      }
    );

    const unsubAtt = p2pSync.onAttachmentReceived(({ attachment, messageId }) => {
      if (!attachment || !attachment.id) return;
      const boundConvId = p2pSync.getBoundConversationId();
      if (!boundConvId) return;
      const safeMime = attachment.mimeType || 'application/octet-stream';
      const patchConversations = (list: Conversation[]): Conversation[] =>
        list.map((conv) => {
          if (conv.id !== boundConvId) return conv;
          let changed = false;
          const nextMessages = (conv.messages ?? []).map((msg) => {
            if (messageId && msg.id !== messageId) return msg;
            const existingAtts = msg?.attachments ?? [];
            if (existingAtts.length === 0) return msg;
            const hasTarget = existingAtts.some((a) => a?.id === attachment.id);
            if (!hasTarget) return msg;
            changed = true;
            return {
              ...msg,
              attachments: existingAtts.map((a) =>
                a?.id === attachment.id
                  ? {
                      ...a,
                      ...attachment,
                      mimeType: safeMime,
                      dataBase64: attachment.dataBase64 ?? a.dataBase64 ?? '',
                      viewOnly: Boolean(attachment.viewOnly ?? a.viewOnly),
                    }
                  : a
              ),
            };
          });
          if (!changed) return conv;
          return {
            ...conv,
            updatedAt: Date.now(),
            hasImages: conv.hasImages || safeMime.startsWith('image/') || undefined,
            hasDocuments: conv.hasDocuments || !safeMime.startsWith('image/') || undefined,
            messages: nextMessages,
          };
        });

      conversationsRef.current = patchConversations(conversationsRef.current);
      setConversations((prev) => patchConversations(prev));
    });

    return () => {
      unsubLifecycle();
      unsubMsg();
      unsubAtt();
    };
  }, []);

  const handleSignInGoogle = async (): Promise<boolean> => {
    if (syncProvider === 'supabase') {
      openSettings('data');
      return false;
    }
    try {
      setCloudSyncError(null);
      await signInWithGoogle();
      return true;
    } catch (err: unknown) {
      if (err instanceof GoogleSignInError) {
        if (!err.userCancelled) {
          setCloudSyncStatus('error');
          setCloudSyncError(err.message);
        }
        return false;
      }
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.includes('popup-closed-by-user')) {
        setCloudSyncStatus('error');
        setCloudSyncError(msg || t('modal.app.googleSignInFailed'));
      }
      return false;
    }
  };

  const handleRefreshEmailVerification = async (): Promise<boolean> => {
    if (syncProvider === 'supabase') {
      const user = await getCurrentSupabaseUser();
      setRawSupabaseUser(user);
      return Boolean(user?.emailVerified);
    }
    const res = await refreshCurrentUserAuth();
    setRawFirebaseUser(res.user);
    setFirebaseAuthEmailVerified(res.emailVerified);
    return res.emailVerified;
  };

  const handleResendEmailVerification = async (): Promise<void> => {
    if (syncProvider === 'supabase') {
      const client = getSupabaseClient();
      const email = rawSupabaseUser?.email;
      if (client && email) {
        await client.auth.resend({ type: 'signup', email });
      }
      return;
    }
    await resendVerificationEmail();
  };

  const handleSignOutGoogle = async () => {
    try {
      migratedUidsRef.current.clear();
      if (syncProvider === 'supabase') {
        await signOutFromSupabase();
        setRawSupabaseUser(null);
        if (cloudUser?.provider === 'supabase-room') {
          setSupabaseRoomId('');
          setSupabaseRoomIdState('');
        }
      } else {
        await signOutFromCloud();
        setRawFirebaseUser(null);
        setFirebaseAuthEmailVerified(false);
      }
    } catch {
      // Ignore signout error
    }
  };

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
      if (isNoAiConfig(activeConversation.profileId, activeConversation.modelOverride)) {
        return { ...NO_AI_PROFILE };
      }
      const base =
        (activeConversation.profileId
          ? profiles.find((p) => p.id === activeConversation.profileId)
          : undefined) ?? baseDefaultProfile;
      const effectiveModel = activeConversation.modelOverride ?? base.selectedModel;
      const defs = getModelDefaults(base, effectiveModel);
      return {
        ...base,
        selectedModel: effectiveModel,
        temperature:
          typeof activeConversation.temperatureOverride === 'number'
            ? activeConversation.temperatureOverride
            : defs.temperature,
        numCtx:
          typeof activeConversation.numCtxOverride === 'number'
            ? activeConversation.numCtxOverride
            : defs.numCtx,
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
  }, [activeConversation, baseDefaultProfile, draftChatConfig, profiles, settings.activeProfileId]);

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
    const container = mainScrollRef.current;
    if (!container) {
      messagesEndRef.current?.scrollIntoView({ behavior, block: 'end' });
      return;
    }
    if (behavior === 'auto') {
      container.scrollTop = container.scrollHeight;
    } else {
      messagesEndRef.current?.scrollIntoView({ behavior, block: 'end' });
    }
  };

  useEffect(() => {
    const msgCount = activeConversation?.messages.length ?? 0;
    const convId = activeConversation?.id ?? null;

    if (convId !== lastScrolledConvIdRef.current) {
      if (msgCount > 0) {
        lastScrolledConvIdRef.current = convId;
        isNearBottomRef.current = true;
        window.requestAnimationFrame(() => scrollContainerToBottom('auto'));
      }
      return;
    }

    if (pendingUserActionScrollRef.current) {
      pendingUserActionScrollRef.current = false;
      isNearBottomRef.current = true;
      scrollContainerToBottom('smooth');
      return;
    }

    if (isGenerating && isNearBottomRef.current) {
      scrollContainerToBottom('auto');
      return;
    }

    if (isNearBottomRef.current && msgCount > 0) {
      scrollContainerToBottom('auto');
    }
  }, [activeConversation?.id, activeConversation?.messages.length, isGenerating]);

  const stopSpeech = () => {
    ttsControllerRef.current?.stop();
    ttsControllerRef.current = null;
    setSpeakingMessageId(null);
    setLoadingSpeechMessageId(null);
  };

  useEffect(() => {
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

  const runBackgroundCompressionForChunk = async (
    conv: Conversation,
    memory: ConversationMemory,
    chunk: ChatMessage[],
    mode: 'chunk' | 'recompress',
    replaceBlockId?: string
  ): Promise<ConversationMemory | null> => {
    const convId = conv.id;
    if (compressingConvIdsRef.current.has(convId)) return null;
    compressingConvIdsRef.current.add(convId);
    setIsCompressingMemory(true);
    setCompressingBlockId(replaceBlockId ?? null);
    setMemoryError(null);

    try {
      const recalledTopics = Array.from(
        new Set(
          conv.messages
            .map((m) => m.recalledRange?.reason?.trim())
            .filter((r): r is string => Boolean(r))
        )
      ).slice(-6);

      const activeFallbackId = activeProfile.provider === 'gemini'
        ? activeProfile.selectedModel
        : `${activeProfile.provider === 'ollama' ? 'ollama' : 'lmstudio'}::${activeProfile.selectedModel}`;
      const result = await compressMemoryChunk({
        messages: chunk,
        currentStyleAndFacts: memory.styleAndFacts,
        recalledTopics,
        utilityModel: settingsRef.current.utilityModel,
        fallbackActiveModel: activeFallbackId,
        mode,
      });

      const fromIdx = chunk[0]?.msgIndex ?? 1;
      const toIdx = chunk[chunk.length - 1]?.msgIndex ?? fromIdx;
      const now = Date.now();

      const latestConv = conversationsRef.current.find((c) => c.id === convId) ?? conv;
      const baseMem = latestConv.memory ?? createDefaultMemory(memory);
      let nextBlocks: MemorySummaryBlock[];
      if (mode === 'recompress' && replaceBlockId) {
        nextBlocks = baseMem.summaryBlocks.map((b) =>
          b.id === replaceBlockId
            ? { ...b, text: result.summaryText || b.text, updatedAt: now }
            : b
        );
      } else {
        const alreadyExists = baseMem.summaryBlocks.some(
          (b) => b.fromMsgIndex === fromIdx && b.toMsgIndex === toIdx
        );
        if (alreadyExists) {
          nextBlocks = baseMem.summaryBlocks;
        } else {
          nextBlocks = [
            ...baseMem.summaryBlocks,
            {
              id: `blk-${fromIdx}-${toIdx}-${now.toString(36)}`,
              fromMsgIndex: fromIdx,
              toMsgIndex: toIdx,
              text: result.summaryText,
              updatedAt: now,
            },
          ];
        }
      }
      nextBlocks.sort((a, b) => a.fromMsgIndex - b.fromMsgIndex);

      const computedNextMemory: ConversationMemory = {
        ...baseMem,
        styleAndFacts: result.updatedStyleAndFacts || baseMem.styleAndFacts,
        summaryBlocks: nextBlocks,
        lastCompressedMsgIndex: recalcLastCompressedIndex(nextBlocks),
        updatedAt: now,
      };

      conversationsRef.current = conversationsRef.current.map((c) =>
        c.id === convId ? { ...c, memory: computedNextMemory } : c
      );
      setConversations((prev) =>
        prev.map((c) => (c.id === convId ? { ...c, memory: computedNextMemory } : c))
      );

      const uid = cloudUserRef.current?.uid;
      if (uid) {
        enqueueDebouncedCloudWrite(
          `memory:${convId}`,
          () => saveConversationMemoryToCloud(uid, convId, computedNextMemory),
          1500
        );
      }

      return computedNextMemory;
    } catch (err: unknown) {
      setMemoryError(
        err instanceof Error ? err.message : t('app.errorMemoryCompress')
      );
      return null;
    } finally {
      compressingConvIdsRef.current.delete(convId);
      setIsCompressingMemory(false);
      setCompressingBlockId(null);
    }
  };

  const maybeCompressMemory = async (convId: string, convOverride?: Conversation) => {
    if (settingsRef.current.uiMode === 'simple') return;
    if (compressingConvIdsRef.current.has(convId)) return;
    let workingConv = convOverride ?? conversationsRef.current.find((c) => c.id === convId);
    if (!workingConv) return;
    if (isNoAiConfig(workingConv.profileId, workingConv.modelOverride)) return;

    for (let iter = 0; iter < 20; iter++) {
      const mem = workingConv.memory ?? createDefaultMemory();
      const chunk = getNextChunkToCompress(workingConv.messages, mem);
      if (!chunk || chunk.length === 0) break;
      const updatedMem = await runBackgroundCompressionForChunk(workingConv, mem, chunk, 'chunk');
      if (!updatedMem) break;
      workingConv =
        conversationsRef.current.find((c) => c.id === convId) ?? {
          ...workingConv,
          memory: updatedMem,
        };
    }
  };

  const handleUpdateMemory = (nextMemory: ConversationMemory) => {
    setMemoryError(null);
    const stampedMemory: ConversationMemory = {
      ...createDefaultMemory(nextMemory),
      updatedAt: Date.now(),
    };
    if (!activeConversation) {
      setDraftMemory(stampedMemory);
      return;
    }
    const convId = activeConversation.id;
    conversationsRef.current = conversationsRef.current.map((c) =>
      c.id === convId ? { ...c, memory: stampedMemory } : c
    );
    setConversations((prev) =>
      prev.map((c) => (c.id === convId ? { ...c, memory: stampedMemory } : c))
    );
    const uid = cloudUserRef.current?.uid;
    if (uid) {
      enqueueDebouncedCloudWrite(
        `memory:${convId}`,
        () => saveConversationMemoryToCloud(uid, convId, stampedMemory),
        1200
      );
    }
  };

  const handleCompressNow = () => {
    if (!activeConversation) return;
    const mem = activeConversation.memory ?? createDefaultMemory();
    if (!mem.enabled) return;
    const uncompressed = getUncompressedMessages(activeConversation.messages, mem);
    if (uncompressed.length < mem.chunkSize) return;
    const threshold = Math.max(4, mem.windowSize) + Math.max(4, mem.chunkSize);
    if (uncompressed.length >= threshold) {
      void maybeCompressMemory(activeConversation.id, activeConversation);
      return;
    }
    const chunk = uncompressed.slice(0, mem.chunkSize);
    void runBackgroundCompressionForChunk(activeConversation, mem, chunk, 'chunk');
  };

  const handleRecompressBlock = (blockId: string) => {
    if (!activeConversation) return;
    const mem = activeConversation.memory ?? createDefaultMemory();
    const block = mem.summaryBlocks.find((b) => b.id === blockId);
    if (!block) return;
    const indexed = ensureMessageIndices(activeConversation.messages);
    const chunk = indexed.filter(
      (m) =>
        m.type !== 'system_notice' &&
        !m.isError &&
        (m.msgIndex ?? 0) >= block.fromMsgIndex &&
        (m.msgIndex ?? 0) <= block.toMsgIndex
    );
    if (chunk.length === 0) {
      setMemoryError(
        t('modal.app.noSourceMsgsInRange', {
          from: block.fromMsgIndex,
          to: block.toMsgIndex,
        })
      );
      return;
    }
    void runBackgroundCompressionForChunk(activeConversation, mem, chunk, 'recompress', blockId);
  };

  const flushPendingBlockRecompresses = async (convId: string) => {
    if (!geminiConfiguredRef.current) {
      pendingRecompressQueueRef.current.delete(convId);
      return;
    }
    if (compressingConvIdsRef.current.has(convId)) {
      const retryTimer = window.setTimeout(() => {
        pendingRecompressTimersRef.current.delete(convId);
        void flushPendingBlockRecompresses(convId);
      }, 600);
      pendingRecompressTimersRef.current.set(convId, retryTimer);
      return;
    }

    const queuedIds = pendingRecompressQueueRef.current.get(convId);
    if (!queuedIds || queuedIds.size === 0) return;
    const blockIds = Array.from(queuedIds);
    pendingRecompressQueueRef.current.delete(convId);

    for (const blockId of blockIds) {
      const latestConv = conversationsRef.current.find((c) => c.id === convId);
      const mem = latestConv?.memory;
      if (!latestConv || !mem || !mem.enabled) break;
      const block = mem.summaryBlocks.find((b) => b.id === blockId);
      if (!block) continue;

      const indexed = ensureMessageIndices(latestConv.messages);
      const chunk = indexed.filter(
        (m) =>
          m.type !== 'system_notice' &&
          !m.isError &&
          (m.msgIndex ?? 0) >= block.fromMsgIndex &&
          (m.msgIndex ?? 0) <= block.toMsgIndex
      );
      if (chunk.length === 0) continue;

      await runBackgroundCompressionForChunk(latestConv, mem, chunk, 'recompress', blockId);
    }
  };

  const scheduleAutoRecompressBlock = (convId: string, blockId: string, delayMs = 1200) => {
    if (!geminiConfiguredRef.current) return;
    let set = pendingRecompressQueueRef.current.get(convId);
    if (!set) {
      set = new Set<string>();
      pendingRecompressQueueRef.current.set(convId, set);
    }
    set.add(blockId);

    const existingTimer = pendingRecompressTimersRef.current.get(convId);
    if (existingTimer !== undefined) {
      window.clearTimeout(existingTimer);
    }
    const timerId = window.setTimeout(() => {
      pendingRecompressTimersRef.current.delete(convId);
      void flushPendingBlockRecompresses(convId);
    }, delayMs);
    pendingRecompressTimersRef.current.set(convId, timerId);
  };

  const applyActiveChatConfigChange = (patch: {
    profileId?: string;
    model?: string;
    temperature?: number;
    numCtx?: number;
    thinkingMode?: ThinkingMode;
  }) => {
    const conv = activeConversation;
    if (!conv) return;

    const prevProfileId = conv.profileId ?? settingsRef.current.activeProfileId;
    const prevProfile =
      prevProfileId === 'none'
        ? NO_AI_PROFILE
        : profilesRef.current.find((p) => p.id === prevProfileId) ?? activeProfile;
    const prevModel = prevProfileId === 'none' ? 'none' : conv.modelOverride ?? prevProfile.selectedModel;
    const prevDefs = getModelDefaults(prevProfile, prevModel);
    const prevTemp =
      typeof conv.temperatureOverride === 'number'
        ? conv.temperatureOverride
        : prevDefs.temperature;
    const prevNumCtx =
      typeof conv.numCtxOverride === 'number'
        ? conv.numCtxOverride
        : prevDefs.numCtx;
    const prevThinking = conv.thinkingMode ?? settingsRef.current.thinkingMode ?? 'auto';

    const nextProfileId = patch.profileId ?? prevProfileId;
    const nextProfile =
      nextProfileId === 'none'
        ? NO_AI_PROFILE
        : profilesRef.current.find((p) => p.id === nextProfileId) ?? prevProfile;
    const nextModel =
      nextProfileId === 'none'
        ? 'none'
        : patch.model ??
          (patch.profileId && patch.profileId !== prevProfileId
            ? nextProfile.selectedModel
            : prevModel);
    const nextDefs = getModelDefaults(nextProfile, nextModel);
    const modelOrEngineChanged = nextProfileId !== prevProfileId || nextModel !== prevModel;

    const nextTemp =
      typeof patch.temperature === 'number'
        ? patch.temperature
        : modelOrEngineChanged
        ? nextDefs.temperature
        : prevTemp;
    const nextNumCtx =
      typeof patch.numCtx === 'number'
        ? patch.numCtx
        : modelOrEngineChanged
        ? nextDefs.numCtx
        : prevNumCtx;
    const nextThinking = patch.thinkingMode ?? prevThinking;

    const nextCloudMeta =
      nextProfile.provider === 'gemini'
        ? getCloudModelCatalogItem(nextModel, settingsRef.current.customCloudModels)
        : null;
    const nextSupportsTemp =
      nextProfile.provider !== 'none' &&
      (nextProfile.provider !== 'gemini' || Boolean(nextCloudMeta?.supportsTemperature));
    const nextSupportsThinking =
      nextProfile.provider !== 'none' &&
      Boolean(nextCloudMeta?.supportsThinking && nextCloudMeta?.category !== 'image');

    const formatCtxNotice = (ctx: number) =>
      ctx <= 0
        ? t('app.noticeCtxDefault')
        : t('app.noticeCtxValue', { ctx: formatCtxShortLocalized(ctx) });

    const tempChanged = nextSupportsTemp && Math.abs(nextTemp - prevTemp) > 0.01;
    const ctxChanged =
      nextProfile.provider === 'ollama' && nextNumCtx !== prevNumCtx;
    const thinkingChanged = nextSupportsThinking && nextThinking !== prevThinking;

    const formatModelSwitchPart = () => {
      if (nextProfileId === 'none') return t('app.noticeNoAi');
      if (prevProfileId === 'none') return t('app.noticeAiResumed', { model: nextModel });
      return t('app.noticeSwitchModel', { model: nextModel });
    };

    const changedParts: string[] = [];
    if (modelOrEngineChanged) {
      changedParts.push(formatModelSwitchPart());
    }
    if (tempChanged) {
      changedParts.push(`Temp ${nextTemp.toFixed(1)}`);
    }
    if (ctxChanged) {
      changedParts.push(formatCtxNotice(nextNumCtx));
    }
    if (thinkingChanged) {
      changedParts.push(`${t('app.thinkingPrefix')}: ${formatThinkingModeLabel(nextThinking, language)}`);
    }

    if (changedParts.length === 0) return;

    const now = Date.now();
    const hasRealMessages = conv.messages.some((m) => m.type !== 'system_notice');
    const lastMsg = conv.messages[conv.messages.length - 1];
    const hasTrailingNotice = Boolean(hasRealMessages && lastMsg?.type === 'system_notice');

    let noticeMsg: ChatMessage | null = null;
    let isUpdatingTrailingNotice = false;
    let nextMessages = conv.messages;

    if (hasRealMessages) {
      if (hasTrailingNotice && lastMsg) {
        const existingParts = lastMsg.content.split(' · ').map((p) => p.trim());
        const hadTemp = existingParts.some((p) => p.startsWith('Temp '));
        const hadThinking = existingParts.some(
          (p) => p.startsWith('Thinking: ') || p.startsWith(`${t('app.thinkingPrefix')}: `)
        );
        const hadCtx = existingParts.some(
          (p) =>
            p.startsWith('Kontext ') ||
            p === t('app.noticeCtxDefault') ||
            p === formatCtxNotice(prevNumCtx)
        );
        const hadModel = existingParts.some(
          (p) =>
            !p.startsWith('Temp ') &&
            !p.startsWith('Thinking: ') &&
            !p.startsWith(`${t('app.thinkingPrefix')}: `) &&
            !p.startsWith('Kontext ') &&
            p !== t('app.noticeCtxDefault')
        );

        const mergedParts: string[] = [];
        if (modelOrEngineChanged || hadModel) {
          mergedParts.push(formatModelSwitchPart());
        }
        if (tempChanged || (hadTemp && nextSupportsTemp)) {
          mergedParts.push(`Temp ${nextTemp.toFixed(1)}`);
        }
        if (ctxChanged || (hadCtx && nextProfile.provider === 'ollama')) {
          mergedParts.push(formatCtxNotice(nextNumCtx));
        }
        if (thinkingChanged || (hadThinking && nextSupportsThinking)) {
          mergedParts.push(`${t('app.thinkingPrefix')}: ${formatThinkingModeLabel(nextThinking, language)}`);
        }

        noticeMsg = {
          ...lastMsg,
          content: (mergedParts.length > 0 ? mergedParts : changedParts).join(' · '),
        };
        isUpdatingTrailingNotice = true;
        nextMessages = [...conv.messages.slice(0, -1), noticeMsg];
      } else {
        noticeMsg = {
          id: `n-${now}`,
          role: 'assistant',
          type: 'system_notice',
          content: changedParts.join(' · '),
          createdAt: now,
        };
        nextMessages = [...conv.messages, noticeMsg];
      }
    }

    persistDeviceChatConfig(conv.id, {
      profileId: nextProfileId,
      modelOverride: nextModel,
      temperatureOverride: nextTemp,
      numCtxOverride: nextNumCtx,
      thinkingMode: nextThinking,
    });

    const nextReportedMsgCount = Math.max(conv.messageCount ?? 0, nextMessages.length);
    conversationsRef.current = conversationsRef.current.map((c) =>
      c.id === conv.id
        ? {
            ...c,
            profileId: nextProfileId,
            modelOverride: nextModel,
            temperatureOverride: nextTemp,
            numCtxOverride: nextNumCtx,
            thinkingMode: nextThinking,
            updatedAt: noticeMsg ? now : c.updatedAt,
            messageCount: nextReportedMsgCount,
            messages: nextMessages,
          }
        : c
    );
    setConversations((prev) =>
      prev.map((c) =>
        c.id === conv.id
          ? {
              ...c,
              profileId: nextProfileId,
              modelOverride: nextModel,
              temperatureOverride: nextTemp,
              numCtxOverride: nextNumCtx,
              thinkingMode: nextThinking,
              updatedAt: noticeMsg ? now : c.updatedAt,
              messageCount: nextReportedMsgCount,
              messages: nextMessages,
            }
          : c
      )
    );

    if (cloudUser) {
      const uid = cloudUser.uid;
      if (noticeMsg) {
        enqueueCloudWrite(() =>
          saveTurnMessageToCloud({
            uid,
            conversation: {
              id: conv.id,
              title: conv.title,
              profileId: nextProfileId,
              modelOverride: nextModel,
              temperatureOverride: nextTemp,
              numCtxOverride: nextNumCtx,
              thinkingMode: nextThinking,
              messageCount: nextReportedMsgCount,
            },
            isNewConversation: false,
            message: noticeMsg,
            isNewMessage: !isUpdatingTrailingNotice,
          })
        );
      } else {
        enqueueDebouncedCloudWrite(
          `settings:${conv.id}`,
          () =>
            saveConversationSettingsToCloud(uid, conv.id, {
              profileId: nextProfileId,
              modelOverride: nextModel,
              temperatureOverride: nextTemp,
              numCtxOverride: nextNumCtx,
              thinkingMode: nextThinking,
            }),
          nextProfileId === 'none' || prevProfileId === 'none' ? 150 : 900
        );
      }
    }
  };

  const handleSelectNoAiMode = () => {
    if (
      activeProfile.provider !== 'none' &&
      activeProfile.id !== 'none' &&
      activeProfile.selectedModel &&
      activeProfile.selectedModel !== 'none'
    ) {
      const remembered = {
        providerId: activeProfile.id,
        model: activeProfile.selectedModel,
      };
      lastActiveAiRef.current = remembered;
      setLastActiveAi(remembered);
      try {
        window.localStorage.setItem(LAST_ACTIVE_AI_KEYS.provider, remembered.providerId);
        window.localStorage.setItem(LAST_ACTIVE_AI_KEYS.model, remembered.model);
      } catch {
        // Ignore storage errors
      }
    }
    if (isGenerating) {
      handleStop();
    }
    if (activeConversation) {
      applyActiveChatConfigChange({
        profileId: 'none',
        model: 'none',
      });
    } else {
      setDraftChatConfig({
        profileId: 'none',
        modelOverride: 'none',
        temperatureOverride: 0.7,
        numCtxOverride: 0,
      });
    }
    setModelPickerOpen(false);
  };

  const handleToggleNoAiMode = () => {
    if (isNoAiMode) {
      const remembered = lastActiveAiRef.current;
      const targetProfile =
        profilesRef.current.find(
          (p) => p.id === remembered.providerId || p.provider === remembered.providerId
        ) ?? baseDefaultProfile;
      const targetModel =
        remembered.model && remembered.model !== 'none'
          ? remembered.model
          : targetProfile.selectedModel;
      handleSelectModel(targetProfile.id, targetModel);
      return;
    }
    handleSelectNoAiMode();
  };

  const handleChangeThinkingMode = (mode: ThinkingMode) => {
    if (activeConversation) {
      applyActiveChatConfigChange({ thinkingMode: mode });
    } else {
      setDraftChatConfig((prev) => ({
        profileId: prev?.profileId ?? activeProfile.id,
        modelOverride: prev?.modelOverride ?? activeProfile.selectedModel,
        temperatureOverride: prev?.temperatureOverride ?? activeProfile.temperature,
        numCtxOverride: prev?.numCtxOverride ?? activeProfile.numCtx,
        thinkingMode: mode,
      }));
    }
  };

  const handleChangeThinkingSelection = (selection: ComposerThinkingSelection) => {
    const convKey = activeConversationId || '__draft__';
    if (selection === 'off') {
      const nextMap = { ...lowThinkingByConvRef.current, [convKey]: false };
      lowThinkingByConvRef.current = nextMap;
      setLowThinkingByConv(nextMap);
      handleChangeThinkingMode('off_min');
      return;
    }
    if (selection === 'low') {
      const nextMap = { ...lowThinkingByConvRef.current, [convKey]: true };
      lowThinkingByConvRef.current = nextMap;
      setLowThinkingByConv(nextMap);
      handleChangeThinkingMode('off_min');
      return;
    }
    const nextMap = { ...lowThinkingByConvRef.current, [convKey]: false };
    lowThinkingByConvRef.current = nextMap;
    setLowThinkingByConv(nextMap);
    handleChangeThinkingMode(selection);
  };

  const handleSelectEngineProfile = (profileId: string) => {
    const target = profilesRef.current.find((p) => p.id === profileId);
    if (!target) return;
    const defs = getModelDefaults(target, target.selectedModel);
    setChatParamSnapshot({
      profileId,
      model: target.selectedModel,
      temperature: defs.temperature,
      numCtx: defs.numCtx,
      thinkingMode: defs.thinkingMode,
    });
    if (activeConversation) {
      applyActiveChatConfigChange({
        profileId,
        model: target.selectedModel,
        temperature: defs.temperature,
        numCtx: defs.numCtx,
        ...(defs.thinkingMode ? { thinkingMode: defs.thinkingMode } : {}),
      });
    } else {
      setDraftChatConfig({
        profileId,
        modelOverride: target.selectedModel,
        temperatureOverride: defs.temperature,
        numCtxOverride: defs.numCtx,
        ...(defs.thinkingMode ? { thinkingMode: defs.thinkingMode } : {}),
      });
    }
  };

  const handleSelectModel = (profileId: string, modelId: string) => {
    const target = profilesRef.current.find((p) => p.id === profileId);
    const defs = target
      ? getModelDefaults(target, modelId)
      : { temperature: 0.7, numCtx: 0 };
    const isSameChatModel =
      activeProfile.id === profileId && activeProfile.selectedModel === modelId;
    const nextThinking = isSameChatModel ? activeThinkingMode : defs.thinkingMode;
    setChatParamSnapshot({
      profileId,
      model: modelId,
      temperature: isSameChatModel ? activeProfile.temperature : defs.temperature,
      numCtx: isSameChatModel ? activeProfile.numCtx : defs.numCtx,
      thinkingMode: nextThinking,
    });
    if (activeConversation) {
      applyActiveChatConfigChange({
        profileId,
        model: modelId,
        temperature: isSameChatModel ? activeProfile.temperature : defs.temperature,
        numCtx: isSameChatModel ? activeProfile.numCtx : defs.numCtx,
        ...(nextThinking ? { thinkingMode: nextThinking } : {}),
      });
    } else {
      setDraftChatConfig({
        profileId,
        modelOverride: modelId,
        temperatureOverride: isSameChatModel ? activeProfile.temperature : defs.temperature,
        numCtxOverride: isSameChatModel ? activeProfile.numCtx : defs.numCtx,
        ...(nextThinking ? { thinkingMode: nextThinking } : {}),
      });
    }
  };

  const handleLoadLiveGeminiModels = async () => {
    setFetchingGeminiLive(true);
    setGeminiLiveError(null);
    try {
      const models = await fetchCloudProviderModels('gemini');
      setLiveGeminiModels(models);
    } catch (err: unknown) {
      setGeminiLiveError(
        err instanceof Error ? err.message : t('modal.app.geminiLiveLoadFailed')
      );
    } finally {
      setFetchingGeminiLive(false);
    }
  };

  const handleActivateLiveOrManualGeminiModel = (rawId: string, displayName?: string) => {
    const cleanId = rawId.trim().replace(/^models\//i, '');
    if (!cleanId) return;
    setSettings((prev) => {
      const prevEnabled = prev.enabledCloudModels ?? [];
      const alreadyEnabled = prevEnabled.some(
        (k) => parseCloudModelKey(k).qualifiedKey === cleanId
      );
      const prevCustom = prev.customCloudModels ?? [];
      const alreadyCurated = GEMINI_CLOUD_MODELS.some((m) => m.id === cleanId);
      const alreadyCustom = prevCustom.some(
        (c) => c.provider === 'gemini' && c.modelId === cleanId
      );
      const prevHidden = prev.hiddenCloudModels ?? [];
      return {
        ...prev,
        enabledCloudModels: alreadyEnabled ? prevEnabled : [...prevEnabled, cleanId],
        hiddenCloudModels: prevHidden.filter(
          (k) => parseCloudModelKey(k).qualifiedKey !== cleanId
        ),
        customCloudModels:
          alreadyCurated || alreadyCustom
            ? prevCustom
            : [
                ...prevCustom,
                {
                  provider: 'gemini',
                  modelId: cleanId,
                  ...(displayName && displayName !== cleanId ? { name: displayName } : {}),
                },
              ],
      };
    });
    handleSelectModel(activeProfile.id, cleanId);
  };

  const handleChangeChatTemperature = (temperature: number) => {
    const clamped = Math.max(0, Math.min(2, Math.round(temperature * 10) / 10));
    if (activeConversation) {
      applyActiveChatConfigChange({ temperature: clamped });
    } else {
      setDraftChatConfig((prev) => ({
        profileId: prev?.profileId ?? activeProfile.id,
        modelOverride: prev?.modelOverride ?? activeProfile.selectedModel,
        temperatureOverride: clamped,
        numCtxOverride: prev?.numCtxOverride ?? activeProfile.numCtx,
        thinkingMode: prev?.thinkingMode,
      }));
    }
  };

  const handleChangeChatNumCtx = (numCtx: number) => {
    const safeCtx = Math.max(0, Math.min(2097152, Math.floor(numCtx)));
    if (activeConversation) {
      applyActiveChatConfigChange({ numCtx: safeCtx });
    } else {
      setDraftChatConfig((prev) => ({
        profileId: prev?.profileId ?? activeProfile.id,
        modelOverride: prev?.modelOverride ?? activeProfile.selectedModel,
        temperatureOverride: prev?.temperatureOverride ?? activeProfile.temperature,
        numCtxOverride: safeCtx,
        thinkingMode: prev?.thinkingMode,
      }));
    }
  };

  const handleResetChatParamsToDefault = () => {
    const base =
      profilesRef.current.find((p) => p.id === activeProfile.id) ?? baseDefaultProfile;
    const defs = getModelDefaults(base, activeProfile.selectedModel);
    if (activeConversation) {
      applyActiveChatConfigChange({
        temperature: defs.temperature,
        numCtx: defs.numCtx,
        ...(defs.thinkingMode ? { thinkingMode: defs.thinkingMode } : {}),
      });
    } else {
      setDraftChatConfig((prev) =>
        prev
          ? {
              ...prev,
              temperatureOverride: defs.temperature,
              numCtxOverride: defs.numCtx,
              thinkingMode: defs.thinkingMode,
            }
          : null
      );
    }
  };

  const handleSaveCurrentAsModelDefault = () => {
    const targetProfileId = activeProfile.id;
    const modelKey = activeProfile.selectedModel.trim();
    if (!modelKey) return;
    const isCloud = activeProfile.provider === 'gemini';
    const cloudMeta = isCloud
      ? getCloudModelCatalogItem(modelKey, settingsRef.current.customCloudModels)
      : undefined;
    const thinkingToSave =
      isCloud && cloudMeta?.supportsThinking && cloudMeta?.category !== 'image'
        ? activeThinkingMode
        : undefined;

    setProfiles((prev) =>
      prev.map((p) => {
        if (p.id !== targetProfileId) return p;
        return {
          ...p,
          modelDefaults: {
            ...(p.modelDefaults ?? {}),
            [modelKey]: {
              temperature: activeProfile.temperature,
              numCtx: activeProfile.numCtx,
              ...(thinkingToSave ? { thinkingMode: thinkingToSave } : {}),
            },
          },
        };
      })
    );
    setChatParamSnapshot({
      profileId: targetProfileId,
      model: modelKey,
      temperature: activeProfile.temperature,
      numCtx: activeProfile.numCtx,
      thinkingMode: thinkingToSave,
    });
    setSavedDefaultToast(true);
    if (savedDefaultTimerRef.current !== null) {
      window.clearTimeout(savedDefaultTimerRef.current);
    }
    savedDefaultTimerRef.current = window.setTimeout(() => {
      setSavedDefaultToast(false);
      savedDefaultTimerRef.current = null;
    }, 2000);
  };

  const handleSetDefaultAi = (providerId: string, modelId: string) => {
    const saved = saveDefaultAi(providerId, modelId);
    if (!saved) return;
    setDefaultAi(saved);

    if (saved.providerId === 'gemini-cloud') {
      const normalized = normalizeDefaultAiModel(saved.providerId, saved.model);
      setSettings((prev) => {
        const list = prev.enabledCloudModels;
        if (!Array.isArray(list) || list.length === 0) return prev;
        const exists = list.some(
          (k) => normalizeDefaultAiModel('gemini-cloud', k) === normalized
        );
        if (exists) return prev;
        return { ...prev, enabledCloudModels: [...list, normalized] };
      });
    }

    if (!activeConversationId) {
      setDraftChatConfig(buildDraftConfigFromDefaultAi(profilesRef.current, saved));
    }

    setDefaultAiToast(true);
    if (defaultAiToastTimerRef.current !== null) {
      window.clearTimeout(defaultAiToastTimerRef.current);
    }
    defaultAiToastTimerRef.current = window.setTimeout(() => {
      setDefaultAiToast(false);
      defaultAiToastTimerRef.current = null;
    }, 2000);
  };

  const handleClearDefaultAi = () => {
    clearDefaultAi();
    setDefaultAi(null);
    setDefaultAiToast(false);
    if (!activeConversationId) {
      setDraftChatConfig(null);
    }
  };

  const handleUpdateVisionTarget = (provider: string, model: string) => {
    visionWasExplicitlySavedRef.current = true;
    setVisionTarget(saveVisionTarget(provider, model));
  };

  const runGeneration = async (
    conversationId: string,
    conversationTitle: string,
    rawHistoryForRequest: ChatMessage[],
    assistantMessageId: string,
    options?: {
      profileOverride?: EngineProfile;
      isOneTimeModelOverride?: boolean;
      conversationBaseProfile?: {
        id: string;
        selectedModel: string;
        temperature: number;
        numCtx: number;
      };
      forceImage?: boolean;
      thinkingModeOverride?: ThinkingMode;
      forceResolvedThinking?: ResolvedThinkingTier;
      forceThinkingDepth?: ThinkingDepth;
      routedBy?: ThinkingRoutedBy;
      userMessageForTurn?: ChatMessage;
      wasNewConversation?: boolean;
    }
  ) => {
    const controller = new AbortController();
    abortControllerRef.current = controller;
    activeStreamingMsgIdRef.current = assistantMessageId;
    const turnUserMessage =
      options?.userMessageForTurn ??
      (activeTurnRef.current?.conversationId === conversationId &&
      activeTurnRef.current?.assistantMessageId === assistantMessageId
        ? activeTurnRef.current.userMessage
        : undefined);
    if (turnUserMessage) {
      activeTurnRef.current = {
        conversationId,
        userMessage: turnUserMessage,
        assistantMessageId,
      };
      protectedTurnUserMsgsRef.current.set(turnUserMessage.id, {
        conversationId,
        userMessage: turnUserMessage,
        assistantMessageId,
      });
    }
    setIsGenerating(true);

    const targetProfile = options?.profileOverride ?? activeProfile;
    const forceImage = options?.forceImage;
    let activeUsedModel = forceImage
      ? 'gemini-3.1-flash-lite-image'
      : targetProfile.selectedModel;
    if (
      targetProfile.provider === 'none' ||
      targetProfile.id === 'none' ||
      activeUsedModel === 'none'
    ) {
      if (abortControllerRef.current === controller) {
        setIsGenerating(false);
        abortControllerRef.current = null;
        activeStreamingMsgIdRef.current = null;
        activeTurnRef.current = null;
      }
      releaseProtectedTurnUserMsg(turnUserMessage?.id);
      return;
    }
    const isImageModel =
      Boolean(forceImage) ||
      activeUsedModel === 'gemini-3.1-flash-lite-image' ||
      activeUsedModel === 'gemini-nano-banana-2.1';

    const parsedCloudTarget =
      targetProfile.provider === 'gemini' ? parseCloudModelKey(activeUsedModel) : null;
    const isDirectGeminiCall =
      targetProfile.provider === 'gemini' && parsedCloudTarget?.provider === 'gemini';
    const cloudMetaForRun =
      targetProfile.provider === 'gemini'
        ? getCloudModelCatalogItem(activeUsedModel, settingsRef.current.customCloudModels)
        : null;

    const activeUid = cloudUser?.uid ?? null;
    let accumulatedAttachments: Attachment[] = [];

    let convAtStart = conversationsRef.current.find((c) => c.id === conversationId);
    let workingHistoryForRequest = rawHistoryForRequest;
    const convMemory = convAtStart?.memory ?? createDefaultMemory();
    const archiveAllowedForRun = allowArchiveAccessRef.current;

    // Lazy Archive: only fetch missing older Firestore messages if Archive is ON
    // AND the user prompt specifically references older unloaded history.
    if (archiveAllowedForRun && convAtStart && hasUnloadedCloudHistory(convAtStart)) {
      const lastUserText =
        [...workingHistoryForRequest].reverse().find((m) => m.role === 'user')?.content ?? '';
      const demand = analyzeArchiveRecallDemand(
        lastUserText,
        workingHistoryForRequest,
        convMemory
      );
      if (demand.needsRemoteLoad) {
        const refreshedConv = await loadMissingArchiveForRecall(conversationId, {
          targetFromMsgIndex: demand.targetFromMsgIndex,
          desiredOlderCount: demand.desiredOlderCount,
        });
        if (refreshedConv) {
          convAtStart = refreshedConv;
          workingHistoryForRequest = refreshedConv.messages.filter(
            (m) => m.type !== 'system_notice' && !m.isError && m.id !== assistantMessageId
          );
        }
      }
    }

    const preserveBaseOffsetForRun = hasUnloadedCloudHistory(convAtStart);
    const {
      effectiveSystemPrompt,
      apiMessages,
      archivedMessages,
      recalledNotice,
      recalledRange: initialRecalledRange,
      memoryBlocksUsed,
      memoryBlocks,
    } = buildMemoryPayload(
      workingHistoryForRequest,
      settingsRef.current.systemPrompt,
      convMemory,
      {
        allowProactiveRecall: archiveAllowedForRun,
        allowArchiveAccess: archiveAllowedForRun,
        preserveBaseOffset: preserveBaseOffsetForRun,
        hasRemoteArchivedMessages: archiveAllowedForRun && preserveBaseOffsetForRun,
      }
    );

    const mergeRecalledRanges = (
      prev: RecalledRangeMetadata | undefined,
      next: RecalledRangeMetadata
    ): RecalledRangeMetadata => {
      if (!prev) return next;
      const fromMsgIndex = Math.min(prev.fromMsgIndex, next.fromMsgIndex);
      const toMsgIndex = Math.max(prev.toMsgIndex, next.toMsgIndex);
      const isDisjoint =
        next.fromMsgIndex > prev.toMsgIndex || prev.fromMsgIndex > next.toMsgIndex;
      const count = isDisjoint
        ? prev.count + next.count
        : Math.min(toMsgIndex - fromMsgIndex + 1, Math.max(prev.count, next.count));
      const reason =
        [prev.reason, next.reason]
          .filter((r): r is string => Boolean(r && r.trim()))
          .filter((v, i, arr) => arr.indexOf(v) === i)
          .join(' · ') || undefined;
      return {
        count,
        fromMsgIndex,
        toMsgIndex,
        ...(reason ? { reason } : {}),
      };
    };

    let activeRecalledRange: RecalledRangeMetadata | undefined = initialRecalledRange;

    const effectiveThinkingMode: ThinkingMode =
      options?.thinkingModeOverride ??
      convAtStart?.thinkingMode ??
      settingsRef.current.thinkingMode ??
      'auto';

    let resolvedThinking: ResolvedThinkingTier | undefined;
    let thinkingRoutedBy: ThinkingRoutedBy | undefined = options?.routedBy;
    let thinkingDepthToSend: ThinkingDepth = settingsRef.current.thinkingLevel;

    const updateMsgState = (updater: (m: ChatMessage) => ChatMessage) => {
      const applyUpdateToConv = (c: Conversation): Conversation => {
        if (c.id !== conversationId) return c;
        const mapped = c.messages.map((m) => (m.id === assistantMessageId ? updater(m) : m));
        const safeguarded = ensureProtectedTurnMessagesForConv(c, mapped, {
          userMessage: turnUserMessage,
          assistantMessageId,
        });
        return {
          ...c,
          messages: safeguarded,
          messageCount: Math.max(c.messageCount ?? 0, safeguarded.length),
        };
      };
      conversationsRef.current = conversationsRef.current.map(applyUpdateToConv);
      setConversations((prev) => prev.map(applyUpdateToConv));
    };

    const isSimpleRun = settingsRef.current.uiMode === 'simple';

    if (initialRecalledRange) {
      updateMsgState((m) => ({
        ...m,
        recalledRange: initialRecalledRange,
      }));
    }

    if (recalledNotice && !isSimpleRun) {
      updateMsgState((m) => ({
        ...m,
        activitySteps: [
          ...(m.activitySteps ?? []),
          {
            id: 'memory-recall',
            label: recalledNotice,
            status: 'done',
          },
        ],
      }));
    }

    if (
      targetProfile.provider === 'gemini' &&
      !isImageModel &&
      cloudMetaForRun?.supportsThinking
    ) {
      if (options?.forceResolvedThinking) {
        resolvedThinking = options.forceResolvedThinking;
        thinkingRoutedBy = options.routedBy ?? 'escalated';
        thinkingDepthToSend =
          options.forceThinkingDepth ??
          mapTierToThinkingDepth(resolvedThinking, activeUsedModel);
      } else if (effectiveThinkingMode === 'auto') {
        if (isDirectGeminiCall && cloudHealth.geminiConfigured && !isSimpleRun) {
          const realOnly = rawHistoryForRequest.filter(
            (m) => m.type !== 'system_notice' && !m.isError
          );
          const lastUserMsg = [...realOnly].reverse().find((m) => m.role === 'user');
          const lastUserIdx = lastUserMsg ? realOnly.lastIndexOf(lastUserMsg) : -1;
          const prevAssistantMsg =
            lastUserIdx > 0
              ? [...realOnly.slice(0, lastUserIdx)]
                  .reverse()
                  .find((m) => m.role === 'assistant')
              : undefined;

          updateMsgState((m) => ({
            ...m,
            statusText: t('app.statusRouterChecking'),
            activitySteps: [
              ...(m.activitySteps ?? []),
              {
                id: 'auto-route',
                label: t('app.statusRouterChecking'),
                status: 'active',
              },
            ],
          }));

          const routed = await classifyThinkingRoute({
            userMessage: lastUserMsg?.content ?? '',
            lastAssistantMessage: prevAssistantMsg?.content ?? '',
            utilityModel: settingsRef.current.utilityModel,
            signal: controller.signal,
          });

          if (controller.signal.aborted) {
            if (abortControllerRef.current === controller) {
              setIsGenerating(false);
              abortControllerRef.current = null;
              activeStreamingMsgIdRef.current = null;
              activeTurnRef.current = null;
            }
            updateMsgState((m) => {
              const hasOutput = Boolean(
                m.content.trim() || (m.attachments && m.attachments.length > 0)
              );
              return hasOutput
                ? { ...m, statusText: undefined, activitySteps: undefined, startedAt: undefined }
                : {
                    ...m,
                    content:
                      m.isError && m.content.trim()
                        ? m.content
                        : t('messageList.stoppedBeforeOutput'),
                    isError: true,
                    statusText: undefined,
                    activitySteps: undefined,
                    startedAt: undefined,
                  };
            });
            return;
          }

          resolvedThinking = routed.tier;
          thinkingRoutedBy = 'auto';
          thinkingDepthToSend = mapTierToThinkingDepth(resolvedThinking, activeUsedModel);

          const shortTierLabel = formatResolvedThinkingShort(resolvedThinking, activeUsedModel, language);
          updateMsgState((m) => ({
            ...m,
            activitySteps: (m.activitySteps ?? []).map((s) =>
              s.id === 'auto-route'
                ? {
                    ...s,
                    label: t('modal.app.autoRouterStep', {
                      thinking: t('app.thinkingPrefix'),
                      tier: shortTierLabel,
                    }),
                    detail: routed.modelUsed,
                    status: 'done' as const,
                  }
                : s
            ),
          }));
        } else {
          resolvedThinking =
            cloudMetaForRun.defaultThinkingMode && cloudMetaForRun.defaultThinkingMode !== 'auto'
              ? cloudMetaForRun.defaultThinkingMode
              : 'medium';
          thinkingRoutedBy = 'auto';
          thinkingDepthToSend = mapTierToThinkingDepth(resolvedThinking, activeUsedModel);
        }
      } else {
        resolvedThinking = effectiveThinkingMode;
        thinkingRoutedBy = 'manual';
        const isExplicitLow =
          effectiveThinkingMode === 'off_min' &&
          Boolean(
            lowThinkingByConvRef.current[conversationId] ?? lowThinkingByConvRef.current.__draft__
          );
        thinkingDepthToSend =
          effectiveThinkingMode === 'off_min'
            ? isExplicitLow
              ? 'LOW'
              : 'MINIMAL'
            : mapTierToThinkingDepth(resolvedThinking, activeUsedModel);
      }
    }

    const effectiveWebEnabled = localWebEnabledRef.current;
    const activeWebDepth = webSearchDepthRef.current;
    const webDepthDirective = !effectiveWebEnabled
      ? ''
      : activeWebDepth === 'deep'
      ? '[Web-Recherche-Stufe: TIEF – Führe eine umfassende Tiefenrecherche durch, prüfe mehrere Quellen sowie Hintergründe und belege Details sorgfältig.]'
      : activeWebDepth === 'thorough'
      ? '[Web-Recherche-Stufe: GRÜNDLICH – Gleiche Fakten sorgfältig über mehrere Quellen ab und antworte fundiert.]'
      : '[Web-Recherche-Stufe: SCHNELL – Prüfe zügig die wichtigsten aktuellen Fakten und fasse sie präzise zusammen.]';
    const systemPromptForRun = webDepthDirective
      ? `${effectiveSystemPrompt}\n\n${webDepthDirective}`
      : effectiveSystemPrompt;

    await streamChatCompletion({
      profile: targetProfile,
      model: activeUsedModel,
      messages: apiMessages,
      archivedMessages,
      memoryBlocks,
      allowArchiveAccess: archiveAllowedForRun,
      onLoadArchiveMessages:
        archiveAllowedForRun && hasUnloadedCloudHistory(convAtStart)
          ? async (args) => {
              const targetIdx =
                typeof args?.fromMsgIndex === 'number' ? args.fromMsgIndex : undefined;
              const desiredCount =
                typeof args?.lastCount === 'number' ? args.lastCount : undefined;
              const reloadedConv = await loadMissingArchiveForRecall(conversationId, {
                targetFromMsgIndex: targetIdx,
                desiredOlderCount: desiredCount,
              });
              if (!reloadedConv) return archivedMessages;
              const rebuilt = buildMemoryPayload(
                reloadedConv.messages.filter(
                  (m) => m.type !== 'system_notice' && !m.isError && m.id !== assistantMessageId
                ),
                settingsRef.current.systemPrompt,
                reloadedConv.memory ?? convMemory,
                {
                  allowProactiveRecall: false,
                  allowArchiveAccess: true,
                  preserveBaseOffset: hasUnloadedCloudHistory(reloadedConv),
                }
              );
              return rebuilt.archivedMessages;
            }
          : undefined,
      systemPrompt: systemPromptForRun,
      thinkingLevel: thinkingDepthToSend,
      forceImage,
      webSearchEnabled: effectiveWebEnabled,
      localWebSearch: !isDirectGeminiCall && effectiveWebEnabled,
      signal: controller.signal,
      callbacks: {
        onStatus: (statusText) => {
          updateMsgState((m) => ({ ...m, statusText }));
        },
        onRecall: (range) => {
          activeRecalledRange = mergeRecalledRanges(activeRecalledRange, range);
          updateMsgState((m) => ({ ...m, recalledRange: activeRecalledRange }));
        },
        onStep: (incomingStep: ActivityStep) => {
          updateMsgState((m) => {
            const existing = m.activitySteps ?? [];
            const idx = existing.findIndex((s) => s.id === incomingStep.id);
            let nextSteps: ActivityStep[];
            if (idx >= 0) {
              nextSteps = existing.map((s, i) => (i === idx ? incomingStep : s));
            } else {
              nextSteps = [
                ...existing.map((s) =>
                  incomingStep.status === 'active' && s.status === 'active'
                    ? { ...s, status: 'done' as const }
                    : s
                ),
                incomingStep,
              ];
            }
            return { ...m, activitySteps: nextSteps };
          });
        },
        onModelChange: (newModel) => {
          activeUsedModel = newModel;
          const updatedSender = resolveAssistantSenderInfo(
            targetProfile,
            newModel,
            settingsRef.current.customCloudModels
          );
          updateMsgState((m) => ({
            ...m,
            modelLabel: newModel,
            ...updatedSender,
          }));
        },
        onImage: (imageAttachment) => {
          accumulatedAttachments = [...accumulatedAttachments, imageAttachment];
          const nowImg = Date.now();
          const applyImageUpdate = (c: Conversation): Conversation => {
            if (c.id !== conversationId) return c;
            const mapped = c.messages.map((m) =>
              m.id === assistantMessageId
                ? {
                    ...m,
                    attachments: [...(m.attachments ?? []), imageAttachment],
                  }
                : m
            );
            const safeguarded = ensureProtectedTurnMessagesForConv(c, mapped, {
              userMessage: turnUserMessage,
              assistantMessageId,
            });
            return {
              ...c,
              updatedAt: nowImg,
              messages: safeguarded,
              messageCount: Math.max(c.messageCount ?? 0, safeguarded.length),
            };
          };
          conversationsRef.current = conversationsRef.current.map(applyImageUpdate);
          setConversations((prev) => prev.map(applyImageUpdate));
        },
        onToken: (accumulatedText) => {
          const sanitizedText = stripLeadingAssistantPrefixes(accumulatedText);
          const nowTok = Date.now();
          const applyTokenUpdate = (c: Conversation): Conversation => {
            if (c.id !== conversationId) return c;
            const mapped = c.messages.map((m) =>
              m.id === assistantMessageId ? { ...m, content: sanitizedText } : m
            );
            const safeguarded = ensureProtectedTurnMessagesForConv(c, mapped, {
              userMessage: turnUserMessage,
              assistantMessageId,
            });
            return {
              ...c,
              updatedAt: nowTok,
              messages: safeguarded,
            };
          };
          conversationsRef.current = conversationsRef.current.map(applyTokenUpdate);
          setConversations((prev) => prev.map(applyTokenUpdate));
        },
        onComplete: (finalText, metrics) => {
          if (abortControllerRef.current === controller) {
            setIsGenerating(false);
            abortControllerRef.current = null;
            activeStreamingMsgIdRef.current = null;
            activeTurnRef.current = null;
          }
          const wasAborted = controller.signal.aborted;
          const existingConv = conversationsRef.current.find((c) => c.id === conversationId);
          const existingAssistant = existingConv?.messages.find((m) => m.id === assistantMessageId);
          if (wasAborted && !existingAssistant) {
            releaseProtectedTurnUserMsg(turnUserMessage?.id);
            return;
          }
          const finalAtts =
            accumulatedAttachments.length > 0
              ? accumulatedAttachments
              : existingAssistant?.attachments;
          const generatedImage = Boolean(
            (finalAtts ?? []).some((a) => Boolean(a?.mimeType?.startsWith('image/')))
          );

          const rawFinalText = stripLeadingAssistantPrefixes(
            finalText || existingAssistant?.content || ''
          );
          const hasAnyOutput = Boolean(
            rawFinalText.trim() || (finalAtts && finalAtts.length > 0)
          );

          if (wasAborted && !hasAnyOutput) {
            const abortSender = resolveAssistantSenderInfo(
              targetProfile,
              activeUsedModel,
              settingsRef.current.customCloudModels
            );
            const stoppedMsg: ChatMessage = {
              ...(existingAssistant ?? {
                id: assistantMessageId,
                role: 'assistant' as const,
                type: 'chat' as const,
                content: '',
                createdAt: Date.now(),
              }),
              ...abortSender,
              content:
                existingAssistant?.isError && existingAssistant.content.trim()
                  ? existingAssistant.content
                  : t('messageList.stoppedBeforeOutput'),
              isError: true,
              statusText: undefined,
              activitySteps: undefined,
              startedAt: undefined,
            };
            const applyAbortedEmptyUpdate = (c: Conversation): Conversation => {
              if (c.id !== conversationId) return c;
              const hasAst = c.messages.some((m) => m.id === assistantMessageId);
              const mapped = hasAst
                ? c.messages.map((m) => (m.id === assistantMessageId ? stoppedMsg : m))
                : [...c.messages, stoppedMsg];
              const safeguarded = ensureProtectedTurnMessagesForConv(c, mapped, {
                userMessage: turnUserMessage,
                assistantMessageId,
              });
              return {
                ...c,
                messages: safeguarded,
                messageCount: Math.max(c.messageCount ?? 0, safeguarded.length),
              };
            };
            conversationsRef.current = conversationsRef.current.map(applyAbortedEmptyUpdate);
            setConversations((prev) => prev.map(applyAbortedEmptyUpdate));
            releaseProtectedTurnUserMsg(turnUserMessage?.id);
            return;
          }

          const opens = (rawFinalText.match(/<think>/g) ?? []).length;
          const closes = (rawFinalText.match(/<\/think>/g) ?? []).length;
          const completedContent =
            wasAborted && opens > closes ? `${rawFinalText}\n</think>` : rawFinalText;

          const enrichedMetrics = {
            ...(metrics ?? {}),
            ...(resolvedThinking
              ? {
                  thinkingMode: effectiveThinkingMode,
                  resolvedThinking,
                  thinkingRoutedBy,
                }
              : {}),
            ...(convMemory.enabled ? { memoryBlocksUsed } : {}),
          };

          const completedSender = resolveAssistantSenderInfo(
            targetProfile,
            activeUsedModel,
            settingsRef.current.customCloudModels
          );
          const finalRecalledRange = activeRecalledRange ?? existingAssistant?.recalledRange;
          const completedMessage: ChatMessage = {
            ...(existingAssistant ?? {
              id: assistantMessageId,
              role: 'assistant' as const,
              type: 'chat' as const,
              content: '',
              createdAt: Date.now(),
            }),
            ...completedSender,
            content: completedContent,
            attachments: finalAtts,
            statusText: undefined,
            activitySteps: undefined,
            startedAt: undefined,
            metrics: enrichedMetrics,
            modelLabel: activeUsedModel,
            ...(finalRecalledRange ? { recalledRange: finalRecalledRange } : {}),
          };

          const nowComplete = Date.now();
          const baseMessages =
            existingConv?.messages ?? [...workingHistoryForRequest, completedMessage];
          const hasAssistantInBase = baseMessages.some((m) => m.id === assistantMessageId);
          const rawNextMsgs = hasAssistantInBase
            ? baseMessages.map((m) => (m.id === assistantMessageId ? completedMessage : m))
            : [...baseMessages, completedMessage];
          const preserveOffset = hasUnloadedCloudHistory(existingConv);
          const safeguardedBeforeIndex = ensureProtectedTurnMessagesForConv(
            existingConv,
            rawNextMsgs,
            { userMessage: turnUserMessage, assistantMessageId },
            preserveOffset
          );
          const nextMsgs = ensureMessageIndices(safeguardedBeforeIndex, {
            preserveBaseOffset: preserveOffset,
          });
          const messageToPersist =
            nextMsgs.find((m) => m.id === assistantMessageId) ?? completedMessage;
          const updatedMsgCount = Math.max(existingConv?.messageCount ?? 0, nextMsgs.length);
          const updatedConvSnapshot: Conversation | undefined = existingConv
            ? {
                ...existingConv,
                updatedAt: nowComplete,
                hasImages: existingConv.hasImages || generatedImage || undefined,
                messageCount: updatedMsgCount,
                messages: nextMsgs,
              }
            : undefined;

          if (updatedConvSnapshot) {
            conversationsRef.current = conversationsRef.current.map((c) =>
              c.id === conversationId ? updatedConvSnapshot : c
            );
          }

          setConversations((prev) =>
            prev.map((c) => {
              if (c.id !== conversationId) return c;
              const cPreserveOffset = hasUnloadedCloudHistory(c);
              const cHasAst = c.messages.some((m) => m.id === assistantMessageId);
              const cMapped = cHasAst
                ? c.messages.map((m) => (m.id === assistantMessageId ? messageToPersist : m))
                : [...c.messages, messageToPersist];
              const cSafeguarded = ensureProtectedTurnMessagesForConv(
                c,
                cMapped,
                { userMessage: turnUserMessage, assistantMessageId },
                cPreserveOffset
              );
              const mergedNext = ensureMessageIndices(cSafeguarded, {
                preserveBaseOffset: cPreserveOffset,
              });
              return {
                ...c,
                updatedAt: nowComplete,
                hasImages: c.hasImages || generatedImage || undefined,
                messageCount: Math.max(c.messageCount ?? 0, mergedNext.length),
                messages: mergedNext,
              };
            })
          );

          const boundP2PConvIdForAi = p2pSync.getBoundConversationId();
          if (boundP2PConvIdForAi && conversationId === boundP2PConvIdForAi) {
            void p2pSync.sendChatMessage(messageToPersist, {
              conversationId,
              conversationTitle: existingConv?.title || conversationTitle,
            });
          }

          if (activeUid) {
            const alreadySavedOnStop = stoppedSavedMsgIdsRef.current.delete(assistantMessageId);
            const assistantIdx = nextMsgs.findIndex((m) => m.id === assistantMessageId);
            const precedingUserMsg =
              (turnUserMessage
                ? nextMsgs.find((m) => m.id === turnUserMessage.id) ?? turnUserMessage
                : undefined) ??
              [...(assistantIdx >= 0 ? nextMsgs.slice(0, assistantIdx) : nextMsgs)]
                .reverse()
                .find((m) => m.role === 'user' && m.type !== 'system_notice');
            const convMetaForCloud = {
              id: conversationId,
              title: existingConv?.title || conversationTitle,
              profileId: options?.isOneTimeModelOverride
                ? existingConv?.profileId ??
                  options.conversationBaseProfile?.id ??
                  targetProfile.id
                : targetProfile.id,
              modelOverride: options?.isOneTimeModelOverride
                ? existingConv?.modelOverride ??
                  options.conversationBaseProfile?.selectedModel ??
                  activeUsedModel
                : activeUsedModel,
              temperatureOverride: options?.isOneTimeModelOverride
                ? existingConv?.temperatureOverride ??
                  options.conversationBaseProfile?.temperature ??
                  targetProfile.temperature
                : targetProfile.temperature,
              numCtxOverride: options?.isOneTimeModelOverride
                ? existingConv?.numCtxOverride ??
                  options.conversationBaseProfile?.numCtx ??
                  targetProfile.numCtx
                : targetProfile.numCtx,
              thinkingMode: existingConv?.thinkingMode ?? effectiveThinkingMode,
              memory: existingConv?.memory,
              category: existingConv?.category,
              messageCount: updatedMsgCount,
              hasImages: existingConv?.hasImages || generatedImage,
              hasDocuments: existingConv?.hasDocuments,
              _rawEncryptedTitle: existingConv?._rawEncryptedTitle,
              _rawEncryptedPreview: existingConv?._rawEncryptedPreview,
              _rawEncryptedMemory: existingConv?._rawEncryptedMemory,
            };

            enqueueCloudWrite(async () => {
              try {
                // Fix B: Beide Turn-Nachrichten (User + Assistant) atomar nacheinander absichern,
                // damit die gesendete User-Nachricht selbst bei Fehlern/Races niemals verloren geht.
                if (precedingUserMsg && !isE2EELockedPlaceholder(precedingUserMsg.content)) {
                  await saveTurnMessageToCloud({
                    uid: activeUid,
                    conversation: {
                      ...convMetaForCloud,
                      messageCount: Math.max(1, updatedMsgCount - 1),
                    },
                    isNewConversation: Boolean(options?.wasNewConversation),
                    message: precedingUserMsg,
                    isNewMessage: true,
                  });
                }
                await saveTurnMessageToCloud({
                  uid: activeUid,
                  conversation: convMetaForCloud,
                  isNewConversation: false,
                  message: messageToPersist,
                  isNewMessage: !alreadySavedOnStop,
                });
                pendingLocalIdsRef.current.delete(conversationId);
              } finally {
                releaseProtectedTurnUserMsg(precedingUserMsg?.id ?? turnUserMessage?.id);
              }
            });
          } else {
            releaseProtectedTurnUserMsg(turnUserMessage?.id);
          }

          if (!wasAborted && settingsRef.current.autoSpeak) {
            speakText(messageToPersist);
          }

          if (!wasAborted && convMemory.enabled) {
            void maybeCompressMemory(conversationId, updatedConvSnapshot);
          }
        },
        onError: (errorMessage) => {
          if (abortControllerRef.current === controller) {
            setIsGenerating(false);
            abortControllerRef.current = null;
            activeStreamingMsgIdRef.current = null;
            activeTurnRef.current = null;
          }
          const existingConv = conversationsRef.current.find((c) => c.id === conversationId);
          const existingAssistant = existingConv?.messages.find((m) => m.id === assistantMessageId);
          if (controller.signal.aborted && !existingAssistant) {
            releaseProtectedTurnUserMsg(turnUserMessage?.id);
            return;
          }
          const errorSender = resolveAssistantSenderInfo(
            targetProfile,
            activeUsedModel,
            settingsRef.current.customCloudModels
          );
          const errorMsgObj: ChatMessage = {
            ...(existingAssistant ?? {
              id: assistantMessageId,
              role: 'assistant' as const,
              type: 'chat' as const,
              content: '',
              createdAt: Date.now(),
            }),
            ...errorSender,
            content: errorMessage,
            statusText: undefined,
            activitySteps: undefined,
            startedAt: undefined,
            isError: true,
          };

          const nowErr = Date.now();
          const errBaseMessages =
            existingConv?.messages ?? [...workingHistoryForRequest, errorMsgObj];
          const errHasAst = errBaseMessages.some((m) => m.id === assistantMessageId);
          const errRawMsgs = errHasAst
            ? errBaseMessages.map((m) => (m.id === assistantMessageId ? errorMsgObj : m))
            : [...errBaseMessages, errorMsgObj];
          const errPreserveOffset = hasUnloadedCloudHistory(existingConv);
          const errSafeguarded = ensureMessageIndices(
            ensureProtectedTurnMessagesForConv(
              existingConv,
              errRawMsgs,
              { userMessage: turnUserMessage, assistantMessageId },
              errPreserveOffset
            ),
            { preserveBaseOffset: errPreserveOffset }
          );
          const errMsgToPersist =
            errSafeguarded.find((m) => m.id === assistantMessageId) ?? errorMsgObj;
          const errUpdatedCount = Math.max(existingConv?.messageCount ?? 0, errSafeguarded.length);

          conversationsRef.current = conversationsRef.current.map((c) =>
            c.id === conversationId
              ? {
                  ...c,
                  updatedAt: nowErr,
                  messageCount: errUpdatedCount,
                  messages: errSafeguarded,
                }
              : c
          );

          setConversations((prev) =>
            prev.map((c) => {
              if (c.id !== conversationId) return c;
              const cPreserveOffset = hasUnloadedCloudHistory(c);
              const cHasAst = c.messages.some((m) => m.id === assistantMessageId);
              const cMapped = cHasAst
                ? c.messages.map((m) => (m.id === assistantMessageId ? errMsgToPersist : m))
                : [...c.messages, errMsgToPersist];
              const cSafeguarded = ensureMessageIndices(
                ensureProtectedTurnMessagesForConv(
                  c,
                  cMapped,
                  { userMessage: turnUserMessage, assistantMessageId },
                  cPreserveOffset
                ),
                { preserveBaseOffset: cPreserveOffset }
              );
              return {
                ...c,
                updatedAt: nowErr,
                messageCount: Math.max(c.messageCount ?? 0, cSafeguarded.length),
                messages: cSafeguarded,
              };
            })
          );

          if (activeUid) {
            const msgCount = errUpdatedCount || apiMessages.length + 1;
            const errIdx = errSafeguarded.findIndex((m) => m.id === assistantMessageId);
            const precedingUserMsg =
              (turnUserMessage
                ? errSafeguarded.find((m) => m.id === turnUserMessage.id) ?? turnUserMessage
                : undefined) ??
              [...(errIdx >= 0 ? errSafeguarded.slice(0, errIdx) : errSafeguarded)]
                .reverse()
                .find((m) => m.role === 'user' && m.type !== 'system_notice');
            const errConvMeta = {
              id: conversationId,
              title: existingConv?.title || conversationTitle,
              profileId: options?.isOneTimeModelOverride
                ? existingConv?.profileId ??
                  options.conversationBaseProfile?.id ??
                  targetProfile.id
                : targetProfile.id,
              modelOverride: options?.isOneTimeModelOverride
                ? existingConv?.modelOverride ??
                  options.conversationBaseProfile?.selectedModel ??
                  activeUsedModel
                : activeUsedModel,
              temperatureOverride: options?.isOneTimeModelOverride
                ? existingConv?.temperatureOverride ??
                  options.conversationBaseProfile?.temperature ??
                  targetProfile.temperature
                : targetProfile.temperature,
              numCtxOverride: options?.isOneTimeModelOverride
                ? existingConv?.numCtxOverride ??
                  options.conversationBaseProfile?.numCtx ??
                  targetProfile.numCtx
                : targetProfile.numCtx,
              thinkingMode: existingConv?.thinkingMode ?? effectiveThinkingMode,
              memory: existingConv?.memory,
              category: existingConv?.category,
              messageCount: msgCount,
              _rawEncryptedTitle: existingConv?._rawEncryptedTitle,
              _rawEncryptedPreview: existingConv?._rawEncryptedPreview,
              _rawEncryptedMemory: existingConv?._rawEncryptedMemory,
            };
            enqueueCloudWrite(async () => {
              try {
                if (precedingUserMsg && !isE2EELockedPlaceholder(precedingUserMsg.content)) {
                  await saveTurnMessageToCloud({
                    uid: activeUid,
                    conversation: {
                      ...errConvMeta,
                      messageCount: Math.max(1, msgCount - 1),
                    },
                    isNewConversation: Boolean(options?.wasNewConversation),
                    message: precedingUserMsg,
                    isNewMessage: true,
                  });
                }
                await saveTurnMessageToCloud({
                  uid: activeUid,
                  conversation: errConvMeta,
                  isNewConversation: false,
                  message: errMsgToPersist,
                  isNewMessage: true,
                });
                pendingLocalIdsRef.current.delete(conversationId);
              } finally {
                releaseProtectedTurnUserMsg(precedingUserMsg?.id ?? turnUserMessage?.id);
              }
            });
          } else {
            releaseProtectedTurnUserMsg(turnUserMessage?.id);
          }
        },
      },
    });
  };

  const handleSend = (
    text: string,
    attachments: Attachment[],
    options?: { forceImage?: boolean; oneTimeProfile?: EngineProfile }
  ) => {
    pendingUserActionScrollRef.current = true;
    const now = Date.now();
    const existingHighestIndex = activeConversation
      ? activeConversation.messages
          .filter((m) => m.type !== 'system_notice')
          .reduce(
            (max, m, idx) =>
              Math.max(max, typeof m.msgIndex === 'number' ? m.msgIndex : idx + 1),
            0
          )
      : 0;
    const nextUserIndex = existingHighestIndex + 1;
    const nextAssistantIndex = existingHighestIndex + 2;

    const currentUserProfile = userProfileRef.current;
    const requestProfile = options?.oneTimeProfile ?? activeProfile;
    const noAiActive =
      requestProfile.provider === 'none' ||
      requestProfile.id === 'none' ||
      requestProfile.selectedModel === 'none';

    const isBoundConferenceChat = Boolean(
      activeConversation &&
        p2pSync.getBoundConversationId() &&
        activeConversation.id === p2pSync.getBoundConversationId()
    );

    const userMessage: ChatMessage = {
      id: `u-${now}`,
      role: 'user',
      type: 'chat',
      msgIndex: nextUserIndex,
      content: text,
      attachments: attachments.length > 0 ? attachments : undefined,
      senderName: currentUserProfile.userName,
      senderAvatar: currentUserProfile.userAvatar,
      ...(isBoundConferenceChat ? { senderDeviceId: matrixelDeviceId } : {}),
      createdAt: now,
    };

    const turnHasImage = Boolean(
      (!noAiActive && options?.forceImage) ||
        attachments.some((a) => a.mimeType.startsWith('image/'))
    );
    const turnHasDoc = Boolean(
      attachments.some((a) => !a.mimeType.startsWith('image/'))
    );

    if (noAiActive) {
      let targetConversationId = activeConversationId;
      const targetTitle =
        activeConversation?.title ??
        makeTitleFromPrompt(text || attachments[0]?.name || t('common.untitled'), t('common.untitled'));
      let isNewConversation = false;
      let nextMessageCount = 1;
      const isFirstOnExisting = Boolean(activeConversation && activeConversation.messages.length === 0);
      const effectiveTitle = isFirstOnExisting
        ? makeTitleFromPrompt(text || attachments[0]?.name || t('common.untitled'), t('common.untitled'))
        : targetTitle;

      if (!activeConversation) {
        const newId = `chat-${now}`;
        targetConversationId = newId;
        isNewConversation = true;
        nextMessageCount = 1;
        if (cloudUser) {
          protectedTurnUserMsgsRef.current.set(userMessage.id, {
            conversationId: newId,
            userMessage,
          });
        }
        const newConv: Conversation = {
          id: newId,
          title: effectiveTitle,
          updatedAt: now,
          messages: [userMessage],
          profileId: 'none',
          modelOverride: 'none',
          temperatureOverride: 0.7,
          numCtxOverride: 0,
          category: draftCategory,
          messageCount: nextMessageCount,
          hasImages: turnHasImage || undefined,
          hasDocuments: turnHasDoc || undefined,
        };
        pendingLocalIdsRef.current.add(newId);
        conversationsRef.current = [newConv, ...conversationsRef.current];
        setConversations((prev) => [newConv, ...prev]);
        setActiveConversationId(newId);
        setDraftCategory(undefined);
      } else {
        if (cloudUser) {
          protectedTurnUserMsgsRef.current.set(userMessage.id, {
            conversationId: activeConversation.id,
            userMessage,
          });
        }
        const nextMsgs = [...activeConversation.messages, userMessage];
        nextMessageCount = Math.max(
          (activeConversation.messageCount ?? 0) + 1,
          nextMsgs.length
        );
        const nextExistingConv: Conversation = {
          ...activeConversation,
          title: effectiveTitle,
          updatedAt: now,
          profileId: 'none',
          modelOverride: 'none',
          messageCount: nextMessageCount,
          hasImages: activeConversation.hasImages || turnHasImage || undefined,
          hasDocuments: activeConversation.hasDocuments || turnHasDoc || undefined,
          messages: nextMsgs,
        };
        conversationsRef.current = conversationsRef.current.map((c) =>
          c.id === activeConversation.id ? nextExistingConv : c
        );
        setConversations((prev) =>
          prev.map((c) => {
            if (c.id !== activeConversation.id) return c;
            const withoutDup = c.messages.filter((m) => m.id !== userMessage.id);
            const mergedMsgs = [...withoutDup, userMessage];
            return {
              ...c,
              title: isFirstOnExisting ? effectiveTitle : c.title,
              updatedAt: now,
              profileId: 'none',
              modelOverride: 'none',
              messageCount: Math.max((c.messageCount ?? 0) + 1, mergedMsgs.length),
              hasImages: c.hasImages || turnHasImage || undefined,
              hasDocuments: c.hasDocuments || turnHasDoc || undefined,
              messages: mergedMsgs,
            };
          })
        );
      }

      if (targetConversationId) {
        persistDeviceChatConfig(targetConversationId, {
          profileId: 'none',
          modelOverride: 'none',
          temperatureOverride: 0.7,
          numCtxOverride: 0,
        });
      }

      const boundP2PConvIdNoAi = p2pSync.getBoundConversationId();
      if (boundP2PConvIdNoAi && targetConversationId === boundP2PConvIdNoAi) {
        void p2pSync.sendChatMessage(userMessage, {
          conversationId: targetConversationId,
          conversationTitle: effectiveTitle,
        });
      }

      if (cloudUser && targetConversationId) {
        const convIdForCloud = targetConversationId;
        enqueueCloudWrite(async () => {
          try {
            await saveTurnMessageToCloud({
              uid: cloudUser.uid,
              conversation: {
                id: convIdForCloud,
                title: effectiveTitle,
                profileId: 'none',
                modelOverride: 'none',
                temperatureOverride: 0.7,
                numCtxOverride: 0,
                category: isNewConversation ? draftCategory : activeConversation?.category,
                messageCount: nextMessageCount,
                hasImages: Boolean(activeConversation?.hasImages || turnHasImage),
                hasDocuments: Boolean(activeConversation?.hasDocuments || turnHasDoc),
                _rawEncryptedTitle: activeConversation?._rawEncryptedTitle,
                _rawEncryptedPreview: activeConversation?._rawEncryptedPreview,
                _rawEncryptedMemory: activeConversation?._rawEncryptedMemory,
              },
              isNewConversation,
              message: userMessage,
              isNewMessage: true,
            });
            pendingLocalIdsRef.current.delete(convIdForCloud);
          } finally {
            releaseProtectedTurnUserMsg(userMessage.id);
          }
        });
      }
      return;
    }

    const assistantTargetModel = options?.forceImage
      ? 'gemini-3.1-flash-lite-image'
      : requestProfile.selectedModel;
    const assistantSenderInfo = resolveAssistantSenderInfo(
      requestProfile,
      assistantTargetModel,
      settingsRef.current.customCloudModels
    );

    const assistantMessage: ChatMessage = {
      id: `a-${now + 1}`,
      role: 'assistant',
      type: 'chat',
      msgIndex: nextAssistantIndex,
      content: '',
      statusText: options?.forceImage
        ? t('app.statusImagePreparing')
        : t('app.statusPreparing'),
      startedAt: now,
      modelLabel: assistantTargetModel,
      ...assistantSenderInfo,
      createdAt: now + 1,
    };

    let targetConversationId = activeConversationId;
    let targetTitle =
      activeConversation?.title ??
      makeTitleFromPrompt(text || attachments[0]?.name || t('common.untitled'), t('common.untitled'));
    let updatedHistory: ChatMessage[] = [];
    let isNewConversation = false;
    let nextMessageCount = 1;
    let finalUserMessageForTurn: ChatMessage = userMessage;
    const hadMemoryOnExistingConv = Boolean(activeConversation?.memory);
    const initialMemory =
      activeConversation?.memory ??
      createDefaultMemory(activeConversation ? undefined : draftMemory);
    const effectiveMode = activeConversation?.thinkingMode ?? activeThinkingMode;

    if (!activeConversation) {
      const newId = `chat-${now}`;
      targetConversationId = newId;
      isNewConversation = true;
      updatedHistory = [userMessage];
      nextMessageCount = 2;
      activeTurnRef.current = {
        conversationId: newId,
        userMessage,
        assistantMessageId: assistantMessage.id,
      };
      protectedTurnUserMsgsRef.current.set(userMessage.id, {
        conversationId: newId,
        userMessage,
        assistantMessageId: assistantMessage.id,
      });
      const newConv: Conversation = {
        id: newId,
        title: targetTitle,
        updatedAt: now,
        messages: [userMessage, assistantMessage],
        profileId: activeProfile.id,
        modelOverride: activeProfile.selectedModel,
        temperatureOverride: activeProfile.temperature,
        numCtxOverride: activeProfile.numCtx,
        thinkingMode: effectiveMode,
        memory: initialMemory,
        category: draftCategory,
        messageCount: nextMessageCount,
        hasImages: turnHasImage || undefined,
        hasDocuments: turnHasDoc || undefined,
      };
      pendingLocalIdsRef.current.add(newId);
      conversationsRef.current = [newConv, ...conversationsRef.current];
      setConversations((prev) => [newConv, ...prev]);
      if (lowThinkingByConvRef.current.__draft__) {
        const nextLowMap = {
          ...lowThinkingByConvRef.current,
          [newId]: true,
          __draft__: false,
        };
        lowThinkingByConvRef.current = nextLowMap;
        setLowThinkingByConv(nextLowMap);
      }
      setActiveConversationId(newId);
      setDraftChatConfig(null);
      setDraftCategory(undefined);
      setDraftMemory(createDefaultMemory());
    } else {
      updatedHistory = [
        ...activeConversation.messages.filter((m) => m.type !== 'system_notice' && !m.isError),
        userMessage,
      ];
      const isFirst = activeConversation.messages.length === 0;
      if (isFirst) {
        targetTitle = makeTitleFromPrompt(
          text || attachments[0]?.name || t('common.untitled'),
          t('common.untitled')
        );
      }
      const preserveOffset = hasUnloadedCloudHistory(activeConversation);
      const indexedMsgs = ensureMessageIndices(
        [...activeConversation.messages, userMessage, assistantMessage],
        { preserveBaseOffset: preserveOffset }
      );
      finalUserMessageForTurn = indexedMsgs.find((m) => m.id === userMessage.id) ?? userMessage;
      const finalAssistantMessageForTurn =
        indexedMsgs.find((m) => m.id === assistantMessage.id) ?? assistantMessage;

      activeTurnRef.current = {
        conversationId: activeConversation.id,
        userMessage: finalUserMessageForTurn,
        assistantMessageId: assistantMessage.id,
      };
      protectedTurnUserMsgsRef.current.set(finalUserMessageForTurn.id, {
        conversationId: activeConversation.id,
        userMessage: finalUserMessageForTurn,
        assistantMessageId: assistantMessage.id,
      });

      nextMessageCount = Math.max(
        (activeConversation.messageCount ?? 0) + 2,
        indexedMsgs.length
      );
      const nextExistingConv: Conversation = {
        ...activeConversation,
        title: isFirst ? targetTitle : activeConversation.title,
        updatedAt: now,
        profileId: activeConversation.profileId ?? activeProfile.id,
        modelOverride: activeConversation.modelOverride ?? activeProfile.selectedModel,
        temperatureOverride: activeConversation.temperatureOverride ?? activeProfile.temperature,
        numCtxOverride: activeConversation.numCtxOverride ?? activeProfile.numCtx,
        thinkingMode: activeConversation.thinkingMode ?? effectiveMode,
        memory: activeConversation.memory ?? initialMemory,
        messageCount: nextMessageCount,
        hasImages: activeConversation.hasImages || turnHasImage || undefined,
        hasDocuments: activeConversation.hasDocuments || turnHasDoc || undefined,
        messages: indexedMsgs,
      };
      conversationsRef.current = conversationsRef.current.map((c) =>
        c.id === activeConversation.id ? nextExistingConv : c
      );
      setConversations((prev) =>
        prev.map((c) => {
          if (c.id !== activeConversation.id) return c;
          const withoutTurnDuplicates = c.messages.filter(
            (m) => m.id !== finalUserMessageForTurn.id && m.id !== finalAssistantMessageForTurn.id
          );
          const nextConvMsgs = ensureMessageIndices(
            [...withoutTurnDuplicates, finalUserMessageForTurn, finalAssistantMessageForTurn],
            { preserveBaseOffset: hasUnloadedCloudHistory(c) }
          );
          return {
            ...c,
            title: isFirst ? targetTitle : c.title,
            updatedAt: now,
            profileId: c.profileId ?? activeProfile.id,
            modelOverride: c.modelOverride ?? activeProfile.selectedModel,
            temperatureOverride: c.temperatureOverride ?? activeProfile.temperature,
            numCtxOverride: c.numCtxOverride ?? activeProfile.numCtx,
            thinkingMode: c.thinkingMode ?? effectiveMode,
            memory: c.memory ?? initialMemory,
            messageCount: Math.max((c.messageCount ?? 0) + 2, nextConvMsgs.length),
            hasImages: c.hasImages || turnHasImage || undefined,
            hasDocuments: c.hasDocuments || turnHasDoc || undefined,
            messages: nextConvMsgs,
          };
        })
      );
    }

    const boundP2PConvIdTurn = p2pSync.getBoundConversationId();
    if (boundP2PConvIdTurn && targetConversationId === boundP2PConvIdTurn) {
      void p2pSync.sendChatMessage(finalUserMessageForTurn, {
        conversationId: targetConversationId,
        conversationTitle: targetTitle,
      });
    }

    if (cloudUser && targetConversationId) {
      const convIdForCloud = targetConversationId;
      enqueueCloudWrite(async () => {
        await saveTurnMessageToCloud({
          uid: cloudUser.uid,
          conversation: {
            id: convIdForCloud,
            title: targetTitle,
            profileId: activeProfile.id,
            modelOverride: activeProfile.selectedModel,
            temperatureOverride: activeProfile.temperature,
            numCtxOverride: activeProfile.numCtx,
            thinkingMode: effectiveMode,
            memory: isNewConversation ? initialMemory : undefined,
            category: isNewConversation ? draftCategory : activeConversation?.category,
            messageCount: Math.max(1, nextMessageCount - 1),
            hasImages: Boolean(activeConversation?.hasImages || turnHasImage),
            hasDocuments: Boolean(activeConversation?.hasDocuments || turnHasDoc),
            _rawEncryptedTitle: activeConversation?._rawEncryptedTitle,
            _rawEncryptedPreview: activeConversation?._rawEncryptedPreview,
            _rawEncryptedMemory: activeConversation?._rawEncryptedMemory,
          },
          isNewConversation,
          message: finalUserMessageForTurn,
          isNewMessage: true,
        });
        if (!isNewConversation && !hadMemoryOnExistingConv) {
          await saveConversationMemoryToCloud(cloudUser.uid, convIdForCloud, initialMemory);
        }
        pendingLocalIdsRef.current.delete(convIdForCloud);
      });
    }

    if (targetConversationId) {
      persistDeviceChatConfig(targetConversationId, {
        profileId: activeProfile.id,
        modelOverride: activeProfile.selectedModel,
        temperatureOverride: activeProfile.temperature,
        numCtxOverride: activeProfile.numCtx,
        thinkingMode: effectiveMode,
      });
      void runGeneration(
        targetConversationId,
        targetTitle,
        updatedHistory,
        assistantMessage.id,
        {
          forceImage: options?.forceImage,
          profileOverride: options?.oneTimeProfile,
          isOneTimeModelOverride: Boolean(options?.oneTimeProfile),
          userMessageForTurn: finalUserMessageForTurn,
          wasNewConversation: isNewConversation,
          conversationBaseProfile: {
            id: activeProfile.id,
            selectedModel: activeProfile.selectedModel,
            temperature: activeProfile.temperature,
            numCtx: activeProfile.numCtx,
          },
        }
      );
    }
  };

  const handleSendWithVisionModel = (text: string, attachments: Attachment[]) => {
    const visionProfile = resolveVisionEngineProfile(
      visionTarget.provider,
      visionTarget.model,
      profilesRef.current
    );
    handleSend(
      text,
      attachments,
      visionProfile ? { oneTimeProfile: visionProfile } : undefined
    );
  };

  const handleRegenerate = (profileOverride?: EngineProfile) => {
    if (!activeConversation) return;
    if (isNoAiMode && !profileOverride) return;
    if (isGenerating && !profileOverride) return;
    pendingUserActionScrollRef.current = true;
    const msgs = [...activeConversation.messages];
    if (msgs.length === 0) return;

    // Drop trailing assistant chat messages (leave trailing system_notice alone? No, drop trailing assistant messages)
    const droppedAssistantIds: string[] = [];
    while (
      msgs.length > 0 &&
      msgs[msgs.length - 1].role === 'assistant' &&
      msgs[msgs.length - 1].type !== 'system_notice'
    ) {
      const removed = msgs.pop();
      if (removed) droppedAssistantIds.push(removed.id);
    }
    if (msgs.length === 0) return;

    const usedProfile = profileOverride ?? activeProfile;
    const preserveOffset = hasUnloadedCloudHistory(activeConversation);
    const highestRealIdx = msgs
      .filter((m) => m.type !== 'system_notice')
      .reduce((max, m, idx) => Math.max(max, m.msgIndex ?? idx + 1), 0);
    const truncatedMemResult: {
      memory?: ConversationMemory;
      changed: boolean;
      clampedBlockId?: string;
    } = activeConversation.memory
      ? truncateMemoryAfterIndex(activeConversation.memory, highestRealIdx)
      : { memory: undefined, changed: false };
    const now = Date.now();
    const regenSender = resolveAssistantSenderInfo(
      usedProfile,
      usedProfile.selectedModel,
      settingsRef.current.customCloudModels
    );
    const assistantMessage: ChatMessage = {
      id: `a-${now}`,
      role: 'assistant',
      type: 'chat',
      msgIndex: highestRealIdx + 1,
      content: '',
      statusText: t('app.statusPreparing'),
      startedAt: now,
      modelLabel: usedProfile.selectedModel,
      ...regenSender,
      createdAt: now,
    };

    const nextMsgs = ensureMessageIndices([...msgs, assistantMessage], {
      preserveBaseOffset: preserveOffset,
    });
    conversationsRef.current = conversationsRef.current.map((c) =>
      c.id === activeConversation.id
        ? {
            ...c,
            updatedAt: now,
            messages: nextMsgs,
            ...(truncatedMemResult.changed && truncatedMemResult.memory
              ? { memory: truncatedMemResult.memory }
              : {}),
          }
        : c
    );
    setConversations((prev) =>
      prev.map((c) =>
        c.id === activeConversation.id
          ? {
              ...c,
              updatedAt: now,
              messages: nextMsgs,
              ...(truncatedMemResult.changed && truncatedMemResult.memory
                ? { memory: truncatedMemResult.memory }
                : {}),
            }
          : c
      )
    );

    if (cloudUser && (droppedAssistantIds.length > 0 || truncatedMemResult.changed)) {
      const convId = activeConversation.id;
      const uid = cloudUser.uid;
      enqueueCloudWrite(async () => {
        for (const msgId of droppedAssistantIds) {
          await deleteMessageInCloud(uid, convId, msgId);
        }
        if (truncatedMemResult.changed && truncatedMemResult.memory) {
          await saveConversationMemoryToCloud(uid, convId, truncatedMemResult.memory);
        }
      });
    }

    if (truncatedMemResult.clampedBlockId && truncatedMemResult.memory?.enabled) {
      scheduleAutoRecompressBlock(activeConversation.id, truncatedMemResult.clampedBlockId);
    }

    const regenUserMsg = [...nextMsgs]
      .slice(0, Math.max(0, nextMsgs.length - 1))
      .reverse()
      .find((m) => m.role === 'user' && m.type !== 'system_notice');
    if (regenUserMsg) {
      activeTurnRef.current = {
        conversationId: activeConversation.id,
        userMessage: regenUserMsg,
        assistantMessageId: assistantMessage.id,
      };
      protectedTurnUserMsgsRef.current.set(regenUserMsg.id, {
        conversationId: activeConversation.id,
        userMessage: regenUserMsg,
        assistantMessageId: assistantMessage.id,
      });
    }

    void runGeneration(
      activeConversation.id,
      activeConversation.title,
      msgs.filter((m) => m.type !== 'system_notice' && !m.isError),
      assistantMessage.id,
      { profileOverride: usedProfile, userMessageForTurn: regenUserMsg }
    );
  };

  const handleEscalateThinking = (messageId: string) => {
    if (!activeConversation || isGenerating || isNoAiMode) return;
    const msgs = [...activeConversation.messages];
    const idx = msgs.findIndex((m) => m.id === messageId);
    if (idx === -1) return;

    let keepEndIdx = idx - 1;
    while (
      keepEndIdx >= 0 &&
      (msgs[keepEndIdx].role === 'assistant' || msgs[keepEndIdx].type === 'system_notice')
    ) {
      keepEndIdx--;
    }
    if (keepEndIdx < 0) return;

    const kept = msgs.slice(0, keepEndIdx + 1);
    const droppedIds = msgs.slice(keepEndIdx + 1).map((m) => m.id);
    const preserveOffset = hasUnloadedCloudHistory(activeConversation);
    const highestKeptIdx = kept
      .filter((m) => m.type !== 'system_notice')
      .reduce((max, m, i) => Math.max(max, m.msgIndex ?? i + 1), 0);
    const now = Date.now();
    const targetModel =
      activeProfile.provider === 'gemini'
        ? activeProfile.selectedModel
        : msgs[idx].modelLabel || activeProfile.selectedModel;
    const usedProfile: EngineProfile =
      activeProfile.provider === 'gemini'
        ? activeProfile
        : {
            ...(profiles.find((p) => p.id === 'gemini-cloud') ?? activeProfile),
            selectedModel: targetModel,
          };

    const escalateSender = resolveAssistantSenderInfo(
      usedProfile,
      usedProfile.selectedModel,
      settingsRef.current.customCloudModels
    );
    const assistantMessage: ChatMessage = {
      id: `a-${now}`,
      role: 'assistant',
      type: 'chat',
      msgIndex: highestKeptIdx + 1,
      content: '',
      statusText: t('app.statusHighReasoning'),
      startedAt: now,
      modelLabel: usedProfile.selectedModel,
      ...escalateSender,
      createdAt: now,
    };

    const convId = activeConversation.id;
    const convTitle = activeConversation.title;
    const truncatedMemResult: {
      memory?: ConversationMemory;
      changed: boolean;
      clampedBlockId?: string;
    } = activeConversation.memory
      ? truncateMemoryAfterIndex(activeConversation.memory, highestKeptIdx)
      : { memory: undefined, changed: false };
    const nextMsgs = ensureMessageIndices([...kept, assistantMessage], {
      preserveBaseOffset: preserveOffset,
    });
    const nextReportedCount = Math.max(
      0,
      Math.max(activeConversation.messageCount ?? 0, msgs.length) - droppedIds.length + 1
    );

    conversationsRef.current = conversationsRef.current.map((c) =>
      c.id === convId
        ? {
            ...c,
            updatedAt: now,
            messageCount: nextReportedCount,
            messages: nextMsgs,
            ...(truncatedMemResult.changed && truncatedMemResult.memory
              ? { memory: truncatedMemResult.memory }
              : {}),
          }
        : c
    );
    setConversations((prev) =>
      prev.map((c) =>
        c.id === convId
          ? {
              ...c,
              updatedAt: now,
              messageCount: nextReportedCount,
              messages: nextMsgs,
              ...(truncatedMemResult.changed && truncatedMemResult.memory
                ? { memory: truncatedMemResult.memory }
                : {}),
            }
          : c
      )
    );

    if (cloudUser && (droppedIds.length > 0 || truncatedMemResult.changed)) {
      const uid = cloudUser.uid;
      enqueueCloudWrite(async () => {
        for (const dropId of droppedIds) {
          await deleteMessageInCloud(uid, convId, dropId);
        }
        if (truncatedMemResult.changed && truncatedMemResult.memory) {
          await saveConversationMemoryToCloud(uid, convId, truncatedMemResult.memory);
        }
      });
    }

    if (truncatedMemResult.clampedBlockId && truncatedMemResult.memory?.enabled) {
      scheduleAutoRecompressBlock(convId, truncatedMemResult.clampedBlockId);
    }

    const escalateUserMsg = [...nextMsgs]
      .slice(0, Math.max(0, nextMsgs.length - 1))
      .reverse()
      .find((m) => m.role === 'user' && m.type !== 'system_notice');
    if (escalateUserMsg) {
      activeTurnRef.current = {
        conversationId: convId,
        userMessage: escalateUserMsg,
        assistantMessageId: assistantMessage.id,
      };
      protectedTurnUserMsgsRef.current.set(escalateUserMsg.id, {
        conversationId: convId,
        userMessage: escalateUserMsg,
        assistantMessageId: assistantMessage.id,
      });
    }

    void runGeneration(
      convId,
      convTitle,
      kept.filter((m) => m.type !== 'system_notice' && !m.isError),
      assistantMessage.id,
      {
        profileOverride: usedProfile,
        forceResolvedThinking: 'high',
        forceThinkingDepth: 'HIGH',
        routedBy: 'escalated',
        userMessageForTurn: escalateUserMsg,
      }
    );
  };

  const handleSwitchToFastGemini = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    activeStreamingMsgIdRef.current = null;
    activeTurnRef.current = null;
    const geminiProfile = profiles.find((p) => p.id === 'gemini-cloud');
    if (!geminiProfile) return;
    const defs = getModelDefaults(geminiProfile, 'gemini-3.1-flash-lite');
    const fastProfile: EngineProfile = {
      ...geminiProfile,
      selectedModel: 'gemini-3.1-flash-lite',
      temperature: defs.temperature,
      numCtx: defs.numCtx,
    };
    if (activeConversation) {
      applyActiveChatConfigChange({
        profileId: fastProfile.id,
        model: fastProfile.selectedModel,
        temperature: fastProfile.temperature,
        numCtx: fastProfile.numCtx,
      });
    } else {
      setDraftChatConfig({
        profileId: fastProfile.id,
        modelOverride: fastProfile.selectedModel,
        temperatureOverride: fastProfile.temperature,
        numCtxOverride: fastProfile.numCtx,
      });
    }
    handleRegenerate(fastProfile);
  };

  const resetNewChatCleanState = () => {
    setLocalWebEnabled(false);
    setAllowArchiveAccess(false);
    setDraftChatConfig(buildDraftConfigFromDefaultAi(profilesRef.current, loadDefaultAi()));
  };

  const handleNewChat = (initialCategory?: string) => {
    if (isGenerating) handleStop();
    const cleanedCategory = initialCategory?.trim().slice(0, 48) || undefined;
    resetNewChatCleanState();
    setDraftCategory(cleanedCategory);
    setDraftMemory(createDefaultMemory());
    setDraftWorkbenchSettings({});
    try { window.localStorage.setItem("matrixel_last_active_chat_id_v1", "__new__"); } catch {}
    activeConversationIdRef.current = null;
    setActiveConversationId(null);
  };

  const handleSetConversationCategory = (id: string, category?: string) => {
    const clean = category?.trim().slice(0, 48) || undefined;
    if (clean) {
      setSettings((prev) => {
        const list = prev.customCategories ?? [];
        if (list.some((item) => item.toLowerCase() === clean.toLowerCase())) return prev;
        return { ...prev, customCategories: [...list, clean] };
      });
    }
    conversationsRef.current = conversationsRef.current.map((c) =>
      c.id === id ? { ...c, category: clean } : c
    );
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, category: clean } : c))
    );
    if (cloudUser) {
      const uid = cloudUser.uid;
      enqueueCloudWrite(() => setConversationCategoryInCloud(uid, id, clean));
    }
  };

  const handleCreateCategory = (name: string) => {
    const clean = name.trim().slice(0, 48);
    if (!clean) return;
    setSettings((prev) => {
      const list = prev.customCategories ?? [];
      if (list.some((item) => item.toLowerCase() === clean.toLowerCase())) return prev;
      return { ...prev, customCategories: [...list, clean] };
    });
  };

  const handleRenameCategory = (oldName: string, newName: string) => {
    const cleanOld = oldName.trim();
    const cleanNew = newName.trim().slice(0, 48);
    if (!cleanOld || !cleanNew || cleanOld === cleanNew) return;

    setSettings((prev) => {
      const list = prev.customCategories ?? [];
      const nextList: string[] = [];
      const seen = new Set<string>();
      for (const item of list) {
        const mapped = item === cleanOld ? cleanNew : item;
        const key = mapped.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          nextList.push(mapped);
        }
      }
      if (!seen.has(cleanNew.toLowerCase())) {
        nextList.push(cleanNew);
      }
      return { ...prev, customCategories: nextList };
    });

    if (draftCategory === cleanOld) {
      setDraftCategory(cleanNew);
    }

    const affectedIds = conversationsRef.current
      .filter((c) => c.category === cleanOld)
      .map((c) => c.id);

    conversationsRef.current = conversationsRef.current.map((c) =>
      c.category === cleanOld ? { ...c, category: cleanNew } : c
    );
    setConversations((prev) =>
      prev.map((c) => (c.category === cleanOld ? { ...c, category: cleanNew } : c))
    );

    if (cloudUser && affectedIds.length > 0) {
      const uid = cloudUser.uid;
      enqueueCloudWrite(() =>
        batchSetConversationsCategoryInCloud(uid, affectedIds, cleanNew)
      );
    }
  };

  const handleDeleteCategory = (name: string) => {
    const clean = name.trim();
    if (!clean) return;

    setSettings((prev) => ({
      ...prev,
      customCategories: (prev.customCategories ?? []).filter((c) => c !== clean),
    }));

    if (draftCategory === clean) {
      setDraftCategory(undefined);
    }

    const affectedIds = conversationsRef.current
      .filter((c) => c.category === clean)
      .map((c) => c.id);

    conversationsRef.current = conversationsRef.current.map((c) =>
      c.category === clean ? { ...c, category: undefined } : c
    );
    setConversations((prev) =>
      prev.map((c) => (c.category === clean ? { ...c, category: undefined } : c))
    );

    if (cloudUser && affectedIds.length > 0) {
      const uid = cloudUser.uid;
      enqueueCloudWrite(() =>
        batchSetConversationsCategoryInCloud(uid, affectedIds, undefined)
      );
    }
  };

  const handleDeleteConversation = (id: string) => {
    lastExplicitDeleteAtRef.current = Date.now();
    explicitlyDeletedIdsRef.current.add(toSafeFirestoreId(id, 'chat'));
    if (p2pSync.getBoundConversationId() === id) {
      p2pSync.leaveRoom();
    }
    if (activeTurnRef.current?.conversationId === id) {
      activeTurnRef.current = null;
    }
    for (const [msgId, entry] of protectedTurnUserMsgsRef.current.entries()) {
      if (entry.conversationId === id) {
        protectedTurnUserMsgsRef.current.delete(msgId);
      }
    }
    if (deviceChatConfigsRef.current[id]) {
      const nextMap = { ...deviceChatConfigsRef.current };
      delete nextMap[id];
      deviceChatConfigsRef.current = nextMap;
      saveDeviceChatConfigs(nextMap);
    }
    const next = conversationsRef.current.filter((c) => c.id !== id);
    conversationsRef.current = next;
    setConversations(next);
    if (activeConversationId === id) {
      const nextActiveId = next.find((c) => !c.archived)?.id ?? next[0]?.id ?? null;
      setActiveConversationId(nextActiveId);
      if (nextActiveId === null) {
        resetNewChatCleanState();
      }
    }
    if (cloudUser) {
      const uid = cloudUser.uid;
      enqueueCloudWrite(() => deleteConversationInCloud(uid, id));
    }
  };

  const handleRenameConversation = (id: string, newTitle: string) => {
    const conv = conversationsRef.current.find((c) => c.id === id);
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, title: newTitle } : c))
    );
    if (cloudUser) {
      const uid = cloudUser.uid;
      enqueueCloudWrite(() =>
        renameConversationInCloud(uid, id, newTitle, conv?.profileId || activeProfile.id)
      );
    }
  };

  const handleTogglePinConversation = (id: string) => {
    const conv = conversationsRef.current.find((c) => c.id === id);
    if (!conv) return;
    const nextPinned = !conv.pinned;
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, pinned: nextPinned } : c))
    );
    if (cloudUser) {
      const uid = cloudUser.uid;
      enqueueCloudWrite(() => togglePinConversationInCloud(uid, id, nextPinned));
    }
  };

  const handleToggleArchiveConversation = (id: string) => {
    const conv = conversationsRef.current.find((c) => c.id === id);
    if (!conv) return;
    const nextArchived = !conv.archived;
    const archivedAt = nextArchived ? Date.now() : 0;

    const next = conversationsRef.current.map((c) =>
      c.id === id
        ? {
            ...c,
            archived: nextArchived,
            archivedAt: nextArchived ? archivedAt : undefined,
            pinned: nextArchived ? false : c.pinned,
          }
        : c
    );
    conversationsRef.current = next;
    setConversations(next);
    if (nextArchived && activeConversationId === id) {
      const nextActiveId = next.find((c) => !c.archived)?.id ?? null;
      setActiveConversationId(nextActiveId);
      if (nextActiveId === null) {
        resetNewChatCleanState();
      }
    }

    if (cloudUser) {
      const uid = cloudUser.uid;
      enqueueCloudWrite(() =>
        toggleArchiveConversationInCloud(uid, id, nextArchived, archivedAt)
      );
    }
  };

  const handleBulkArchiveOlderThan = (days: number) => {
    const now = Date.now();
    const cutoff = now - days * 24 * 60 * 60 * 1000;
    const targets = conversationsRef.current.filter(
      (c) => !c.archived && !c.pinned && c.updatedAt < cutoff
    );
    if (targets.length === 0) return;

    const targetIds = new Set(targets.map((c) => c.id));
    const next = conversationsRef.current.map((c) =>
      targetIds.has(c.id)
        ? { ...c, archived: true, archivedAt: now, pinned: false }
        : c
    );
    conversationsRef.current = next;
    setConversations(next);
    if (activeConversationId && targetIds.has(activeConversationId)) {
      const nextActiveId = next.find((c) => !c.archived)?.id ?? null;
      setActiveConversationId(nextActiveId);
      if (nextActiveId === null) {
        resetNewChatCleanState();
      }
    }

    if (cloudUser) {
      const uid = cloudUser.uid;
      enqueueCloudWrite(async () => {
        for (const t of targets) {
          await toggleArchiveConversationInCloud(uid, t.id, true, now);
        }
      });
    }
  };

  const resolveConversationMessages = async (conv: Conversation): Promise<ChatMessage[]> => {
    if (conv.messages.length > 0) return conv.messages;
    if (cloudUser && (conv.messageCount ?? 0) > 0) {
      return fetchConversationMessagesOnce(cloudUser.uid, conv.id);
    }
    return [];
  };

  const handleDuplicateConversation = async (id: string) => {
    const source = conversationsRef.current.find((c) => c.id === id);
    if (!source) return;
    const sourceMsgs = await resolveConversationMessages(source);
    const now = Date.now();
    const newId = `chat-${now}`;
    const clonedMessages: ChatMessage[] = ensureMessageIndices(
      sourceMsgs.map((m, idx) => ({
        ...m,
        id: `${m.type === 'system_notice' ? 'n' : m.role === 'user' ? 'u' : 'a'}-${now + idx + 1}`,
        createdAt: now + idx + 1,
      }))
    );
    const clonedMemory: ConversationMemory | undefined = source.memory
      ? JSON.parse(JSON.stringify(source.memory))
      : undefined;
    const copyConv: Conversation = {
      id: newId,
      title: `${t('app.copyPrefix')} ${source.title}`.slice(0, 120),
      updatedAt: now,
      profileId: source.profileId || activeProfile.id,
      modelOverride: source.modelOverride,
      workbenchLinked: source.workbenchLinked,
      workbenchId: source.workbenchId,
      workbenchSettings: source.workbenchSettings
        ? JSON.parse(JSON.stringify(source.workbenchSettings))
        : undefined,
      temperatureOverride: source.temperatureOverride,
      numCtxOverride: source.numCtxOverride,
      thinkingMode: source.thinkingMode,
      memory: clonedMemory,
      lastMessagePreview: source.lastMessagePreview,
      messageCount: clonedMessages.length,
      pinned: false,
      category: source.category,
      messages: clonedMessages,
    };
    pendingLocalIdsRef.current.add(newId);
    setConversations((prev) => [copyConv, ...prev]);
    setActiveConversationId(newId);
    if (cloudUser && clonedMessages.length > 0) {
      const uid = cloudUser.uid;
      enqueueCloudWrite(async () => {
        await uploadLocalConversationsToCloud(uid, [copyConv], new Set());
        pendingLocalIdsRef.current.delete(newId);
      });
    } else {
      pendingLocalIdsRef.current.delete(newId);
    }
  };

  const downloadConversationMarkdown = (title: string, msgs: ChatMessage[]) => {
    const lines = [`# ${title}\n`];
    for (const m of msgs) {
      if (m.type === 'system_notice') {
        lines.push(`> *${m.content}*\n`);
        continue;
      }
      lines.push(
        `## ${m.role === 'user' ? t('common.you') : m.modelLabel || t('modal.app.brandName')}\n`
      );
      lines.push(`${m.content}\n`);
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.replace(/[^a-zA-Z0-9äöüÄÖÜß_-]+/g, '_')}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportConversation = async (id: string) => {
    const conv = conversationsRef.current.find((c) => c.id === id);
    if (!conv) return;
    const msgs = await resolveConversationMessages(conv);
    downloadConversationMarkdown(conv.title, msgs);
  };

  const handleExportConversationPdf = async (id: string) => {
    const conv = conversationsRef.current.find((c) => c.id === id);
    if (!conv) return;
    const msgs = await resolveConversationMessages(conv);
    await exportConversationToPdf({ title: conv.title, messages: msgs });
  };

  const handleExportMarkdown = () => {
    if (!activeConversation) return;
    downloadConversationMarkdown(activeConversation.title, activeConversation.messages);
  };

  const handleQuoteMessage = (msg: ChatMessage) => {
    if (!msg.content.trim()) return;
    setQuoteInsert({ id: Date.now(), text: msg.content });
  };

  const handleDeleteMessages = (messageIds: string[]) => {
    if (!activeConversation) return;
    const idSet = new Set(messageIds);
    if (idSet.size === 0) return;

    const convId = activeConversation.id;
    for (const delId of idSet) {
      protectedTurnUserMsgsRef.current.delete(delId);
      if (
        activeTurnRef.current &&
        (activeTurnRef.current.userMessage.id === delId ||
          activeTurnRef.current.assistantMessageId === delId)
      ) {
        activeTurnRef.current = null;
      }
    }
    if (isGenerating) {
      const streamingId = activeStreamingMsgIdRef.current;
      if (streamingId && idSet.has(streamingId)) {
        abortControllerRef.current?.abort();
        abortControllerRef.current = null;
        activeStreamingMsgIdRef.current = null;
        activeTurnRef.current = null;
        setIsGenerating(false);
      } else {
        handleStop();
      }
    }

    const currentConv =
      conversationsRef.current.find((c) => c.id === convId) ?? activeConversation;
    const preserveOffset = hasUnloadedCloudHistory(currentConv);
    const indexedBefore = ensureMessageIndices(currentConv.messages, {
      preserveBaseOffset: preserveOffset,
    });
    const targets = indexedBefore.filter((m) => idSet.has(m.id));
    if (targets.length === 0) return;

    // When deleting a single real message, preserve full memory block adjustment & auto-recompression.
    if (targets.length === 1) {
      const targetMsg = targets[0];
      const deletedWasReal = targetMsg.type !== 'system_notice';
      const deletedMsgIndex = targetMsg.msgIndex ?? 0;

      const remaining = ensureMessageIndices(
        currentConv.messages.filter((m) => m.id !== targetMsg.id),
        { preserveBaseOffset: preserveOffset }
      );
      const nextMsgCount = Math.max(
        remaining.length,
        Math.max(0, (currentConv.messageCount ?? remaining.length + 1) - 1)
      );
      const memAdjustment: {
        memory?: ConversationMemory;
        changed: boolean;
        affectedBlockId?: string;
      } = currentConv.memory
        ? adjustMemoryForDeletedMessage(currentConv.memory, deletedMsgIndex, deletedWasReal)
        : { memory: undefined, changed: false };
      const now = Date.now();

      conversationsRef.current = conversationsRef.current.map((c) =>
        c.id === convId
          ? {
              ...c,
              updatedAt: now,
              messageCount: nextMsgCount,
              messages: remaining,
              ...(memAdjustment.changed && memAdjustment.memory
                ? { memory: memAdjustment.memory }
                : {}),
            }
          : c
      );
      setConversations((prev) =>
        prev.map((c) =>
          c.id === convId
            ? {
                ...c,
                updatedAt: now,
                messageCount: nextMsgCount,
                messages: remaining,
                ...(memAdjustment.changed && memAdjustment.memory
                  ? { memory: memAdjustment.memory }
                  : {}),
              }
            : c
        )
      );
      if (cloudUser) {
        const uid = cloudUser.uid;
        enqueueCloudWrite(async () => {
          await deleteMessageInCloud(uid, convId, targetMsg.id, nextMsgCount);
          if (memAdjustment.changed && memAdjustment.memory) {
            await saveConversationMemoryToCloud(uid, convId, memAdjustment.memory);
          }
        });
      }
      if (
        memAdjustment.affectedBlockId &&
        memAdjustment.memory?.enabled &&
        !targetMsg.isError
      ) {
        scheduleAutoRecompressBlock(convId, memAdjustment.affectedBlockId);
      }
      return;
    }

    // Batch deletion (e.g., removing multiple system_notice dividers)
    const remaining = ensureMessageIndices(
      currentConv.messages.filter((m) => !idSet.has(m.id)),
      { preserveBaseOffset: preserveOffset }
    );
    const nextBatchMsgCount = Math.max(
      remaining.length,
      Math.max(0, (currentConv.messageCount ?? currentConv.messages.length) - targets.length)
    );
    const now = Date.now();

    conversationsRef.current = conversationsRef.current.map((c) =>
      c.id === convId
        ? {
            ...c,
            updatedAt: now,
            messageCount: nextBatchMsgCount,
            messages: remaining,
          }
        : c
    );
    setConversations((prev) =>
      prev.map((c) =>
        c.id === convId
          ? {
              ...c,
              updatedAt: now,
              messageCount: nextBatchMsgCount,
              messages: remaining,
            }
          : c
      )
    );
    if (cloudUser) {
      const uid = cloudUser.uid;
      const deleteIds = targets.map((t) => t.id);
      enqueueCloudWrite(() => deleteMessagesInCloud(uid, convId, deleteIds, nextBatchMsgCount));
    }
  };

  const handleDeleteMessage = (messageId: string) => {
    handleDeleteMessages([messageId]);
  };

  const handleBranchFromMessage = async (messageId: string) => {
    if (!activeConversation) return;
    const idx = activeConversation.messages.findIndex((m) => m.id === messageId);
    if (idx === -1) return;
    const slice = activeConversation.messages.slice(0, idx + 1);
    const now = Date.now();
    const newId = `chat-${now}`;
    const clonedMessages: ChatMessage[] = ensureMessageIndices(
      slice.map((m, i) => ({
        ...m,
        id: `${m.type === 'system_notice' ? 'n' : m.role === 'user' ? 'u' : 'a'}-${now + i + 1}`,
        createdAt: now + i + 1,
      }))
    );
    const realCount = clonedMessages.filter((m) => m.type !== 'system_notice').length;
    const branchMemory = activeConversation.memory
      ? truncateMemoryAfterIndex(activeConversation.memory, realCount).memory
      : undefined;
    const branchConv: Conversation = {
      id: newId,
      title: `${activeConversation.title} (${t('app.branchPrefix')})`.slice(0, 120),
      updatedAt: now,
      profileId: activeConversation.profileId || activeProfile.id,
      modelOverride: activeConversation.modelOverride,
      workbenchLinked: activeConversation.workbenchLinked,
      workbenchId: activeConversation.workbenchId,
      workbenchSettings: activeConversation.workbenchSettings
        ? JSON.parse(JSON.stringify(activeConversation.workbenchSettings))
        : undefined,
      temperatureOverride: activeConversation.temperatureOverride,
      numCtxOverride: activeConversation.numCtxOverride,
      thinkingMode: activeConversation.thinkingMode,
      memory: branchMemory,
      messageCount: clonedMessages.length,
      pinned: false,
      category: activeConversation.category,
      messages: clonedMessages,
    };
    pendingLocalIdsRef.current.add(newId);
    setConversations((prev) => [branchConv, ...prev]);
    setActiveConversationId(newId);
    if (cloudUser && clonedMessages.length > 0) {
      const uid = cloudUser.uid;
      enqueueCloudWrite(async () => {
        await uploadLocalConversationsToCloud(uid, [branchConv], new Set());
        pendingLocalIdsRef.current.delete(newId);
      });
    } else {
      pendingLocalIdsRef.current.delete(newId);
    }
  };

  const handleRegenerateFromMessage = (messageId: string) => {
    if (!activeConversation || isGenerating || isNoAiMode) return;
    const msgs = [...activeConversation.messages];
    const idx = msgs.findIndex((m) => m.id === messageId);
    if (idx === -1) return;

    // Include up to the selected user message, or up to the user message right before the selected assistant message
    let keepEndIdx = idx;
    if (msgs[idx].role === 'assistant') {
      keepEndIdx = idx - 1;
      while (
        keepEndIdx >= 0 &&
        (msgs[keepEndIdx].role === 'assistant' || msgs[keepEndIdx].type === 'system_notice')
      ) {
        keepEndIdx--;
      }
    }
    if (keepEndIdx < 0) return;

    const kept = msgs.slice(0, keepEndIdx + 1);
    const droppedIds = msgs.slice(keepEndIdx + 1).map((m) => m.id);
    const preserveOffset = hasUnloadedCloudHistory(activeConversation);
    const highestKeptIdx = kept
      .filter((m) => m.type !== 'system_notice')
      .reduce((max, m, i) => Math.max(max, m.msgIndex ?? i + 1), 0);
    const now = Date.now();
    const regenFromSender = resolveAssistantSenderInfo(
      activeProfile,
      activeProfile.selectedModel,
      settingsRef.current.customCloudModels
    );
    const assistantMessage: ChatMessage = {
      id: `a-${now}`,
      role: 'assistant',
      type: 'chat',
      msgIndex: highestKeptIdx + 1,
      content: '',
      statusText: t('app.statusPreparing'),
      startedAt: now,
      modelLabel: activeProfile.selectedModel,
      ...regenFromSender,
      createdAt: now,
    };

    const convId = activeConversation.id;
    const convTitle = activeConversation.title;
    const truncatedMemResult: {
      memory?: ConversationMemory;
      changed: boolean;
      clampedBlockId?: string;
    } = activeConversation.memory
      ? truncateMemoryAfterIndex(activeConversation.memory, highestKeptIdx)
      : { memory: undefined, changed: false };
    const nextMsgs = ensureMessageIndices([...kept, assistantMessage], {
      preserveBaseOffset: preserveOffset,
    });
    const nextReportedCount = Math.max(
      0,
      Math.max(activeConversation.messageCount ?? 0, msgs.length) - droppedIds.length + 1
    );

    conversationsRef.current = conversationsRef.current.map((c) =>
      c.id === convId
        ? {
            ...c,
            updatedAt: now,
            messageCount: nextReportedCount,
            messages: nextMsgs,
            ...(truncatedMemResult.changed && truncatedMemResult.memory
              ? { memory: truncatedMemResult.memory }
              : {}),
          }
        : c
    );
    setConversations((prev) =>
      prev.map((c) =>
        c.id === convId
          ? {
              ...c,
              updatedAt: now,
              messageCount: nextReportedCount,
              messages: nextMsgs,
              ...(truncatedMemResult.changed && truncatedMemResult.memory
                ? { memory: truncatedMemResult.memory }
                : {}),
            }
          : c
      )
    );

    if (cloudUser && (droppedIds.length > 0 || truncatedMemResult.changed)) {
      const uid = cloudUser.uid;
      enqueueCloudWrite(async () => {
        for (const dropId of droppedIds) {
          await deleteMessageInCloud(uid, convId, dropId);
        }
        if (truncatedMemResult.changed && truncatedMemResult.memory) {
          await saveConversationMemoryToCloud(uid, convId, truncatedMemResult.memory);
        }
      });
    }

    if (truncatedMemResult.clampedBlockId && truncatedMemResult.memory?.enabled) {
      scheduleAutoRecompressBlock(convId, truncatedMemResult.clampedBlockId);
    }

    const regenFromUserMsg = [...nextMsgs]
      .slice(0, Math.max(0, nextMsgs.length - 1))
      .reverse()
      .find((m) => m.role === 'user' && m.type !== 'system_notice');
    if (regenFromUserMsg) {
      activeTurnRef.current = {
        conversationId: convId,
        userMessage: regenFromUserMsg,
        assistantMessageId: assistantMessage.id,
      };
      protectedTurnUserMsgsRef.current.set(regenFromUserMsg.id, {
        conversationId: convId,
        userMessage: regenFromUserMsg,
        assistantMessageId: assistantMessage.id,
      });
    }

    void runGeneration(
      convId,
      convTitle,
      kept.filter((m) => m.type !== 'system_notice' && !m.isError),
      assistantMessage.id,
      { profileOverride: activeProfile, userMessageForTurn: regenFromUserMsg }
    );
  };

  const workbenchModelOptions = useMemo(() => {
    const opts: Array<{ value: string; label: string; group: 'cloud' | 'local' }> = [];
    const seen = new Set<string>();
    try {
      const cloudList = getEnabledCloudModelsList(settings.enabledCloudModels, settings.customCloudModels) as unknown[];
      for (const item of cloudList || []) {
        const id = typeof item === 'string'
          ? item
          : String((item as { qualifiedKey?: string; id?: string })?.qualifiedKey || (item as { id?: string })?.id || '');
        if (!id) continue;
        const val = `gemini-cloud::${id}`;
        if (seen.has(val)) continue;
        seen.add(val);
        const objLabel = typeof item === 'object' && item !== null ? (item as { label?: string; name?: string }).label || (item as { name?: string }).name : '';
        const meta = getCloudModelCatalogItem(id, settings.customCloudModels);
        opts.push({ value: val, label: String(objLabel || meta?.label || id), group: 'cloud' });
      }
      for (const prof of profiles || []) {
        if (!prof || prof.provider === 'gemini' || prof.provider === 'none') continue;
        const localModels = Array.from(new Set([...(prof.discoveredModels || []), prof.selectedModel].filter((x): x is string => typeof x === 'string' && x.length > 0)));
        for (const lm of localModels) {
          const val = `${prof.id}::${lm}`;
          if (seen.has(val)) continue;
          seen.add(val);
          opts.push({ value: val, label: `${lm} (${prof.name})`, group: 'local' });
        }
      }
    } catch {}
    return opts;
  }, [settings.enabledCloudModels, settings.customCloudModels, profiles]);

  const handleExportAllJSON = async () => {
    // Sichert IMMER alle Chats (inkl. offenem Sliding Window) + Einstellungen + Modulstatus + ALLE Projekt-Werkstätten!
    const workbenchProjects = await exportAllWorkbenchProjects();
    const payload = {
      version: 2,
      exportedAt: new Date().toISOString(),
      conversations,
      profiles,
      settings,
      enabledModules,
      globalMemory: loadGlobalMemory(),
      workbenchProjects,
    };
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const filename = `matrixel-komplett-backup-${stamp}.json`;
    await exportFileCrossPlatform(
      filename,
      JSON.stringify(payload, null, 2),
      'application/json'
    ).catch((err) => {
      console.warn('Export backup failed:', err);
    });
  };

  const handleImportJSON = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      void (async () => {
        try {
          const parsed = JSON.parse(String(reader.result || '{}')) as {
            conversations?: Conversation[];
            profiles?: EngineProfile[];
            settings?: Partial<AppSettings>;
            enabledModules?: Partial<EnabledModulesState>;
            globalMemory?: GlobalCrossChatMemory;
            workbenchProjects?: Record<string, unknown>;
          };
          if (parsed.workbenchProjects && typeof parsed.workbenchProjects === 'object') {
            await importAllWorkbenchProjects(parsed.workbenchProjects);
          }
          if (Array.isArray(parsed.conversations)) {
            const imported = parsed.conversations;
            setConversations(imported);
            setActiveConversationId(imported[0]?.id ?? null);
            if (cloudUser) {
              const uid = cloudUser.uid;
              enqueueCloudWrite(() =>
                uploadLocalConversationsToCloud(uid, imported, new Set())
              );
            }
          }
          if (Array.isArray(parsed.profiles)) {
            setProfiles(parsed.profiles);
          }
          if (parsed.settings && typeof parsed.settings === 'object') {
            setSettings((prev) => ({ ...prev, ...parsed.settings }));
          }
          if (parsed.enabledModules && typeof parsed.enabledModules === 'object') {
            const nextMods = saveEnabledModules(parsed.enabledModules);
            setEnabledModules(nextMods);
          }
          if (parsed.globalMemory && typeof parsed.globalMemory === 'object') {
            saveGlobalMemory(parsed.globalMemory);
          }
        } catch {
          // Invalid JSON ignored
        }
      })();
    };
    reader.readAsText(file);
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

  const activePaletteId: ColorPaletteId = settings.palette ?? 'ocean';
  const simpleMode = settings.uiMode === 'simple';

  const restoredLastChatRef = useRef(false);
  useEffect(() => {
    if (activeConversationId) {
      try { window.localStorage.setItem('matrixel_last_active_chat_id_v1', activeConversationId); } catch {}
    }
  }, [activeConversationId]);
  useEffect(() => {
    if (restoredLastChatRef.current || conversations.length === 0) return;
    restoredLastChatRef.current = true;
    try {
      const savedId = window.localStorage.getItem('matrixel_last_active_chat_id_v1');
      if (savedId && conversations.some((c) => c.id === savedId) && activeConversationId !== savedId) {
        activeConversationIdRef.current = savedId;
        setActiveConversationId(savedId);
      }
    } catch {}
  }, [conversations, activeConversationId]);

  
  const [draftWorkbenchSettings, setDraftWorkbenchSettings] = useState<import('./types/chat').ConversationWorkbenchSettings>({});
  const updateConversationWbSettings = (convId: string | undefined, patch: Partial<import('./types/chat').ConversationWorkbenchSettings>) => {
    if (!convId) { setDraftWorkbenchSettings((prev) => ({ ...prev, ...patch })); return; }
    let updatedConv: Conversation | undefined;
    const nextList = conversationsRef.current.map((c) => {
      if (c.id !== convId) return c;
      updatedConv = { ...c, workbenchSettings: { ...(c.workbenchSettings ?? {}), ...patch } };
      return updatedConv;
    });
    conversationsRef.current = nextList;
    setConversations(nextList);
    if (cloudUser && updatedConv) { const uid = cloudUser.uid; const snap = updatedConv; enqueueCloudWrite(() => uploadLocalConversationsToCloud(uid, [snap], new Set())); }
  };
  const resolveChatWorkbenchProfile = (conv: Conversation | undefined | null): EngineProfile => {
    const wbCfg = conv?.workbenchSettings ?? draftWorkbenchSettings;
    const wbTemp = typeof wbCfg?.temperature === 'number' ? wbCfg.temperature : undefined;
    const applyTemp = (p: EngineProfile): EngineProfile => (typeof wbTemp === 'number' ? { ...p, temperature: wbTemp } : p);
    const useActive = wbCfg?.useActiveChatModel !== undefined ? wbCfg.useActiveChatModel : !wbCfg?.modelOverride;
    const rawOv = useActive ? '' : String(wbCfg?.modelOverride || '').trim();
    if (!rawOv || rawOv === 'auto') return applyTemp({ ...activeProfile, selectedModel: conv?.modelOverride || activeProfile.selectedModel });
    if (rawOv.startsWith('ollama::') || rawOv.startsWith('lmstudio::')) {
      const isOll = rawOv.startsWith('ollama::');
      const mName = rawOv.split('::').slice(1).join('::');
      const localProf = profiles.find((p) => (isOll ? p.provider === 'ollama' : (p.provider !== 'gemini' && (p.provider as string) !== 'none' && p.provider !== 'ollama')));
      if (localProf) return applyTemp({ ...localProf, selectedModel: mName });
    }
    if (rawOv.includes('::')) {
      const [ovProfId, ovModel] = [rawOv.split('::')[0], rawOv.split('::').slice(1).join('::')];
      const foundProf = profiles.find((p) => p.id === ovProfId) || profiles.find((p) => p.provider === 'gemini');
      if (foundProf) return applyTemp({ ...foundProf, selectedModel: ovModel });
    }
    const cloudProf = profiles.find((p) => p.provider === 'gemini') || activeProfile;
    return applyTemp({ ...cloudProf, selectedModel: rawOv });
  };

  const activeConvProjectId = activeConversation?.workbenchLinked
    ? (activeConversation.workbenchId || MATRIXEL_CORE_WORKBENCH_ID)
    : null;

  useEffect(() => {
    setActiveWorkbenchId(activeConvProjectId);
    void loadWorkbenchDb().then((loaded) => {
      const st = getWorkbenchDbStats(loaded);
      setWorkbenchDbStats(st);
      if (activeConversation?.id && activeConversation.workbenchLinked && activeConversation.workbenchBlockCount !== st.blockCount) {
        const cid = activeConversation.id;
        setConversations((prev) => prev.map((c) => (c.id === cid ? { ...c, workbenchBlockCount: st.blockCount } : c)));
      }
    });
  }, [activeConversation?.id, activeConvProjectId]);

  const markConversationWorkbenchLinked = (convId: string, explicitProjectId?: string) => {
    const existing = conversationsRef.current.find((c) => c.id === convId);
    const pid = explicitProjectId || existing?.workbenchId || MATRIXEL_CORE_WORKBENCH_ID;
    setActiveWorkbenchId(pid);
    conversationsRef.current = conversationsRef.current.map((c) =>
      c.id === convId ? { ...c, workbenchLinked: true, workbenchId: pid } : c
    );
    setConversations((prev) =>
      prev.map((c) => (c.id === convId ? { ...c, workbenchLinked: true, workbenchId: pid } : c))
    );
    void syncConversationWorkbenchLinkToCloud(convId, { workbenchLinked: true, workbenchId: pid });
  };

  const linkConversationToProject = async (convId: string, projectId: string) => {
    setActiveWorkbenchId(projectId);
    const loaded = await loadWorkbenchDb(projectId);
    const st = getWorkbenchDbStats(loaded);
    setWorkbenchDbStats(st);
    conversationsRef.current = conversationsRef.current.map((c) =>
      c.id === convId ? { ...c, workbenchLinked: true, workbenchId: projectId, workbenchBlockCount: st.blockCount } : c
    );
    setConversations((prev) =>
      prev.map((c) => (c.id === convId ? { ...c, workbenchLinked: true, workbenchId: projectId, workbenchBlockCount: st.blockCount } : c))
    );
    void syncConversationWorkbenchLinkToCloud(convId, {
      workbenchLinked: true,
      workbenchId: projectId,
      workbenchBlockCount: st.blockCount,
    });
  };

  const createNewProjectForConversation = async (convId: string, projectName: string) => {
    const slug = projectName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32) || 'projekt';
    const newPid = `proj-${slug}-${Date.now().toString(36)}`;
    setActiveWorkbenchId(newPid);
    const fresh = createEmptyWorkbenchDb(projectName.trim() || 'Neues Projekt');
    await saveWorkbenchDb(fresh, { allowClear: true });
    setWorkbenchDbStats(getWorkbenchDbStats(fresh));
    conversationsRef.current = conversationsRef.current.map((c) =>
      c.id === convId ? { ...c, workbenchLinked: true, workbenchId: newPid, workbenchBlockCount: 0 } : c
    );
    setConversations((prev) =>
      prev.map((c) => (c.id === convId ? { ...c, workbenchLinked: true, workbenchId: newPid, workbenchBlockCount: 0 } : c))
    );
    void syncConversationWorkbenchLinkToCloud(convId, {
      workbenchLinked: true,
      workbenchId: newPid,
      workbenchBlockCount: 0,
    });
  };

  const unlinkProjectFromConversation = (convId: string) => {
    setActiveWorkbenchId(null);
    conversationsRef.current = conversationsRef.current.map((c) =>
      c.id === convId ? { ...c, workbenchLinked: false, workbenchId: undefined } : c
    );
    setConversations((prev) =>
      prev.map((c) => (c.id === convId ? { ...c, workbenchLinked: false, workbenchId: undefined } : c))
    );
    void syncConversationWorkbenchLinkToCloud(convId, { workbenchLinked: false });
  };

  const handleStopWorkbenchRun = () => {
    if (workbenchAbortRef.current) {
      workbenchAbortRef.current.abort();
      workbenchAbortRef.current = null;
    }
    setIsWorkbenchRunning(false);
  };

  const runWorkbenchHandoff = async (params: {
    conversationId?: string;
    conversationTitle?: string;
    historyMessages?: ChatMessage[];
    targetAssistantMessage?: ChatMessage | null;
    explicitUserInstruction?: string;
    reportBackToMainChat: boolean;
  }) => {
    if (isWorkbenchRunning || workbenchAbortRef.current || !enabledModules.workbench) return;
    if (
      activeProfile.provider === 'none' ||
      activeProfile.id === 'none' ||
      activeProfile.selectedModel === 'none'
    ) {
      openSettings('engines');
      return;
    }

    if (params.conversationId) {
      const existingConv = conversationsRef.current.find((c) => c.id === params.conversationId);
      const rawPid = existingConv?.workbenchId || '';
      const targetPid =
        existingConv?.workbenchLinked && rawPid && !rawPid.startsWith('proj-conv-')
          ? rawPid
          : MATRIXEL_CORE_WORKBENCH_ID;
      await linkConversationToProject(params.conversationId, targetPid);
    }
    setWorkbenchPanelOpen(true);

    const fallbackRaw = params.targetAssistantMessage?.content?.trim() || params.explicitUserInstruction?.trim() || '';
    const distilledRequirement =
      (params.historyMessages && params.historyMessages.length > 0
        ? extractDistilledRequirement({
            messages: params.historyMessages,
            targetAssistantMessage: params.targetAssistantMessage,
            explicitUserInstruction: params.explicitUserInstruction,
          })
        : (params.explicitUserInstruction || '').trim()) || fallbackRaw;

    if (!distilledRequirement) return;

    // Direkt sichtbar über das rechte WorkbenchPanel (mit hellem Aktionsverlauf-Kasten!) ausführen:
    setPendingExternalWbOrder({
      id: Date.now(),
      requirement: distilledRequirement,
      conversationId: params.conversationId,
      reportBack: params.reportBackToMainChat,
    });
    return;

    const controller = new AbortController();
    workbenchAbortRef.current = controller;
    setIsWorkbenchRunning(true);

    try {
      const thinkingLevel: ThinkingDepth =
        activeThinkingMode === 'off_min' ? 'LOW' : 'MEDIUM';

      const result = await executeWorkbenchTask({
        requirement: distilledRequirement,
        sourceConversationId: params.conversationId,
        sourceConversationTitle: params.conversationTitle,
        profile: (() => {
          const rawOv = getWorkbenchAgentSettings().modelOverride.trim();
          if (rawOv.includes('::')) {
            const [ovProfId, ovModel] = [rawOv.split('::')[0], rawOv.split('::').slice(1).join('::')];
            const foundProf = profiles.find((p) => p.id === ovProfId);
            if (foundProf) return { ...foundProf, selectedModel: ovModel };
          }
          return activeProfile;
        })(),
        model: activeProfile.selectedModel,
        thinkingLevel,
        autoWrite: workbenchAutoWrite,
        signal: controller.signal,
      });

      setWorkbenchDbStats(getWorkbenchDbStats(result.db));

      // Rückmeldung in den linken Haupt-Chat (Vollzugs-Meldung)
      if (params.reportBackToMainChat && params.conversationId && result.summaryForMainChat) {
        const targetConv = conversationsRef.current.find(
          (c) => c.id === params.conversationId
        );
        if (targetConv) {
          const doneNow = Date.now();
          const highestIdx = targetConv.messages
            .filter((m) => m.type !== 'system_notice')
            .reduce(
              (max, m, idx) =>
                Math.max(max, typeof m.msgIndex === 'number' ? m.msgIndex : idx + 1),
              0
            );
          const assistantSenderInfo = resolveAssistantSenderInfo(
            activeProfile,
            activeProfile.selectedModel,
            settingsRef.current.customCloudModels
          );
          const completionMsg: ChatMessage = {
            id: `a-wb-${doneNow}`,
            role: 'assistant',
            type: 'chat',
            msgIndex: highestIdx + 1,
            content: result.summaryForMainChat,
            modelLabel: activeProfile.selectedModel,
            ...assistantSenderInfo,
            createdAt: doneNow,
          };

          const updatedMsgs = [...targetConv.messages, completionMsg];
          conversationsRef.current = conversationsRef.current.map((c) =>
            c.id === targetConv.id
              ? {
                  ...c,
                  workbenchLinked: true,
                  updatedAt: doneNow,
                  messageCount: Math.max((c.messageCount ?? 0) + 1, updatedMsgs.length),
                  messages: updatedMsgs,
                }
              : c
          );
          setConversations((prev) =>
            prev.map((c) =>
              c.id === targetConv.id
                ? {
                    ...c,
                    workbenchLinked: true,
                    updatedAt: doneNow,
                    messageCount: Math.max((c.messageCount ?? 0) + 1, c.messages.length + 1),
                    messages: [...c.messages, completionMsg],
                  }
                : c
            )
          );
        }
      }
    } finally {
      if (workbenchAbortRef.current === controller) {
        workbenchAbortRef.current = null;
      }
      setIsWorkbenchRunning(false);
    }
  };

  const handleExecuteInWorkbench = (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || !enabledModules.workbench || isWorkbenchRunning || workbenchAbortRef.current) return;
    if (
      activeProfile.provider === 'none' ||
      activeProfile.id === 'none' ||
      activeProfile.selectedModel === 'none'
    ) {
      openSettings('engines');
      return;
    }

    const now = Date.now();
    const priorMessages = activeConversation?.messages ?? [];
    const highestIdx = priorMessages
      .filter((m) => m.type !== 'system_notice')
      .reduce(
        (max, m, idx) =>
          Math.max(max, typeof m.msgIndex === 'number' ? m.msgIndex : idx + 1),
        0
      );

    const userMessage: ChatMessage = {
      id: `u-wb-${now}`,
      role: 'user',
      type: 'chat',
      msgIndex: highestIdx + 1,
      content: /^🔧/.test(trimmed) ? trimmed : `🔧 **[An Werkbank]:** ${trimmed}`,
      createdAt: now,
    };

    let wbConvId = activeConversation?.id ?? null;
    const wbConvTitle =
      activeConversation?.title ??
      makeTitleFromPrompt(trimmed || t('common.untitled'), t('common.untitled'));

    if (!activeConversation) {
      const newId = `chat-${now}`;
      wbConvId = newId;
      const newConv: Conversation = {
        id: newId,
        title: wbConvTitle,
        updatedAt: now,
        messages: [userMessage],
        profileId: activeProfile.id,
        modelOverride: activeProfile.selectedModel,
        temperatureOverride: activeProfile.temperature,
        numCtxOverride: activeProfile.numCtx,
        workbenchLinked: true,
        category: draftCategory,
        messageCount: 1,
        memory: createDefaultMemory(),
      };
      conversationsRef.current = [newConv, ...conversationsRef.current];
      setConversations((prev) => [newConv, ...prev]);
      activeConversationIdRef.current = newId;
      setActiveConversationId(newId);
    } else {
      const nextMsgs = [...activeConversation.messages, userMessage];
      conversationsRef.current = conversationsRef.current.map((c) =>
        c.id === activeConversation.id
          ? {
              ...c,
              workbenchLinked: true,
              updatedAt: now,
              messageCount: Math.max((c.messageCount ?? 0) + 1, nextMsgs.length),
              messages: nextMsgs,
            }
          : c
      );
      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeConversation.id
            ? {
                ...c,
                workbenchLinked: true,
                updatedAt: now,
                messageCount: Math.max((c.messageCount ?? 0) + 1, c.messages.length + 1),
                messages: [...c.messages, userMessage],
              }
            : c
        )
      );
    }

    void runWorkbenchHandoff({
      conversationId: wbConvId ?? undefined,
      conversationTitle: wbConvTitle,
      historyMessages: priorMessages,
      explicitUserInstruction: trimmed,
      reportBackToMainChat: true,
    });
  };

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden bg-[var(--lumina-bg)] text-[#1F1F1F] dark:text-[#E3E3E3] transition-colors duration-200">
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
        onExportConversationPdf={(id) => void handleExportConversationPdf(id)}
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
      <div className="flex flex-1 flex-col min-w-0 h-full relative">
        {/* Compact Top Bar (extra top padding clears Android status bar on phones AND tablets; KI-Auswahl protected against horizontal squeeze) */}
        <header
          className={`relative z-40 shrink-0 min-h-14 ${
            Capacitor.isNativePlatform()
              ? 'pt-7 pb-1.5 sm:pb-2'
              : 'pt-7 pb-1.5 sm:pt-2.5 sm:pb-2'
          } flex flex-wrap sm:flex-nowrap items-center justify-between gap-x-2 gap-y-1 px-2.5 sm:px-5 border-b border-black/6 dark:border-white/6 bg-[var(--lumina-bg)]/90 backdrop-blur-md`}
          style={
            Capacitor.isNativePlatform()
              ? { paddingTop: 'max(1.75rem, env(safe-area-inset-top))' }
              : undefined
          }
        >
          <div className="flex items-center gap-1.5 w-full sm:w-auto sm:flex-1 min-w-0">
            {/* Mobile Hamburger */}
            <button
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
                type="button"
                onClick={() => setDesktopSidebarCollapsed(false)}
                className="hidden lg:flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-xl hover:bg-black/6 dark:hover:bg-white/8 text-[#444746] dark:text-[#C4C7C5]"
                title={t('app.headerOpenSidebar')}
                aria-label={t('app.headerOpenSidebar')}
              >
                <PanelLeftOpen className="w-5 h-5" />
              </button>
            )}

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
              <button
                type="button"
                onClick={() =>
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
                aria-label={t('app.modelSelectAria')}
                className={`min-h-[42px] flex-1 sm:flex-initial shrink-0 min-w-[145px] sm:min-w-[200px] flex items-center gap-2 rounded-2xl px-2 sm:px-2.5 py-1 transition-colors max-w-full sm:max-w-xs ${
                  isNoAiMode
                    ? 'border border-rose-500/50 bg-rose-500/10 hover:bg-rose-500/15 text-rose-600 dark:text-rose-400'
                    : 'hover:bg-black/5 dark:hover:bg-white/6'
                }`}
              >
                <img
                  src={MATRIXEL_LOGO_PATH}
                  alt={t('modal.app.logoAlt')}
                  className={`w-8 h-8 rounded-full object-cover border-2 border-amber-400/70 shadow-sm shrink-0 bg-[#0f172a] ${
                    desktopSidebarCollapsed ? '' : 'lg:hidden'
                  }`}
                />
                {isNoAiMode ? (
                  <div className="min-w-0 flex items-center gap-1.5 text-rose-600 dark:text-rose-400">
                    <Ban className="w-4 h-4 shrink-0" />
                    <span className="font-display text-sm sm:text-base font-semibold truncate">
                      {t('common.noAi')}
                    </span>
                    <ChevronDown className="w-4 h-4 shrink-0" />
                  </div>
                ) : (
                  <div className="min-w-0 text-left">
                    <div className="flex items-center gap-1.5">
                      <span className="font-display text-sm sm:text-base font-semibold truncate">
                        {formatProfileDisplayName(activeProfile)}
                      </span>
                      <ChevronDown className="w-4 h-4 shrink-0 text-[#5F6368] dark:text-[#9AA0A6]" />
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-[#5F6368] dark:text-[#9AA0A6] truncate">
                      {activeProfile.provider === 'gemini'
                        ? (() => {
                            const meta = getCloudModelCatalogItem(
                              activeProfile.selectedModel,
                              settings.customCloudModels
                            );
                            const provSuffix = meta.providerLabel ? ` · ${meta.providerLabel}` : '';
                            if (meta.category === 'image') {
                              return `${meta.name}${provSuffix} · ${localizeModelRole(meta.roleLabel, t)}`;
                            }
                            if (meta.supportsThinking && meta.supportsTemperature) {
                              return `${meta.name}${provSuffix} · T ${activeProfile.temperature.toFixed(1)} · ${formatThinkingModeLabel(activeThinkingMode, language)}`;
                            }
                            if (meta.supportsThinking) {
                              return `${meta.name}${provSuffix} · ${t('app.thinkingPrefix')}: ${formatThinkingModeLabel(
                                activeThinkingMode,
                                language
                              )}`;
                            }
                            if (meta.supportsTemperature) {
                              return `${meta.name}${provSuffix} · T ${activeProfile.temperature.toFixed(1)}`;
                            }
                            return `${meta.name}${provSuffix}`;
                          })()
                        : `${activeProfile.selectedModel} · T ${activeProfile.temperature.toFixed(1)}${
                            activeProfile.provider === 'ollama'
                              ? ` · ${formatCtxShortLocalized(activeProfile.numCtx)}`
                              : ''
                          }`}
                    </div>
                  </div>
                )}
              </button>

              {/* Quick 1-click Pause / Reiner-Chat Toggle (Ban) */}
              <button
                type="button"
                onClick={handleToggleNoAiMode}
                aria-pressed={isNoAiMode}
                className={`min-h-[38px] min-w-[38px] flex items-center justify-center rounded-full transition-colors shrink-0 ${
                  isNoAiMode
                    ? 'bg-rose-500/18 border border-rose-500/45 text-rose-600 dark:text-rose-400 hover:bg-rose-500/25'
                    : 'text-[#5F6368] dark:text-[#9AA0A6] hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400'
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

              {modelPickerOpen && (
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

                        const thinkingOptions: Array<{ id: ThinkingMode; label: string }> =
                          selectedCloudMeta.provider === 'gemini'
                            ? [
                                { id: 'auto', label: t('composer.thinkingShortAuto') },
                                { id: 'off_min', label: t('composer.thinkingShortOff') },
                                { id: 'medium', label: t('composer.thinkingShortMedium') },
                                { id: 'high', label: t('composer.thinkingShortHigh') },
                              ]
                            : [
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
              )}
            </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-0.5 sm:gap-1 w-full sm:w-auto shrink-0 border-t border-black/5 dark:border-white/5 pt-1 sm:border-t-0 sm:pt-0">
            {wolConfig.enabled && (
              <button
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
            {enabledModules.conference && (() => {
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

              if (showConferenceBarBelow) {
                return null;
              }

              return (
                <button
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
            {!simpleMode && enabledModules.workbench && (
              <button
                type="button"
                onClick={() => {
                  setWorkbenchPanelOpen((prev) => {
                    const nextOpen = !prev;
                    if (nextOpen && activeConversation?.id) {
                      markConversationWorkbenchLinked(activeConversation.id);
                    }
                    return nextOpen;
                  });
                }}
                className={`min-h-[38px] min-w-[38px] sm:min-h-[44px] sm:min-w-[44px] inline-flex items-center justify-center gap-1.5 rounded-full px-2 sm:px-2.5 transition-colors ${
                  workbenchPanelOpen || workbenchDbStats.isPopulated
                    ? 'text-[var(--lumina-accent-text)] hover:bg-[var(--lumina-accent-soft)]/45'
                    : 'text-[var(--lumina-accent-text)]/45 hover:text-[var(--lumina-accent-text)] hover:bg-[var(--lumina-accent-soft)]/35'
                }`}
                title={
                  t('app.wbToggleTitle')
                }
                aria-label={t('app.wbToggleAria')}
                aria-pressed={workbenchPanelOpen}
              >
                <Wrench className={`w-5 h-5 shrink-0 ${isWorkbenchRunning ? 'animate-pulse' : ''}`} />
                {workbenchDbStats.blockCount > 0 && (
                  <span className="text-[11px] font-mono font-semibold tabular-nums">
                    {workbenchDbStats.blockCount}
                  </span>
                )}
              </button>
            )}
            {!simpleMode && (
              <button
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

            {!simpleMode && activeConversation && activeConversation.messages.length > 0 && (
              <button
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
              type="button"
              onClick={() => handleNewChat()}
              className="lg:hidden min-h-[38px] min-w-[38px] flex items-center justify-center rounded-full text-[var(--lumina-accent-text)] hover:bg-[var(--lumina-accent-soft)]/45 transition-colors"
              title={t('sidebar.newChat')}
              aria-label={t('sidebar.newChat')}
            >
              <Plus className="w-5 h-5" />
            </button>

            {/* Quick Color Palette Picker */}
            <div className="relative" ref={palettePickerRef}>
              <button
                type="button"
                onClick={() => setPalettePickerOpen((prev) => !prev)}
                className="min-h-[38px] min-w-[38px] sm:min-h-[44px] sm:min-w-[44px] flex items-center justify-center rounded-full text-[var(--lumina-accent-text)] hover:bg-[var(--lumina-accent-soft)]/45 transition-colors"
                title={t('app.choosePaletteTitle')}
                aria-label={t('app.choosePaletteTitle')}
              >
                <Palette className="w-5 h-5" />
              </button>

              {palettePickerOpen && (
                <div className="absolute right-0 mt-1.5 w-60 max-w-[calc(100vw-1rem)] rounded-2xl bg-[var(--lumina-surface-elevated)] border border-black/10 dark:border-white/10 shadow-xl p-2 z-50">
                  <div className="flex items-center justify-between gap-2 pl-2.5 pr-1 py-1 mb-0.5">
                    <span className="text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                      {t('app.choosePaletteTitle')}
                    </span>
                    <button
                      type="button"
                      onClick={toggleTheme}
                      className="h-8 w-8 flex items-center justify-center rounded-full text-[var(--lumina-accent-text)] hover:bg-[var(--lumina-accent-soft)]/50 transition-colors shrink-0"
                      title={t('app.toggleThemeTitle')}
                      aria-label={t('app.toggleThemeTitle')}
                    >
                      <Sun className="w-4 h-4 hidden dark:block" />
                      <Moon className="w-4 h-4 block dark:hidden" />
                    </button>
                  </div>
                  <div className="space-y-1">
                    {COLOR_PALETTES.map((pal) => {
                      const isChosen = activePaletteId === pal.id;
                      return (
                        <button
                          key={pal.id}
                          type="button"
                          onClick={() => {
                            setSettings((prev) => ({ ...prev, palette: pal.id }));
                            setPalettePickerOpen(false);
                          }}
                          className={`w-full min-h-[40px] flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left transition-colors ${
                            isChosen
                              ? 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-soft-fg)]'
                              : 'hover:bg-black/5 dark:hover:bg-white/6'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold truncate">
                              {localizePaletteName(pal.id, t)}
                            </div>
                            <div className="text-[10px] opacity-75 truncate">
                              {localizePaletteSubtitle(pal.id, t)}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {pal.swatches.map((hex, idx) => (
                              <span
                                key={idx}
                                className="w-3 h-3 rounded-full border border-black/10 dark:border-white/15"
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => openSettings('engines')}
              className="min-h-[38px] min-w-[38px] sm:min-h-[44px] sm:min-w-[44px] flex items-center justify-center rounded-full text-[var(--lumina-accent-text)] hover:bg-[var(--lumina-accent-soft)]/45 transition-colors"
              title={t('app.settingsHeaderTitle')}
              aria-label={t('app.headerSettingsBtn')}
            >
              <Settings className="w-5 h-5" />
            </button>

            {appLockActive && (
              <button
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
        </header>

        {/* Dedicated Slim Conference Status Bar (directly below header so top bar stays roomy) */}
        {enabledModules.conference && (() => {
          const rememberedRoom =
            p2pStatus.roomCode ||
            p2pSync.getLastRoomCode() ||
            activeConversation?.conferenceRoomCode ||
            '';
          const showConferenceBar = Boolean(
            p2pStatus.roomCode ||
              p2pStatus.connectedPeers.length > 0 ||
              p2pStatus.connectionState === 'signaling' ||
              p2pStatus.connectionState === 'connecting' ||
              p2pStatus.connectionState === 'error' ||
              (p2pDisconnectedAlert && rememberedRoom)
          );
          if (!showConferenceBar) return null;

          const boundConvId = p2pStatus.boundConversationId;
          const isOtherChatBound = Boolean(
            boundConvId && activeConversation?.id !== boundConvId
          );
          const teilnehmerAnzahl = p2pStatus.connectedPeers.length + 1;
          const peerNamesWithIds = p2pStatus.connectedPeers
            .map((peer) => {
              const name = (
                peer.senderName ||
                peer.displayName ||
                ct(language, 'confPeerFallback')
              ).trim();
              return peer.senderDeviceId ? `${name} (${peer.senderDeviceId})` : name;
            })
            .join(', ');
          const hasConnectedPeers = p2pStatus.connectedPeers.length > 0;
          const isDisconnectedState =
            !hasConnectedPeers &&
            (p2pDisconnectedAlert || p2pStatus.connectionState === 'error');

          return (
            <div
              className={`shrink-0 border-b px-3 sm:px-5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs transition-colors ${
                hasConnectedPeers
                  ? 'border-emerald-500/25 bg-emerald-500/8 text-emerald-800 dark:text-emerald-200'
                  : isDisconnectedState
                  ? 'border-rose-500/30 bg-rose-500/10 text-rose-800 dark:text-rose-200'
                  : 'border-amber-500/25 bg-amber-500/8 text-amber-900 dark:text-amber-200'
              }`}
              role="status"
            >
              <button
                type="button"
                onClick={() => {
                  if (isOtherChatBound && boundConvId) {
                    setActiveConversationId(boundConvId);
                  } else {
                    openSettings('conference');
                  }
                }}
                className="inline-flex items-center gap-1.5 font-semibold text-left hover:underline min-w-0"
                title={
                  isOtherChatBound
                    ? ct(language, 'barPrivateSwitchTooltip')
                    : ct(language, 'barSettingsTooltip')
                }
              >
                <span className="truncate">
                  {hasConnectedPeers
                    ? isOtherChatBound
                      ? ct(language, 'barPrivateActive', {
                          count: teilnehmerAnzahl,
                          peers: peerNamesWithIds,
                        })
                      : ct(language, 'barActive', {
                          count: teilnehmerAnzahl,
                          peers: peerNamesWithIds,
                        })
                    : isDisconnectedState
                    ? ct(language, 'barInterrupted', {
                        roomSuffix: rememberedRoom ? ` · ${rememberedRoom}` : '',
                      })
                    : ct(language, 'barWaiting', {
                        room: rememberedRoom,
                        id: matrixelDeviceId,
                      })}
                </span>
              </button>

              <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                {!hasConnectedPeers && rememberedRoom && (
                  <button
                    type="button"
                    disabled={isReconnectingP2P}
                    onClick={() => void handleReconnectConference()}
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/45 bg-emerald-600 hover:bg-emerald-500 text-white px-2.5 py-0.5 text-[11px] font-semibold shadow-xs disabled:opacity-65 transition-colors"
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
                  onClick={() => openSettings('conference')}
                  className="inline-flex items-center gap-1 rounded-lg border border-black/12 dark:border-white/15 bg-black/5 dark:bg-white/8 hover:bg-black/10 dark:hover:bg-white/14 px-2 py-0.5 text-[11px] font-medium transition-colors"
                  title={ct(language, 'barSettingsTooltip')}
                >
                  <Users className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">{ct(language, 'tabConference')}</span>
                </button>
                <button
                  type="button"
                  onClick={handleStopConference}
                  className="inline-flex items-center gap-0.5 rounded-lg border border-rose-500/30 bg-rose-500/12 hover:bg-rose-500/22 text-rose-700 dark:text-rose-300 px-2 py-0.5 text-[11px] font-semibold transition-colors"
                  title={ct(language, 'barDisconnectTooltip')}
                >
                  <span>✕ {ct(language, 'barDisconnectBtn')}</span>
                </button>
              </div>
            </div>
          );
        })()}

        {/* Split-Screen Workspace: Left Conversation Chat + Right Live Workbench Developer Panel */}
        <div className="flex flex-1 min-h-0 overflow-hidden">
          <div className="flex flex-1 flex-col min-w-0 min-h-0">
        {/* Scrollable Chat Viewport */}
        <main
          ref={mainScrollRef}
          onScroll={(e) => {
            const el = e.currentTarget;
            const distanceToBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
            isNearBottomRef.current = distanceToBottom < 140;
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
              <div className="space-y-3 mb-8">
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
                scrollContainerRef={mainScrollRef}
                onScrollToBottom={() => {
                  isNearBottomRef.current = true;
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
              <div ref={messagesEndRef} className="h-4" />
            </>
          )}
        </main>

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
            isCompressingMemory={isCompressingMemory}
            simpleMode={simpleMode}
            onOpenSettings={() => openSettings('engines')}
            quoteInsert={quoteInsert}
            showWorkbenchToggle={enabledModules.workbench}
            onSendToWorkbench={handleExecuteInWorkbench}
            isWorkbenchRunning={isWorkbenchRunning}
          />
        </footer>
          </div>

          {enabledModules.workbench && (
            <WorkbenchPanel
              isOpen={workbenchPanelOpen}
              activeProjectId={activeConvProjectId}
              isProjectLinked={Boolean(activeConversation?.workbenchLinked)}
              onLinkProject={(pid) => { if (activeConversation?.id) void linkConversationToProject(activeConversation.id, pid); }}
              onCreateProject={(name) => { if (activeConversation?.id) void createNewProjectForConversation(activeConversation.id, name); }}
              onUnlinkProject={() => { if (activeConversation?.id) unlinkProjectFromConversation(activeConversation.id); }}
              availableModelOptions={workbenchModelOptions}
              chatWbSettings={activeConversation?.workbenchSettings ?? draftWorkbenchSettings}
              defaultMaintenanceModel={settings.workbenchMaintenanceModel ?? 'auto'}
              onUpdateChatWbSettings={(patch) => updateConversationWbSettings(activeConversation?.id, patch)}
              assistantModelGroups={buildAllAssistantModelGroups({ profiles, settings, cloudHealth, currentValue: (activeConversation?.workbenchSettings ?? draftWorkbenchSettings)?.modelOverride })}
              externalOrder={pendingExternalWbOrder ? { id: pendingExternalWbOrder.id, requirement: pendingExternalWbOrder.requirement } : null}
              onExternalOrderComplete={(summaryText) => {
                const ord = pendingExternalWbOrder;
                setPendingExternalWbOrder(null);
                if (!ord?.reportBack || !ord.conversationId || !summaryText) return;
                const targetConv = conversationsRef.current.find((c) => c.id === ord.conversationId);
                if (!targetConv) return;
                const doneNow = Date.now();
                const highestIdx = targetConv.messages
                  .filter((m) => m.type !== 'system_notice')
                  .reduce((mx, m, idx) => Math.max(mx, typeof m.msgIndex === 'number' ? m.msgIndex : idx + 1), 0);
                const completionMsg: ChatMessage = {
                  id: `a-wb-${doneNow}`,
                  role: 'assistant',
                  type: 'chat',
                  msgIndex: highestIdx + 1,
                  content: summaryText,
                  modelLabel: 'Werkbank-Protokoll',
                  modelProvider: '🛠️ Werkbank',
                  modelName: 'Werkbank-Protokoll',
                  senderName: '🛠️ Werkbank',
                  createdAt: doneNow,
                };
                const updatedMsgs = [...targetConv.messages, completionMsg];
                conversationsRef.current = conversationsRef.current.map((c) =>
                  c.id === targetConv.id ? { ...c, updatedAt: doneNow, messageCount: Math.max((c.messageCount ?? 0) + 1, updatedMsgs.length), messages: updatedMsgs } : c
                );
                setConversations((prev) =>
                  prev.map((c) => (c.id === targetConv.id ? { ...c, updatedAt: doneNow, messageCount: Math.max((c.messageCount ?? 0) + 1, updatedMsgs.length), messages: updatedMsgs } : c))
                );
              }}
              onClose={() => setWorkbenchPanelOpen(false)}
              autoWrite={workbenchAutoWrite}
              onToggleAutoWrite={() => setWorkbenchAutoWrite((prev) => !prev)}
              isRunning={isWorkbenchRunning}
              activeModelLabel={activeProfile.selectedModel}
              onRunOrder={async (instruction, onProgress) => {
                if (isWorkbenchRunning || workbenchAbortRef.current) return;
                if (
                  activeConversation?.id &&
                  (!activeConversation.workbenchLinked ||
                    !activeConversation.workbenchId ||
                    activeConversation.workbenchId.startsWith('proj-conv-'))
                ) {
                  await linkConversationToProject(activeConversation.id, MATRIXEL_CORE_WORKBENCH_ID);
                }
                const controller = new AbortController();
                workbenchAbortRef.current = controller;
                setIsWorkbenchRunning(true);
                try {
                  const wbBudget = (activeConversation?.workbenchSettings ?? draftWorkbenchSettings)?.thinkingBudget;
                  const thinkingLevel: ThinkingDepth = wbBudget === 'fast' ? 'LOW' : wbBudget === 'deep' ? 'HIGH' : (activeThinkingMode === 'off_min' ? 'LOW' : 'MEDIUM');
                  const resolvedProf = resolveChatWorkbenchProfile(activeConversation);
                  const res = await executeWorkbenchTask({
                    requirement: instruction,
                    sourceConversationId: activeConversation?.id,
                    sourceConversationTitle: activeConversation?.title,
                    profile: resolvedProf,
                    model: resolvedProf.selectedModel,
                    thinkingLevel,
                    autoWrite: workbenchAutoWrite,
                    signal: controller.signal,
                    onProgress,
                  } as any);
                  setWorkbenchDbStats(getWorkbenchDbStats(res.db));
                  return res;
                } finally {
                  workbenchAbortRef.current = null;
                  setIsWorkbenchRunning(false);
                }
              }}
              onStopRun={handleStopWorkbenchRun}
              onManageModels={() => openSettings('engines')}
              onOpenWorkbenchInspector={() => {
                setMemoryInspectorInitialTab('workbench');
                setMemoryModalOpen(true);
              }}
            />
          )}
        </div>
      </div>

      <SettingsModal
        isOpen={settingsOpen}
        initialTab={settingsTab}
        onClose={() => setSettingsOpen(false)}
        profiles={profiles}
        settings={settings}
        cloudHealth={cloudHealth}
        onRefreshCloudHealth={async () => {
          setMemoryError(null);
          await refreshCloudHealth();
        }}
        onUpdateProfile={(updated) => {
          setMemoryError(null);
          // Settings edits per-model defaults for new chats only — never mutate existing open chats.
          setProfiles((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
        }}
        onUpdateSettings={(partial) => {
          setMemoryError(null);
          setSettings((prev) => ({ ...prev, ...partial }));
        }}
        onExportAllChats={handleExportAllJSON}
        onImportChats={handleImportJSON}
        totalChatsCount={conversations.length}
        onClearAllChats={() => {
          lastExplicitDeleteAtRef.current = Date.now();
          const allIds = conversationsRef.current.map((c) => c.id);
          for (const id of allIds) {
            explicitlyDeletedIdsRef.current.add(toSafeFirestoreId(id, 'chat'));
          }
          conversationsRef.current = [];
          setConversations([]);
          setActiveConversationId(null);
          resetNewChatCleanState();
          if (cloudUser && allIds.length > 0) {
            const uid = cloudUser.uid;
            enqueueCloudWrite(async () => {
              for (const id of allIds) {
                await deleteConversationInCloud(uid, id);
              }
            });
          }
        }}
        syncProvider={syncProvider}
        onChangeSyncProvider={handleChangeSyncProvider}
        cloudSyncEnabled={cloudSyncEnabled}
        onToggleCloudSyncEnabled={handleToggleCloudSyncEnabled}
        firebaseAvailable={isFirebaseConfigured}
        supabaseConfigured={supabaseConfiguredState}
        firebaseUserEmail={activeFirebaseMappedUser?.email ?? null}
        supabaseConnectedLabel={
          activeSupabaseUser?.email || activeSupabaseUser?.displayName || null
        }
        cloudUser={cloudUser}
        pendingVerificationUser={pendingVerificationUser}
        cloudSyncAvailable={cloudSyncAvailable}
        cloudSyncStatus={cloudSyncStatus}
        cloudSyncError={cloudSyncError}
        onManualSync={() => void handleManualSyncNow()}
        onTransferAllChatsToCloud={() => void handleTransferAllChatsToCloud()}
        cloudTransferProgress={cloudTransferProgress}
        onSignInGoogle={() => setAuthModalOpen(true)}
        onSignOutGoogle={() => void handleSignOutGoogle()}
        defaultAi={defaultAi}
        onSetDefaultAi={handleSetDefaultAi}
        onClearDefaultAi={handleClearDefaultAi}
        visionTarget={visionTarget}
        onUpdateVisionTarget={handleUpdateVisionTarget}
        quotaGuardEnabled={quotaGuardEnabled}
        onToggleQuotaGuard={handleToggleQuotaGuard}
        loadLimit30Enabled={loadLimit30Enabled}
        onToggleLoadLimit30={handleToggleLoadLimit30}
        onLoadAllMessages={() => void handleLoadAllOlderMessages(activeConversation?.id)}
        activeConvHasMoreOlder={Boolean(
          cloudUser && activeConversation && hasUnloadedCloudHistory(activeConversation)
        )}
        isLoadingAllMessages={Boolean(
          activeConversation && loadingOlderConvId === activeConversation.id
        )}
        onLockAppNow={() => setIsAppLocked(true)}
        userProfile={userProfile}
        matrixelDeviceId={matrixelDeviceId}
        onUpdateUserProfile={(nextProfile) => setUserProfile(saveLocalUserProfile(nextProfile))}
        activeConversationId={activeConversation?.id ?? null}
        activeConversationTitle={activeConversation?.title}
        onStartConferenceForActiveChat={handleStartConferenceForActiveChat}
        onStopConference={handleStopConference}
      />

      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        syncProvider={syncProvider}
        cloudUser={cloudUser}
        pendingVerificationUser={pendingVerificationUser}
        onGoogleSignIn={handleSignInGoogle}
        onRefreshVerification={handleRefreshEmailVerification}
        onResendVerification={handleResendEmailVerification}
        onSignOut={handleSignOutGoogle}
        externalError={cloudSyncError}
      />

      <ArchiveModal
        isOpen={archiveOpen}
        onClose={() => setArchiveOpen(false)}
        conversations={conversations}
        isCloudSynced={Boolean(cloudUser)}
        onOpenArchivedConversation={(id) => {
          if (isGenerating) handleStop();
          setDraftChatConfig(null);
          setActiveConversationId(id);
        }}
        onRestoreConversation={handleToggleArchiveConversation}
        onExportConversation={(id) => void handleExportConversation(id)}
        onExportConversationPdf={(id) => void handleExportConversationPdf(id)}
        onDeleteConversation={handleDeleteConversation}
        onBulkArchiveOlderThan={handleBulkArchiveOlderThan}
      />

      <MemoryInspectorModal
        isOpen={memoryModalOpen}
        onClose={() => setMemoryModalOpen(false)}
        initialTab={memoryInspectorInitialTab}
        conversationId={activeConversationId ?? '__new__'}
        conversationTitle={activeConversation?.title ?? t('common.untitled')}
        hasActiveConversation={Boolean(activeConversation)}
        activeModelLabel={activeProfile.selectedModel}
        memory={activeMemory}
        messages={activeConversation?.messages ?? []}
        isCompressing={isCompressingMemory}
        compressingBlockId={compressingBlockId}
        memoryError={memoryError ? humanizeModelError(memoryError, t('modelHealth.selectedMemoryModel')) : null}
        utilityModel={settings.utilityModel ?? 'auto'}
        onChangeUtilityModel={(nextMod) => {
          setMemoryError(null);
          setSettings((prev) => ({ ...prev, utilityModel: nextMod }));
        }}
        assistantModelOptions={buildAllAssistantModelGroups({ profiles, settings, cloudHealth }).flatMap((g) => g.items)}
        onUpdateMemory={handleUpdateMemory}
        onCompressNow={handleCompressNow}
        onRecompressBlock={handleRecompressBlock}
        onOpenSettings={() => openSettings('behavior')}
      />

      <ProfileModal
        isOpen={profileModalOpen}
        profile={userProfile}
        onClose={() => setProfileModalOpen(false)}
        onSave={(nextProfile) => setUserProfile(saveLocalUserProfile(nextProfile))}
      />

      <AppLockOverlay
        isOpen={isAppLocked}
        onUnlock={() => {
          lastUserActivityAtRef.current = Date.now();
          hiddenSinceAtRef.current = null;
          setIsAppLocked(false);
        }}
      />
    </div>
  );
}
