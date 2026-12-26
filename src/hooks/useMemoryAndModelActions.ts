import { defaultModelCapabilityHydrator } from '../core/models/ModelCapabilityHydrator';
import { loadSingleChatFromVault } from '../services/localDiskVault';
import { p2pSync } from '../services/p2pSync';
import React from 'react';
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
  hasMemoryBlockGaps,
  sanitizeAndAlignConversationMemory,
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
  ChatComposer,
  type ComposerThinkingSelection,
  type WebSearchDepth,
} from '../components/ChatComposer';
import {
  clearDefaultAi,
  isSameDefaultAi,
  loadDefaultAi,
  normalizeDefaultAiModel,
  saveDefaultAi,
  type DefaultAiConfig,
} from '../constants/defaultAi';
import { mapFirebaseUserToCloudUser, STORAGE_KEYS, loadDeviceChatConfigs, saveDeviceChatConfigs, DEFAULT_SETTINGS, safeLoadJSON, makeTitleFromPrompt, buildDraftConfigFromDefaultAi, NO_AI_PROFILE, isNoAiConfig, LAST_ACTIVE_AI_KEYS } from '../app/appConfigHelpers';
import type { DeviceChatConfig, DraftChatConfig } from '../app/appConfigHelpers';
import { getPearlThermalStatus, invalidateConversationCache, loadCacheCompressionPrefs, resolveAdaptiveMemorySizing } from '../utils/cacheManager';

export interface UseMemoryAndModelActionsParams {
  activeConversation: Conversation | null;
  activeConversationId: string | null;
  activeProfile: EngineProfile;
  activeThinkingMode: ThinkingMode;
  baseDefaultProfile: EngineProfile;
  cloudUser: CloudUser | null;
  cloudUserRef: React.RefObject<CloudUser | null>;
  compressingConvIdsRef: React.RefObject<Set<string>>;
  conversationsRef: React.MutableRefObject<Conversation[]>;
  defaultAiToastTimerRef: React.RefObject<number | null>;
  enqueueCloudWrite: (task: () => Promise<void>) => Promise<void> | void;
  enqueueDebouncedCloudWrite: (key: string, task: () => Promise<void>, delayMs?: number) => void;
  formatCtxShortLocalized: (numCtx: number) => string;
  geminiConfiguredRef: React.MutableRefObject<boolean>;
  handleStop: () => void;
  isGenerating: boolean;
  isNoAiMode: boolean;
  language: import('../i18n/translations').LanguageCode;
  lastActiveAiRef: React.MutableRefObject<{ providerId: string; model: string }>;
  lowThinkingByConvRef: React.RefObject<Record<string, boolean>>;
  pendingRecompressQueueRef: React.RefObject<Map<string, Set<string>>>;
  pendingRecompressTimersRef: React.RefObject<Map<string, number>>;
  persistDeviceChatConfig: (convId: string, patch: Partial<import('../app/appConfigHelpers').DeviceChatConfig>) => void;
  profilesRef: React.RefObject<EngineProfile[]>;
  resolveConversationMessages: (conv: Conversation) => Promise<ChatMessage[]>;
  savedDefaultTimerRef: React.RefObject<number | null>;
  setChatParamSnapshot: React.Dispatch<React.SetStateAction<{
    profileId: string;
    model: string;
    temperature: number;
    numCtx: number;
    thinkingMode?: ThinkingMode;
  } | null>>;
  setCompressingBlockId: React.Dispatch<React.SetStateAction<string | null>>;
  setConversations: React.Dispatch<React.SetStateAction<Conversation[]>>;
  setDefaultAi: React.Dispatch<React.SetStateAction<DefaultAiConfig | null>>;
  setDefaultAiToast: React.Dispatch<React.SetStateAction<boolean>>;
  setDraftChatConfig: React.Dispatch<React.SetStateAction<DraftChatConfig | null>>;
  setDraftMemory: React.Dispatch<React.SetStateAction<ConversationMemory>>;
  setFetchingGeminiLive: React.Dispatch<React.SetStateAction<boolean>>;
  setGeminiLiveError: React.Dispatch<React.SetStateAction<string | null>>;
  setIsCompressingMemory: React.Dispatch<React.SetStateAction<boolean>>;
  setLastActiveAi: React.Dispatch<React.SetStateAction<{ providerId: string; model: string }>>;
  setLiveGeminiModels: React.Dispatch<React.SetStateAction<Array<{ id: string; name: string; contextLength?: number }>>>;
  setLowThinkingByConv: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  setMemoryError: React.Dispatch<React.SetStateAction<string | null>>;
  setModelPickerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setProfiles: React.Dispatch<React.SetStateAction<EngineProfile[]>>;
  setSavedDefaultToast: React.Dispatch<React.SetStateAction<boolean>>;
  setSettings: React.Dispatch<React.SetStateAction<AppSettings>>;
  setVisionTarget: React.Dispatch<React.SetStateAction<VisionTargetConfig>>;
  settings: AppSettings;
  settingsRef: React.RefObject<AppSettings>;
  t: (key: import('../i18n/LanguageContext').AppTranslationKey, varsOrFallback?: import('../i18n/translations').TranslateVars | string) => string;
  visionWasExplicitlySavedRef: React.RefObject<boolean>;
}

export function useMemoryAndModelActions({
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
}: UseMemoryAndModelActionsParams) {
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

      const hasExistingStyle = Boolean(baseMem.styleAndFacts && baseMem.styleAndFacts.trim().length > 0);
      const freezeStyleForHotCache = mode === 'chunk' && hasExistingStyle && getPearlThermalStatus(convId).isWarm;
      const computedNextMemory: ConversationMemory = {
        ...baseMem,
        styleAndFacts:
          freezeStyleForHotCache || baseMem.styleLocked
            ? baseMem.styleAndFacts
            : result.updatedStyleAndFacts || baseMem.styleAndFacts,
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
      invalidateConversationCache(convId);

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

  const thermalCooldownTimersRef = React.useRef<Map<string, number>>(new Map());
  React.useEffect(() => () => { for (const tId of thermalCooldownTimersRef.current.values()) window.clearTimeout(tId); thermalCooldownTimersRef.current.clear(); }, []);

  const maybeCompressMemory = async (convId: string, convOverride?: Conversation, options?: { forceImmediate?: boolean }) => {
    if (settingsRef.current.uiMode === 'simple' || compressingConvIdsRef.current.has(convId)) return;
    let workingConv = convOverride ?? conversationsRef.current.find((c) => c.id === convId);
    if (!workingConv || isNoAiConfig(workingConv.profileId, workingConv.modelOverride)) return;
    const prefs = loadCacheCompressionPrefs();
    const baseMemCheck = workingConv.memory ?? createDefaultMemory();
    if (!baseMemCheck.enabled) return;
    const convProfile = profilesRef.current?.find((p) => p.id === workingConv?.profileId) ?? activeProfile;
    const sizing = resolveAdaptiveMemorySizing(baseMemCheck, convProfile, workingConv.modelOverride || convProfile.selectedModel, prefs);

    const gapsPending = hasMemoryBlockGaps(baseMemCheck);
    if (prefs.mode === 'thermal' && !options?.forceImmediate && !gapsPending) {
      const thermal = getPearlThermalStatus(convId, prefs);
      const uncompList = getUncompressedMessages(workingConv.messages, baseMemCheck);
      const uncompCount = uncompList.length;
      const overflowChars = uncompList.slice(0, Math.max(0, uncompCount - sizing.windowSize)).reduce((s, m) => s + (m.content?.length || 0), 0);
      const lastRealAssistant = [...workingConv.messages].reverse().find((m) => m.role === 'assistant' && m.type !== 'system_notice' && !m.isError);
      const lastTurnHadRealCache = Number(lastRealAssistant?.metrics?.cachedInputTokens || 0) > 0;
      const costGuardTriggered =
        !lastTurnHadRealCache ||
        uncompCount >= sizing.windowSize + sizing.chunkSize * 2 ||
        overflowChars > 24_000;
      if (thermal.isWarm && !costGuardTriggered) {
        if (uncompCount >= sizing.windowSize + sizing.chunkSize) {
          const prev = thermalCooldownTimersRef.current.get(convId);
          if (prev) window.clearTimeout(prev);
          thermalCooldownTimersRef.current.set(convId, window.setTimeout(() => { thermalCooldownTimersRef.current.delete(convId); void maybeCompressMemory(convId); }, Math.max(1500, thermal.remainingSec * 1000 + 600)));
        }
        return;
      }
    }
    const existing = thermalCooldownTimersRef.current.get(convId);
    if (existing) { window.clearTimeout(existing); thermalCooldownTimersRef.current.delete(convId); }

    let fullVaultMessages = workingConv.messages;
    try {
      const vaultConv = await loadSingleChatFromVault(convId);
      if (vaultConv && Array.isArray(vaultConv.messages) && vaultConv.messages.length > fullVaultMessages.length) {
        fullVaultMessages = vaultConv.messages;
      }
    } catch {
      // Fallback auf Browser-Fenster
    }

    for (let iter = 0; iter < 40; iter++) {
      const mem = workingConv.memory ?? createDefaultMemory();
      const chunk = getNextChunkToCompress(fullVaultMessages, { ...mem, windowSize: sizing.windowSize, chunkSize: sizing.chunkSize });
      if (!chunk || chunk.length === 0) break;
      const updatedMem = await runBackgroundCompressionForChunk(workingConv, mem, chunk, 'chunk');
      if (!updatedMem) break;
      workingConv = conversationsRef.current.find((c) => c.id === convId) ?? { ...workingConv, memory: updatedMem };
    }
  };

  // Eintritts-Wächter: Prüft bei jedem Chat-Wechsel (und nach Abspaltungen) sofort Index-Ausrichtung,
  // Sliding-Window (20) & Chunk-Rückstau (10) und heilt verwaiste Mutter-Offsets verlustfrei!
  React.useEffect(() => {
    const cid = activeConversation?.id;
    if (!cid) return;
    const t = window.setTimeout(() => {
      const current = conversationsRef.current.find((c) => c.id === cid);
      if (!current || isNoAiConfig(current.profileId, current.modelOverride)) return;

      const health = sanitizeAndAlignConversationMemory(current.messages, current.memory);
      let effectiveConv = current;
      if (health.repaired) {
        const stamped = { ...health.memory, updatedAt: Date.now() };
        effectiveConv = { ...current, memory: stamped };
        conversationsRef.current = conversationsRef.current.map((c) =>
          c.id === cid ? effectiveConv : c
        );
        setConversations((prev) => prev.map((c) => (c.id === cid ? effectiveConv : c)));
      }

      const mem = effectiveConv.memory ?? createDefaultMemory();
      if (!mem.enabled) return;
      const uncomp = getUncompressedMessages(effectiveConv.messages, mem);
      const win = Math.max(4, mem.windowSize || 20);
      const chk = Math.max(4, mem.chunkSize || 10);
      const splitNeedsInitialBuild =
        cid.startsWith('chat-split-') &&
        mem.summaryBlocks.length === 0 &&
        uncomp.length >= win + chk;
      const hasHeavyBacklog = uncomp.length >= win + chk * 2;

      if (
        splitNeedsInitialBuild ||
        hasHeavyBacklog ||
        health.repaired ||
        !getPearlThermalStatus(cid).isWarm ||
        hasMemoryBlockGaps(mem)
      ) {
        void maybeCompressMemory(cid, effectiveConv, {
          forceImmediate: splitNeedsInitialBuild || hasHeavyBacklog,
        });
      }
    }, 650);
    return () => window.clearTimeout(t);
  }, [activeConversation?.id]);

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
    const curConv = conversationsRef.current.find((c) => c.id === convId) ?? activeConversation;
    const alignedMem: ConversationMemory = {
      ...sanitizeAndAlignConversationMemory(curConv.messages, stampedMemory).memory,
      updatedAt: stampedMemory.updatedAt,
    };
    conversationsRef.current = conversationsRef.current.map((c) =>
      c.id === convId ? { ...c, memory: alignedMem } : c
    );
    setConversations((prev) =>
      prev.map((c) => (c.id === convId ? { ...c, memory: alignedMem } : c))
    );
    invalidateConversationCache(convId);
    const uid = cloudUserRef.current?.uid;
    if (uid) {
      enqueueDebouncedCloudWrite(
        `memory:${convId}`,
        () => saveConversationMemoryToCloud(uid, convId, alignedMem),
        1200
      );
    }
  };

  const handleDeleteMemoryBlocks = async (blockIds: string[]) => {
    const idSet = new Set(blockIds);
    if (idSet.size === 0) return;
    setMemoryError(null);
    if (!activeConversation) {
      setDraftMemory((prev) => {
        const base = createDefaultMemory(prev);
        const rem = base.summaryBlocks.filter((b) => !idSet.has(b.id));
        return { ...base, summaryBlocks: rem, lastCompressedMsgIndex: recalcLastCompressedIndex(rem), updatedAt: Date.now() };
      });
      return;
    }
    const convId = activeConversation.id;
    const currentConv = conversationsRef.current.find((c) => c.id === convId) ?? activeConversation;
    const fullMessages = await resolveConversationMessages(currentConv);
    const baseMem = createDefaultMemory(currentConv.memory);
    const sortedBlocks = [...baseMem.summaryBlocks].sort((a, b) => a.fromMsgIndex - b.fromMsgIndex);
    const deletedBlocks = sortedBlocks.filter((b) => idSet.has(b.id));
    const keptBlocks = sortedBlocks.filter((b) => !idSet.has(b.id));
    if (deletedBlocks.length === 0) return;

    // WICHTIG: Zuerst mit preserveBaseOffset: true ausrichten, damit hohe Mutter-Offsets (z.B. 2218..2568)
    // exakt zu den Block-Grenzen passen, BEVOR gelöscht und danach gemeinsam auf 1..N normiert wird!
    const alignedBefore = sanitizeAndAlignConversationMemory(fullMessages, baseMem).memory;
    const alignedSorted = [...alignedBefore.summaryBlocks].sort((a, b) => a.fromMsgIndex - b.fromMsgIndex);
    const alignedDeleted = alignedSorted.filter((b) => idSet.has(b.id));
    const alignedKept = alignedSorted.filter((b) => !idSet.has(b.id));
    if (alignedDeleted.length === 0) return;

    const indexedBefore = ensureMessageIndices(fullMessages, { preserveBaseOffset: true });
    const baseFirstIdx =
      indexedBefore.find((m) => m.type !== 'system_notice' && typeof m.msgIndex === 'number')?.msgIndex ?? 1;
    const isInDeleted = (idx?: number) =>
      typeof idx === 'number' && alignedDeleted.some((b) => idx >= b.fromMsgIndex && idx <= b.toMsgIndex);
    const deletedMessages = indexedBefore.filter((m) => m.type !== 'system_notice' && isInDeleted(m.msgIndex));
    const deletedMsgIds = new Set(deletedMessages.map((m) => m.id));

    void baseFirstIdx;
    // DB-Gesetz: Behaltene Nachrichten & behaltene Blöcke behalten ihre feste interne indexNr!
    const reindexedMessages = indexedBefore.filter((m) => !deletedMsgIds.has(m.id));
    const remappedBlocks = alignedKept;

    const now = Date.now();
    const rawNextMemory: ConversationMemory = {
      ...alignedBefore,
      summaryBlocks: remappedBlocks,
      lastCompressedMsgIndex: recalcLastCompressedIndex(remappedBlocks),
      updatedAt: now,
    };
    const stampedMemory: ConversationMemory = {
      ...sanitizeAndAlignConversationMemory(reindexedMessages, rawNextMemory).memory,
      updatedAt: now,
    };
    const lastReal = [...reindexedMessages].reverse().find((m) => m.type !== 'system_notice');
    const updatedConv: Conversation = {
      ...currentConv,
      updatedAt: now,
      messageCount: reindexedMessages.length,
      lastMessagePreview: lastReal ? lastReal.content.slice(0, 140) : '',
      messages: reindexedMessages,
      memory: stampedMemory,
    };
    conversationsRef.current = conversationsRef.current.map((c) => (c.id === convId ? updatedConv : c));
    setConversations((prev) => prev.map((c) => (c.id === convId ? updatedConv : c)));
    invalidateConversationCache(convId);

    const uid = cloudUserRef.current?.uid;
    if (uid) {
      const delIds = deletedMessages.map((m) => m.id);
      enqueueCloudWrite(async () => {
        if (delIds.length > 0) await deleteMessagesInCloud(uid, convId, delIds, reindexedMessages.length);
        await uploadLocalConversationsToCloud(uid, [updatedConv], new Set());
        await saveConversationMemoryToCloud(uid, convId, stampedMemory);
      });
    }
  };

  const handleCompressNow = () => {
    if (!activeConversation) return;
    void (async () => {
      const convId = activeConversation.id;
      const latestConv = conversationsRef.current.find((c) => c.id === convId) ?? activeConversation;
      const fullMessages = await resolveConversationMessages(latestConv);
      const indexedMsgs = ensureMessageIndices(fullMessages, { preserveBaseOffset: true });
      const aligned = sanitizeAndAlignConversationMemory(indexedMsgs, latestConv.memory);
      const mem = aligned.memory;
      if (!mem.enabled) return;

      const hydratedConv: Conversation = {
        ...latestConv,
        messages: indexedMsgs,
        memory: mem,
      };
      if (aligned.repaired) {
        conversationsRef.current = conversationsRef.current.map((c) =>
          c.id === convId ? hydratedConv : c
        );
        setConversations((prev) => prev.map((c) => (c.id === convId ? hydratedConv : c)));
      }

      const uncompressed = getUncompressedMessages(indexedMsgs, mem);
      if (uncompressed.length < mem.chunkSize) return;
      const threshold = Math.max(4, mem.windowSize) + Math.max(4, mem.chunkSize);
      if (uncompressed.length >= threshold || hasMemoryBlockGaps(mem)) {
        // Manueller Klick übersteuert IMMER den Thermal-Cache-Deferral (forceImmediate: true)!
        await maybeCompressMemory(convId, hydratedConv, { forceImmediate: true });
        return;
      }
      const chunk = uncompressed.slice(0, mem.chunkSize);
      await runBackgroundCompressionForChunk(hydratedConv, mem, chunk, 'chunk');
    })();
  };

  const handleRecompressBlock = (blockId: string) => {
    if (!activeConversation) return;
    void (async () => {
      const convId = activeConversation.id;
      const latestConv = conversationsRef.current.find((c) => c.id === convId) ?? activeConversation;
      const fullMessages = await resolveConversationMessages(latestConv);
      const indexed = ensureMessageIndices(fullMessages, { preserveBaseOffset: true });
      const mem = sanitizeAndAlignConversationMemory(indexed, latestConv.memory).memory;
      const block = mem.summaryBlocks.find((b) => b.id === blockId);
      if (!block) return;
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
      const hydratedConv: Conversation = { ...latestConv, messages: indexed, memory: mem };
      await runBackgroundCompressionForChunk(hydratedConv, mem, chunk, 'recompress', blockId);
    })();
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
    const isConfBoundForNotice = Boolean(
      conv.conferenceRoomCode ||
        (p2pSync.getBoundConversationId() && p2pSync.getBoundConversationId() === conv.id)
    );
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
          ...(isConfBoundForNotice ? { isPrivateWhisper: true } : {}),
          content: (mergedParts.length > 0 ? mergedParts : changedParts).join(' · '),
        };
        isUpdatingTrailingNotice = true;
        nextMessages = [...conv.messages.slice(0, -1), noticeMsg];
      } else {
        noticeMsg = {
          id: `n-${now}`,
          role: 'assistant',
          type: 'system_notice',
          ...(isConfBoundForNotice ? { isPrivateWhisper: true } : {}),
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

    if (cloudUser && !isConfBoundForNotice) {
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
    void defaultModelCapabilityHydrator.ensureForModel(target, modelId);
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


  return {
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
  };
}
