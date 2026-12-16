import React, { useEffect, useMemo, useRef } from 'react';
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
  setWorkbenchCloudSyncUid,
  syncConversationWorkbenchLinkToCloud,
} from '../modules/workbench/workbenchCloudSync';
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
import { getWorkbenchDbStats,
  loadWorkbenchDb,
  subscribeWorkbenchDbChange,
  type WorkbenchDbStats, setActiveWorkbenchId, saveWorkbenchDb, createEmptyWorkbenchDb, MATRIXEL_CORE_WORKBENCH_ID, exportAllWorkbenchProjects, importAllWorkbenchProjects, enqueueWorkbenchOrder } from '../modules/workbench/workbenchDb';
import {
  executeWorkbenchTask,
  getWorkbenchAgentSettings,
  extractDistilledRequirement,
} from '../modules/workbench/workbenchAgent';
import { isNativeApp } from '../services/secureKeyStore';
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

export interface UseWorkbenchBridgeParams {
  activeConversation: Conversation | null;
  activeConversationId: string | null;
  activeConversationIdRef: React.RefObject<string | null>;
  activeProfile: EngineProfile;
  activeThinkingMode: ThinkingMode;
  cloudUser: CloudUser | null;
  conversations: Conversation[];
  conversationsRef: React.MutableRefObject<Conversation[]>;
  draftCategory: string | undefined;
  draftWorkbenchId: string | null;
  draftWorkbenchSettings: import('../types/chat').ConversationWorkbenchSettings;
  enabledModules: EnabledModulesState;
  enqueueCloudWrite: (task: () => Promise<void>) => Promise<void> | void;
  isWorkbenchRunning: boolean;
  openSettings: (tab?: 'engines' | 'behavior' | 'data' | 'conference') => void;
  profiles: EngineProfile[];
  setActiveConversationId: React.Dispatch<React.SetStateAction<string | null>>;
  setConversations: React.Dispatch<React.SetStateAction<Conversation[]>>;
  setDraftWorkbenchSettings: React.Dispatch<React.SetStateAction<import('../types/chat').ConversationWorkbenchSettings>>;
  setIsWorkbenchRunning: React.Dispatch<React.SetStateAction<boolean>>;
  setPendingExternalWbOrder: React.Dispatch<React.SetStateAction<{
    id: number;
    requirement: string;
    conversationId?: string;
    reportBack?: boolean;
  } | null>>;
  setWorkbenchDbStats: React.Dispatch<React.SetStateAction<WorkbenchDbStats>>;
  setWorkbenchPanelOpen: React.Dispatch<React.SetStateAction<boolean>>;
  easelPanelOpen?: boolean;
  setEaselPanelOpen?: React.Dispatch<React.SetStateAction<boolean>>;
  desktopSidebarCollapsed?: boolean;
  setDesktopSidebarCollapsed?: React.Dispatch<React.SetStateAction<boolean>>;
  settingsRef: React.RefObject<AppSettings>;
  t: (key: import('../i18n/LanguageContext').AppTranslationKey, varsOrFallback?: import('../i18n/translations').TranslateVars | string) => string;
  workbenchAbortRef: React.RefObject<AbortController | null>;
  workbenchAutoWrite: boolean;
}

export function useWorkbenchBridge({
  activeConversation,
  activeConversationId,
  activeConversationIdRef,
  activeProfile,
  activeThinkingMode,
  cloudUser,
  conversations,
  conversationsRef,
  draftCategory,
  draftWorkbenchId,
  draftWorkbenchSettings,
  enabledModules,
  enqueueCloudWrite,
  isWorkbenchRunning,
  openSettings,
  profiles,
  setActiveConversationId,
  setConversations,
  setDraftWorkbenchSettings,
  setIsWorkbenchRunning,
  setPendingExternalWbOrder,
  setWorkbenchDbStats,
  setWorkbenchPanelOpen,
  easelPanelOpen,
  setEaselPanelOpen,
  desktopSidebarCollapsed,
  setDesktopSidebarCollapsed,
  settingsRef,
  t,
  workbenchAbortRef,
  workbenchAutoWrite,
}: UseWorkbenchBridgeParams) {
  const initialSavedChatIdRef = useRef<string | null>((() => {
    try { return window.localStorage.getItem('matrixel_last_active_chat_id_v1'); } catch { return null; }
  })());
  const restoredLastChatRef = useRef(false);
  const lastDispatchedOrderRef = useRef<{ sig: string; at: number }>({ sig: '', at: 0 });
  useEffect(() => {
    if (restoredLastChatRef.current || conversations.length === 0) return;
    const savedId = initialSavedChatIdRef.current;
    if (savedId === '__new__') {
      restoredLastChatRef.current = true;
      if (activeConversationId !== null) {
        activeConversationIdRef.current = null;
        setActiveConversationId(null);
      }
      return;
    }
    if (savedId && conversations.some((c) => c.id === savedId)) {
      restoredLastChatRef.current = true;
      if (activeConversationId !== savedId) {
        activeConversationIdRef.current = savedId;
        setActiveConversationId(savedId);
      }
      return;
    }
    if (!savedId) restoredLastChatRef.current = true;
  }, [conversations, activeConversationId]);
  useEffect(() => {
    if (!restoredLastChatRef.current) return;
    if (activeConversationId) {
      try { window.localStorage.setItem('matrixel_last_active_chat_id_v1', activeConversationId); } catch {}
    }
  }, [activeConversationId]);

  
  const updateConversationWbSettings = (convId: string | undefined, patch: Partial<import('../types/chat').ConversationWorkbenchSettings>) => {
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

  const activeConvProjectId = activeConversation
    ? (activeConversation.workbenchLinked ? (activeConversation.workbenchId || MATRIXEL_CORE_WORKBENCH_ID) : null)
    : draftWorkbenchId;
  const projectChatCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const c of conversations) {
      if (c.archived || !c.workbenchLinked) continue;
      const pid = c.workbenchId || MATRIXEL_CORE_WORKBENCH_ID;
      counts[pid] = (counts[pid] || 0) + 1;
    }
    return counts;
  }, [conversations]);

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
    if (easelPanelOpen) {
      const MIN_CHAT_STAGE_WIDTH = 420;
      const APPROX_DUAL_PANELS_WIDTH = 860;
      const APPROX_LEFT_SIDEBAR_WIDTH = 300;
      const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1440;
      if (viewportW >= 1280) {
        if (
          !desktopSidebarCollapsed &&
          setDesktopSidebarCollapsed &&
          viewportW - APPROX_DUAL_PANELS_WIDTH - APPROX_LEFT_SIDEBAR_WIDTH < MIN_CHAT_STAGE_WIDTH
        ) {
          setDesktopSidebarCollapsed(true);
        }
      } else if (setEaselPanelOpen) {
        setEaselPanelOpen(false);
      }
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

    const orderSig = distilledRequirement.trim().slice(0, 300);
    const nowTs = Date.now();
    if (lastDispatchedOrderRef.current.sig === orderSig && nowTs - lastDispatchedOrderRef.current.at < 8000) {
      return;
    }
    lastDispatchedOrderRef.current = { sig: orderSig, at: nowTs };

    if (isNativeApp()) {
      const match = distilledRequirement.match(/\[ORCHESTER:[^\]]*grund=([^|\]]+)/i);
      const title = match && match[1] ? match[1].trim() : distilledRequirement.replace(/\n/g, ' ').slice(0, 72);
      
      void (async () => {
        const queued = await enqueueWorkbenchOrder({ title, requirement: distilledRequirement, sourceConversationId: params.conversationId, createdFrom: 'mobile' });
        if (params.conversationId) {
          const targetConv = conversationsRef.current.find((c) => c.id === params.conversationId);
          if (targetConv) {
            const queuedMsg: ChatMessage = {
              id: `msg-wb-queued-${Date.now()}`,
              role: 'assistant',
              type: 'chat',
              senderName: 'KI Werkbank-Protokoll',
              modelLabel: 'Werkbank-Protokoll',
              createdAt: Date.now(),
              content: `📥 **Auftrag für deinen PC vorgemerkt:** *${queued.title}*\nSobald du Matrixel am PC öffnest, liegt dieser Auftrag rechts in deiner Werkbank unter **„Vorgemerkte Aufträge“** mit einem Klick ausführbereit!`
            };
            const updatedMsgs = [...targetConv.messages, queuedMsg];
            conversationsRef.current = conversationsRef.current.map((c) =>
              c.id === targetConv.id ? { ...c, messages: updatedMsgs, messageCount: Math.max((c.messageCount ?? 0) + 1, updatedMsgs.length) } : c
            );
            setConversations((prev) =>
              prev.map((c) =>
                c.id === targetConv.id ? { ...c, messages: [...c.messages, queuedMsg], messageCount: Math.max((c.messageCount ?? 0) + 1, c.messages.length + 1) } : c
              )
            );
            if (isCloudSyncEnabled()) {
              void saveTurnMessageToCloud({
                uid: cloudUser?.uid || '',
                conversation: {
                  id: targetConv.id,
                  title: targetConv.title,
                  profileId: targetConv.profileId || activeProfile.id,
                  modelOverride: targetConv.modelOverride || activeProfile.selectedModel,
                  temperatureOverride: targetConv.temperatureOverride ?? activeProfile.temperature,
                  numCtxOverride: targetConv.numCtxOverride ?? activeProfile.numCtx,
                  thinkingMode: targetConv.thinkingMode,
                  messageCount: Math.max((targetConv.messageCount ?? 0) + 1, updatedMsgs.length),
                },
                isNewConversation: false,
                message: queuedMsg,
                isNewMessage: true,
              });
            }
          }
        }
      })();
      return;
    }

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
            if (foundProf) return { ...foundProf, selectedModel: ovModel } as EngineProfile;
          }
          return activeProfile as EngineProfile;
        })(),
        model: activeProfile.selectedModel,
        availableProfiles: profiles,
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
          const highestIdx = targetConv!.messages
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

          const updatedMsgs = [...targetConv!.messages, completionMsg];
          conversationsRef.current = conversationsRef.current.map((c) =>
            c.id === targetConv!.id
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
              c.id === targetConv!.id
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


  return {
    updateConversationWbSettings,
    resolveChatWorkbenchProfile,
    activeConvProjectId,
    projectChatCounts,
    markConversationWorkbenchLinked,
    linkConversationToProject,
    createNewProjectForConversation,
    unlinkProjectFromConversation,
    handleStopWorkbenchRun,
    runWorkbenchHandoff,
    handleExecuteInWorkbench,
  };
}
