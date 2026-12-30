import { applyActiveDesignToDom } from '../designs/designRegistry';
import React, { useEffect, useRef, useState } from 'react';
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
} from '../types/chat';
import { COLOR_PALETTES } from '../constants/palettes';
import {
  getDefaultVisionTarget,
  isVisionSameAsActive,
  loadVisionTarget,
  resolveVisionEngineProfile,
  saveVisionTarget,
  type VisionTargetConfig,
} from '../constants/visionRouter';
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
} from '../services/llmClient';
import { isNativeApp } from '../services/secureKeyStore';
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
} from '../firebase';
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
} from '../services/chatSync';
import {
  hasEncryptedOrLockedPrefix,
  hydrateE2EEPersistentStorage,
  isE2EEActive,
  isE2EELockedPlaceholder,
  reDecryptConversationsInMemory,
  subscribeE2EEConfigChange,
} from '../services/cryptoService';
import {
  getAppLockTimeout,
  hydrateAppLockPersistentStorage,
  isAppLockActive,
  shouldStartLocked,
  subscribeAppLockConfigChange,
  type AppLockTimeout,
} from '../services/appLockService';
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
} from '../supabase';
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
} from '../services/memoryService';
import {
  countMessagesInVaultConversations,
  loadSingleChatFromVault,
  isChatPersistedInVault,
  flushPendingLocalVaultNow,
  loadStateFromLocalVault,
  offloadConversationMediaToVault,
  saveStateToLocalVault,
} from '../services/localDiskVault';
import {
  loadEnabledModules,
  saveEnabledModules,
  subscribeModuleRegistryChange,
  type EnabledModulesState,
} from '../modules/moduleRegistry';
import {
  clearDefaultAi,
  isSameDefaultAi,
  loadDefaultAi,
  normalizeDefaultAiModel,
  saveDefaultAi,
  type DefaultAiConfig,
} from '../constants/defaultAi';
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
} from '../i18n/translations';
import { defaultLocalVaultBootGate } from '../core/sync/LocalVaultBootGate';
import { mapFirebaseUserToCloudUser, STORAGE_KEYS, loadDeviceChatConfigs, saveDeviceChatConfigs, DEFAULT_SETTINGS, safeLoadJSON, makeTitleFromPrompt, buildDraftConfigFromDefaultAi, NO_AI_PROFILE, isNoAiConfig, LAST_ACTIVE_AI_KEYS } from '../app/appConfigHelpers';
import type { DeviceChatConfig, DraftChatConfig } from '../app/appConfigHelpers';

export interface UseAppPersistenceAndAuthParams {
  activeConversationId: string | null;
  activeConversationIdRef: React.RefObject<string | null>;
  activePaletteId: ColorPaletteId;
  appLockActive: boolean;
  appLockTimeout: AppLockTimeout;
  cloudUserRef: React.RefObject<CloudUser | null>;
  conversations: Conversation[];
  conversationsRef: React.MutableRefObject<Conversation[]>;
  e2eeConfigVersion: number;
  geminiConfigured: boolean;
  hiddenSinceAtRef: React.RefObject<number | null>;
  isAppLocked: boolean;
  language: import('../i18n/translations').LanguageCode;
  lastUserActivityAtRef: React.RefObject<number>;
  modelPickerOpen: boolean;
  modelPickerRef: React.RefObject<HTMLDivElement | null>;
  palettePickerOpen: boolean;
  palettePickerRef: React.RefObject<HTMLDivElement | null>;
  profiles: EngineProfile[];
  setActiveConversationId: React.Dispatch<React.SetStateAction<string | null>>;
  setAppLockActive: React.Dispatch<React.SetStateAction<boolean>>;
  setAppLockTimeoutState: React.Dispatch<React.SetStateAction<AppLockTimeout>>;
  setCloudHealth: React.Dispatch<React.SetStateAction<CloudProvidersHealth>>;
  setCloudSyncEnabledState: React.Dispatch<React.SetStateAction<boolean>>;
  setCloudSyncError: React.Dispatch<React.SetStateAction<string | null>>;
  setCloudSyncStatus: React.Dispatch<React.SetStateAction<'idle' | 'syncing' | 'synced' | 'paused' | 'error'>>;
  setConversations: React.Dispatch<React.SetStateAction<Conversation[]>>;
  setE2eeActive: React.Dispatch<React.SetStateAction<boolean>>;
  setE2eeConfigVersion: React.Dispatch<React.SetStateAction<number>>;
  setFirebaseAuthEmailVerified: React.Dispatch<React.SetStateAction<boolean>>;
  setFirebaseAuthReady: React.Dispatch<React.SetStateAction<boolean>>;
  setIsAppLocked: React.Dispatch<React.SetStateAction<boolean>>;
  setModelPickerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setPalettePickerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setProfiles: React.Dispatch<React.SetStateAction<EngineProfile[]>>;
  setRawFirebaseUser: React.Dispatch<React.SetStateAction<FirebaseUser | null>>;
  setRawSupabaseUser: React.Dispatch<React.SetStateAction<CloudUser | null>>;
  setSettings: React.Dispatch<React.SetStateAction<AppSettings>>;
  setSupabaseAuthReady: React.Dispatch<React.SetStateAction<boolean>>;
  setSupabaseConfigVersion: React.Dispatch<React.SetStateAction<number>>;
  setSupabaseRoomIdState: React.Dispatch<React.SetStateAction<string>>;
  setSyncProviderState: React.Dispatch<React.SetStateAction<SyncProvider>>;
  setVisionTarget: React.Dispatch<React.SetStateAction<VisionTargetConfig>>;
  settings: AppSettings;
  settingsRef: React.RefObject<AppSettings>;
  supabaseConfigVersion: number;
  t: (key: import('../i18n/LanguageContext').AppTranslationKey, varsOrFallback?: import('../i18n/translations').TranslateVars | string) => string;
  visionWasExplicitlySavedRef: React.RefObject<boolean>;
}

export function useAppPersistenceAndAuth({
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
}: UseAppPersistenceAndAuthParams) {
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
      localStorage.removeItem(STORAGE_KEYS.conversations);
    } catch {}
  }, []);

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

        const countLoadedMsgs = (list: Conversation[]) =>
          list.reduce((sum, c) => sum + (Array.isArray(c?.messages) ? c.messages.length : 0), 0);

        const currentLoadedCount = countLoadedMsgs(currentConvs);
        const vaultLoadedCount = countLoadedMsgs(vaultConvs);

        const activeIdNow = activeConversationIdRef.current ?? vault?.activeConvId ?? null;
        const activeVaultConv = activeIdNow ? vaultConvs.find((c) => c.id === activeIdNow) : undefined;
        const activeCurrentConv = activeIdNow ? currentConvs.find((c) => c.id === activeIdNow) : undefined;
        const activeVaultHasMoreLoaded =
          Boolean(activeVaultConv && Array.isArray(activeVaultConv.messages)) &&
          (activeVaultConv?.messages?.length ?? 0) > (activeCurrentConv?.messages?.length ?? 0);

        const hasUnloadedLocalStubs = currentConvs.some(
          (c) => (c.messages?.length ?? 0) === 0 && ((c.messageCount ?? 0) > 0 || c._messagesLoaded !== true)
        );
        if (
          vaultConvs.length > 0 &&
          (!localVaultHydratedRef.current ||
            hasUnloadedLocalStubs ||
            vaultLoadedCount > currentLoadedCount ||
            vaultMsgCount > currentMsgCount ||
            currentConvs.length === 0 ||
            activeVaultHasMoreLoaded)
        ) {
          const currentById = new Map(currentConvs.map((c) => [c.id, c]));
          const vaultIds = new Set(vaultConvs.map((c) => c.id));

          const restored = vaultConvs.map((c) => {
            const rawVaultMsgs = Array.isArray(c?.messages) ? c.messages : [];
            const liveConv = currentById.get(c.id);
            const liveMsgs = Array.isArray(liveConv?.messages) ? liveConv.messages : [];

            let combinedRawMsgs: ChatMessage[] = rawVaultMsgs;
            if (liveMsgs.length > 0) {
              if (rawVaultMsgs.length === 0 && c._messagesLoaded === false) {
                combinedRawMsgs = liveMsgs;
              } else {
                const seenIds = new Set(rawVaultMsgs.map((m) => m.id));
                const missingLive = liveMsgs.filter((m) => m?.id && !seenIds.has(m.id));
                if (missingLive.length > 0) {
                  combinedRawMsgs = [...rawVaultMsgs, ...missingLive].sort(
                    (a, b) => (a.createdAt || 0) - (b.createdAt || 0)
                  );
                }
              }
            }

            const sanitizedMsgs: ChatMessage[] = combinedRawMsgs.map((m) => {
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
            const effectiveMessageCount = Math.max(
              c.messageCount ?? 0,
              liveConv?.messageCount ?? 0,
              sanitizedMsgs.length
            );
            const firstRealMsgIndex = sanitizedMsgs.find(
              (m) => m.type !== 'system_notice'
            )?.msgIndex;
            const isPartial =
              effectiveMessageCount > sanitizedMsgs.length ||
              (typeof firstRealMsgIndex === 'number' && firstRealMsgIndex > 1);
            if (sanitizedMsgs.length === 0 && (c._messagesLoaded === false || effectiveMessageCount > 0)) {
              return {
                ...c,
                updatedAt: Math.max(c.updatedAt ?? 0, liveConv?.updatedAt ?? 0),
                messageCount: effectiveMessageCount,
                messages: [],
                _messagesLoaded: false,
              };
            }
            const indexedMsgs = ensureMessageIndices(sanitizedMsgs, {
              preserveBaseOffset: isPartial,
            });
            return {
              ...c,
              updatedAt: Math.max(c.updatedAt ?? 0, liveConv?.updatedAt ?? 0),
              messageCount: Math.max(effectiveMessageCount, indexedMsgs.length),
              _messagesLoaded: true,
              messages: indexedMsgs,
            };
          });

          const brandNewLiveConvs = currentConvs.filter(
            (c) => c.id && !vaultIds.has(c.id) && c.id !== '__matrixel_notes_todo_board_v1__'
          );
          const mergedAll = [...brandNewLiveConvs, ...restored];
          let filteredRestored = mergedAll.filter((c) => c.id !== '__matrixel_notes_todo_board_v1__');

          const targetActiveId =
            (() => { try { const id = window.localStorage.getItem("matrixel_last_active_chat_id_v1"); if (id === "__new__") return "__new__"; if (id && filteredRestored.some((c) => c.id === id)) return id; } catch {} return vault?.activeConvId && filteredRestored.some((c) => c.id === vault.activeConvId) ? vault.activeConvId : null; })() ??
              (filteredRestored.find((c) => !c.archived)?.id ?? filteredRestored[0]?.id ?? null);

          // Deterministischer Lokal-Vorrang: Aktiven Chat noch VOR Freigabe des Sync-Gates komplett aus dem Vault laden!
          if (targetActiveId && targetActiveId !== '__new__') {
            const activeEntry = filteredRestored.find((c) => c.id === targetActiveId);
            if (activeEntry && (activeEntry._messagesLoaded === false || activeEntry.messages.length === 0)) {
              const fullActive = await loadSingleChatFromVault(targetActiveId).catch(() => null);
              if (fullActive && Array.isArray(fullActive.messages) && fullActive.messages.length > 0) {
                const indexedActive = ensureMessageIndices(fullActive.messages as ChatMessage[], {
                  preserveBaseOffset: (fullActive.messageCount ?? 0) > fullActive.messages.length,
                });
                filteredRestored = filteredRestored.map((c) =>
                  c.id === targetActiveId
                    ? {
                        ...c,
                        ...fullActive,
                        _messagesLoaded: true,
                        messages: indexedActive,
                        messageCount: Math.max(c.messageCount ?? 0, fullActive.messageCount ?? 0, indexedActive.length),
                      }
                    : c
                );
              }
            }
          }

          conversationsRef.current = filteredRestored;
          setConversations(filteredRestored);

          if (targetActiveId === '__new__') {
            activeConversationIdRef.current = null;
            setActiveConversationId(null);
          } else if (targetActiveId) {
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
          defaultLocalVaultBootGate.markReady();
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const warmChatOrderRef = useRef<string[]>([]);
  const probedVaultEmptyIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onAndroidPulled = () => {
      probedVaultEmptyIdsRef.current.clear();
      void loadStateFromLocalVault().then((vault) => {
        const vaultConvs = Array.isArray(vault?.conversations)
          ? (vault.conversations as Conversation[])
          : [];
        if (vaultConvs.length === 0) return;
        const activeNow = activeConversationIdRef.current;
        void (activeNow ? loadSingleChatFromVault(activeNow) : Promise.resolve(null)).then(
          (fullActive) => {
            setConversations((prev) => {
              const prevById = new Map(prev.map((c) => [c.id, c]));
              return vaultConvs.map((vc) => {
                if (activeNow && vc.id === activeNow && fullActive?.messages?.length) {
                  const clean = ensureMessageIndices(fullActive.messages as ChatMessage[], {
                    preserveBaseOffset: (fullActive.messageCount ?? 0) > fullActive.messages.length,
                  });
                  return { ...vc, ...fullActive, messages: clean, _messagesLoaded: true };
                }
                const old = prevById.get(vc.id);
                if (old && old._messagesLoaded && old.messages.length > 0 && (old.updatedAt ?? 0) >= (vc.updatedAt ?? 0)) {
                  return { ...vc, messages: old.messages, _messagesLoaded: true };
                }
                return vc;
              });
            });
          }
        );
      });
    };
    window.addEventListener('matrixel:android-vault-pulled', onAndroidPulled);
    return () => window.removeEventListener('matrixel:android-vault-pulled', onAndroidPulled);
  }, []);


  // Vault v2: Aktiven Chat IMMER zuerst lokal aus v2/chats/ nachladen (100% Lokal-Vorrang bei F5 & Raumwechsel) + LRU max 3 warm
  const activeVaultTarget = conversations.find((c) => c.id === activeConversationId);
  useEffect(() => {
    if (!activeConversationId) return;
    warmChatOrderRef.current = [
      activeConversationId,
      ...warmChatOrderRef.current.filter((id) => id !== activeConversationId),
    ].slice(0, 3);

    const target = conversationsRef.current.find((c) => c.id === activeConversationId);
    let cancelled = false;

    const shouldLoadFromLocalVault = Boolean(
      target &&
        (target._messagesLoaded === false ||
          (target.messages.length === 0 && !probedVaultEmptyIdsRef.current.has(activeConversationId)))
    );

    if (shouldLoadFromLocalVault) {
      if (target?._messagesLoaded !== false) {
        probedVaultEmptyIdsRef.current.add(activeConversationId);
      }
      void flushPendingLocalVaultNow().then(() => loadSingleChatFromVault(activeConversationId)).then((loaded) => {
        if (cancelled || !loaded) return;
        const rawMsgs = Array.isArray(loaded.messages) ? loaded.messages : [];
        if (rawMsgs.length === 0 && (target?.messages?.length ?? 0) > 0) return;
        const cleanMsgs = ensureMessageIndices(rawMsgs, {
          preserveBaseOffset: (loaded.messageCount ?? 0) > rawMsgs.length,
        });
        setConversations((prev) => {
          const warmSet = new Set(warmChatOrderRef.current);
          const next = prev.map((c) => {
            if (c.id === activeConversationId) {
              let mergedMsgs = cleanMsgs;
              if (c.messages.length > 0) {
                const byId = new Map(cleanMsgs.map((m) => [m.id, m]));
                for (const lm of c.messages) {
                  const vm = byId.get(lm.id);
                  if (!vm || (lm.content?.length ?? 0) >= (vm.content?.length ?? 0)) {
                    byId.set(lm.id, lm);
                  }
                }
                const unionSorted = Array.from(byId.values()).sort(
                  (a, b) => (a.createdAt || 0) - (b.createdAt || 0) || (a.msgIndex ?? 0) - (b.msgIndex ?? 0)
                );
                mergedMsgs = ensureMessageIndices(unionSorted, {
                  preserveBaseOffset: (loaded.messageCount ?? 0) > unionSorted.length,
                });
              }
              const localNewer = (c.updatedAt ?? 0) > (loaded.updatedAt ?? 0);
              return {
                ...c,
                ...loaded,
                ...(localNewer ? { title: c.title, updatedAt: c.updatedAt, memory: c.memory ?? loaded.memory } : {}),
                messages: mergedMsgs,
                _messagesLoaded: true,
                messageCount: Math.max(mergedMsgs.length, loaded.messageCount ?? 0, c.messageCount ?? 0),
              };
            }
            // Ältere geschlossene Chats NUR DANN aus dem RAM falten, wenn ihr neuester Stand bereits sicher in v2/chats/ gespeichert ist!
            if (
              c._messagesLoaded !== false &&
              !warmSet.has(c.id) &&
              c.messages.length > 0 &&
              isChatPersistedInVault(c)
            ) {
              probedVaultEmptyIdsRef.current.delete(c.id);
              return {
                ...c,
                messageCount: Math.max(c.messages.length, c.messageCount ?? 0),
                messages: [],
                _messagesLoaded: false,
              };
            }
            return c;
          });
          conversationsRef.current = next;
          return next;
        });
      });
    } else if (target && target.messages?.some((m) => m.attachments?.some((a) => (a.dataBase64?.length ?? 0) >= 2048))) {
      // Frische Base64-Bilder im aktiven Chat in den Media-Vault auslagern -> 0 Byte Base64 im Live-RAM!
      const offloadTimer = window.setTimeout(() => {
        const cur = conversationsRef.current.find((c) => c.id === activeConversationId);
        if (!cur) return;
        void offloadConversationMediaToVault(cur).then(({ conv: slimmed, changed }) => {
          if (cancelled || !changed) return;
          setConversations((prev) => {
            const next = prev.map((c) => (c.id === activeConversationId ? slimmed : c));
            conversationsRef.current = next;
            return next;
          });
        });
      }, 1800);
      return () => {
        cancelled = true;
        window.clearTimeout(offloadTimer);
      };
    }

    return () => {
      cancelled = true;
    };
  }, [
    activeConversationId,
    activeVaultTarget?.messages.length,
    activeVaultTarget?._messagesLoaded,
    activeVaultTarget?.messageCount,
  ]);

  const prevVaultActiveIdRef = useRef<string | null>(activeConversationId);
  useEffect(() => {
    if (!localVaultHydratedRef.current) return;
    const switchedChat = prevVaultActiveIdRef.current !== activeConversationId;
    prevVaultActiveIdRef.current = activeConversationId;
    saveStateToLocalVault(
      {
        conversations,
        activeConvId: activeConversationId,
        globalMemory: loadGlobalMemory(),
        settings,
      },
      { immediate: switchedChat }
    );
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
    const [workbenchDbStats, setWorkbenchDbStats] = useState<any>({ isPopulated: false, blockCount: 0, fileCount: 0, projectName: '' });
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
      applyActiveDesignToDom(settings.design || 'sculpted');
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
  }, [settings.theme, settings.palette, settings.design]);

  // Apply UI & font zoom (85% - 160%) to <html> root
  useEffect(() => {
    const clamped = Math.min(160, Math.max(85, Math.round(settings.uiZoom ?? 100)));
    document.documentElement.style.fontSize = `${clamped}%`;
  }, [settings.uiZoom]);

  // Two-finger pinch-to-zoom on touch screens (clamped 85% - 160%, persisted in 5% steps)
  useEffect(() => {
    let startDist = 0;
    let startZoom = 100;
    let liveZoom = 100;
    let pinching = false;

    const getTouchDist = (t: TouchList): number => {
      const dx = t[0].clientX - t[1].clientX;
      const dy = t[0].clientY - t[1].clientY;
      return Math.hypot(dx, dy);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        startDist = getTouchDist(e.touches);
        if (startDist > 24) {
          pinching = true;
          startZoom = Math.min(160, Math.max(85, Math.round(settings.uiZoom ?? 100)));
          liveZoom = startZoom;
        }
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!pinching || e.touches.length !== 2 || startDist <= 24) return;
      const dist = getTouchDist(e.touches);
      const ratio = dist / startDist;
      liveZoom = Math.min(160, Math.max(85, Math.round((startZoom * ratio) / 5) * 5));
      document.documentElement.style.fontSize = `${liveZoom}%`;
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (pinching && e.touches.length < 2) {
        pinching = false;
        if (liveZoom !== Math.round(settings.uiZoom ?? 100)) {
          setSettings((prev) => ({ ...prev, uiZoom: liveZoom }));
        }
      }
    };

    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchEnd, { passive: true });
    return () => {
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [settings.uiZoom]);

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
      if (modelPickerRef.current && !modelPickerRef.current.contains(e.target as Node) && !((e.target as Node as HTMLElement | null)?.closest?.('[data-mx-portal-popover="true"]'))) {
        setModelPickerOpen(false);
      }
      if (
        palettePickerRef.current &&
        !palettePickerRef.current.contains(e.target as Node) &&
        !(e.target instanceof Element && (e.target.closest('[data-mx-palette-portal="true"]') || e.target.closest('[data-mx-portal-popover="true"]')))
      ) {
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


  return {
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
  };
}
