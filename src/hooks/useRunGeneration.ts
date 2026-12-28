import { terminalBrueckeClient } from '../modules/terminalBruecke/TerminalBrueckeClient';
import { defaultKiChatOsSchreibBruecke } from '../modules/chatNavigation/KiChatOsSchreibBruecke';
import { defaultModelCapabilityRegistry } from '../core/models/ModelCapabilityRegistry';
import { defaultDatenschutzZoellner } from '../core/orchester/DatenschutzZoellnerEngine';
import { defaultKiOrchesterRegistry } from '../core/orchester/KiOrchesterRegistry';
import { KI_PULT_INHERIT } from '../core/orchester/AbstraktesKiPult';
import { modelRegistry } from '../core/models/ModelRegistry';
import { defaultKiDirigentenGesetz } from '../core/orchester/KiDirigentenGesetzEngine';
import { wendeKiMemoryDbAktionenAn } from '../modules/ueberGedaechtnis/UeberGedaechtnisSchreibBruecke';
import { loadEnabledModules } from '../modules/moduleRegistry';
import {
  formatManualAuditTag,
  getSystemManualBasePrompt,
  inspectManualAugmentation,
  isManualModeEnabled,
} from '../utils/systemManualMemory';
import {
  applyConferencePerspectiveMirroring,
  buildConferenceDirectorBriefing,
  getConferencePersonaDisplayMeta,
} from '../modules/conference/conferenceDirector';
import { loadDeviceChatConfigs } from '../app/appConfigHelpers';
import { getPearlThermalStatus, loadCacheCompressionPrefs, markConversationCacheWarm, resolveAdaptiveMemorySizing } from '../utils/cacheManager';
import type React from 'react';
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
  hasEncryptedOrLockedPrefix,
  hydrateE2EEPersistentStorage,
  isE2EEActive,
  isE2EELockedPlaceholder,
  reDecryptConversationsInMemory,
  subscribeE2EEConfigChange,
} from '../services/cryptoService';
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
  ChatComposer,
  type ComposerThinkingSelection,
  type WebSearchDepth,
} from '../components/ChatComposer';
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
import type { DeviceChatConfig, DraftChatConfig } from '../app/appConfigHelpers';

export interface UseRunGenerationParams {
  abortControllerRef: React.RefObject<AbortController | null>;
  activeProfile: EngineProfile;
  activeStreamingMsgIdRef: React.RefObject<string | null>;
  activeTurnRef: React.RefObject<{
    conversationId: string;
    userMessage: ChatMessage;
    assistantMessageId: string;
  } | null>;
  allowArchiveAccess: boolean;
  allowArchiveAccessRef: React.MutableRefObject<boolean>;
  cloudHealth: CloudProvidersHealth;
  cloudUser: CloudUser | null;
  conversationsRef: React.MutableRefObject<Conversation[]>;
  enqueueCloudWrite: (task: () => Promise<void>) => Promise<void> | void;
  ensureProtectedTurnMessagesForConv: (conv: Conversation | undefined, messages: ChatMessage[], extraTurn?: { userMessage?: ChatMessage; assistantMessageId?: string }, preserveOffsetOverride?: boolean) => ChatMessage[];
  geminiConfigured: boolean;
  hasUnloadedCloudHistory: (conv?: Conversation | null) => boolean;
  language: import('../i18n/translations').LanguageCode;
  loadMissingArchiveForRecall: (convId: string, opts?: { targetFromMsgIndex?: number; desiredOlderCount?: number; maxPages?: number }) => Promise<Conversation | undefined>;
  localWebEnabledRef: React.MutableRefObject<boolean>;
  lowThinkingByConvRef: React.RefObject<Record<string, boolean>>;
  maybeCompressMemory: (convId: string, convOverride?: Conversation, options?: { forceImmediate?: boolean }) => Promise<void>;
  pendingLocalIdsRef: React.RefObject<Set<string>>;
  protectedTurnUserMsgsRef: React.RefObject<Map<
      string,
      {
        conversationId: string;
        userMessage: ChatMessage;
        assistantMessageId?: string;
      }
    >>;
  releaseProtectedTurnUserMsg: (msgId?: string | null) => void;
  setConversations: React.Dispatch<React.SetStateAction<Conversation[]>>;
  setIsGenerating: React.Dispatch<React.SetStateAction<boolean>>;
  settingsRef: React.RefObject<AppSettings>;
  speakText: (msg: ChatMessage) => void;
  stoppedSavedMsgIdsRef: React.RefObject<Set<string>>;
  t: (key: import('../i18n/LanguageContext').AppTranslationKey, varsOrFallback?: import('../i18n/translations').TranslateVars | string) => string;
  webSearchDepthRef: React.RefObject<WebSearchDepth>;
}

export function useRunGeneration({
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
}: UseRunGenerationParams) {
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
      isVisionHelper?: boolean;
      thinkingModeOverride?: ThinkingMode;
      forceResolvedThinking?: ResolvedThinkingTier;
      forceThinkingDepth?: ThinkingDepth;
      routedBy?: ThinkingRoutedBy;
      userMessageForTurn?: ChatMessage;
      wasNewConversation?: boolean;
      isConductorFallbackRetry?: boolean;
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
      ? defaultModelCapabilityRegistry.resolvePreferredImageGenModel(targetProfile.selectedModel)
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
      defaultModelCapabilityRegistry.isImageGenerationModel(activeUsedModel);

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
    const latestUserPromptForManual =
      turnUserMessage?.content ||
      [...workingHistoryForRequest].reverse().find((m) => m.role === 'user')?.content ||
      '';
    const enabledModsForManual = loadEnabledModules();
    const manualInspection = options?.isVisionHelper
      ? {
          triggered: false,
          triggerReason: '',
          sections: [],
          estimatedTokens: 0,
          augmentationText: '',
        }
      : inspectManualAugmentation(latestUserPromptForManual, {
          history: workingHistoryForRequest.slice(0, -1),
          liveUiState: {
            simpleMode: settingsRef.current.uiMode === 'simple',
            autoSpeak: Boolean(settingsRef.current.autoSpeak),
            workbenchEnabled: Boolean(enabledModsForManual.workbench),
            conferenceEnabled: Boolean(enabledModsForManual.conference),
          },
        });
    const manualAuditPrefix = manualInspection.triggered
      ? `${formatManualAuditTag(manualInspection)}\n`
      : '';

    const { buildActiveNotesTodoPromptBlock, applyAiBoardActionsFromResponse } = await import('../services/notesTodoStorage');
    const activeNotesTodoBlock = buildActiveNotesTodoPromptBlock({
      userPrompt: latestUserPromptForManual,
      modelSupportsTools:
        targetProfile.provider === 'gemini' || targetProfile.provider === 'openai-compatible',
    });
    defaultKiDirigentenGesetz.synchronisiereAbAppStart(settingsRef.current, [targetProfile, activeProfile]);
    const istCloudLauf =
      targetProfile.provider === 'gemini' ||
      (targetProfile.provider === 'openai-compatible' &&
        !/localhost|127\.0\.0\.1|192\.168\.|100\./i.test(targetProfile.baseUrl || ''));
    const dirigentenBlock = options?.isVisionHelper
      ? ''
      : defaultKiDirigentenGesetz.baueDirigentenPromptBlock(istCloudLauf);

    const baseSystemParts = [settingsRef.current.systemPrompt];
    if (manualInspection.triggered) {
      baseSystemParts.push(getSystemManualBasePrompt());
    }
    if (activeNotesTodoBlock) {
      baseSystemParts.push(activeNotesTodoBlock);
    }
    if (dirigentenBlock) {
      baseSystemParts.push(dirigentenBlock);
    }
    const baseSystemPromptWithNotes = baseSystemParts.filter(Boolean).join('\n\n');
    let {
      effectiveSystemPrompt,
      apiMessages,
      archivedMessages,
      recalledNotice,
      recalledRange: initialRecalledRange,
      memoryBlocksUsed,
      memoryBlocks,
    } = buildMemoryPayload(
      workingHistoryForRequest,
      baseSystemPromptWithNotes,
      convMemory,
      {
        allowProactiveRecall: archiveAllowedForRun,
        allowArchiveAccess: archiveAllowedForRun,
        preserveBaseOffset: preserveBaseOffsetForRun,
        hasRemoteArchivedMessages: archiveAllowedForRun && preserveBaseOffsetForRun,
        attachmentDietContext: {
          isCacheWarm: getPearlThermalStatus(conversationId, loadCacheCompressionPrefs(), Date.now(), {
            provider: targetProfile.provider,
            model: activeUsedModel,
          }).isWarm,
          isLocalEngine: targetProfile.provider === 'ollama' || targetProfile.provider === 'openai-compatible',
          contextTokens: targetProfile.numCtx,
        },
      }
    );
    const p2pSnapForRun = p2pSync.getStatus();
    const isConfRun = Boolean(
      p2pSnapForRun.boundConversationId &&
        conversationId === p2pSnapForRun.boundConversationId &&
        p2pSnapForRun.connectedPeers.length > 0
    );
    const existingAstAtStart = convAtStart?.messages.find((m) => m.id === assistantMessageId);
    const isWhisperRun = Boolean(
      existingAstAtStart?.isPrivateWhisper || workingHistoryForRequest[workingHistoryForRequest.length - 1]?.isPrivateWhisper
    );
    if ((isConfRun || isWhisperRun) && !options?.isVisionHelper) {
      const peerNamesList = p2pSnapForRun.connectedPeers
        .map((p) => (p.senderName || p.displayName || '').trim())
        .filter(Boolean);
      const directorBriefing = buildConferenceDirectorBriefing({
        isWhisper: isWhisperRun,
        localUserName: [...workingHistoryForRequest].reverse().find((m) => m.role === 'user' && (!m.senderDeviceId || m.senderDeviceId === p2pSync.getLocalDeviceId()))?.senderName || 'Nutzer',
        peerNames: peerNamesList,
        defaultModelLabel: targetProfile.selectedModel,
      });
      effectiveSystemPrompt = effectiveSystemPrompt
        ? `${effectiveSystemPrompt}\n\n${directorBriefing}`
        : directorBriefing;
      apiMessages = applyConferencePerspectiveMirroring(
        apiMessages,
        workingHistoryForRequest,
        p2pSync.getLocalDeviceId()
      );
    }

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

    const localDevThinking = convAtStart ? loadDeviceChatConfigs()[convAtStart.id]?.thinkingMode : undefined;
    const effectiveThinkingMode: ThinkingMode =
      options?.thinkingModeOverride ??
      localDevThinking ??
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

    const manualModeActiveForRun = isManualModeEnabled();
    const manualAugmentedMessages = (() => {
      if (
        (!manualInspection.triggered && !manualModeActiveForRun) ||
        !manualInspection.augmentationText ||
        apiMessages.length === 0
      ) {
        return apiMessages;
      }
      const cloned = [...apiMessages];
      for (let i = cloned.length - 1; i >= 0; i--) {
        if (cloned[i]?.role === 'user') {
          cloned[i] = {
            ...cloned[i]!,
            content: (cloned[i]!.content || '') + manualInspection.augmentationText,
          };
          break;
        }
      }
      return cloned;
    })();

    let cloudSafeMessages = manualAugmentedMessages;
    if (istCloudLauf && !options?.isVisionHelper && latestUserPromptForManual) {
      const zollCheck = defaultDatenschutzZoellner.pruefeUndAnonymisiere(latestUserPromptForManual);
      if (zollCheck.hatSensibleDaten) {
        cloudSafeMessages = manualAugmentedMessages.map((msg, idx) =>
          idx === manualAugmentedMessages.length - 1 && msg.role === 'user'
            ? { ...msg, content: defaultDatenschutzZoellner.pruefeUndAnonymisiere(msg.content).anonymisierterText }
            : msg
        );
        const zollText =
          language === 'de'
            ? '🛡️ Datenschutz-Zöllner: Sensible Angaben erkannt (' + zollCheck.kurzZusammenfassungDe + ')'
            : '🛡️ Privacy Guard: Sensitive data detected (' + zollCheck.kurzZusammenfassungEn + ')';
        updateMsgState((m) => ({
          ...m,
          activitySteps: [
            ...(m.activitySteps ?? []),
            {
              id: 'zoellner-cloud-hint',
              label: zollText,
              detail: language === 'de' ? 'Cloud-Versand' : 'Cloud dispatch',
              status: 'done',
            },
          ],
        }));
      }
    }

    try {
    await streamChatCompletion({
      conversationId,
      profile: targetProfile,
      model: activeUsedModel,
      messages: cloudSafeMessages,
      archivedMessages,
      memoryBlocks: convMemory?.summaryBlocks?.length ? convMemory.summaryBlocks : memoryBlocks,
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
          const displayStreamText =
            manualAuditPrefix && !sanitizedText.trimStart().startsWith('<manual_audit>')
              ? `${manualAuditPrefix}${sanitizedText}`
              : sanitizedText;
          const nowTok = Date.now();
          const applyTokenUpdate = (c: Conversation): Conversation => {
            if (c.id !== conversationId) return c;
            const mapped = c.messages.map((m) =>
              m.id === assistantMessageId ? { ...m, content: displayStreamText } : m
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
            (finalText || existingAssistant?.content || '').replace(
              /^\s*<manual_audit>\s*\{[^\n]*?\}\s*<\/manual_audit>\s*/i,
              ''
            )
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

          const osActionResult = defaultKiChatOsSchreibBruecke.wendeAntwortAktionenAn(rawFinalText);
          const memDbActionResult = wendeKiMemoryDbAktionenAn(osActionResult.cleanedText);
          const boardActionResult = applyAiBoardActionsFromResponse(memDbActionResult.cleanedText);
          const hadBoardTags = boardActionResult.cleanedText !== rawFinalText;
          const baseCleanBoardText =
            hadBoardTags || boardActionResult.appliedCount > 0
              ? boardActionResult.cleanedText
              : rawFinalText;
          const textAfterBoardActions = boardActionResult.receiptTag
            ? (baseCleanBoardText ? `${baseCleanBoardText}\n\n${boardActionResult.receiptTag}` : boardActionResult.receiptTag)
            : baseCleanBoardText;

          const opens = (textAfterBoardActions.match(/<think>/g) ?? []).length;
          const closes = (textAfterBoardActions.match(/<\/think>/g) ?? []).length;
          const balancedContent =
            wasAborted && opens > closes
              ? `${textAfterBoardActions}\n</think>`
              : textAfterBoardActions;
          const completedContent =
            manualAuditPrefix && !balancedContent.trimStart().startsWith('<manual_audit>')
              ? `${manualAuditPrefix}${balancedContent}`
              : balancedContent;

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

          if ((isConfRun || isWhisperRun) && !options?.isVisionHelper) {
            const personaMeta = getConferencePersonaDisplayMeta(messageToPersist.senderName || messageToPersist.modelLabel || activeUsedModel);
            messageToPersist.senderName = personaMeta.senderName;
            messageToPersist.aiRoleBadge = personaMeta.roleBadge;
            messageToPersist.senderDeviceId = p2pSync.getLocalDeviceId();
            if (isWhisperRun) {
              messageToPersist.isPrivateWhisper = true;
            }
          }

          const boundP2PConvIdForAi = p2pSync.getBoundConversationId();
          if (!isWhisperRun && boundP2PConvIdForAi && conversationId === boundP2PConvIdForAi) {
            void p2pSync.sendChatMessage(messageToPersist, {
              conversationId,
              conversationTitle: existingConv?.title || conversationTitle,
            });
          }

          if (activeUid && !isWhisperRun) {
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

          if (!wasAborted) {
            markConversationCacheWarm(conversationId, { inputTokens: metrics?.inputTokens, cachedInputTokens: metrics?.cachedInputTokens }, { provider: targetProfile.provider, model: activeUsedModel });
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
          const hasPartialStream = Boolean(existingAssistant?.content && existingAssistant.content.trim().length > 0);
          if (!controller.signal.aborted && !hasPartialStream && !options?.isConductorFallbackRetry) {
            const dirigentKey = defaultKiOrchesterRegistry.gibEffektivesModell('hb.dirigent');
            const dirigentEntry =
              dirigentKey && dirigentKey !== KI_PULT_INHERIT && dirigentKey !== 'auto'
                ? modelRegistry.resolveEntry(dirigentKey)
                : null;
            const dirigentProfile = dirigentEntry
              ? DEFAULT_PROFILES.find((p) => p.id === dirigentEntry.profileId)
              : undefined;
            const isSameAsFailed =
              !dirigentEntry ||
              !dirigentProfile ||
              (dirigentProfile.id === targetProfile.id &&
                (dirigentEntry.selectModelId === activeUsedModel || dirigentEntry.modelId === activeUsedModel));
            if (dirigentEntry && dirigentProfile && !isSameAsFailed) {
              updateMsgState((m) => ({
                ...m,
                statusText: `🎻 Gewähltes Modell antwortet nicht – Dirigent (${dirigentEntry.displayName}) übernimmt…`,
              }));
              releaseProtectedTurnUserMsg(turnUserMessage?.id);
              void runGeneration(conversationId, conversationTitle, rawHistoryForRequest, assistantMessageId, {
                ...options,
                profileOverride: { ...dirigentProfile, selectedModel: dirigentEntry.selectModelId },
                isOneTimeModelOverride: true,
                isConductorFallbackRetry: true,
              });
              return;
            }
          }

          const chooseOtherHint = options?.isConductorFallbackRetry
            ? '\n\n💡 **Hinweis:** Auch der eingestellte **Dirigent** konnte nicht antworten. Bitte wähle oben im Modell-Wähler ein anderes Modell aus.'
            : '\n\n💡 **Hinweis:** Bitte wähle oben im Modell-Wähler ein anderes Modell aus (oder hinterlege in der KI-Zentrale einen aktiven **Dirigenten** als Fallback).';
          const enrichedErrorMessage = errorMessage.includes('Bitte wähle oben im Modell-Wähler')
            ? errorMessage
            : `${errorMessage}${chooseOtherHint}`;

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
            content: enrichedErrorMessage,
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
    } finally {
      if (!options?.isVisionHelper) {
        terminalBrueckeClient.sperreAlleFreigaben(conversationId);
      }
    }
  };


  return {
    runGeneration,
  };
}
