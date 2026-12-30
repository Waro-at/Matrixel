import { loadSingleChatFromVault, hydrateMessagesMediaForLlm } from '../services/localDiskVault';
import { defaultAndroidCoreVaultClient } from '../services/MxAndroidCoreVaultClient';
import { p2pSync } from '../services/p2pSync';
import {
  NOTES_TODO_CLOUD_SYNC_ID,
  applyCloudNotesTodoBoardSnapshot,
  exportNotesTodoBoardSnapshot,
  isNotesTodoRemoteSyncInProgress,
  ensureRomanaTabletItemsMerged,
  subscribeNotesTodoChanges,
  LEGACY_NOTES_TODO_CLOUD_SYNC_ID,
  serializeNotesTodoBoardForSync,
  setNotesTodoSyncStatus,
} from '../services/notesTodoStorage';
import React, { useEffect } from 'react';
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
  saveNotesTodoBoardToCloud,
  fetchNotesTodoBoardFromCloud,
} from '../services/chatSync';
import { defaultLocalVaultBootGate } from '../core/sync/LocalVaultBootGate';
import { defaultChatSyncProviderRouter } from '../services/syncProviders/ChatSyncProviderRouter';
import {
  hasEncryptedOrLockedPrefix,
  hydrateE2EEPersistentStorage,
  isE2EEActive,
  isE2EELockedPlaceholder,
  reDecryptConversationsInMemory,
  subscribeE2EEConfigChange,
} from '../services/cryptoService';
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
import { mapFirebaseUserToCloudUser, STORAGE_KEYS, loadDeviceChatConfigs, saveDeviceChatConfigs, DEFAULT_SETTINGS, safeLoadJSON, makeTitleFromPrompt, buildDraftConfigFromDefaultAi, NO_AI_PROFILE, isNoAiConfig, LAST_ACTIVE_AI_KEYS } from '../app/appConfigHelpers';
import type { DeviceChatConfig, DraftChatConfig } from '../app/appConfigHelpers';

export interface UseCloudSyncEngineParams {
  activeConversationId: string | null;
  activeStreamingMsgIdRef: React.RefObject<string | null>;
  activeSupabaseUser: CloudUser | null;
  activeTurnRef: React.RefObject<{
    conversationId: string;
    userMessage: ChatMessage;
    assistantMessageId: string;
  } | null>;
  authReady: boolean;
  cloudSyncEnabled: boolean;
  cloudUser: CloudUser | null;
  cloudUserRef: React.RefObject<CloudUser | null>;
  conversations: Conversation[];
  conversationsRef: React.MutableRefObject<Conversation[]>;
  deviceChatConfigsRef: React.RefObject<Record<string, DeviceChatConfig>>;
  e2eeConfigVersion: number;
  enqueueCloudWrite: (task: () => Promise<void>) => Promise<void> | void;
  explicitlyDeletedIdsRef: React.RefObject<Set<string>>;
  firebaseAuthEmailVerified: boolean;
  handleCloudSyncFailure: (err: unknown, fallback: string) => void;
  hasMoreOlderMapRef: React.RefObject<Record<string, boolean>>;
  hasUnloadedCloudHistory: (conv?: Conversation | null) => boolean;
  knownCloudIdsByTargetRef: React.RefObject<Map<string, Set<string>>>;
  lastExplicitDeleteAtRef: React.RefObject<number>;
  loadingOlderConvIdRef: React.RefObject<string | null>;
  migratedUidsRef: React.RefObject<Set<string>>;
  pendingLocalIdsRef: React.RefObject<Set<string>>;
  protectedTurnUserMsgsRef: React.RefObject<Map<
      string,
      {
        conversationId: string;
        userMessage: ChatMessage;
        assistantMessageId?: string;
      }
    >>;
  quotaGuardEnabled: boolean;
  quotaMutedUntil: number | null;
  rawFirebaseUser: FirebaseUser | null;
  setCloudSyncEnabledState: React.Dispatch<React.SetStateAction<boolean>>;
  setCloudSyncError: React.Dispatch<React.SetStateAction<string | null>>;
  setCloudSyncStatus: React.Dispatch<React.SetStateAction<'idle' | 'syncing' | 'synced' | 'paused' | 'error'>>;
  setCloudTransferProgress: React.Dispatch<React.SetStateAction<{
    active: boolean;
    current: number;
    total: number;
    title: string;
    doneMessage?: string;
    errorMessage?: string;
  } | null>>;
  setConversations: React.Dispatch<React.SetStateAction<Conversation[]>>;
  setHasMoreOlderByConv: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  setLoadingOlderConvId: React.Dispatch<React.SetStateAction<string | null>>;
  setQuotaGuardEnabledState: React.Dispatch<React.SetStateAction<boolean>>;
  setQuotaMutedUntil: React.Dispatch<React.SetStateAction<number | null>>;
  setSyncProviderState: React.Dispatch<React.SetStateAction<SyncProvider>>;
  settings: AppSettings;
  supabaseConfigVersion: number;
  supabaseConfiguredState: boolean;
  syncProvider: SyncProvider;
  t: (key: import('../i18n/LanguageContext').AppTranslationKey, varsOrFallback?: import('../i18n/translations').TranslateVars | string) => string;
}

export function useCloudSyncEngine({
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
}: UseCloudSyncEngineParams) {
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
    let localMsgs = conv.messages ?? [];
    const expectedCount = conv.messageCount ?? 0;
    if ((conv._messagesLoaded === false || localMsgs.length === 0) && expectedCount > 0) {
      const fromVault = await loadSingleChatFromVault(conv.id).catch(() => null);
      if (fromVault?.messages?.length) {
        localMsgs = await hydrateMessagesMediaForLlm(fromVault.messages);
      }
    } else if (localMsgs.length > 0) {
      localMsgs = await hydrateMessagesMediaForLlm(localMsgs);
    }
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
    rawCloudList: CloudConversationMeta[],
    meta?: { fromCache?: boolean }
  ) => {
    const cloudList = rawCloudList.filter((c) => c.id !== NOTES_TODO_CLOUD_SYNC_ID && c.id !== LEGACY_NOTES_TODO_CLOUD_SYNC_ID);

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
        if (c.syncOwnerUid && c.syncOwnerUid !== uid) {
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
        const isConferenceBoundChat = Boolean(
          existing?.conferenceRoomCode ||
            (p2pSync.getBoundConversationId() && p2pSync.getBoundConversationId() === metaItem.id)
        );
        const shouldSyncRemoteNoAiState =
          !isConferenceBoundChat &&
          ((!existing && remoteIsNoAi) ||
            (metaItem.updatedAt > localUpdatedAt && remoteIsNoAi !== localIsNoAi));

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
          syncOwnerUid: uid || existing?.syncOwnerUid,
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
          workbenchLinked: existing?.workbenchLinked ?? metaItem.workbenchLinked,
          workbenchId: existing?.workbenchId ?? metaItem.workbenchId,
          workbenchBlockCount: existing?.workbenchBlockCount ?? metaItem.workbenchBlockCount,
          workbenchSettings: existing?.workbenchSettings ?? metaItem.workbenchSettings,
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
          _messagesLoaded:
            safeguardedExistingMsgs.length > 0
              ? true
              : existing?._messagesLoaded === false
              ? false
              : Math.max(metaItem.messageCount, existing?.messageCount ?? 0) > 0
              ? false
              : existing?._messagesLoaded ?? false,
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
        // Raum-Isolation: Chats eines anderen Sync-Raums niemals anfassen!
        if (c.syncOwnerUid && c.syncOwnerUid !== uid) return true;
        if (pendingLocalIdsRef.current.has(c.id)) return true;
        if (activeTurnRef.current?.conversationId === c.id) return true;
        // Heim-Sync Tombstone-Gesetz: Gelöscht wird NUR bei echtem Server-Tombstone!
        const activeSyncProvider = defaultChatSyncProviderRouter.resolveActiveProvider();
        if (activeSyncProvider.isActiveForOwner(uid)) {
          return !activeSyncProvider.wasConversationDeletedOnServer(uid, safeId, c.updatedAt);
        }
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

  const getEffectiveBeforeTimestamp = (msgs: ChatMessage[]): number | undefined => {
    if (!msgs || msgs.length === 0) return undefined;
    // 1) Zuerst das gesamte Array auf einen echten msgIndex-Sprung scannen (z. B. #1 -> #1430)
    if (msgs.length >= 2) {
      for (let i = 0; i < msgs.length - 1; i++) {
        const a = msgs[i];
        const b = msgs[i + 1];
        if (
          typeof a?.msgIndex === 'number' &&
          typeof b?.msgIndex === 'number' &&
          b.msgIndex - a.msgIndex > 1 &&
          Number(b.createdAt || 0) > 0
        ) {
          return Number(b.createdAt);
        }
      }

      // 2) Sonst über das gesamte Array die größte Zeitlücke > 120_000 ms suchen
      let biggestGapIdx = -1;
      let biggestGapMs = 0;
      for (let i = 0; i < msgs.length - 1; i++) {
        const tA = Number(msgs[i]?.createdAt || 0);
        const tB = Number(msgs[i + 1]?.createdAt || 0);
        if (tA > 0 && tB > tA && tB - tA > biggestGapMs) {
          biggestGapMs = tB - tA;
          biggestGapIdx = i + 1;
        }
      }
      if (biggestGapIdx > 0 && biggestGapMs > 120_000) {
        return Number(msgs[biggestGapIdx].createdAt);
      }
    }
    const firstTs = Number(msgs[0]?.createdAt || 0);
    return firstTs > 0 ? firstTs : undefined;
  };

  const handleLoadOlderMessages = async (targetConvId?: string): Promise<ChatMessage[]> => {
    const convId = targetConvId ?? activeConversationId;
    if (!convId) return [];
    if (loadingOlderConvIdRef.current === convId) return [];

    const currentConv = conversationsRef.current.find((c) => c.id === convId);
    if (!currentConv) return [];

    loadingOlderConvIdRef.current = convId;
    setLoadingOlderConvId(convId);
    try {
      // 1) Zuerst blitzschnell lokalen Festplatten-/IndexedDB-Vault prüfen (funktioniert auch komplett offline!)
      const vaultChat = await loadSingleChatFromVault(convId).catch(() => null);
      if (vaultChat && Array.isArray(vaultChat.messages) && vaultChat.messages.length > 0) {
        const existingLocalIds = new Set(currentConv.messages.map((m) => m.id));
        const missingFromVault = vaultChat.messages.filter((m) => m?.id && !existingLocalIds.has(m.id));
        if (missingFromVault.length > 0) {
          let mergedVaultResult: ChatMessage[] = currentConv.messages;
          const totalExpected = Math.max(
            currentConv.messageCount ?? 0,
            vaultChat.messageCount ?? 0,
            currentConv.messages.length + missingFromVault.length
          );
          const stillHasMore = totalExpected > currentConv.messages.length + missingFromVault.length;
          hasMoreOlderMapRef.current[convId] = stillHasMore;
          setHasMoreOlderByConv((prev) => ({ ...prev, [convId]: stillHasMore }));

          const nextUpdated = conversationsRef.current.map((c) => {
            if (c.id !== convId) return c;
            mergedVaultResult = mergeCloudMessageList(c, vaultChat.messages, [], stillHasMore);
            return {
              ...c,
              _messagesLoaded: true,
              messages: mergedVaultResult,
              messageCount: Math.max(c.messageCount ?? 0, vaultChat.messageCount ?? 0, mergedVaultResult.length),
            };
          });
          conversationsRef.current = nextUpdated;
          setConversations((prev) =>
            prev.map((c) => {
              if (c.id !== convId) return c;
              const merged = mergeCloudMessageList(c, vaultChat.messages, [], stillHasMore);
              return {
                ...c,
                _messagesLoaded: true,
                messages: merged,
                messageCount: Math.max(c.messageCount ?? 0, vaultChat.messageCount ?? 0, merged.length),
              };
            })
          );
          if (!stillHasMore || !cloudUser) {
            return mergedVaultResult;
          }
        }
      }

      if (!cloudUser) return conversationsRef.current.find((c) => c.id === convId)?.messages ?? currentConv.messages;
      if (isFirestoreQuotaMuted()) {
        handleCloudSyncFailure(new Error('resource-exhausted'), t('app.errorQuotaReached'));
        return conversationsRef.current.find((c) => c.id === convId)?.messages ?? currentConv.messages;
      }

      const freshConv = conversationsRef.current.find((c) => c.id === convId) ?? currentConv;
      const fallbackBeforeMs = getEffectiveBeforeTimestamp(freshConv.messages);

      let res = await fetchOlderConversationMessages(
        cloudUser.uid,
        convId,
        fallbackBeforeMs,
        INITIAL_MESSAGE_PAGE_SIZE
      );

      const existingIds = new Set(freshConv.messages.map((m) => m.id));
      let newlyAdded = res.messages.filter((m) => !existingIds.has(m.id));

      // Falls 0 echt neue Nachrichten kamen (z. B. wegen Anker-Nachricht #1), obwohl noch ältere fehlen -> Komplettabruf!
      if (newlyAdded.length === 0 && (freshConv.messageCount ?? 0) > freshConv.messages.length) {
        const fullCloud = await fetchConversationMessagesOnce(cloudUser.uid, convId);
        const missingFull = fullCloud.filter((m) => !existingIds.has(m.id));
        if (missingFull.length > 0 || fullCloud.length > 0) {
          res = { messages: fullCloud, hasMoreOlder: false };
          newlyAdded = missingFull;
        }
      }

      hasMoreOlderMapRef.current[convId] = res.hasMoreOlder;
      setHasMoreOlderByConv((prev) => ({ ...prev, [convId]: res.hasMoreOlder }));

      if (res.messages.length > 0 && newlyAdded.length > 0) {
        let mergedResult: ChatMessage[] = freshConv.messages;
        const preserveOffset = res.hasMoreOlder;
        const nextUpdated = conversationsRef.current.map((c) => {
          if (c.id !== convId) return c;
          mergedResult = mergeCloudMessageList(c, res.messages, [], preserveOffset);
          return {
            ...c,
            messages: mergedResult,
            messageCount: res.hasMoreOlder
              ? Math.max(c.messageCount ?? 0, mergedResult.length)
              : mergedResult.length,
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
              messageCount: res.hasMoreOlder
                ? Math.max(c.messageCount ?? 0, merged.length)
                : merged.length,
            };
          })
        );
        return mergedResult;
      }
      return freshConv.messages;
    } catch (err: unknown) {
      handleCloudSyncFailure(err, t('app.errorOlderLoad'));
      return conversationsRef.current.find((c) => c.id === convId)?.messages ?? currentConv.messages;
    } finally {
      if (loadingOlderConvIdRef.current === convId) {
        loadingOlderConvIdRef.current = null;
        setLoadingOlderConvId(null);
      }
    }
  };

  const handleLoadAllOlderMessages = async (targetConvId?: string): Promise<ChatMessage[]> => {
    const convId = targetConvId ?? activeConversationId;
    if (!convId) return [];
    if (loadingOlderConvIdRef.current === convId) return [];

    const currentConv = conversationsRef.current.find((c) => c.id === convId);
    if (!currentConv) return [];

    loadingOlderConvIdRef.current = convId;
    setLoadingOlderConvId(convId);
    try {
      // 1) Zuerst lokalen Vault prüfen und fehlende Nachrichten sofort mergen
      const vaultChat = await loadSingleChatFromVault(convId).catch(() => null);
      if (vaultChat && Array.isArray(vaultChat.messages) && vaultChat.messages.length > 0) {
        const existingLocalIds = new Set(currentConv.messages.map((m) => m.id));
        const missingFromVault = vaultChat.messages.filter((m) => m?.id && !existingLocalIds.has(m.id));
        if (missingFromVault.length > 0) {
          let mergedVaultResult: ChatMessage[] = currentConv.messages;
          const totalExpected = Math.max(
            currentConv.messageCount ?? 0,
            vaultChat.messageCount ?? 0,
            currentConv.messages.length + missingFromVault.length
          );
          const stillHasMore = totalExpected > currentConv.messages.length + missingFromVault.length;

          const nextUpdated = conversationsRef.current.map((c) => {
            if (c.id !== convId) return c;
            mergedVaultResult = mergeCloudMessageList(c, vaultChat.messages, [], stillHasMore);
            return {
              ...c,
              _messagesLoaded: true,
              messages: mergedVaultResult,
              messageCount: Math.max(c.messageCount ?? 0, vaultChat.messageCount ?? 0, mergedVaultResult.length),
            };
          });
          conversationsRef.current = nextUpdated;
          setConversations((prev) =>
            prev.map((c) => {
              if (c.id !== convId) return c;
              const merged = mergeCloudMessageList(c, vaultChat.messages, [], stillHasMore);
              return {
                ...c,
                _messagesLoaded: true,
                messages: merged,
                messageCount: Math.max(c.messageCount ?? 0, vaultChat.messageCount ?? 0, merged.length),
              };
            })
          );
          if (!stillHasMore || !cloudUser) {
            hasMoreOlderMapRef.current[convId] = false;
            setHasMoreOlderByConv((prev) => ({ ...prev, [convId]: false }));
            return mergedVaultResult;
          }
        }
      }

      if (!cloudUser) return conversationsRef.current.find((c) => c.id === convId)?.messages ?? currentConv.messages;
      if (isFirestoreQuotaMuted()) {
        handleCloudSyncFailure(new Error('resource-exhausted'), t('app.errorQuotaReached'));
        return conversationsRef.current.find((c) => c.id === convId)?.messages ?? currentConv.messages;
      }

      const freshConv = conversationsRef.current.find((c) => c.id === convId) ?? currentConv;
      const fallbackBeforeMs = getEffectiveBeforeTimestamp(freshConv.messages);

      let allOlder = await fetchAllRemainingOlderMessages(
        cloudUser.uid,
        convId,
        fallbackBeforeMs
      );
      const existingIds = new Set(freshConv.messages.map((m) => m.id));
      const newCount = allOlder.filter((m) => !existingIds.has(m.id)).length;
      if (newCount === 0) {
        // Wenn mit fallbackBeforeMs keine neuen Nachrichten kamen, hole per Komplettabruf alle Nachrichten des Verlaufs!
        const fullCloud = await fetchConversationMessagesOnce(cloudUser.uid, convId);
        if (fullCloud.length > 0) {
          allOlder = fullCloud;
        }
      }
      hasMoreOlderMapRef.current[convId] = false;
      setHasMoreOlderByConv((prev) => ({ ...prev, [convId]: false }));

      if (allOlder.length > 0) {
        let mergedResult: ChatMessage[] = freshConv.messages;
        const nextUpdated = conversationsRef.current.map((c) => {
          if (c.id !== convId) return c;
          mergedResult = mergeCloudMessageList(c, allOlder, [], false);
          return {
            ...c,
            messages: mergedResult,
            messageCount: mergedResult.length,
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
              messageCount: merged.length,
            };
          })
        );
        return mergedResult;
      } else {
        const synced = conversationsRef.current.map((c) =>
          c.id === convId ? { ...c, messageCount: c.messages.length } : c
        );
        conversationsRef.current = synced;
        setConversations((prev) =>
          prev.map((c) => (c.id === convId ? { ...c, messageCount: c.messages.length } : c))
        );
      }
      return freshConv.messages;
    } catch (err: unknown) {
      handleCloudSyncFailure(err, t('app.errorOlderLoad'));
      return conversationsRef.current.find((c) => c.id === convId)?.messages ?? currentConv.messages;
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

  useEffect(() => {
    if (!defaultAndroidCoreVaultClient.istAktiv() || typeof window === 'undefined') return;
    const onAndroidStatus = (ev: Event) => {
      const detail = (ev as CustomEvent<{ status?: 'syncing' | 'synced' | 'error'; error?: string | null }>).detail;
      if (!detail?.status) return;
      setCloudSyncStatus(detail.status);
      setCloudSyncError(detail.status === 'error' ? detail.error ?? null : null);
    };
    window.addEventListener('matrixel:android-sync-status', onAndroidStatus);
    return () => window.removeEventListener('matrixel:android-sync-status', onAndroidStatus);
  }, [setCloudSyncError, setCloudSyncStatus]);

  const handleManualSyncNow = async () => {
    if (defaultAndroidCoreVaultClient.istAktiv() && syncProvider !== 'firebase') {
      setCloudSyncStatus('syncing');
      setCloudSyncError(null);
      const res = await defaultAndroidCoreVaultClient.syncJetzt(true);
      if (res.ok) {
        setCloudSyncStatus('synced');
      } else {
        setCloudSyncStatus('error');
        const msg =
          res.error === 'missing_e2ee_passphrase'
            ? 'Bitte unter Mein Konto & Schlüssel den persönlichen E2EE-Schlüssel eintragen.'
            : res.error === 'missing_hub_url'
              ? 'Bitte unter Verbindungen & Netzwerk die 1-TB-Pi Adresse eintragen.'
              : res.error || t('app.syncFailed');
        setCloudSyncError(msg);
      }
      return;
    }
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
          loadAll: !false,
        });
        applyCloudMessageDelta(activeConversationId, delta);
      }
      setCloudSyncStatus('synced');
    } catch (err: unknown) {
      handleCloudSyncFailure(err, t('app.syncFailed'));
    }
  };

  const [localVaultReady, setLocalVaultReady] = React.useState<boolean>(() =>
    defaultLocalVaultBootGate.isReady()
  );
  useEffect(() => {
    if (localVaultReady) return;
    return defaultLocalVaultBootGate.subscribe(() => {
      setLocalVaultReady(defaultLocalVaultBootGate.isReady());
    });
  }, [localVaultReady]);

  // Subscribe (in auto mode) or load once (in manual mode) for conversation list
  useEffect(() => {
    if (!localVaultReady) return;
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
    localVaultReady,
    supabaseConfigVersion,
    e2eeConfigVersion,
  ]);

  const activeConvObjForSync = conversations.find((c) => c.id === activeConversationId);
  const activeConvNeedsInitialCloudLoad = Boolean(
    activeConvObjForSync &&
      activeConvObjForSync.messages.length === 0 &&
      ((activeConvObjForSync.messageCount ?? 0) > 0 || (activeConvObjForSync.memory?.summaryBlocks?.length ?? 0) > 0)
  );

  // Subscribe (in auto mode) or delta-fetch once on open (in manual mode) for active conversation messages
  useEffect(() => {
    if (!localVaultReady) return;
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
    const looksTruncatedAt1000 = Boolean(
      existing &&
      (existing.messageCount ?? 0) > 1000 &&
      existing.messages.length <= 1005
    );
    const hasHistoryGap = Boolean(
      existing &&
      existing.messages.length > 0 &&
      (existing.messageCount ?? 0) > existing.messages.length + 3
    );
    const hasLocalMessages = Boolean(
      existing &&
      existing.messages.length > 0 &&
      !hasLockedLocalMessages &&
      !looksTruncatedAt1000 &&
      !hasHistoryGap
    );
    const loadAll = !false;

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
    activeConvNeedsInitialCloudLoad,
    settings.syncMode,
    quotaMutedUntil,
    quotaGuardEnabled,
    syncProvider,
    cloudSyncEnabled,
    localVaultReady,
    supabaseConfigVersion,
    e2eeConfigVersion,
  ]);



  // Professioneller Echtzeit-Board-Sync (Supabase | Firebase | P2P) mit Live-Status-Anzeige
  useEffect(() => {
    const broadcastP2P = () => {
      if (isNotesTodoRemoteSyncInProgress()) return;
      const { json } = serializeNotesTodoBoardForSync();
      void p2pSync.broadcastNotesTodoBoard(json);
    };

    const unsubP2PBoard = subscribeNotesTodoChanges(() => {
      broadcastP2P();
    });

    const onP2PReconcile = () => {
      broadcastP2P();
    };
    window.addEventListener('matrixel:notes-todo-p2p-reconcile', onP2PReconcile);

    if (syncProvider === 'p2p') {
      setNotesTodoSyncStatus({
        mode: 'p2p',
        providerLabel: 'P2P-Raum',
        state: 'synced',
        errorMessage: undefined,
      });
      const onManualP2P = () => {
        broadcastP2P();
        setNotesTodoSyncStatus({
          mode: 'p2p',
          providerLabel: 'P2P-Raum',
          state: 'synced',
          lastSyncedAt: Date.now(),
        });
      };
      window.addEventListener('matrixel:notes-todo-sync-now', onManualP2P);
      return () => {
        unsubP2PBoard();
        window.removeEventListener('matrixel:notes-todo-p2p-reconcile', onP2PReconcile);
        window.removeEventListener('matrixel:notes-todo-sync-now', onManualP2P);
      };
    }

    if (syncProvider === 'none' || !cloudSyncEnabled || !authReady || !cloudUser) {
      setNotesTodoSyncStatus({
        mode: 'local',
        providerLabel: 'Nur lokal',
        state: 'idle',
        errorMessage: undefined,
      });
      return () => {
        unsubP2PBoard();
        window.removeEventListener('matrixel:notes-todo-p2p-reconcile', onP2PReconcile);
      };
    }

    const uid = cloudUser.uid;
    const providerLabel = syncProvider === 'supabase' ? 'Supabase' : 'Firebase';
    let disposed = false;
    let syncInFlight = false;
    let lastPushedCanonical = '';

    setNotesTodoSyncStatus({
      mode: 'cloud',
      providerLabel,
      state: 'syncing',
      errorMessage: undefined,
    });

    const pushBoardNow = (delayMs = 350) => {
      if (isNotesTodoRemoteSyncInProgress() || disposed) return;
      const { json, canonical, updatedAt, categoryCount } = serializeNotesTodoBoardForSync();
      if (categoryCount === 0) return;

      setNotesTodoSyncStatus({
        mode: 'cloud',
        providerLabel,
        state: 'syncing',
      });

      scheduleDebouncedCloudTask(
        `notes_todo_board_v2:${uid}`,
        delayMs,
        async () => {
          if (disposed) return;
          try {
            await enqueueCloudWrite(async () => {
              await saveNotesTodoBoardToCloud(uid, json, updatedAt);
            });
            lastPushedCanonical = canonical;
            if (!disposed) {
              setNotesTodoSyncStatus({
                mode: 'cloud',
                providerLabel,
                state: 'synced',
                lastSyncedAt: Date.now(),
                errorMessage: undefined,
              });
            }
          } catch (err: any) {
            if (!disposed) {
              setNotesTodoSyncStatus({
                mode: 'cloud',
                providerLabel,
                state: 'error',
                errorMessage: err?.message || 'Cloud-Schreibfehler',
              });
            }
          }
        }
      );
    };

    const pullAndReconcileBoard = async (forcePushIfDiff = true) => {
      if (syncInFlight || disposed) return;
      syncInFlight = true;
      try {
        const remote = await fetchNotesTodoBoardFromCloud(uid);
        if (disposed) return;

        if (remote.locked) {
          setNotesTodoSyncStatus({
            mode: 'cloud',
            providerLabel,
            state: 'locked',
            errorMessage: 'E2EE-Schlüssel auf diesem Gerät noch gesperrt',
          });
          return;
        }

        if (remote.payload) {
          applyCloudNotesTodoBoardSnapshot(remote.payload);

          let remoteCanonical = '';
          try {
            const parsedR = JSON.parse(remote.payload);
            remoteCanonical = JSON.stringify({
              categories: parsedR.categories || [],
              deletedKeys: parsedR.deletedKeys || {},
            });
          } catch {
            /* ignore */
          }

          const { canonical } = serializeNotesTodoBoardForSync();
          if (forcePushIfDiff && canonical !== remoteCanonical && canonical !== lastPushedCanonical) {
            pushBoardNow(150);
          } else {
            lastPushedCanonical = canonical;
            setNotesTodoSyncStatus({
              mode: 'cloud',
              providerLabel,
              state: 'synced',
              lastSyncedAt: Date.now(),
              errorMessage: undefined,
            });
          }
        } else {
          // Noch kein v2-Board in der Cloud -> aktuellen Stand sofort initial anlegen!
          pushBoardNow(50);
        }
      } catch (err: any) {
        if (!disposed) {
          setNotesTodoSyncStatus({
            mode: 'cloud',
            providerLabel,
            state: 'error',
            errorMessage: err?.message || 'Verbindungsfehler beim Board-Abgleich',
          });
        }
      } finally {
        syncInFlight = false;
      }
    };

    void pullAndReconcileBoard(true);

    const pollInterval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void pullAndReconcileBoard(true);
      }
    }, 45000);

    const onFocusOrPing = () => {
      void pullAndReconcileBoard(true);
    };

    const onManualSyncNow = () => {
      setNotesTodoSyncStatus({
        mode: 'cloud',
        providerLabel,
        state: 'syncing',
        errorMessage: undefined,
      });
      lastPushedCanonical = '';
      void pullAndReconcileBoard(true);
    };

    window.addEventListener('focus', onFocusOrPing);
    window.addEventListener('matrixel:notes-todo-cloud-ping', onFocusOrPing);
    window.addEventListener('matrixel:notes-todo-sync-now', onManualSyncNow);

    // Auch nach E2EE-Passwort-Eingabe sofort neu abgleichen
    window.addEventListener('matrixel:e2ee-state-changed', onManualSyncNow);

    const unsubBoard = subscribeNotesTodoChanges(() => {
      if (isNotesTodoRemoteSyncInProgress()) return;
      pushBoardNow(350);
    });

    return () => {
      disposed = true;
      window.clearInterval(pollInterval);
      window.removeEventListener('focus', onFocusOrPing);
      window.removeEventListener('matrixel:notes-todo-cloud-ping', onFocusOrPing);
      window.removeEventListener('matrixel:notes-todo-sync-now', onManualSyncNow);
      window.removeEventListener('matrixel:e2ee-state-changed', onManualSyncNow);
      window.removeEventListener('matrixel:notes-todo-p2p-reconcile', onP2PReconcile);
      unsubBoard();
      unsubP2PBoard();
    };
  }, [authReady, cloudUser, syncProvider, cloudSyncEnabled, supabaseConfigVersion, e2eeConfigVersion]);

  return {
    ensureProtectedTurnMessagesForConv,
    handleLoadOlderMessages,
    handleLoadAllOlderMessages,
    handleToggleQuotaGuard,
    loadMissingArchiveForRecall,
    handleChangeSyncProvider,
    handleToggleCloudSyncEnabled,
    handleTransferAllChatsToCloud,
    handleManualSyncNow,
  };
}
