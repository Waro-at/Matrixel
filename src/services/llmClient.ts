import { defaultModelCapabilityRegistry, type ModelCapabilityProfile } from '../core/models/ModelCapabilityRegistry';
import { hydrateMessagesMediaForLlm } from "./localDiskVault";
import { loadCacheCompressionPrefs } from '../utils/cacheManager';
import { ingestCloudModelPriceHints } from '../utils/costEstimator';
import type {
  Attachment,
  ChatMessage,
  CloudProviderId,
  CloudProvidersHealth,
  CustomCloudModelEntry,
  EngineProfile,
  LocalModelInfo,
  MemorySummaryBlock,
  MessageMetrics,
  ModelParameterDefaults,
  RecalledRangeMetadata,
  ThinkingDepth,
  ThinkingMode,
} from '../types/chat';
import { getFirebaseAuthHeaders } from '../firebase';
import {
  formatConferenceParticipantTag,
  getProviderDisplayMeta,
  resolveModelProviderAndName,
  stripLeadingAssistantPrefixes,
} from '../constants/avatars';
import { getAllProviderKeyStatuses, hasApiKey, isNativeApp } from './secureKeyStore';
import { getCurrentAppLanguage, getLanguageOption, translateKey } from '../i18n/translations';
import { nativeFetch } from './nativeHttp';
import {
  fetchNativeCloudProviderModels,
  fetchNativeGeminiModels,
  runNativeGeminiWebResearch,
  streamNativeExternalCloudChat,
  streamNativeGeminiChat,
  type OpenAiToolCall,
} from './nativeCloudClient';
import {
  applyImageRetentionDiet,
  applyDocumentRetentionDiet,
  type DocumentRetentionSetting,
  resolveArchiveRecallRequest,
  type ImageRetentionSetting,
} from './memoryService';
import {
  CREATE_DOCUMENT_OPENAI_TOOL,
  CREATE_DOCUMENT_SYSTEM_HINT,
  generateDocumentAttachment,
  isPureImageGenerationModel,
} from '../utils/documentTool';
import {
  PROJECT_INSPECTOR_OPENAI_TOOLS,
  PROJECT_INSPECTOR_SYSTEM_HINT,
  executeProjectInspectorTool,
  isProjectInspectorEnabled,
  isProjectInspectorToolName,
  probeWorkbenchInspectorAvailable,
} from '../utils/projectInspectorTool';
import {
  TERMINAL_AUTOPILOT_SYSTEM_HINT,
  isTerminalAutopilotUnlocked,
} from '../utils/terminalAutopilotTool';

export { nativeFetch } from './nativeHttp';

import { CLOUD_PROVIDERS, GEMINI_CLOUD_MODELS, type GeminiCloudModelOption } from './llm/cloudModelCatalogData';
import { parseCloudModelKey, toCloudModelKey, getCloudModelCatalogItem, getModelDefaults } from './llm/CloudModelCatalog';
export {
  CLOUD_PROVIDERS,
  DEFAULT_ENABLED_CLOUD_MODELS,
  GEMINI_CLOUD_MODELS,
  EXTERNAL_CLOUD_MODELS,
  ALL_CURATED_CLOUD_MODELS,
  DEFAULT_PROFILES,
  CONTEXT_WINDOW_OPTIONS,
  type GeminiCloudModelOption,
  type CloudProviderMeta,
} from './llm/cloudModelCatalogData';
export {
  CloudModelCatalog,
  defaultCloudModelCatalog,
  parseCloudModelKey,
  toCloudModelKey,
  isCloudProviderConfigured,
  getCloudModelCatalogItem,
  getEnabledCloudModelsList,
  formatNumCtxShort,
  getCloudModelDefaultThinking,
  getModelDefaults,
  type ParsedCloudModelKey,
} from './llm/CloudModelCatalog';

import {
  fetchTarget,
  getLocalProfileUrls,
  normalizeBaseUrl,
  resolveActiveOllamaUrl,
} from './llm/LocalEngineRouter';
export {
  LocalEngineRouter,
  defaultLocalEngineRouter,
  OLLAMA_PRIMARY_URL_STORAGE_KEY,
  OLLAMA_FALLBACK_URL_STORAGE_KEY,
  getLocalProfileUrls,
  subscribeLocalRouteChange,
  getActiveLocalRouteInfo,
  clearLocalRouteCache,
  resolveActiveOllamaUrl,
  discoverLocalModels,
  fetchTarget,
  type LocalRouteKind,
  type ResolvedLocalRouteInfo,
  type LocalEngineRouterOptions,
} from './llm/LocalEngineRouter';

export {
  WakeOnLanService,
  defaultWakeOnLanService,
  WOL_ENABLED_STORAGE_KEY,
  WOL_URL_VPN_STORAGE_KEY,
  WOL_URL_LAN_STORAGE_KEY,
  WOL_MAC_STORAGE_KEY,
  WOL_DEVICES_STORAGE_KEY,
  DEFAULT_WOL_URL_LAN,
  DEFAULT_WOL_URL_VPN,
  DEFAULT_WOL_MAC,
  subscribeWolConfigChange,
  loadWolConfig,
  saveWolConfig,
  triggerWakePc,
  type WolTargetDevice,
  type WolConfig,
  type WolServiceOptions,
  type WolTriggerResult,
} from './llm/WakeOnLanService';

export async function checkCloudHealth(): Promise<CloudProvidersHealth> {
  const nativeStatuses = await getAllProviderKeyStatuses();
  const fallback: CloudProvidersHealth = {
    geminiConfigured: nativeStatuses.gemini,
    openaiConfigured: nativeStatuses.openai,
    anthropicConfigured: nativeStatuses.anthropic,
    openrouterConfigured: nativeStatuses.openrouter,
    mistralConfigured: nativeStatuses.mistral,
    accessControlRequired: false,
  };

  // Native Capacitor apps run standalone without server.ts; still check /api/providers/status
  // safely in case a personal proxy/preview origin serves JSON.
  try {
    let res = await fetch('/api/providers/status');
    if (res.status === 404) {
      res = await fetch('/api/health');
    }
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (!res.ok || !contentType.includes('application/json')) {
      return fallback;
    }
    const data = (await res.json()) as Partial<CloudProvidersHealth>;
    return {
      geminiConfigured: Boolean(data.geminiConfigured) || nativeStatuses.gemini,
      openaiConfigured: Boolean(data.openaiConfigured) || nativeStatuses.openai,
      anthropicConfigured: Boolean(data.anthropicConfigured) || nativeStatuses.anthropic,
      openrouterConfigured: Boolean(data.openrouterConfigured) || nativeStatuses.openrouter,
      mistralConfigured: Boolean(data.mistralConfigured) || nativeStatuses.mistral,
      accessControlRequired: isNativeApp() ? false : Boolean(data.accessControlRequired),
    };
  } catch {
    return fallback;
  }
}

export async function checkGeminiHealth(): Promise<{ geminiConfigured: boolean }> {
  const health = await checkCloudHealth();
  return { geminiConfigured: health.geminiConfigured };
}

export async function fetchCloudProviderModels(
  provider: CloudProviderId
): Promise<Array<{ id: string; name: string; contextLength?: number; description?: string }>> {
  if (provider === 'gemini') {
    if (isNativeApp() || (await hasApiKey('gemini'))) {
      return fetchNativeGeminiModels();
    }
    const authHeaders = await getFirebaseAuthHeaders();
    const res = await fetch('/api/gemini/models', {
      method: 'GET',
      headers: { ...authHeaders },
    });
    const data = (await res.json().catch(() => null)) as {
      models?: Array<{ id: string; name: string; contextLength?: number; description?: string }>;
      error?: string;
    } | null;
    if (!res.ok) {
      throw new Error(
        data?.error || `HTTP ${res.status}: Gemini-Modelle konnten nicht geladen werden.`
      );
    }
    const list = Array.isArray(data?.models) ? data.models : [];
  ingestCloudModelPriceHints(list as Array<{ id: string; priceHint?: string; tags?: string[] }>);
  return list;
  }

  if (isNativeApp() || (await hasApiKey(provider))) {
    return fetchNativeCloudProviderModels(provider);
  }

  const authHeaders = await getFirebaseAuthHeaders();
  const res = await fetch('/api/cloud/models', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders },
    body: JSON.stringify({ provider }),
  });
  const data = (await res.json().catch(() => null)) as {
    models?: Array<{
      id: string;
      name: string;
      contextLength?: number;
      tags?: string[];
      priceHint?: string;
      capabilities?: ModelCapabilityProfile;
    }>;
    error?: string;
  } | null;
  if (!res.ok) {
    throw new Error(data?.error || `HTTP ${res.status}: Modelle konnten nicht geladen werden.`);
  }
  const models = Array.isArray(data?.models) ? data.models : [];
  const capsToRegister = models
    .map((m) => m.capabilities)
    .filter((c): c is ModelCapabilityProfile => Boolean(c && c.modelId));
  if (capsToRegister.length > 0) {
    defaultModelCapabilityRegistry.registerMany(capsToRegister);
  }
  ingestCloudModelPriceHints(models as Array<{ id: string; priceHint?: string; tags?: string[] }>);
  return models;
}

import { buildTextWithFileAttachments, extractPdfTextsForMessages, RECALL_CHAT_HISTORY_OPENAI_TOOL } from './llm/providers/LlmAttachmentHelper';
import { defaultGeminiDirectProvider } from './llm/providers/GeminiDirectProvider';
import { defaultExternalCloudProvider } from './llm/providers/ExternalCloudProvider';
import { defaultOllamaStreamProvider } from './llm/providers/OllamaStreamProvider';
import { defaultOpenAiCompatProvider } from './llm/providers/OpenAiCompatProvider';
import { extractUrlsFromPrompt, runLocalWebResearch, type StreamCallbacks, type WebSourceRef } from './llm/LocalWebResearcher';
import { buildDynamicSystemPrompt, detectModelHandoff } from './llm/SystemPromptBuilder';
export {
  LocalWebResearcher,
  defaultLocalWebResearcher,
  runLocalWebResearch,
  type StreamCallbacks,
  type WebSourceRef,
} from './llm/LocalWebResearcher';
export {
  SystemPromptBuilder,
  defaultSystemPromptBuilder,
  formatCurrentGermanDate,
  buildDynamicSystemPrompt,
} from './llm/SystemPromptBuilder';

export async function streamChatCompletion(params: {
  conversationId?: string;
  profile: EngineProfile;
  model: string;
  messages: ChatMessage[];
  archivedMessages?: ChatMessage[];
  memoryBlocks?: MemorySummaryBlock[];
  allowArchiveAccess?: boolean;
  onLoadArchiveMessages?: (args?: {
    fromMsgIndex?: number;
    toMsgIndex?: number;
    lastCount?: number;
    filename?: string;
    query?: string;
  }) => Promise<ChatMessage[]>;
  imageRetentionCount?: ImageRetentionSetting;
  documentRetentionCount?: DocumentRetentionSetting;
  systemPrompt: string;
  thinkingLevel: ThinkingDepth;
  maxOutputTokens?: number;
  forceImage?: boolean;
  webSearchEnabled?: boolean;
  localWebSearch?: boolean;
  disableProjectInspector?: boolean;
  signal: AbortSignal;
  callbacks: StreamCallbacks;
}): Promise<void> {
  params = { ...params, messages: await hydrateMessagesMediaForLlm(params.messages) };
  const {
    conversationId,
    profile,
    model,
    messages: rawInputMessages,
    archivedMessages,
    memoryBlocks = [],
    allowArchiveAccess = true,
    onLoadArchiveMessages,
    imageRetentionCount,
    documentRetentionCount,
    systemPrompt,
    thinkingLevel,
    maxOutputTokens,
    forceImage,
    webSearchEnabled,
    localWebSearch,
    disableProjectInspector,
    signal,
    callbacks: rawCallbacks,
  } = params;
  const allowInspectorForCall = !disableProjectInspector && isProjectInspectorEnabled();
  let mutableArchivedMessages = archivedMessages ?? [];
  let remoteArchiveFetchedInTurn = false;

  const normalizeWorkbenchHistoryMessages = (msgs: ChatMessage[]): ChatMessage[] => {
    return msgs.map((m) => {
      if (
        m.senderName?.includes('Werkbank') ||
        m.modelLabel?.includes('Werkbank') ||
        m.content.trim().startsWith('🛠️ **Werkbank') ||
        m.content.trim().startsWith('🛠️ Werkbank') ||
        m.content.trim().startsWith('📥 **Auftrag für deinen PC')
      ) {
        const cleanContent = m.content.replace(/:::details[\s\S]*?:::/g, '').trim();
        return {
          ...m,
          role: 'user',
          senderName: 'System-Werkbank',
          content: `[SYSTEM-RÜCKMELDUNG DER WERKBANK – NIEMALS VOM ASSISTENTEN SELBST AUSGEBEN]:\n${cleanContent}`,
        };
      }
      return m;
    });
  };

  const stripHallucinatedWorkbenchTail = (text: string): string => {
    const parts = text.split(/(<think>[\s\S]*?<\/think>)/);
    return parts
      .map((part) => {
        if (part.startsWith('<think>')) return part;
        const lines = part.split('\n');
        const outLines: string[] = [];
        for (const line of lines) {
          if (
            line.startsWith('[KI Werkbank-Protokoll]:') ||
            line.startsWith('🛠️ **Werkbank 2.0 Ergebnis') ||
            line.startsWith('🛠️ Werkbank 2.0 Ergebnis') ||
            line.startsWith(':::details-open[Technische Details')
          ) {
            break;
          }
          outLines.push(line);
        }
        return outLines.join('\n');
      })
      .join('');
  };

  const messages = normalizeWorkbenchHistoryMessages(applyDocumentRetentionDiet(
    applyImageRetentionDiet(rawInputMessages, imageRetentionCount),
    documentRetentionCount
  ));
  const callbacks: StreamCallbacks = {
    ...rawCallbacks,
    onToken: (accumulatedText: string) => {
      rawCallbacks.onToken(stripHallucinatedWorkbenchTail(stripLeadingAssistantPrefixes(accumulatedText)));
    },
    onComplete: (finalText: string, metrics?: MessageMetrics) => {
      rawCallbacks.onComplete(stripHallucinatedWorkbenchTail(stripLeadingAssistantPrefixes(finalText)), metrics);
    },
  };
  const resolvedIdentity = resolveModelProviderAndName(profile, model);
  const resolvedProviderMeta = getProviderDisplayMeta(resolvedIdentity.modelProvider, model);
  const currentModelName = resolvedIdentity.modelName || model;
  const currentProviderLabel = resolvedProviderMeta.label;
  const handoffInfo = detectModelHandoff(messages, currentModelName, currentProviderLabel);

  const cloudTarget =
    profile.provider === 'gemini' ? parseCloudModelKey(model) : null;
  const isGeminiDirect = profile.provider === 'gemini' && cloudTarget?.provider === 'gemini';
  const isExternalCloud = profile.provider === 'gemini' && cloudTarget !== null && cloudTarget.provider !== 'gemini';
  const isWebEnabled = isGeminiDirect
    ? webSearchEnabled !== false
    : Boolean(webSearchEnabled ?? localWebSearch);
  const startTime = performance.now();
  let firstTokenMs: number | undefined;
  let accumulated = '';
  let inThoughtBlock = false;
  let generatedImageCount = 0;
  let geminiGroundingUsed = false;
  let localWebContext = '';
  let localWebSources: WebSourceRef[] = [];

  const lastUserMessage = [...messages].reverse().find((m) => m.role === 'user');
  const currentAttachments = lastUserMessage?.attachments ?? [];
  const hasCurrentPdf = currentAttachments.some((a) => a.mimeType === 'application/pdf');
  const hasCurrentImages = currentAttachments.some((a) => a.mimeType.startsWith('image/'));

  const shouldUseNativeDirect = async (prov: CloudProviderId): Promise<boolean> => {
    if (profile.transport === 'native-direct' || isNativeApp()) {
      return true;
    }
    return hasApiKey(prov);
  };

  try {
    if (isExternalCloud && cloudTarget) {
      const streamState = {
        firstTokenMs,
        accumulated,
        inThoughtBlock,
        generatedImageCount,
        geminiGroundingUsed,
        localWebContext,
        localWebSources,
        mutableArchivedMessages,
        remoteArchiveFetchedInTurn,
      };
      try {
        await defaultExternalCloudProvider.stream({
          profile,
          model,
          messages,
          archivedMessages,
          memoryBlocks,
          allowArchiveAccess,
          onLoadArchiveMessages,
          systemPrompt: isTerminalAutopilotUnlocked(conversationId)
            ? `${systemPrompt}\n\n${TERMINAL_AUTOPILOT_SYSTEM_HINT}`
            : systemPrompt,
          conversationId,
          thinkingLevel,
          maxOutputTokens,
          forceImage,
          webSearchEnabled,
          localWebSearch,
          allowInspectorForCall,
          signal,
          callbacks,
          cloudTarget,
          isWebEnabled,
          startTime,
          lastUserMessage,
          hasCurrentPdf,
          hasCurrentImages,
          currentModelName,
          currentProviderLabel,
          handoffInfo,
          shouldUseNativeDirect,
          state: streamState,
        });
      } finally {
        firstTokenMs = streamState.firstTokenMs;
        accumulated = streamState.accumulated;
        inThoughtBlock = streamState.inThoughtBlock;
        generatedImageCount = streamState.generatedImageCount;
        localWebContext = streamState.localWebContext;
        localWebSources = streamState.localWebSources;
        mutableArchivedMessages = streamState.mutableArchivedMessages;
        remoteArchiveFetchedInTurn = streamState.remoteArchiveFetchedInTurn;
      }
      return;
    }
    if (profile.provider === 'gemini') {
      const streamState = {
        firstTokenMs,
        accumulated,
        inThoughtBlock,
        generatedImageCount,
        geminiGroundingUsed,
        localWebContext,
        localWebSources,
        mutableArchivedMessages,
        remoteArchiveFetchedInTurn,
      };
      try {
        await defaultGeminiDirectProvider.stream({
          profile,
          model,
          messages,
          archivedMessages,
          memoryBlocks,
          allowArchiveAccess,
          onLoadArchiveMessages,
          systemPrompt: isTerminalAutopilotUnlocked(conversationId)
            ? `${systemPrompt}\n\n${TERMINAL_AUTOPILOT_SYSTEM_HINT}`
            : systemPrompt,
          conversationId,
          thinkingLevel,
          maxOutputTokens,
          forceImage,
          webSearchEnabled,
          localWebSearch,
          allowInspectorForCall,
          signal,
          callbacks,
          cloudTarget,
          isWebEnabled,
          startTime,
          lastUserMessage,
          hasCurrentPdf,
          hasCurrentImages,
          currentModelName,
          currentProviderLabel,
          handoffInfo,
          shouldUseNativeDirect,
          state: streamState,
        });
      } finally {
        firstTokenMs = streamState.firstTokenMs;
        accumulated = streamState.accumulated;
        inThoughtBlock = streamState.inThoughtBlock;
        generatedImageCount = streamState.generatedImageCount;
        geminiGroundingUsed = streamState.geminiGroundingUsed;
        mutableArchivedMessages = streamState.mutableArchivedMessages;
        remoteArchiveFetchedInTurn = streamState.remoteArchiveFetchedInTurn;
      }
      return;
    }
    if (hasCurrentPdf) {
      callbacks.onStatus?.('PDF-Text wird lokal extrahiert…');
      callbacks.onStep?.({ id: 'pdf-local', label: 'PDF-Text lokal extrahieren', status: 'active' });
    } else {
      callbacks.onStatus?.(`Verbindung zu ${profile.name} (${model}) wird hergestellt…`);
      callbacks.onStep?.({
        id: 'connect-local',
        label: `Verbinde mit ${profile.name} (${model})`,
        status: 'active',
      });
    }

    const pdfTextMap = await extractPdfTextsForMessages(messages);
    if (hasCurrentPdf) {
      callbacks.onStep?.({ id: 'pdf-local', label: 'PDF-Text lokal extrahiert', status: 'done' });
    } else {
      callbacks.onStep?.({
        id: 'connect-local',
        label: `Verbinde mit ${profile.name} (${model})`,
        status: 'done',
      });
    }

    if (isWebEnabled && lastUserMessage?.content?.trim()) {
      const recentLocalMsgs = messages
        .filter((m) => m.id !== lastUserMessage.id)
        .slice(-3)
        .map((m) => `${m.role === 'user' ? 'Nutzer' : 'KI'}: ${m.content.slice(0, 260)}`)
        .join('\n');
      const localContextSnippet = [
        systemPrompt.trim() ? `Profil/Notizen:\n${systemPrompt.trim().slice(0, 450)}` : '',
        recentLocalMsgs ? `Letzte Nachrichten:\n${recentLocalMsgs}` : '',
      ]
        .filter(Boolean)
        .join('\n\n');

      const research = await runLocalWebResearch({
        profile,
        model,
        userText: lastUserMessage.content,
        localContextSnippet,
        signal,
        callbacks,
      });
      localWebContext = research.contextText;
      localWebSources = research.sources;
      if (signal.aborted) {
        callbacks.onComplete('', {
          durationMs: Math.round(performance.now() - startTime),
          ttftMs: firstTokenMs,
          webSearchEnabled: isWebEnabled,
          groundingUsed: Boolean(localWebContext || localWebSources.length > 0),
        });
        return;
      }
    }

    callbacks.onStatus?.(`Warte auf Antwort von ${model}…`);
    callbacks.onStep?.({
      id: 'local-wait',
      label: `${model} verarbeitet Anfrage`,
      status: 'active',
    });

    const appendLocalWebContext = (text: string, isLastUser: boolean): string => {
      if (!isLastUser || !localWebContext) return text;
      return `${text}\n\n---\n[Aktuelle Web-Informationen für diese Antwort (durch Matrixel-App live abgerufen):]\n${localWebContext}\nNutze diese geprüften Web-Informationen direkt für deine Antwort.`;
    };

    const effectiveLocalSystemPrompt = buildDynamicSystemPrompt(systemPrompt, {
      webSearchEnabled: isWebEnabled,
      provider: profile.provider,
      localWebContext,
      currentModelName,
      currentProviderLabel,
      switchedFromOtherModel: handoffInfo.switched,
    });

    const lastUserMessageId = lastUserMessage?.id;

    const localStreamState = {
      firstTokenMs,
      accumulated,
      inThoughtBlock,
      generatedImageCount,
      geminiGroundingUsed,
      localWebContext,
      localWebSources,
      mutableArchivedMessages,
      remoteArchiveFetchedInTurn,
    };
    const localProvider =
      profile.provider === 'ollama' ? defaultOllamaStreamProvider : defaultOpenAiCompatProvider;
    try {
      await localProvider.stream({
        profile,
        model,
        messages,
        archivedMessages,
        memoryBlocks,
        allowArchiveAccess,
        onLoadArchiveMessages,
        systemPrompt: isTerminalAutopilotUnlocked(conversationId)
          ? `${systemPrompt}\n\n${TERMINAL_AUTOPILOT_SYSTEM_HINT}`
          : systemPrompt,
        thinkingLevel,
        maxOutputTokens,
        forceImage,
        webSearchEnabled,
        localWebSearch,
        allowInspectorForCall,
        conversationId,
        signal,
        callbacks,
        cloudTarget,
        isWebEnabled,
        startTime,
        lastUserMessage,
        hasCurrentPdf,
        hasCurrentImages,
        currentModelName,
        currentProviderLabel,
        handoffInfo,
        shouldUseNativeDirect,
        localPrep: {
          pdfTextMap,
          effectiveLocalSystemPrompt,
          lastUserMessageId,
          appendLocalWebContext,
        },
        state: localStreamState,
      });
    } finally {
      firstTokenMs = localStreamState.firstTokenMs;
      accumulated = localStreamState.accumulated;
      inThoughtBlock = localStreamState.inThoughtBlock;
      localWebContext = localStreamState.localWebContext;
      localWebSources = localStreamState.localWebSources;
      mutableArchivedMessages = localStreamState.mutableArchivedMessages;
      remoteArchiveFetchedInTurn = localStreamState.remoteArchiveFetchedInTurn;
    }
  } catch (err: unknown) {
    if (signal.aborted) {
      callbacks.onComplete(accumulated, {
        durationMs: Math.round(performance.now() - startTime),
        ttftMs: firstTokenMs,
        webSearchEnabled: isWebEnabled,
        groundingUsed:
          profile.provider === 'gemini'
            ? geminiGroundingUsed
            : Boolean(localWebContext || localWebSources.length > 0),
      });
      return;
    }

    let message = err instanceof Error ? err.message : 'Verbindungsfehler.';
    const lower = message.toLowerCase();
    if (
      message.includes('Failed to fetch') ||
      message.includes('NetworkError') ||
      message.includes('Load failed') ||
      lower.includes('input stream') ||
      lower.includes('incomplete_chunked') ||
      lower.includes('premature close')
    ) {
      message =
        profile.provider === 'gemini'
          ? isNativeApp()
            ? 'Verbindung zur Cloud-KI unterbrochen. Bitte Internetverbindung und deinen API-Schlüssel in den Einstellungen prüfen.'
            : 'Der Datenstream vom Server wurde unerwartet unterbrochen (Input-Stream-Fehler). Bei großen PDFs oder hoher Serverlast kann ein Wechsel auf Gemini 3.1 Flash Lite helfen.'
          : isNativeApp()
          ? `Verbindung zum Modellserver (${profile.baseUrl}) unterbrochen. Prüfe WLAN/VPN-Verbindung (Tailscale, NetBird, WireGuard, ZeroTier) und ob Ollama/LM Studio erreichbar ist.`
          : `Verbindung zum lokalen Modellserver (${profile.baseUrl}) unterbrochen. Prüfe, ob Ollama/LM Studio läuft und CORS (OLLAMA_ORIGINS="*") erlaubt ist oder aktiviere den Server-Proxy in den Einstellungen.`;
    }
    callbacks.onError(message);
  }
}
