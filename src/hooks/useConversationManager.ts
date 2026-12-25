import { terminalBrueckeClient } from '../modules/terminalBruecke/TerminalBrueckeClient';
import { defaultOsUniversalTrashClient } from '../core/os/trash/OsUniversalTrashClient';
import { hydrateAllConversationsFromVaultForBackup, persistImportedConversationsToVault, hydrateMessagesMediaForLlm } from '../services/localDiskVault';
import React, { useMemo } from 'react';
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
  getStoredP2PBoundConvId,
  getStoredP2PRoomCode,
  isP2PAutoConnectEnabled,
  p2pSync,
  type P2PPeerLifecycleEvent,
  type P2PStatusSnapshot,
} from '../services/p2pSync';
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
  loadEnabledModules,
  saveEnabledModules,
  subscribeModuleRegistryChange,
  type EnabledModulesState,
} from '../modules/moduleRegistry';
import { exportFileCrossPlatform } from '../utils/exportFile';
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
} from '../constants/avatars';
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

export interface UseConversationManagerParams {
  abortControllerRef: React.RefObject<AbortController | null>;
  activeConversation: Conversation | null;
  activeConversationId: string | null;
  activeConversationIdRef: React.RefObject<string | null>;
  activeProfile: EngineProfile;
  activeStreamingMsgIdRef: React.RefObject<string | null>;
  activeTurnRef: React.RefObject<{
    conversationId: string;
    userMessage: ChatMessage;
    assistantMessageId: string;
  } | null>;
  cloudUser: CloudUser | null;
  conversations: Conversation[];
  conversationsRef: React.MutableRefObject<Conversation[]>;
  deviceChatConfigsRef: React.RefObject<Record<string, DeviceChatConfig>>;
  draftCategory: string | undefined;
  enabledModules: EnabledModulesState;
  enqueueCloudWrite: (task: () => Promise<void>) => Promise<void> | void;
  explicitlyDeletedIdsRef: React.RefObject<Set<string>>;
  handleStop: () => void;
  hasUnloadedCloudHistory: (conv?: Conversation | null) => boolean;
  isGenerating: boolean;
  isNoAiMode: boolean;
  lastExplicitDeleteAtRef: React.RefObject<number>;
  pendingLocalIdsRef: React.RefObject<Set<string>>;
  profiles: EngineProfile[];
  profilesRef: React.RefObject<EngineProfile[]>;
  protectedTurnUserMsgsRef: React.RefObject<Map<
      string,
      {
        conversationId: string;
        userMessage: ChatMessage;
        assistantMessageId?: string;
      }
    >>;
  resolveConversationMessages: (conv: Conversation) => Promise<ChatMessage[]>;
  runGeneration: (conversationId: string, conversationTitle: string, rawHistoryForRequest: ChatMessage[], assistantMessageId: string, options?: { profileOverride?: EngineProfile; isOneTimeModelOverride?: boolean; conversationBaseProfile?: { id: string; selectedModel: string; temperature: number; numCtx: number; }; forceImage?: boolean; thinkingModeOverride?: ThinkingMode; forceResolvedThinking?: ResolvedThinkingTier; forceThinkingDepth?: ThinkingDepth; routedBy?: ThinkingRoutedBy; userMessageForTurn?: ChatMessage; wasNewConversation?: boolean; }) => Promise<void>;
  scheduleAutoRecompressBlock: (convId: string, blockId: string, delayMs?: number) => void;
  setActiveConversationId: React.Dispatch<React.SetStateAction<string | null>>;
  setAllowArchiveAccess: React.Dispatch<React.SetStateAction<boolean>>;
  setConversations: React.Dispatch<React.SetStateAction<Conversation[]>>;
  setDraftCategory: React.Dispatch<React.SetStateAction<string | undefined>>;
  setDraftChatConfig: React.Dispatch<React.SetStateAction<DraftChatConfig | null>>;
  setDraftMemory: React.Dispatch<React.SetStateAction<ConversationMemory>>;
  setDraftWorkbenchId: React.Dispatch<React.SetStateAction<string | null>>;
  setDraftWorkbenchSettings: React.Dispatch<React.SetStateAction<import('../types/chat').ConversationWorkbenchSettings>>;
  setEnabledModules: React.Dispatch<React.SetStateAction<EnabledModulesState>>;
  setIsGenerating: React.Dispatch<React.SetStateAction<boolean>>;
  setLocalWebEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  setProfiles: React.Dispatch<React.SetStateAction<EngineProfile[]>>;
  setQuoteInsert: React.Dispatch<React.SetStateAction<{ id: number; text: string } | null>>;
  setSettings: React.Dispatch<React.SetStateAction<AppSettings>>;
  settings: AppSettings;
  settingsRef: React.RefObject<AppSettings>;
  t: (key: import('../i18n/LanguageContext').AppTranslationKey, varsOrFallback?: import('../i18n/translations').TranslateVars | string) => string;
}

export function useConversationManager({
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
}: UseConversationManagerParams) {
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
    setDraftWorkbenchId(null);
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

  React.useEffect(() => {
    const onRestoreChat = (ev: Event) => {
      const restored = (ev as CustomEvent<{ conversation?: Conversation }>).detail?.conversation;
      if (!restored || !restored.id) return;
      void (async () => {
        explicitlyDeletedIdsRef.current.delete(toSafeFirestoreId(restored.id, "chat"));
        const withoutDup = conversationsRef.current.filter((c) => c.id !== restored.id);
        const restoredClean: Conversation = { ...restored, updatedAt: Date.now() };
        const mergedInput = [restoredClean, ...withoutDup];
        const ramSafeConvs = await persistImportedConversationsToVault(
          mergedInput,
          restoredClean.id,
          loadGlobalMemory(),
          settingsRef.current
        );
        conversationsRef.current = ramSafeConvs;
        setConversations(ramSafeConvs);
        setActiveConversationId(restoredClean.id);
        if (cloudUser) {
          const uid = cloudUser.uid;
          enqueueCloudWrite(() =>
            uploadLocalConversationsToCloud(uid, [restoredClean], new Set())
          );
        }
      })();
    };
    window.addEventListener("matrixel:restore-trashed-conversation", onRestoreChat);
    return () => window.removeEventListener("matrixel:restore-trashed-conversation", onRestoreChat);
  }, [cloudUser]);

  const handleDeleteConversation = (id: string) => {
    const existingConv = conversationsRef.current.find((c) => c.id === id);
    if (existingConv) {
      void (async () => {
        let fullConv = existingConv;
        try {
          const hydrated = await hydrateAllConversationsFromVaultForBackup([existingConv], {
            includeMediaBase64: true,
          });
          if (hydrated[0]) fullConv = hydrated[0];
        } catch {}
        await defaultOsUniversalTrashClient.legeChatInPapierkorb(fullConv);
      })();
    }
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
    terminalBrueckeClient.sperreChatAutopilot(id);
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

  const handleDuplicateConversation = async (id: string) => {
    const source = conversationsRef.current.find((c) => c.id === id);
    if (!source) return;
    const sourceMsgs = await resolveConversationMessages(source);
    const now = Date.now();
    const newId = `chat-${now}`;
    const firstOldIdx =
      ensureMessageIndices(sourceMsgs, { preserveBaseOffset: true }).find(
        (m) => m.type !== 'system_notice' && typeof m.msgIndex === 'number'
      )?.msgIndex ?? 1;
    const dupShift = Math.max(0, firstOldIdx - 1);
    const clonedMessages: ChatMessage[] = ensureMessageIndices(
      sourceMsgs.map((m, idx) => ({
        ...m,
        msgIndex: undefined,
        id: `${m.type === 'system_notice' ? 'n' : m.role === 'user' ? 'u' : 'a'}-${now + idx + 1}`,
        createdAt: now + idx + 1,
      })),
      { preserveBaseOffset: false }
    );
    const rawClonedMem: ConversationMemory | undefined = source.memory
      ? JSON.parse(JSON.stringify(source.memory))
      : undefined;
    const clonedMemory: ConversationMemory | undefined = rawClonedMem
      ? {
          ...rawClonedMem,
          summaryBlocks: (rawClonedMem.summaryBlocks ?? []).map((b) => ({
            ...b,
            fromMsgIndex: Math.max(1, b.fromMsgIndex - dupShift),
            toMsgIndex: Math.max(1, b.toMsgIndex - dupShift),
          })),
          lastCompressedMsgIndex: Math.max(0, (rawClonedMem.lastCompressedMsgIndex || 0) - dupShift),
        }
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

  const handleExportConversationJson = async (id: string) => {
    const conv = conversationsRef.current.find((c) => c.id === id);
    if (!conv) return;
    const hydratedList = await hydrateAllConversationsFromVaultForBackup([conv], {
      includeMediaBase64: true,
    });
    const fullConv = hydratedList[0] ?? conv;
    const payload = {
      type: 'matrixel-single-chat',
      version: 2,
      exportedAt: new Date().toISOString(),
      conversation: fullConv,
    };
    const safeTitle = (fullConv.title || 'chat')
      .toLowerCase()
      .replace(/[^a-z0-9äöüß_-]+/gi, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'chat';
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const filename = `matrixel-chat-${safeTitle}-${stamp}.json`;
    await exportFileCrossPlatform(
      filename,
      JSON.stringify(payload, null, 2),
      'application/json'
    ).catch((err) => {
      console.warn('Export single chat JSON failed:', err);
    });
  };

  const handleExportConversationPdf = async (id: string) => {
    const conv = conversationsRef.current.find((c) => c.id === id);
    if (!conv) return;
    const rawMsgs = await resolveConversationMessages(conv);
    const msgs = await hydrateMessagesMediaForLlm(rawMsgs);
    const { exportConversationToPdf } = await import('../services/pdfExport'); await exportConversationToPdf({ title: conv.title, messages: msgs });
  };

  const handleExportMarkdown = () => {
    if (!activeConversation) return;
    downloadConversationMarkdown(activeConversation.title, activeConversation.messages);
  };

  const handleQuoteMessage = (msg: ChatMessage, selectedSnippet?: string) => {
    const chosen = (selectedSnippet ?? '').trim() || msg.content;
    if (!chosen.trim()) return;
    setQuoteInsert({ id: Date.now(), text: chosen });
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
    // DB-Gesetz: Interne indexNr (msgIndex) bleibt bei Löschungen immer stabil!
    const preserveOffset = true;
    const indexedBefore = ensureMessageIndices(currentConv.messages, {
      preserveBaseOffset: true,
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

  const persistSplitConversation = async (splitConv: Conversation, options?: { switchToNew?: boolean }) => {
    pendingLocalIdsRef.current.add(splitConv.id);
    const mergedInput = [splitConv, ...conversationsRef.current];
    const targetActiveId =
      options?.switchToNew === false
        ? activeConversationIdRef.current || splitConv.id
        : splitConv.id;
    const ramSafeConvs = await persistImportedConversationsToVault(
      mergedInput,
      targetActiveId,
      loadGlobalMemory(),
      settingsRef.current
    );
    conversationsRef.current = ramSafeConvs;
    setConversations(ramSafeConvs);
    if (options?.switchToNew !== false) {
      setActiveConversationId(splitConv.id);
    }
    if (cloudUser && splitConv.messages.length > 0) {
      const uid = cloudUser.uid;
      enqueueCloudWrite(async () => {
        await uploadLocalConversationsToCloud(uid, [splitConv], new Set());
        pendingLocalIdsRef.current.delete(splitConv.id);
      });
    } else {
      pendingLocalIdsRef.current.delete(splitConv.id);
    }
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
        opts.push({ value: val, label: String(objLabel || (meta as { label?: string; name?: string } | undefined)?.label || meta?.name || id), group: 'cloud' });
      }
      for (const prof of profiles || []) {
        if (!prof || prof.provider === 'gemini' || (prof.provider as string) === 'none') continue;
        const hiddenSet = new Set(prof.hiddenModels || []);
        const discoveredNames = (prof.discoveredModels || [])
          .map((m) => (typeof m === 'string' ? m : m?.id || m?.name || ''))
          .filter((name) => Boolean(name) && !hiddenSet.has(name));
        const localModels = Array.from(
          new Set(
            [...discoveredNames, prof.selectedModel].filter(
              (x): x is string => typeof x === 'string' && x.trim().length > 0 && !hiddenSet.has(x)
            )
          )
        );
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
    // Sichert IMMER alle Chats (inkl. schlafender Vault-v2-Akten & ausgelagerter Bilder) + Einstellungen + Modulstatus + ALLE Projekt-Werkstätten!
    const [workbenchProjects, fullConversations] = await Promise.all([
      Promise.resolve({}),
      hydrateAllConversationsFromVaultForBackup(conversationsRef.current, { includeMediaBase64: true }),
    ]);
    const payload = {
      version: 2,
      exportedAt: new Date().toISOString(),
      conversations: fullConversations,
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

  const importConversationsAsNewChats = async (
    rawConvs: Conversation[],
    targetCategory?: string
  ) => {
    if (!Array.isArray(rawConvs) || rawConvs.length === 0) return;
    const now = Date.now();
    const clonedNewConvs: Conversation[] = rawConvs.map((src, idx) => {
      const freshId = `conv-imp-${now}-${idx}-${Math.random().toString(36).slice(2, 7)}`;
      const rawMsgs = Array.isArray(src.messages) ? src.messages : [];
      const clonedMsgs = rawMsgs.map((m, mIdx) => ({
        ...m,
        id: `msg-imp-${now}-${idx}-${mIdx}-${Math.random().toString(36).slice(2, 6)}`,
      }));
      return {
        ...src,
        id: freshId,
        title: (src.title || 'Importierter Chat').trim(),
        category: targetCategory !== undefined ? (targetCategory || undefined) : src.category,
        archived: false,
        updatedAt: now - idx,
        messages: ensureMessageIndices(clonedMsgs),
        messageCount: clonedMsgs.length,
      };
    });

    const newActiveId = clonedNewConvs[0].id;
    const mergedInput = [...clonedNewConvs, ...conversationsRef.current];
    const ramSafeConvs = await persistImportedConversationsToVault(
      mergedInput,
      newActiveId,
      loadGlobalMemory(),
      settingsRef.current
    );
    conversationsRef.current = ramSafeConvs;
    setConversations(ramSafeConvs);
    setActiveConversationId(newActiveId);
    if (cloudUser) {
      const uid = cloudUser.uid;
      enqueueCloudWrite(() =>
        uploadLocalConversationsToCloud(uid, clonedNewConvs, new Set())
      );
    }
  };

  const handleImportSingleChatJSON = (file: File, targetCategory?: string) => {
    const reader = new FileReader();
    reader.onload = () => {
      void (async () => {
        try {
          const parsed = JSON.parse(String(reader.result || '{}')) as {
            type?: string;
            conversation?: Conversation;
            conversations?: Conversation[];
            messages?: ChatMessage[];
            title?: string;
          };
          let toImport: Conversation[] = [];
          if (parsed.conversation && typeof parsed.conversation === 'object') {
            toImport = [parsed.conversation];
          } else if (Array.isArray(parsed.conversations) && parsed.conversations.length > 0) {
            toImport = parsed.conversations;
          } else if (Array.isArray(parsed.messages)) {
            toImport = [parsed as unknown as Conversation];
          }
          if (toImport.length > 0) {
            await importConversationsAsNewChats(toImport, targetCategory);
          }
        } catch (err) {
          console.warn('Single chat JSON import failed:', err);
        }
      })();
    };
    reader.readAsText(file);
  };

  const handleImportJSON = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      void (async () => {
        try {
          const parsed = JSON.parse(String(reader.result || '{}')) as {
            type?: string;
            conversation?: Conversation;
            conversations?: Conversation[];
            profiles?: EngineProfile[];
            settings?: Partial<AppSettings>;
            enabledModules?: Partial<EnabledModulesState>;
            globalMemory?: GlobalCrossChatMemory;
            workbenchProjects?: Record<string, unknown>;
          };
          if (parsed.type === 'matrixel-single-chat' || (parsed.conversation && !Array.isArray(parsed.conversations))) {
            if (parsed.conversation) {
              await importConversationsAsNewChats([parsed.conversation]);
            }
            return;
          }
          if (parsed.workbenchProjects && typeof parsed.workbenchProjects === 'object') {
            // Werkbank entfernt
          }
          if (Array.isArray(parsed.conversations)) {
            const imported = parsed.conversations;
            const targetActiveId = imported[0]?.id ?? null;
            const ramSafeConvs = await persistImportedConversationsToVault(
              imported,
              targetActiveId,
              parsed.globalMemory ?? loadGlobalMemory(),
              parsed.settings ? { ...settingsRef.current, ...parsed.settings } : settingsRef.current
            );
            conversationsRef.current = ramSafeConvs;
            setConversations(ramSafeConvs);
            setActiveConversationId(targetActiveId);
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
            const nextMods = saveEnabledModules({ ...enabledModules, ...(parsed.enabledModules as Partial<typeof enabledModules>) });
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


  return {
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
  };
}
