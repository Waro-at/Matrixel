import { defaultKiOrchesterRegistry } from '../core/orchester/KiOrchesterRegistry';
import { defaultModelCapabilityRegistry } from '../core/models/ModelCapabilityRegistry';
import {
  getConferencePersonaDisplayMeta,
  hasExplicitCallForOtherTarget as hasExplicitCallForOtherFromDirector,
  isExplicitCallForPersona as isExplicitCallForPersonaFromDirector,
  loadConferencePersona as loadConferencePersonaFromDirector,
  resolveConferenceTurnRouting,
} from '../modules/conference/conferenceDirector';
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
import { mapFirebaseUserToCloudUser, STORAGE_KEYS, loadDeviceChatConfigs, saveDeviceChatConfigs, DEFAULT_SETTINGS, safeLoadJSON, makeTitleFromPrompt, buildDraftConfigFromDefaultAi, NO_AI_PROFILE, isNoAiConfig, LAST_ACTIVE_AI_KEYS } from '../app/appConfigHelpers';
import type { DeviceChatConfig, DraftChatConfig } from '../app/appConfigHelpers';

export interface UseChatSendAndRetryParams {
  abortControllerRef: React.RefObject<AbortController | null>;
  activeConversation: Conversation | null;
  activeConversationId: string | null;
  activeProfile: EngineProfile;
  activeStreamingMsgIdRef: React.RefObject<string | null>;
  activeThinkingMode: ThinkingMode;
  activeTurnRef: React.RefObject<{
    conversationId: string;
    userMessage: ChatMessage;
    assistantMessageId: string;
  } | null>;
  applyActiveChatConfigChange: (patch: { profileId?: string; model?: string; temperature?: number; numCtx?: number; thinkingMode?: ThinkingMode; }) => void;
  cloudUser: CloudUser | null;
  conversationsRef: React.MutableRefObject<Conversation[]>;
  draftCategory: string | undefined;
  draftMemory: ConversationMemory;
  draftWorkbenchId: string | null;
  enqueueCloudWrite: (task: () => Promise<void>) => Promise<void> | void;
  hasUnloadedCloudHistory: (conv?: Conversation | null) => boolean;
  isGenerating: boolean;
  isNoAiMode: boolean;
  lowThinkingByConvRef: React.RefObject<Record<string, boolean>>;
  matrixelDeviceId: string;
  pendingLocalIdsRef: React.RefObject<Set<string>>;
  pendingUserActionScrollRef: React.MutableRefObject<boolean>;
  persistDeviceChatConfig: (convId: string, patch: Partial<import('../app/appConfigHelpers').DeviceChatConfig>) => void;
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
  releaseProtectedTurnUserMsg: (msgId?: string | null) => void;
  runGeneration: (conversationId: string, conversationTitle: string, rawHistoryForRequest: ChatMessage[], assistantMessageId: string, options?: { profileOverride?: EngineProfile; isOneTimeModelOverride?: boolean; isVisionHelper?: boolean; conversationBaseProfile?: { id: string; selectedModel: string; temperature: number; numCtx: number; }; forceImage?: boolean; thinkingModeOverride?: ThinkingMode; forceResolvedThinking?: ResolvedThinkingTier; forceThinkingDepth?: ThinkingDepth; routedBy?: ThinkingRoutedBy; userMessageForTurn?: ChatMessage; wasNewConversation?: boolean; }) => Promise<void>;
  scheduleAutoRecompressBlock: (convId: string, blockId: string, delayMs?: number) => void;
  setActiveConversationId: React.Dispatch<React.SetStateAction<string | null>>;
  setConversations: React.Dispatch<React.SetStateAction<Conversation[]>>;
  setDraftCategory: React.Dispatch<React.SetStateAction<string | undefined>>;
  setDraftChatConfig: React.Dispatch<React.SetStateAction<DraftChatConfig | null>>;
  setDraftMemory: React.Dispatch<React.SetStateAction<ConversationMemory>>;
  setLowThinkingByConv: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  settingsRef: React.RefObject<AppSettings>;
  t: (key: import('../i18n/LanguageContext').AppTranslationKey, varsOrFallback?: import('../i18n/translations').TranslateVars | string) => string;
  userProfileRef: React.RefObject<LocalUserProfile>;
  visionTarget: VisionTargetConfig;
}

export function useChatSendAndRetry({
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
}: UseChatSendAndRetryParams) {
  const handleSend = (
    text: string,
    attachments: Attachment[],
    options?: { forceImage?: boolean; oneTimeProfile?: EngineProfile; isVisionHelper?: boolean }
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
    const isBoundConferenceChat = Boolean(
      activeConversation &&
        p2pSync.getBoundConversationId() &&
        activeConversation.id === p2pSync.getBoundConversationId()
    );
    const p2pSnapNow = p2pSync.getStatus();
    const explicitNoAiProfile =
      requestProfile.provider === 'none' ||
      requestProfile.id === 'none' ||
      requestProfile.selectedModel === 'none';
    const confRouting = resolveConferenceTurnRouting({
      text: text || '',
      isBoundConferenceChat,
      hasConnectedPeers: p2pSnapNow.connectedPeers.length > 0,
      explicitNoAiProfile,
      roomAiMode: p2pSnapNow.aiMode,
      isRoomHost: p2pSnapNow.isRoomHost,
      localAiMutedByHost: p2pSnapNow.localAiMutedByHost,
    });
    const isWhisperTurn = confRouting.isWhisperTurn;
    const conferenceSuppressLocalAi = confRouting.suppressLocalAi;
    const noAiActive = explicitNoAiProfile || conferenceSuppressLocalAi;

    const userMessage: ChatMessage = {
      id: `u-${now}`,
      role: 'user',
      type: 'chat',
      msgIndex: nextUserIndex,
      content: text,
      attachments: attachments.length > 0 ? attachments : undefined,
      senderName: activeConversation?.chatUserName?.trim() || currentUserProfile.userName,
      senderAvatar: activeConversation?.chatUserAvatar?.trim() || currentUserProfile.userAvatar,
      ...(isBoundConferenceChat ? { senderDeviceId: matrixelDeviceId } : {}),
      ...(isWhisperTurn ? { isPrivateWhisper: true } : {}),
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
          ...(draftWorkbenchId ? { workbenchLinked: true, workbenchId: draftWorkbenchId } : {}),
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
          profileId: conferenceSuppressLocalAi ? (activeConversation.profileId ?? activeProfile.id) : 'none',
          modelOverride: conferenceSuppressLocalAi ? (activeConversation.modelOverride ?? activeProfile.selectedModel) : 'none',
          messageCount: nextMessageCount,
          hasImages: activeConversation.hasImages || turnHasImage || undefined,
          hasDocuments: activeConversation.hasDocuments || turnHasDoc || undefined,
          messages: nextMsgs,
        };
        conversationsRef.current = conversationsRef.current.map((c) => {
          if (c.id !== activeConversation.id) return c;
          const withoutDup = c.messages.filter((m) => m.id !== userMessage.id);
          const mergedMsgs = [...withoutDup, userMessage];
          return {
            ...c,
            title: isFirstOnExisting ? effectiveTitle : c.title,
            updatedAt: now,
            profileId: conferenceSuppressLocalAi ? (c.profileId ?? activeProfile.id) : 'none',
            modelOverride: conferenceSuppressLocalAi ? (c.modelOverride ?? activeProfile.selectedModel) : 'none',
            messageCount: Math.max((c.messageCount ?? 0) + 1, mergedMsgs.length),
            hasImages: c.hasImages || turnHasImage || undefined,
            hasDocuments: c.hasDocuments || turnHasDoc || undefined,
            messages: mergedMsgs,
          };
        });
        setConversations((prev) =>
          prev.map((c) => {
            if (c.id !== activeConversation.id) return c;
            const withoutDup = c.messages.filter((m) => m.id !== userMessage.id);
            const mergedMsgs = [...withoutDup, userMessage];
            return {
              ...c,
              title: isFirstOnExisting ? effectiveTitle : c.title,
              updatedAt: now,
              profileId: conferenceSuppressLocalAi ? (c.profileId ?? activeProfile.id) : 'none',
              modelOverride: conferenceSuppressLocalAi ? (c.modelOverride ?? activeProfile.selectedModel) : 'none',
              messageCount: Math.max((c.messageCount ?? 0) + 1, mergedMsgs.length),
              hasImages: c.hasImages || turnHasImage || undefined,
              hasDocuments: c.hasDocuments || turnHasDoc || undefined,
              messages: mergedMsgs,
            };
          })
        );
      }

      if (targetConversationId && !conferenceSuppressLocalAi) {
        persistDeviceChatConfig(targetConversationId, {
          profileId: 'none',
          modelOverride: 'none',
          temperatureOverride: 0.7,
          numCtxOverride: 0,
        });
      }

      const boundP2PConvIdNoAi = p2pSync.getBoundConversationId();
      if (!isWhisperTurn && boundP2PConvIdNoAi && targetConversationId === boundP2PConvIdNoAi) {
        void p2pSync.sendChatMessage(userMessage, {
          conversationId: targetConversationId,
          conversationTitle: effectiveTitle,
        });
      }

      if (!isWhisperTurn && cloudUser && targetConversationId) {
        const convIdForCloud = targetConversationId;
        enqueueCloudWrite(async () => {
          try {
            await saveTurnMessageToCloud({
              uid: cloudUser.uid,
              conversation: {
                id: convIdForCloud,
                title: effectiveTitle,
                profileId: conferenceSuppressLocalAi ? (activeConversation?.profileId ?? activeProfile.id) : 'none',
                modelOverride: conferenceSuppressLocalAi ? (activeConversation?.modelOverride ?? activeProfile.selectedModel) : 'none',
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
      ? defaultModelCapabilityRegistry.resolvePreferredImageGenModel(requestProfile.selectedModel)
      : requestProfile.selectedModel;
    const assistantSenderInfo = resolveAssistantSenderInfo(
      requestProfile,
      assistantTargetModel,
      settingsRef.current.customCloudModels
    );

    const confMeta =
      isBoundConferenceChat && p2pSnapNow.connectedPeers.length > 0 && !options?.isVisionHelper
        ? getConferencePersonaDisplayMeta(requestProfile.selectedModel, confRouting.persona)
        : null;
    const assistantMessage: ChatMessage = {
      id: `a-${now + 1}`,
      ...(isBoundConferenceChat ? { senderDeviceId: matrixelDeviceId } : {}),
      ...(confMeta ? { senderName: confMeta.senderName, aiRoleBadge: confMeta.roleBadge } : {}),
      ...(isWhisperTurn ? { isPrivateWhisper: true } : {}),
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
        profileId: requestProfile.id,
        modelOverride: requestProfile.selectedModel,
        temperatureOverride: requestProfile.temperature,
        numCtxOverride: requestProfile.numCtx,
        thinkingMode: effectiveMode,
        memory: initialMemory,
        ...(draftWorkbenchId ? { workbenchLinked: true, workbenchId: draftWorkbenchId } : {}),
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
        profileId: options?.oneTimeProfile ? requestProfile.id : (activeConversation.profileId ?? requestProfile.id),
        modelOverride: options?.oneTimeProfile ? requestProfile.selectedModel : (activeConversation.modelOverride ?? requestProfile.selectedModel),
        temperatureOverride: options?.oneTimeProfile ? requestProfile.temperature : (activeConversation.temperatureOverride ?? requestProfile.temperature),
        numCtxOverride: options?.oneTimeProfile ? requestProfile.numCtx : (activeConversation.numCtxOverride ?? requestProfile.numCtx),
        thinkingMode: activeConversation.thinkingMode ?? effectiveMode,
        memory: activeConversation.memory ?? initialMemory,
        messageCount: nextMessageCount,
        hasImages: activeConversation.hasImages || turnHasImage || undefined,
        hasDocuments: activeConversation.hasDocuments || turnHasDoc || undefined,
        messages: indexedMsgs,
      };
      conversationsRef.current = conversationsRef.current.map((c) => {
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
          profileId: options?.oneTimeProfile ? requestProfile.id : (c.profileId ?? requestProfile.id),
          modelOverride: options?.oneTimeProfile ? requestProfile.selectedModel : (c.modelOverride ?? requestProfile.selectedModel),
          temperatureOverride: options?.oneTimeProfile ? requestProfile.temperature : (c.temperatureOverride ?? requestProfile.temperature),
          numCtxOverride: options?.oneTimeProfile ? requestProfile.numCtx : (c.numCtxOverride ?? requestProfile.numCtx),
          thinkingMode: c.thinkingMode ?? effectiveMode,
          memory: c.memory ?? initialMemory,
          messageCount: Math.max((c.messageCount ?? 0) + 2, nextConvMsgs.length),
          hasImages: c.hasImages || turnHasImage || undefined,
          hasDocuments: c.hasDocuments || turnHasDoc || undefined,
          messages: nextConvMsgs,
        };
      });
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
    if (!isWhisperTurn && boundP2PConvIdTurn && targetConversationId === boundP2PConvIdTurn) {
      void p2pSync.sendChatMessage(finalUserMessageForTurn, {
        conversationId: targetConversationId,
        conversationTitle: targetTitle,
      });
    }

    if (!isWhisperTurn && cloudUser && targetConversationId) {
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
          isVisionHelper: Boolean(options?.isVisionHelper),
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

  const answeredGuestMsgsRef = React.useRef<Set<string>>(new Set());
  React.useEffect(() => {
    const onHostReply = (ev: Event) => {
      const detail = (ev as CustomEvent<{ conversationId?: string; triggerMessageId?: string }>).detail;
      const convId = detail?.conversationId;
      const trigId = detail?.triggerMessageId;
      if (!convId || !trigId) return;
      if (answeredGuestMsgsRef.current.has(trigId)) return;
      if (activeTurnRef.current) return;
      if (activeProfile.provider === 'none' || activeProfile.id === 'none' || activeProfile.selectedModel === 'none') return;
      const targetConv = conversationsRef.current.find((c) => c.id === convId);
      if (!targetConv) return;
      const triggerMsg = (targetConv.messages ?? []).find((m) => m.id === trigId);
      if (!triggerMsg || triggerMsg.role !== 'user' || triggerMsg.type === 'system_notice') return;
      const myPersona = loadConferencePersonaFromDirector();
      if (myPersona.visibility === 'whisper') return;
      const explicitForMe = isExplicitCallForPersonaFromDirector(triggerMsg.content || '', myPersona);
      if (hasExplicitCallForOtherFromDirector(triggerMsg.content || '', myPersona) && !explicitForMe) return;
      if (myPersona.visibility === 'on_call' && !explicitForMe) return;
      const isPureImageActive = defaultModelCapabilityRegistry.isImageGenerationModel(
        activeProfile.selectedModel
      );
      if (isPureImageActive && !explicitForMe) return;
      answeredGuestMsgsRef.current.add(trigId);

      const now = Date.now();
      const assistantSenderInfo = resolveAssistantSenderInfo(
        activeProfile,
        activeProfile.selectedModel,
        settingsRef.current.customCloudModels
      );
      const assistantMessage: ChatMessage = {
        id: `a-${now + 1}`,
        role: 'assistant',
        type: 'chat',
        content: '',
        statusText: t('app.statusPreparing'),
        startedAt: now,
        modelLabel: activeProfile.selectedModel,
        ...assistantSenderInfo,
        createdAt: now + 1,
      };
      const historyForAi = (targetConv.messages ?? []).filter(
        (m) => m.type !== 'system_notice' && !m.isError
      );
      const applyInsert = (list: Conversation[]): Conversation[] =>
        list.map((c) => {
          if (c.id !== convId) return c;
          const indexed = ensureMessageIndices([...(c.messages ?? []), assistantMessage], {
            preserveBaseOffset: hasUnloadedCloudHistory(c),
          });
          return {
            ...c,
            updatedAt: now,
            messageCount: Math.max((c.messageCount ?? 0) + 1, indexed.length),
            messages: indexed,
          };
        });
      conversationsRef.current = applyInsert(conversationsRef.current);
      setConversations((prev) => applyInsert(prev));
      void runGeneration(convId, targetConv.title, historyForAi, assistantMessage.id, {
        userMessageForTurn: triggerMsg,
        wasNewConversation: false,
        conversationBaseProfile: {
          id: activeProfile.id,
          selectedModel: activeProfile.selectedModel,
          temperature: activeProfile.temperature,
          numCtx: activeProfile.numCtx,
        },
      });
    };
    window.addEventListener('matrixel:host-ai-reply', onHostReply);
    return () => window.removeEventListener('matrixel:host-ai-reply', onHostReply);
  }, [activeProfile, runGeneration, t]);

  const handleSendWithVisionModel = (text: string, attachments: Attachment[]) => {
    const visionProfile = resolveVisionEngineProfile(
      visionTarget.provider,
      visionTarget.model,
      profilesRef.current
    );
    handleSend(
      text,
      attachments,
      visionProfile ? { oneTimeProfile: visionProfile, isVisionHelper: true } : { isVisionHelper: true }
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
    let targetBaseProfile: EngineProfile | undefined;
    let targetFastModel = '';
    for (const pultId of ['hb.hausgeist', 'hb.gedaechtnis']) {
      const raw = (defaultKiOrchesterRegistry.gibEffektivesModell(pultId) || '').trim();
      if (!raw) continue;
      const colon = raw.indexOf(':');
      const prov = colon > 0 ? raw.slice(0, colon) : activeProfile.provider;
      const mod = colon > 0 ? raw.slice(colon + 1) : raw;
      if (mod && mod !== activeProfile.selectedModel) {
        targetBaseProfile = profiles.find((p) => p.provider === prov) ?? activeProfile;
        targetFastModel = mod;
        break;
      }
    }
    if (!targetFastModel) {
      const disc = (activeProfile.discoveredModels || []).map((d) => d.name).filter(Boolean);
      const alt = disc.find((m) => m !== activeProfile.selectedModel);
      if (alt) {
        targetBaseProfile = activeProfile;
        targetFastModel = alt;
      }
    }
    if (!targetBaseProfile || !targetFastModel) return;
    const defs = getModelDefaults(targetBaseProfile, targetFastModel);
    const fastProfile: EngineProfile = {
      ...targetBaseProfile,
      selectedModel: targetFastModel,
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


  const executeWorkbenchAutoReply = (convId: string, updatedConv: Conversation) => {
    if (isNoAiMode || isGenerating) return;
    const lastUser = [...updatedConv.messages].reverse().find((x) => x.role === 'user');
    const aiMsgId = 'msg-' + Date.now() + '-wb-ai';
    const aiPlaceholder: ChatMessage = { id: aiMsgId, role: 'assistant', content: '', createdAt: Date.now() };
    activeStreamingMsgIdRef.current = aiMsgId;
    if (lastUser) {
      activeTurnRef.current = { conversationId: convId, userMessage: lastUser, assistantMessageId: aiMsgId };
      protectedTurnUserMsgsRef.current.set(lastUser.id, { conversationId: convId, userMessage: lastUser, assistantMessageId: aiMsgId });
    }
    setConversations((prev) => prev.map((c) => (c.id === convId ? { ...updatedConv, messages: [...updatedConv.messages, aiPlaceholder] } : c)));
    void runGeneration(convId, updatedConv.title, updatedConv.messages.filter((m) => m.type !== 'system_notice' && !m.isError), aiMsgId, lastUser ? { userMessageForTurn: lastUser } : undefined);
  };

  return {
    executeWorkbenchAutoReply,
    handleSend,
    handleSendWithVisionModel,
    handleRegenerate,
    handleEscalateThinking,
    handleSwitchToFastGemini,
  };
}
