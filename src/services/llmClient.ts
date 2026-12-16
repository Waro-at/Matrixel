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

export { nativeFetch } from './nativeHttp';

export interface GeminiCloudModelOption extends LocalModelInfo {
  provider?: CloudProviderId;
  providerLabel?: string;
  modelId?: string;
  category: 'text' | 'reasoning' | 'image';
  tagline: string;
  roleLabel: string;
  contextLabel: string;
  speedLabel: string;
  capabilities: string[];
  defaultThinkingMode?: ThinkingMode;
  supportsThinking?: boolean;
  supportsTemperature?: boolean;
  recommended?: boolean;
  requiresPaidKey?: boolean;
}

export interface CloudProviderMeta {
  id: CloudProviderId;
  name: string;
  shortName: string;
  envVar: string;
  healthKey: keyof CloudProvidersHealth;
  beginnerBadge?: boolean;
  summary: string;
  consoleUrl: string;
  consoleLabel: string;
}

export const CLOUD_PROVIDERS: CloudProviderMeta[] = [
  {
    id: 'gemini',
    name: 'Google Gemini',
    shortName: 'Gemini',
    envVar: 'GEMINI_API_KEY',
    healthKey: 'geminiConfigured',
    summary: 'prov.gemini.summary',
    consoleUrl: 'https://aistudio.google.com/apikey',
    consoleLabel: 'Google AI Studio',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    shortName: 'OpenRouter',
    envVar: 'OPENROUTER_API_KEY',
    healthKey: 'openrouterConfigured',
    beginnerBadge: true,
    summary: 'prov.openrouter.summary',
    consoleUrl: 'https://openrouter.ai/keys',
    consoleLabel: 'openrouter.ai',
  },
  {
    id: 'anthropic',
    name: 'Anthropic (Claude)',
    shortName: 'Claude',
    envVar: 'ANTHROPIC_API_KEY',
    healthKey: 'anthropicConfigured',
    summary: 'prov.anthropic.summary',
    consoleUrl: 'https://console.anthropic.com/',
    consoleLabel: 'console.anthropic.com',
  },
  {
    id: 'openai',
    name: 'OpenAI (ChatGPT)',
    shortName: 'OpenAI',
    envVar: 'OPENAI_API_KEY',
    healthKey: 'openaiConfigured',
    summary: 'prov.openai.summary',
    consoleUrl: 'https://platform.openai.com/api-keys',
    consoleLabel: 'platform.openai.com',
  },
  {
    id: 'mistral',
    name: 'Mistral AI',
    shortName: 'Mistral',
    envVar: 'MISTRAL_API_KEY',
    healthKey: 'mistralConfigured',
    summary: 'prov.mistral.summary',
    consoleUrl: 'https://console.mistral.ai/',
    consoleLabel: 'console.mistral.ai',
  },
];

export const DEFAULT_ENABLED_CLOUD_MODELS: string[] = [];

export const GEMINI_CLOUD_MODELS: GeminiCloudModelOption[] = [
  {
    id: 'gemini-4-hydrogen',
    name: 'Gemini 4 Hydrogen',
    category: 'text',
    roleLabel: 'modelRole.allrounder',
    contextLabel: 'modelCtx.1m',
    speedLabel: 'modelSpeed.fast',
    capabilities: ['modelCap.web', 'modelCap.pdfFiles', 'modelCap.imageTool'],
    defaultThinkingMode: 'auto',
    recommended: true,
    tagline: 'modelTag.gemini-4-hydrogen',
  },
  {
    id: 'gemini-3.1-flash-lite',
    name: 'Gemini 3.1 Flash Lite',
    category: 'text',
    roleLabel: 'modelRole.instant',
    contextLabel: 'modelCtx.1m',
    speedLabel: 'modelSpeed.veryFast',
    capabilities: ['modelCap.web', 'modelCap.pdfFiles'],
    defaultThinkingMode: 'off_min',
    tagline: 'modelTag.gemini-3.1-flash-lite',
  },
  {
    id: 'gemini-4-argon',
    name: 'Gemini 4 Argon (Pro)',
    category: 'reasoning',
    roleLabel: 'modelRole.codingAnalysis',
    contextLabel: 'modelCtx.1m',
    speedLabel: 'modelSpeed.balanced',
    capabilities: ['modelCap.web', 'modelCap.pdfFiles', 'modelCap.imageTool'],
    defaultThinkingMode: 'auto',
    requiresPaidKey: true,
    tagline: 'modelTag.gemini-4-argon',
  },
  {
    id: 'gemini-4-neon',
    name: 'Gemini 4 Neon',
    category: 'reasoning',
    roleLabel: 'modelRole.complexLogic',
    contextLabel: 'modelCtx.1m',
    speedLabel: 'modelSpeed.balanced',
    capabilities: ['modelCap.web', 'modelCap.pdfFiles', 'modelCap.xhighThinking'],
    defaultThinkingMode: 'medium',
    requiresPaidKey: true,
    tagline: 'modelTag.gemini-4-neon',
  },
  {
    id: 'gemini-4-carbon',
    name: 'Gemini 4 Carbon',
    category: 'reasoning',
    roleLabel: 'modelRole.deepThinking',
    contextLabel: 'modelCtx.1m',
    speedLabel: 'modelSpeed.thorough',
    capabilities: ['modelCap.web', 'modelCap.pdfFiles', 'modelCap.architecture'],
    defaultThinkingMode: 'high',
    requiresPaidKey: true,
    tagline: 'modelTag.gemini-4-carbon',
  },
  {
    id: 'gemini-3.1-pro-preview',
    name: 'Gemini 3.1 Pro (Preview)',
    category: 'reasoning',
    roleLabel: 'modelRole.proPreview',
    contextLabel: 'modelCtx.1m',
    speedLabel: 'modelSpeed.balanced',
    capabilities: ['modelCap.web', 'modelCap.pdfFiles', 'modelCap.reasoning'],
    defaultThinkingMode: 'auto',
    requiresPaidKey: true,
    tagline: 'modelTag.gemini-3.1-pro-preview',
  },
  {
    id: 'gemini-3-flash-preview',
    name: 'Gemini 2.5 Pro',
    category: 'reasoning',
    roleLabel: 'modelRole.pro',
    contextLabel: 'modelCtx.1m',
    speedLabel: 'modelSpeed.balanced',
    capabilities: ['modelCap.web', 'modelCap.pdfFiles', 'modelCap.thinking'],
    defaultThinkingMode: 'auto',
    requiresPaidKey: true,
    tagline: 'modelTag.gemini-3-flash-preview',
  },
  {
    id: 'gemini-2.5-flash',
    name: 'Gemini 2.5 Flash',
    category: 'text',
    roleLabel: 'modelRole.fastStrong',
    contextLabel: 'modelCtx.1m',
    speedLabel: 'modelSpeed.veryFast',
    capabilities: ['modelCap.web', 'modelCap.pdfFiles', 'modelCap.thinking'],
    defaultThinkingMode: 'auto',
    tagline: 'modelTag.gemini-2.5-flash',
  },
  {
    id: 'gemini-3.1-flash-lite-image',
    name: 'Flash Image (Nano Banana)',
    category: 'image',
    roleLabel: 'modelRole.imageStudio',
    contextLabel: 'modelCtx.1kImg',
    speedLabel: 'modelSpeed.veryFast',
    capabilities: ['modelCap.textToImage', 'modelCap.imageEdit'],
    requiresPaidKey: true,
    tagline: 'modelTag.gemini-3.1-flash-lite-image',
  },
  {
    id: 'gemini-nano-banana-2.1',
    name: 'Nano Banana 2.1',
    category: 'image',
    roleLabel: 'modelRole.image4kPro',
    contextLabel: 'modelCtx.1k4kImg',
    speedLabel: 'modelSpeed.highQuality',
    capabilities: ['modelCap.output4k', 'modelCap.detailEdit'],
    requiresPaidKey: true,
    tagline: 'modelTag.gemini-nano-banana-2.1',
  },
];

export const EXTERNAL_CLOUD_MODELS: GeminiCloudModelOption[] = [
  // OpenRouter (Beginner-friendly 1-key gateway)
  {
    id: 'openrouter:anthropic/claude-sonnet-4.5',
    provider: 'openrouter',
    providerLabel: 'OpenRouter',
    modelId: 'anthropic/claude-sonnet-4.5',
    name: 'Claude Sonnet 4.5 (via OpenRouter)',
    category: 'text',
    roleLabel: 'modelRole.textCode',
    contextLabel: 'modelCtx.200k_1m',
    speedLabel: 'modelSpeed.fast',
    capabilities: ['modelCap.naturalStyle', 'modelCap.coding', 'modelCap.vision'],
    supportsTemperature: true,
    recommended: true,
    requiresPaidKey: true,
    tagline: 'modelTag.openrouter:anthropic/claude-sonnet-4.5',
  },
  {
    id: 'openrouter:openai/gpt-5',
    provider: 'openrouter',
    providerLabel: 'OpenRouter',
    modelId: 'openai/gpt-5',
    name: 'GPT-5 (via OpenRouter)',
    category: 'reasoning',
    roleLabel: 'modelRole.flagship',
    contextLabel: 'modelCtx.400k',
    speedLabel: 'modelSpeed.balanced',
    capabilities: ['modelCap.logic', 'modelCap.code', 'modelCap.vision'],
    supportsTemperature: true,
    requiresPaidKey: true,
    tagline: 'modelTag.openrouter:openai/gpt-5',
  },
  {
    id: 'openrouter:deepseek/deepseek-r1',
    provider: 'openrouter',
    providerLabel: 'OpenRouter',
    modelId: 'deepseek/deepseek-r1',
    name: 'DeepSeek R1 (via OpenRouter)',
    category: 'reasoning',
    roleLabel: 'modelRole.reasoning',
    contextLabel: 'modelCtx.128k',
    speedLabel: 'modelSpeed.thorough',
    capabilities: ['modelCap.stepByStep', 'modelCap.math', 'modelCap.veryCheap'],
    supportsTemperature: true,
    requiresPaidKey: true,
    tagline: 'modelTag.openrouter:deepseek/deepseek-r1',
  },
  {
    id: 'openrouter:qwen/qwen3-235b-a22b',
    provider: 'openrouter',
    providerLabel: 'OpenRouter',
    modelId: 'qwen/qwen3-235b-a22b',
    name: 'Qwen 3 235B (via OpenRouter)',
    category: 'text',
    roleLabel: 'modelRole.openWeight',
    contextLabel: 'modelCtx.128k',
    speedLabel: 'modelSpeed.fast',
    capabilities: ['modelCap.multilingual', 'modelCap.code', 'modelCap.cheap'],
    supportsTemperature: true,
    requiresPaidKey: true,
    tagline: 'modelTag.openrouter:qwen/qwen3-235b-a22b',
  },
  {
    id: 'openrouter:black-forest-labs/flux.2-pro',
    provider: 'openrouter',
    providerLabel: 'OpenRouter',
    modelId: 'black-forest-labs/flux.2-pro',
    name: 'FLUX.2 Pro (via OpenRouter)',
    category: 'image',
    roleLabel: 'modelRole.cloud',
    contextLabel: 'modelCtx.cloud',
    speedLabel: 'modelSpeed.balanced',
    capabilities: ['modelCap.imageTool', 'OpenRouter'],
    supportsThinking: false,
    supportsTemperature: false,
    recommended: true,
    requiresPaidKey: true,
    tagline: 'modal.model.customTagline',
  },
  {
    id: 'openrouter:black-forest-labs/flux.2-flex',
    provider: 'openrouter',
    providerLabel: 'OpenRouter',
    modelId: 'black-forest-labs/flux.2-flex',
    name: 'FLUX.2 Flex (via OpenRouter)',
    category: 'image',
    roleLabel: 'modelRole.cloud',
    contextLabel: 'modelCtx.cloud',
    speedLabel: 'modelSpeed.balanced',
    capabilities: ['modelCap.imageTool', 'OpenRouter'],
    supportsThinking: false,
    supportsTemperature: false,
    requiresPaidKey: true,
    tagline: 'modal.model.customTagline',
  },
  {
    id: 'openrouter:black-forest-labs/flux.2-klein-4b',
    provider: 'openrouter',
    providerLabel: 'OpenRouter',
    modelId: 'black-forest-labs/flux.2-klein-4b',
    name: 'FLUX.2 Schnell / Klein (via OpenRouter)',
    category: 'image',
    roleLabel: 'modelRole.cloud',
    contextLabel: 'modelCtx.cloud',
    speedLabel: 'modelSpeed.veryFast',
    capabilities: ['modelCap.imageTool', 'modelCap.cheap'],
    supportsThinking: false,
    supportsTemperature: false,
    requiresPaidKey: true,
    tagline: 'modal.model.customTagline',
  },
  {
    id: 'openrouter:google/gemini-2.5-flash-image-preview',
    provider: 'openrouter',
    providerLabel: 'OpenRouter',
    modelId: 'google/gemini-2.5-flash-image-preview',
    name: 'Gemini 2.5 Flash Image (via OpenRouter)',
    category: 'image',
    roleLabel: 'modelRole.cloud',
    contextLabel: 'modelCtx.cloud',
    speedLabel: 'modelSpeed.fast',
    capabilities: ['modelCap.imageTool', 'modelCap.vision'],
    supportsThinking: false,
    supportsTemperature: false,
    requiresPaidKey: true,
    tagline: 'modal.model.customTagline',
  },
  {
    id: 'openrouter:bytedance-seed/seedream-4.5',
    provider: 'openrouter',
    providerLabel: 'OpenRouter',
    modelId: 'bytedance-seed/seedream-4.5',
    name: 'Seedream 4.5 (via OpenRouter)',
    category: 'image',
    roleLabel: 'modelRole.cloud',
    contextLabel: 'modelCtx.cloud',
    speedLabel: 'modelSpeed.fast',
    capabilities: ['modelCap.imageTool', 'OpenRouter'],
    supportsThinking: false,
    supportsTemperature: false,
    requiresPaidKey: true,
    tagline: 'modal.model.customTagline',
  },

  // Anthropic Claude
  {
    id: 'anthropic:claude-sonnet-5-5',
    provider: 'anthropic',
    providerLabel: 'Claude',
    modelId: 'claude-sonnet-5-5',
    name: 'Claude Sonnet 5.5',
    category: 'text',
    roleLabel: 'modelRole.allrounder',
    contextLabel: 'modelCtx.1m',
    speedLabel: 'modelSpeed.fast',
    capabilities: ['modelCap.textStyle', 'modelCap.pdfVision', 'modelCap.thinking'],
    defaultThinkingMode: 'off_min',
    supportsThinking: true,
    supportsTemperature: true,
    recommended: true,
    requiresPaidKey: true,
    tagline: 'modelTag.anthropic:claude-sonnet-5-5',
  },
  {
    id: 'anthropic:claude-opus-5-5',
    provider: 'anthropic',
    providerLabel: 'Claude',
    modelId: 'claude-opus-5-5',
    name: 'Claude Opus 5.5',
    category: 'reasoning',
    roleLabel: 'modelRole.proDepth',
    contextLabel: 'modelCtx.1m',
    speedLabel: 'modelSpeed.thorough',
    capabilities: ['modelCap.deepThinking', 'modelCap.architecture', 'modelCap.pdfVision'],
    defaultThinkingMode: 'medium',
    supportsThinking: true,
    supportsTemperature: true,
    requiresPaidKey: true,
    tagline: 'modelTag.anthropic:claude-opus-5-5',
  },
  {
    id: 'anthropic:claude-haiku-5-5',
    provider: 'anthropic',
    providerLabel: 'Claude',
    modelId: 'claude-haiku-5-5',
    name: 'Claude Haiku 5.5',
    category: 'text',
    roleLabel: 'modelRole.fast',
    contextLabel: 'modelCtx.200k',
    speedLabel: 'modelSpeed.veryFast',
    capabilities: ['modelCap.shortAnswers', 'modelCap.cheap', 'modelCap.vision'],
    defaultThinkingMode: 'off_min',
    supportsThinking: true,
    supportsTemperature: true,
    requiresPaidKey: true,
    tagline: 'modelTag.anthropic:claude-haiku-5-5',
  },

  // OpenAI / ChatGPT
  {
    id: 'openai:gpt-5',
    provider: 'openai',
    providerLabel: 'OpenAI',
    modelId: 'gpt-5',
    name: 'GPT-5',
    category: 'reasoning',
    roleLabel: 'modelRole.flagship',
    contextLabel: 'modelCtx.400k',
    speedLabel: 'modelSpeed.balanced',
    capabilities: ['modelCap.logic', 'modelCap.code', 'modelCap.vision'],
    defaultThinkingMode: 'medium',
    supportsThinking: true,
    supportsTemperature: false,
    recommended: true,
    requiresPaidKey: true,
    tagline: 'modelTag.openai:gpt-5',
  },
  {
    id: 'openai:gpt-5-mini',
    provider: 'openai',
    providerLabel: 'OpenAI',
    modelId: 'gpt-5-mini',
    name: 'GPT-5 mini',
    category: 'text',
    roleLabel: 'modelRole.everyday',
    contextLabel: 'modelCtx.400k',
    speedLabel: 'modelSpeed.veryFast',
    capabilities: ['modelCap.everyday', 'modelCap.economical', 'modelCap.vision'],
    defaultThinkingMode: 'off_min',
    supportsThinking: true,
    supportsTemperature: false,
    requiresPaidKey: true,
    tagline: 'modelTag.openai:gpt-5-mini',
  },
  {
    id: 'openai:gpt-4o',
    provider: 'openai',
    providerLabel: 'OpenAI',
    modelId: 'gpt-4o',
    name: 'GPT-4o',
    category: 'text',
    roleLabel: 'modelRole.classic',
    contextLabel: 'modelCtx.128k',
    speedLabel: 'modelSpeed.fast',
    capabilities: ['modelCap.everyday', 'modelCap.temperature', 'modelCap.vision'],
    supportsTemperature: true,
    requiresPaidKey: true,
    tagline: 'modelTag.openai:gpt-4o',
  },
  {
    id: 'openai:o4-mini',
    provider: 'openai',
    providerLabel: 'OpenAI',
    modelId: 'o4-mini',
    name: 'OpenAI o4-mini',
    category: 'reasoning',
    roleLabel: 'modelRole.logicCode',
    contextLabel: 'modelCtx.200k',
    speedLabel: 'modelSpeed.fast',
    capabilities: ['modelCap.math', 'modelCap.debugging', 'modelCap.thinking'],
    defaultThinkingMode: 'medium',
    supportsThinking: true,
    supportsTemperature: false,
    requiresPaidKey: true,
    tagline: 'modelTag.openai:o4-mini',
  },
  {
    id: 'openai:gpt-image-1',
    provider: 'openai',
    providerLabel: 'OpenAI',
    modelId: 'gpt-image-1',
    name: 'GPT Image 1',
    category: 'image',
    roleLabel: 'modelRole.cloud',
    contextLabel: 'modelCtx.cloud',
    speedLabel: 'modelSpeed.balanced',
    capabilities: ['modelCap.imageTool', 'OpenAI'],
    supportsThinking: false,
    supportsTemperature: false,
    requiresPaidKey: true,
    tagline: 'modal.model.customTagline',
  },

  // Mistral AI (EU)
  {
    id: 'mistral:mistral-large-latest',
    provider: 'mistral',
    providerLabel: 'Mistral',
    modelId: 'mistral-large-latest',
    name: 'Mistral Large',
    category: 'reasoning',
    roleLabel: 'modelRole.euFlagship',
    contextLabel: 'modelCtx.128k',
    speedLabel: 'modelSpeed.balanced',
    capabilities: ['modelCap.gdprFriendly', 'modelCap.multilingual', 'modelCap.code'],
    supportsTemperature: true,
    recommended: true,
    requiresPaidKey: true,
    tagline: 'modelTag.mistral:mistral-large-latest',
  },
  {
    id: 'mistral:mistral-small-latest',
    provider: 'mistral',
    providerLabel: 'Mistral',
    modelId: 'mistral-small-latest',
    name: 'Mistral Small',
    category: 'text',
    roleLabel: 'modelRole.euEveryday',
    contextLabel: 'modelCtx.128k',
    speedLabel: 'modelSpeed.veryFast',
    capabilities: ['modelCap.gdprFriendly', 'modelSpeed.fast', 'modelCap.economical'],
    supportsTemperature: true,
    requiresPaidKey: true,
    tagline: 'modelTag.mistral:mistral-small-latest',
  },
  {
    id: 'mistral:codestral-latest',
    provider: 'mistral',
    providerLabel: 'Mistral',
    modelId: 'codestral-latest',
    name: 'Codestral',
    category: 'reasoning',
    roleLabel: 'modelRole.euCoding',
    contextLabel: 'modelCtx.256k',
    speedLabel: 'modelSpeed.fast',
    capabilities: ['modelCap.programming', 'modelCap.refactoring', 'modelCap.gdprFriendly'],
    supportsTemperature: true,
    requiresPaidKey: true,
    tagline: 'modelTag.mistral:codestral-latest',
  },
];

export const ALL_CURATED_CLOUD_MODELS: GeminiCloudModelOption[] = [
  ...GEMINI_CLOUD_MODELS.map((m) => ({
    ...m,
    provider: 'gemini' as const,
    providerLabel: 'Gemini',
    modelId: m.id,
    supportsThinking: m.category !== 'image',
    supportsTemperature: false,
  })),
  ...EXTERNAL_CLOUD_MODELS,
];

const EXTERNAL_PROVIDER_PREFIXES = ['openai', 'anthropic', 'openrouter', 'mistral', 'gemini'] as const;

export function parseCloudModelKey(rawKey: string): {
  provider: CloudProviderId;
  modelId: string;
  qualifiedKey: string;
} {
  const trimmed = (typeof rawKey === "string" ? rawKey : String((rawKey as {id?:unknown})?.id ?? rawKey ?? "")).trim();
  const colonIdx = trimmed.indexOf(':');
  if (colonIdx > 0) {
    const prefix = trimmed.slice(0, colonIdx).toLowerCase();
    if ((EXTERNAL_PROVIDER_PREFIXES as readonly string[]).includes(prefix)) {
      const modelId = trimmed.slice(colonIdx + 1).trim();
      const provider = prefix as CloudProviderId;
      return {
        provider,
        modelId,
        qualifiedKey: provider === 'gemini' ? modelId : `${provider}:${modelId}`,
      };
    }
  }
  return {
    provider: 'gemini',
    modelId: trimmed,
    qualifiedKey: trimmed,
  };
}

export function toCloudModelKey(provider: CloudProviderId, modelId: string): string {
  const clean = modelId.trim();
  if (provider === 'gemini') return clean;
  return `${provider}:${clean}`;
}

export function isCloudProviderConfigured(
  health: CloudProvidersHealth,
  provider: CloudProviderId
): boolean {
  const meta = CLOUD_PROVIDERS.find((p) => p.id === provider);
  if (!meta) return false;
  return Boolean(health[meta.healthKey]);
}

export function getCloudModelCatalogItem(
  rawKey: string,
  customCloudModels?: CustomCloudModelEntry[]
): GeminiCloudModelOption {
  const parsed = parseCloudModelKey(rawKey);
  const curated = ALL_CURATED_CLOUD_MODELS.find(
    (m) => m.id === parsed.qualifiedKey || m.id === (typeof rawKey === "string" ? rawKey.trim() : "")
  );
  if (curated) return curated;

  const custom = customCloudModels?.find(
    (c) => toCloudModelKey(c.provider, c.modelId) === parsed.qualifiedKey
  );
  const providerMeta = CLOUD_PROVIDERS.find((p) => p.id === parsed.provider);
  const lowerId = parsed.modelId.toLowerCase();
  const isPureImage =
    lowerId.includes('-image') ||
    lowerId.includes('/image') ||
    lowerId.includes('imagen') ||
    lowerId.includes('nano-banana') ||
    lowerId.includes('flux') ||
    lowerId.includes('dall-e') ||
    lowerId.includes('gpt-image') ||
    lowerId.includes('recraft') ||
    lowerId.includes('ideogram') ||
    lowerId.includes('seedream') ||
    lowerId.includes('stable-diffusion') ||
    lowerId.includes('sdxl') ||
    lowerId.includes('riverflow');
  const isGeminiImage = parsed.provider === 'gemini' && isPureImage;
  const isGeminiReasoning =
    parsed.provider === 'gemini' &&
    !isPureImage &&
    (lowerId.includes('pro') ||
      lowerId.includes('carbon') ||
      lowerId.includes('neon') ||
      lowerId.includes('argon') ||
      lowerId.includes('thinking'));
  const isOpenAiReasoning =
    parsed.provider === 'openai' &&
    !isPureImage &&
    (/^o[1-9]\b/.test(lowerId) ||
      lowerId.startsWith('o1-') ||
      lowerId.startsWith('o3') ||
      lowerId.startsWith('o4') ||
      lowerId.startsWith('gpt-5'));
  const isOpenRouterReasoning =
    parsed.provider === 'openrouter' &&
    !isPureImage &&
    (lowerId.includes('gemini-2.5') ||
      lowerId.includes('gemini-3') ||
      lowerId.includes('gemini-4') ||
      lowerId.includes('claude-3.7') ||
      lowerId.includes('claude-sonnet-4') ||
      lowerId.includes('claude-opus-4') ||
      lowerId.includes('claude-4') ||
      lowerId.includes('deepseek-r1') ||
      lowerId.includes('qwq') ||
      lowerId.includes('qwen3') ||
      lowerId.includes('/o1') ||
      lowerId.includes('/o3') ||
      lowerId.includes('/o4') ||
      lowerId.includes('gpt-5') ||
      lowerId.includes('thinking') ||
      lowerId.includes('reasoning'));
  const supportsThinking =
    !isPureImage &&
    (parsed.provider === 'gemini' ||
      parsed.provider === 'anthropic' ||
      isOpenAiReasoning ||
      isOpenRouterReasoning);

  return {
    id: parsed.qualifiedKey,
    provider: parsed.provider,
    providerLabel: providerMeta?.shortName ?? parsed.provider,
    modelId: parsed.modelId,
    name: custom?.name?.trim() || parsed.modelId,
    parameterSize: providerMeta?.name ?? parsed.provider,
    category: isPureImage ? 'image' : isGeminiReasoning || isOpenAiReasoning || isOpenRouterReasoning ? 'reasoning' : 'text',
    roleLabel: custom?.roleLabel?.trim() || providerMeta?.shortName || 'modelRole.cloud',
    contextLabel: 'modelCtx.cloud',
    speedLabel: 'modelSpeed.flexible',
    capabilities: [providerMeta?.shortName ?? parsed.provider],
    supportsThinking,
    supportsTemperature: !isOpenAiReasoning && parsed.provider !== 'gemini',
    defaultThinkingMode: supportsThinking ? 'auto' : undefined,
    requiresPaidKey: parsed.provider !== 'gemini' ? true : undefined,
    tagline: 'modal.model.customTagline',
  };
}

export function getEnabledCloudModelsList(
  enabledCloudModels: string[] | undefined,
  customCloudModels?: CustomCloudModelEntry[],
  _ensureIncludeKey?: string
): GeminiCloudModelOption[] {
  const baseKeys = Array.isArray(enabledCloudModels)
    ? enabledCloudModels
    : DEFAULT_ENABLED_CLOUD_MODELS;
  const seen = new Set<string>();
  const result: GeminiCloudModelOption[] = [];
  for (const key of baseKeys) {
    const normalized = parseCloudModelKey(key).qualifiedKey;
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    result.push(getCloudModelCatalogItem(normalized, customCloudModels));
  }
  return result;
}

export const DEFAULT_PROFILES: EngineProfile[] = [
  {
    id: 'ollama-local',
    name: 'Ollama (Lokal)',
    provider: 'ollama',
    baseUrl: 'http://localhost:11434',
    transport: 'browser-direct',
    selectedModel: '',
    discoveredModels: [],
    temperature: 0.7,
    numCtx: 0,
  },
  {
    id: 'llamacpp-local',
    name: 'LM Studio / llama.cpp',
    provider: 'openai-compatible',
    baseUrl: 'http://localhost:1234/v1',
    transport: 'browser-direct',
    selectedModel: '',
    discoveredModels: [],
    temperature: 0.7,
    numCtx: 8192,
  },
  {
    id: 'gemini-cloud',
    name: 'Cloud KI',
    provider: 'gemini',
    baseUrl: '/api/gemini/chat',
    transport: 'server-proxy',
    selectedModel: '',
    discoveredModels: GEMINI_CLOUD_MODELS,
    temperature: 0.7,
    numCtx: 32768,
  },
];

export const CONTEXT_WINDOW_OPTIONS: Array<{ value: number; label: string; shortLabel: string }> = [
  { value: 0, label: 'Modell-Standard (Modelfile)', shortLabel: 'Std' },
  { value: 2048, label: '2.048 Tokens', shortLabel: '2k' },
  { value: 4096, label: '4.096 Tokens', shortLabel: '4k' },
  { value: 8192, label: '8.192 Tokens', shortLabel: '8k' },
  { value: 16384, label: '16.384 Tokens', shortLabel: '16k' },
  { value: 32768, label: '32.768 Tokens', shortLabel: '32k' },
  { value: 65536, label: '65.536 Tokens', shortLabel: '64k' },
  { value: 131072, label: '131.072 Tokens', shortLabel: '128k' },
];

export function formatNumCtxShort(numCtx: number): string {
  const match = CONTEXT_WINDOW_OPTIONS.find((o) => o.value === numCtx);
  if (match) return match.shortLabel;
  if (numCtx <= 0) return 'Std';
  if (numCtx >= 1024 && numCtx % 1024 === 0) return `${numCtx / 1024}k`;
  return numCtx.toLocaleString('de-DE');
}

export function getCloudModelDefaultThinking(
  profile: EngineProfile,
  modelId?: string
): ThinkingMode | undefined {
  if (profile.provider !== 'gemini') return undefined;
  const key = (modelId ?? profile.selectedModel).trim();
  const cloudMeta = getCloudModelCatalogItem(key);
  if (cloudMeta.category === 'image' || !cloudMeta.supportsThinking) return undefined;
  const saved = key ? profile.modelDefaults?.[key]?.thinkingMode : undefined;
  if (saved) return saved;
  return cloudMeta.defaultThinkingMode ?? 'auto';
}

export function getModelDefaults(
  profile: EngineProfile,
  modelId?: string
): ModelParameterDefaults {
  const key = (modelId ?? profile.selectedModel).trim();
  const saved = key ? profile.modelDefaults?.[key] : undefined;
  const thinkingMode = getCloudModelDefaultThinking(profile, key);
  return {
    temperature:
      typeof saved?.temperature === 'number' && Number.isFinite(saved.temperature)
        ? saved.temperature
        : profile.temperature,
    numCtx:
      typeof saved?.numCtx === 'number' && Number.isFinite(saved.numCtx)
        ? saved.numCtx
        : profile.numCtx,
    ...(thinkingMode ? { thinkingMode } : {}),
  };
}

export const OLLAMA_PRIMARY_URL_STORAGE_KEY = 'ollamaBaseUrl';
export const OLLAMA_FALLBACK_URL_STORAGE_KEY = 'ollamaFallbackUrl';

export const WOL_ENABLED_STORAGE_KEY = 'matrixel_wol_enabled';
export const WOL_URL_VPN_STORAGE_KEY = 'matrixel_wol_url_vpn';
export const WOL_URL_LAN_STORAGE_KEY = 'matrixel_wol_url_lan';
export const WOL_MAC_STORAGE_KEY = 'matrixel_wol_mac';
export const WOL_DEVICES_STORAGE_KEY = 'matrixel_wol_devices_v1';

export const DEFAULT_WOL_URL_LAN = 'http://192.168.0.145:3000/api/wake-pc';
export const DEFAULT_WOL_URL_VPN = 'http://100.122.208.56:3000/api/wake-pc';
export const DEFAULT_WOL_MAC = '30:C5:99:CF:5F:DB';

export interface WolTargetDevice {
  id: string;
  name: string;
  mac: string;
}

export interface WolConfig {
  enabled: boolean;
  urlVpn: string;
  urlLan: string;
  mac: string;
  devices?: WolTargetDevice[];
}

const wolConfigListeners = new Set<() => void>();

function notifyWolConfigListeners(): void {
  for (const listener of wolConfigListeners) {
    try {
      listener();
    } catch {
      // Ignore listener errors
    }
  }
}

export function subscribeWolConfigChange(listener: () => void): () => void {
  wolConfigListeners.add(listener);
  return () => {
    wolConfigListeners.delete(listener);
  };
}

export function loadWolConfig(): WolConfig {
  if (typeof window === 'undefined') {
    return {
      enabled: false,
      urlVpn: DEFAULT_WOL_URL_VPN,
      urlLan: DEFAULT_WOL_URL_LAN,
      mac: DEFAULT_WOL_MAC,
      devices: [],
    };
  }
  try {
    const rawEnabled = window.localStorage.getItem(WOL_ENABLED_STORAGE_KEY);
    const rawVpn = window.localStorage.getItem(WOL_URL_VPN_STORAGE_KEY);
    const rawLan = window.localStorage.getItem(WOL_URL_LAN_STORAGE_KEY);
    const rawMac = window.localStorage.getItem(WOL_MAC_STORAGE_KEY);
    const rawDevices = window.localStorage.getItem(WOL_DEVICES_STORAGE_KEY);
    const fallbackMac = rawMac !== null ? rawMac : DEFAULT_WOL_MAC;
    let devices: WolTargetDevice[] = [];
    if (rawDevices) {
      const parsed = JSON.parse(rawDevices);
      if (Array.isArray(parsed)) {
        devices = parsed.filter(
          (d): d is WolTargetDevice =>
            Boolean(d && typeof d.id === 'string' && typeof d.name === 'string' && typeof d.mac === 'string')
        );
      }
    }
    if (devices.length === 0 && fallbackMac && fallbackMac !== 'AA:BB:CC:DD:EE:FF') {
      devices = [{ id: 'pc-1', name: 'Heim-PC', mac: fallbackMac }];
    }
    return {
      enabled: rawEnabled === 'true',
      urlVpn: rawVpn !== null ? rawVpn : DEFAULT_WOL_URL_VPN,
      urlLan: rawLan !== null && rawLan !== '' ? rawLan : DEFAULT_WOL_URL_LAN,
      mac: devices[0]?.mac || fallbackMac,
      devices,
    };
  } catch {
    return {
      enabled: false,
      urlVpn: DEFAULT_WOL_URL_VPN,
      urlLan: DEFAULT_WOL_URL_LAN,
      mac: DEFAULT_WOL_MAC,
      devices: [],
    };
  }
}

export function saveWolConfig(patch: Partial<WolConfig>): WolConfig {
  const current = loadWolConfig();
  const nextDevices = patch.devices !== undefined ? patch.devices : current.devices || [];
  const primaryMac =
    patch.mac !== undefined
      ? patch.mac
      : nextDevices[0]?.mac !== undefined
      ? nextDevices[0].mac
      : current.mac;
  const next: WolConfig = {
    enabled: patch.enabled !== undefined ? Boolean(patch.enabled) : current.enabled,
    urlVpn: patch.urlVpn !== undefined ? patch.urlVpn : current.urlVpn,
    urlLan: patch.urlLan !== undefined ? patch.urlLan : current.urlLan,
    mac: primaryMac,
    devices: nextDevices,
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(WOL_ENABLED_STORAGE_KEY, next.enabled ? 'true' : 'false');
      window.localStorage.setItem(WOL_URL_VPN_STORAGE_KEY, next.urlVpn);
      window.localStorage.setItem(WOL_URL_LAN_STORAGE_KEY, next.urlLan);
      window.localStorage.setItem(WOL_MAC_STORAGE_KEY, next.mac);
      window.localStorage.setItem(WOL_DEVICES_STORAGE_KEY, JSON.stringify(nextDevices));
    } catch {
      // Ignore storage errors
    }
  }
  notifyWolConfigListeners();
  return next;
}

export async function triggerWakePc(
  override?: Partial<WolConfig> & { targetMacs?: string[] }
): Promise<{
  ok: boolean;
  viaServer: boolean;
  viaDirect: boolean;
  detail: string;
}> {
  if (override?.targetMacs && override.targetMacs.length > 1) {
    const results = await Promise.all(
      override.targetMacs.map((m) => triggerWakePc({ ...override, mac: m, targetMacs: undefined }))
    );
    const anyOk = results.some((r) => r.ok);
    return {
      ok: anyOk,
      viaServer: results.some((r) => r.viaServer),
      viaDirect: results.some((r) => r.viaDirect),
      detail: results.map((r) => r.detail).join(' | '),
    };
  }
  const base = loadWolConfig();
  const singleTargetMac = override?.targetMacs?.[0] ?? override?.mac ?? base.devices?.[0]?.mac ?? base.mac;
  const cfg: WolConfig = {
    enabled: override?.enabled ?? base.enabled,
    urlVpn: (override?.urlVpn ?? base.urlVpn).trim(),
    urlLan: (override?.urlLan ?? base.urlLan).trim(),
    mac: (singleTargetMac || '').trim(),
  };

  const wakeUrls = Array.from(
    new Set([cfg.urlLan, cfg.urlVpn].filter((u) => /^https?:\/\//i.test(u)))
  );

  const directTrigger = async (url: string): Promise<boolean> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      if (isNativeApp()) {
        let res = await nativeFetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(cfg.mac ? { mac: cfg.mac } : {}),
          signal: controller.signal,
          connectTimeout: 4000,
          readTimeout: 4000,
        });
        if (res.status === 405 || res.status === 404 || res.status === 400) {
          res = await nativeFetch(url, {
            method: 'GET',
            signal: controller.signal,
            connectTimeout: 4000,
            readTimeout: 4000,
          });
        }
        return res.status >= 200 && res.status < 400;
      }

      try {
        const corsPost = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(cfg.mac ? { mac: cfg.mac } : {}),
          cache: 'no-store',
          signal: controller.signal,
        });
        if (corsPost.ok) return true;
      } catch {
        // Fallback auf no-cors für fremde Wake-Webhooks
      }
      await fetch(url, {
        method: 'GET',
        mode: 'no-cors',
        cache: 'no-store',
        signal: controller.signal,
      });
      return true;
    } catch {
      try {
        await fetch(url, {
          method: 'POST',
          mode: 'no-cors',
          cache: 'no-store',
        });
        return true;
      } catch {
        return false;
      }
    } finally {
      clearTimeout(timer);
    }
  };

  const serverTrigger = async (): Promise<{ ok: boolean; detail?: string }> => {
    try {
      const authHeaders = await getFirebaseAuthHeaders();
      const res = await fetch('/api/wake-pc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          mac: cfg.mac || undefined,
          wakeUrl: wakeUrls[0] || undefined,
          wakeUrls,
        }),
        signal: AbortSignal.timeout(6000),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        udpSent?: boolean;
        message?: string;
        error?: string;
      } | null;
      return {
        ok: Boolean(res.ok && json?.ok),
        detail: json?.message || json?.error,
      };
    } catch {
      return { ok: false };
    }
  };

  const [serverRes, directResults] = await Promise.all([
    serverTrigger(),
    Promise.all(wakeUrls.map((u) => directTrigger(u))),
  ]);

  const viaServer = serverRes.ok;
  const viaDirect = directResults.some(Boolean);
  const ok = viaServer || viaDirect;

  let detail = '';
  if (viaServer && viaDirect) {
    detail = 'Weck-Signal über Server & Direktverbindung gesendet.';
  } else if (viaServer) {
    detail = serverRes.detail || 'Weck-Signal über Server/LAN gesendet.';
  } else if (viaDirect) {
    detail = 'Weck-Signal direkt an Wake-Server gesendet.';
  } else {
    detail = serverRes.detail || 'Weck-Signal konnte nicht gesendet werden (URL/MAC prüfen).';
  }

  return { ok, viaServer, viaDirect, detail };
}

function normalizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

export function getLocalProfileUrls(profile: EngineProfile): {
  primaryUrl: string;
  fallbackUrl: string;
} {
  let storedPrimary = '';
  let storedFallback = '';
  if (profile.provider === 'ollama' && typeof window !== 'undefined') {
    try {
      storedPrimary = window.localStorage.getItem(OLLAMA_PRIMARY_URL_STORAGE_KEY) || '';
      storedFallback = window.localStorage.getItem(OLLAMA_FALLBACK_URL_STORAGE_KEY) || '';
    } catch {
      // Ignore storage access errors
    }
  }
  const primaryUrl = normalizeBaseUrl(profile.baseUrl || storedPrimary || '');
  const rawFallback =
    profile.fallbackBaseUrl !== undefined ? profile.fallbackBaseUrl : storedFallback;
  const fallbackUrl = normalizeBaseUrl(rawFallback || '');
  return {
    primaryUrl,
    fallbackUrl: fallbackUrl && fallbackUrl !== primaryUrl ? fallbackUrl : '',
  };
}

export type LocalRouteKind = 'primary' | 'fallback';

export interface ResolvedLocalRouteInfo {
  profileId: string;
  route: LocalRouteKind;
  url: string;
  resolvedAt: number;
}

const LOCAL_ROUTE_STICKY_TTL_MS = 5 * 60 * 1000;
const LOCAL_FAILOVER_PROBE_TIMEOUT_MS = 1500;

interface CachedLocalRoute {
  cacheKey: string;
  info: ResolvedLocalRouteInfo;
  expiresAt: number;
}

const localRouteCacheByProfile = new Map<string, CachedLocalRoute>();
const localRouteListeners = new Set<() => void>();

function notifyLocalRouteListeners(): void {
  for (const listener of localRouteListeners) {
    try {
      listener();
    } catch {
      // Ignore subscriber errors
    }
  }
}

export function subscribeLocalRouteChange(listener: () => void): () => void {
  localRouteListeners.add(listener);
  return () => {
    localRouteListeners.delete(listener);
  };
}

export function getActiveLocalRouteInfo(profileId: string): ResolvedLocalRouteInfo | null {
  const entry = localRouteCacheByProfile.get(profileId);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    localRouteCacheByProfile.delete(profileId);
    return null;
  }
  return entry.info;
}

export function clearLocalRouteCache(profileId?: string): void {
  if (profileId) {
    if (localRouteCacheByProfile.delete(profileId)) {
      notifyLocalRouteListeners();
    }
    return;
  }
  if (localRouteCacheByProfile.size > 0) {
    localRouteCacheByProfile.clear();
    notifyLocalRouteListeners();
  }
}

function recordLocalRouteSuccess(
  profile: EngineProfile,
  route: LocalRouteKind,
  url: string
): void {
  const { primaryUrl, fallbackUrl } = getLocalProfileUrls(profile);
  const cacheKey = `${primaryUrl}|${fallbackUrl}`;
  const prev = localRouteCacheByProfile.get(profile.id);
  const info: ResolvedLocalRouteInfo = {
    profileId: profile.id,
    route,
    url: normalizeBaseUrl(url),
    resolvedAt: Date.now(),
  };
  localRouteCacheByProfile.set(profile.id, {
    cacheKey,
    info,
    expiresAt: Date.now() + LOCAL_ROUTE_STICKY_TTL_MS,
  });
  if (!prev || prev.info.route !== route || prev.info.url !== info.url) {
    notifyLocalRouteListeners();
  }
}

function buildLocalEndpointUrl(cleanBaseUrl: string, endpointPath: string): string {
  const cleanBase = normalizeBaseUrl(cleanBaseUrl);
  if (
    (endpointPath === '/models' || endpointPath === '/chat/completions') &&
    !cleanBase.endsWith('/v1')
  ) {
    return `${cleanBase}/v1${endpointPath}`;
  }
  if (
    (endpointPath === '/v1/models' || endpointPath === '/v1/chat/completions') &&
    cleanBase.endsWith('/v1')
  ) {
    return `${cleanBase}${endpointPath.slice(3)}`;
  }
  return `${cleanBase}${endpointPath}`;
}

function formatBytes(bytes?: number): string | undefined {
  if (!bytes || bytes <= 0) return undefined;
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(1)} GB`;
  const mb = bytes / (1024 * 1024);
  return `${Math.round(mb)} MB`;
}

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
    models?: Array<{ id: string; name: string; contextLength?: number }>;
    error?: string;
  } | null;
  if (!res.ok) {
    throw new Error(data?.error || `HTTP ${res.status}: Modelle konnten nicht geladen werden.`);
  }
  return Array.isArray(data?.models) ? data.models : [];
}

async function probeLocalEndpointReachable(
  profile: EngineProfile,
  baseUrl: string,
  timeoutMs = LOCAL_FAILOVER_PROBE_TIMEOUT_MS,
  parentSignal?: AbortSignal
): Promise<boolean> {
  const cleanBase = normalizeBaseUrl(baseUrl);
  if (!cleanBase) return false;
  const probePath =
    profile.provider === 'ollama'
      ? '/api/tags'
      : cleanBase.endsWith('/v1')
      ? '/models'
      : '/v1/models';
  const probeUrl = `${cleanBase}${probePath}`;
  const headers: Record<string, string> = {};
  if (profile.apiKey && profile.apiKey.trim()) {
    headers['Authorization'] = `Bearer ${profile.apiKey.trim()}`;
  }

  const probeController = new AbortController();
  const onParentAbort = () => probeController.abort();
  if (parentSignal) {
    if (parentSignal.aborted) return false;
    parentSignal.addEventListener('abort', onParentAbort, { once: true });
  }
  const timer = setTimeout(() => probeController.abort(), timeoutMs);

  try {
    if (profile.transport === 'server-proxy') {
      const authHeaders = await getFirebaseAuthHeaders();
      const res = await fetch('/api/local-proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          targetUrl: probeUrl,
          method: 'GET',
          headers,
          connectTimeoutMs: timeoutMs,
        }),
        signal: probeController.signal,
      });
      return res.status !== 502 && res.status !== 504 && res.status >= 100 && res.status < 500;
    }

    const useNativeHttp = profile.transport === 'native-direct' || isNativeApp();
    const res = useNativeHttp
      ? await nativeFetch(probeUrl, {
          method: 'GET',
          headers,
          signal: probeController.signal,
          connectTimeout: timeoutMs,
          readTimeout: timeoutMs,
        })
      : await fetch(probeUrl, {
          method: 'GET',
          headers,
          signal: probeController.signal,
        });
    return res.status >= 100 && res.status < 500;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
    if (parentSignal) {
      parentSignal.removeEventListener('abort', onParentAbort);
    }
  }
}

export async function resolveActiveOllamaUrl(
  profile: EngineProfile,
  options?: { forceProbe?: boolean; signal?: AbortSignal }
): Promise<{ baseUrl: string; route: LocalRouteKind }> {
  const { primaryUrl, fallbackUrl } = getLocalProfileUrls(profile);
  if (!primaryUrl && fallbackUrl) {
    recordLocalRouteSuccess(profile, 'fallback', fallbackUrl);
    return { baseUrl: fallbackUrl, route: 'fallback' };
  }
  if (!fallbackUrl) {
    return { baseUrl: primaryUrl, route: 'primary' };
  }

  const cacheKey = `${primaryUrl}|${fallbackUrl}`;
  const cached = localRouteCacheByProfile.get(profile.id);
  if (
    !options?.forceProbe &&
    cached &&
    cached.cacheKey === cacheKey &&
    Date.now() < cached.expiresAt
  ) {
    return { baseUrl: cached.info.url, route: cached.info.route };
  }

  // Server-proxy handles atomic primary->fallback in a single hop when no probe was forced;
  // for browser-direct / native-direct (or forced test), probe primary with 1500 ms timeout first.
  const primaryReachable = await probeLocalEndpointReachable(
    profile,
    primaryUrl,
    LOCAL_FAILOVER_PROBE_TIMEOUT_MS,
    options?.signal
  );
  if (primaryReachable) {
    recordLocalRouteSuccess(profile, 'primary', primaryUrl);
    return { baseUrl: primaryUrl, route: 'primary' };
  }

  const fallbackReachable = await probeLocalEndpointReachable(
    profile,
    fallbackUrl,
    4000,
    options?.signal
  );
  if (fallbackReachable) {
    recordLocalRouteSuccess(profile, 'fallback', fallbackUrl);
    return { baseUrl: fallbackUrl, route: 'fallback' };
  }

  // Neither probe succeeded — return fallback last or primary so error reporting uses meaningful target
  return { baseUrl: primaryUrl, route: 'primary' };
}

function isNetworkOrGatewayError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  if (err instanceof DOMException && err.name === 'AbortError') return false;
  const lower = err.message.toLowerCase();
  return (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('load failed') ||
    lower.includes('unable to resolve host') ||
    lower.includes('failed to connect') ||
    lower.includes('connectexception') ||
    lower.includes('timeout') ||
    lower.includes('nicht erreichbar') ||
    lower.includes('aborted')
  );
}

async function executeSingleTargetFetch(
  profile: EngineProfile,
  cleanBase: string,
  path: string,
  method: 'GET' | 'POST',
  payload?: unknown,
  signal?: AbortSignal,
  fallbackBaseForProxy?: string
): Promise<Response> {
  const targetUrl = buildLocalEndpointUrl(cleanBase, path);
  const fallbackTargetUrl = fallbackBaseForProxy
    ? buildLocalEndpointUrl(fallbackBaseForProxy, path)
    : undefined;

  const headers: Record<string, string> = {};
  if (profile.apiKey && profile.apiKey.trim()) {
    headers['Authorization'] = `Bearer ${profile.apiKey.trim()}`;
  }

  if (profile.transport === 'server-proxy') {
    const authHeaders = await getFirebaseAuthHeaders();
    return fetch('/api/local-proxy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify({
        targetUrl,
        ...(fallbackTargetUrl && fallbackTargetUrl !== targetUrl
          ? {
              fallbackUrl: fallbackTargetUrl,
              connectTimeoutMs: LOCAL_FAILOVER_PROBE_TIMEOUT_MS,
            }
          : {}),
        method,
        headers,
        payload,
      }),
      signal,
    });
  }

  const useNativeHttp = profile.transport === 'native-direct' || isNativeApp();
  const reqHeaders =
    method === 'POST' ? { 'Content-Type': 'application/json', ...headers } : headers;
  const reqBody = method === 'POST' ? JSON.stringify(payload) : undefined;

  if (useNativeHttp) {
    return nativeFetch(targetUrl, {
      method,
      headers: reqHeaders,
      body: reqBody,
      signal,
    });
  }
  return fetch(targetUrl, {
    method,
    headers: reqHeaders,
    body: reqBody,
    signal,
  });
}

async function fetchTarget(
  profile: EngineProfile,
  path: string,
  method: 'GET' | 'POST',
  payload?: unknown,
  signal?: AbortSignal,
  options?: { forceProbe?: boolean }
): Promise<Response> {
  const { primaryUrl, fallbackUrl } = getLocalProfileUrls(profile);
  const hasFallback = Boolean(fallbackUrl && fallbackUrl !== primaryUrl);

  // When using server-proxy without an active sticky fallback, let server.ts do atomic 1500ms failover if no forceProbe
  let chosenBase = primaryUrl;
  let chosenRoute: LocalRouteKind = 'primary';

  if (hasFallback) {
    const cached = !options?.forceProbe ? getActiveLocalRouteInfo(profile.id) : null;
    if (cached && (cached.url === primaryUrl || cached.url === fallbackUrl)) {
      chosenBase = cached.url;
      chosenRoute = cached.route;
    } else if (profile.transport !== 'server-proxy' || options?.forceProbe) {
      const resolved = await resolveActiveOllamaUrl(profile, {
        forceProbe: options?.forceProbe,
        signal,
      });
      chosenBase = resolved.baseUrl;
      chosenRoute = resolved.route;
    }
  }

  const proxyFallbackBase =
    profile.transport === 'server-proxy' && hasFallback && chosenRoute === 'primary'
      ? fallbackUrl
      : undefined;

  try {
    const res = await executeSingleTargetFetch(
      profile,
      chosenBase,
      path,
      method,
      payload,
      signal,
      proxyFallbackBase
    );

    // If proxy failed over cleanly to fallback, record the fallback route!
    const proxyResolvedRoute = res.headers.get('X-Matrixel-Resolved-Route');
    if (proxyResolvedRoute === 'fallback' && fallbackUrl) {
      recordLocalRouteSuccess(profile, 'fallback', fallbackUrl);
      return res;
    }

    // If proxy returned 502 while fallback was NOT yet tried in this call (e.g. sticky fallback went stale)
    if (res.status === 502 && hasFallback) {
      const altRoute: LocalRouteKind = chosenRoute === 'primary' ? 'fallback' : 'primary';
      const altBase = altRoute === 'fallback' ? fallbackUrl : primaryUrl;
      if (altBase && altBase !== chosenBase) {
        const retryRes = await executeSingleTargetFetch(
          profile,
          altBase,
          path,
          method,
          payload,
          signal
        );
        if (retryRes.status !== 502) {
          recordLocalRouteSuccess(profile, altRoute, altBase);
          return retryRes;
        }
      }
    }

    if (res.status < 500) {
      recordLocalRouteSuccess(profile, chosenRoute, chosenBase);
    }
    return res;
  } catch (err: unknown) {
    if (signal?.aborted) throw err;

    // If cached/primary connection dropped, automatically try the alternate route once
    if (hasFallback && isNetworkOrGatewayError(err)) {
      const altRoute: LocalRouteKind = chosenRoute === 'primary' ? 'fallback' : 'primary';
      const altBase = altRoute === 'fallback' ? fallbackUrl : primaryUrl;
      if (altBase && altBase !== chosenBase) {
        try {
          const retryRes = await executeSingleTargetFetch(
            profile,
            altBase,
            path,
            method,
            payload,
            signal
          );
          if (retryRes.status < 500) {
            recordLocalRouteSuccess(profile, altRoute, altBase);
          }
          return retryRes;
        } catch {
          // Fall through to helpful error formatting below
        }
      }
    }

    const cleanBase = normalizeBaseUrl(chosenBase || primaryUrl);
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    const raw = err instanceof Error ? err.message : String(err);
    const lower = raw.toLowerCase();
    const useNativeHttp = profile.transport === 'native-direct' || isNativeApp();
    if (
      lower.includes('failed to fetch') ||
      lower.includes('networkerror') ||
      lower.includes('load failed') ||
      lower.includes('unable to resolve host') ||
      lower.includes('failed to connect') ||
      lower.includes('connectexception') ||
      lower.includes('timeout')
    ) {
      const triedLabel = hasFallback
        ? `${primaryUrl} (und Fallback ${fallbackUrl})`
        : cleanBase;
      if (useNativeHttp && isNativeApp()) {
        throw new Error(
          `Server unter ${triedLabel} nicht erreichbar. Prüfe WLAN/VPN-Verbindung (Tailscale, NetBird, WireGuard, ZeroTier), Port-Freigabe und ob Ollama/LM Studio auf dem PC läuft (OLLAMA_HOST=0.0.0.0).`
        );
      }
      const inIframe =
        typeof window !== 'undefined' &&
        (() => {
          try {
            return window.self !== window.top;
          } catch {
            return true;
          }
        })();
      const isHttpsToHttp =
        typeof window !== 'undefined' &&
        window.location.protocol === 'https:' &&
        cleanBase.startsWith('http://');
      const hints = [
        `Server unter ${triedLabel} vom Browser blockiert oder nicht erreichbar.`,
        '1) In Ollama CORS setzen (OLLAMA_ORIGINS="*").',
        isHttpsToHttp
          ? '2) In Chrome/Chromium links neben der Adressleiste „Zugriff auf lokales Netzwerk“ zulassen (Firefox blockiert http://localhost aus https://-Seiten meist).'
          : '2) Prüfe, ob Ollama läuft.',
        ...(inIframe ? ['3) Matrixel im eigenen Tab öffnen.'] : []),
      ];
      throw new Error(hints.join(' '));
    }
    throw err;
  }
}

export async function discoverLocalModels(
  profile: EngineProfile,
  options?: { forceProbe?: boolean }
): Promise<{
  models: LocalModelInfo[];
  latencyMs: number;
  resolvedRoute?: LocalRouteKind;
  resolvedUrl?: string;
}> {
  if (profile.provider === 'gemini') {
    return {
      models: GEMINI_CLOUD_MODELS,
      latencyMs: 0,
    };
  }

  const start = performance.now();

  if (profile.provider === 'ollama') {
    const res = await fetchTarget(profile, '/api/tags', 'GET', undefined, undefined, options);
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`HTTP ${res.status}: ${text || 'Ollama nicht erreichbar'}`);
    }
    const data = (await res.json()) as {
      models?: Array<{
        name: string;
        size?: number;
        details?: { parameter_size?: string; quantization_level?: string };
      }>;
    };
    const models: LocalModelInfo[] = (data.models ?? []).map((m) => ({
      id: m.name,
      name: m.name,
      sizeLabel: formatBytes(m.size),
      parameterSize: m.details?.parameter_size,
      quantization: m.details?.quantization_level,
    }));
    const activeRoute = getActiveLocalRouteInfo(profile.id);
    return {
      models,
      latencyMs: Math.round(performance.now() - start),
      resolvedRoute: activeRoute?.route ?? 'primary',
      resolvedUrl: activeRoute?.url ?? normalizeBaseUrl(profile.baseUrl),
    };
  }

  // OpenAI-compatible (/v1/models)
  const cleanBase = normalizeBaseUrl(profile.baseUrl);
  const modelsPath = cleanBase.endsWith('/v1') ? '/models' : '/v1/models';
  const res = await fetchTarget(profile, modelsPath, 'GET', undefined, undefined, options);
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status}: ${text || 'Lokaler OpenAI-Server nicht erreichbar'}`);
  }
  const data = (await res.json()) as {
    data?: Array<{ id: string; owned_by?: string }>;
  };
  const models: LocalModelInfo[] = (data.data ?? []).map((m) => ({
    id: m.id,
    name: m.id,
    parameterSize: m.owned_by && m.owned_by !== 'library' ? m.owned_by : undefined,
  }));
  const activeRoute = getActiveLocalRouteInfo(profile.id);
  return {
    models,
    latencyMs: Math.round(performance.now() - start),
    resolvedRoute: activeRoute?.route ?? 'primary',
    resolvedUrl: activeRoute?.url ?? cleanBase,
  };
}

function buildTextWithFileAttachments(
  msg: ChatMessage,
  extractedPdfTextMap?: Map<string, string>,
  includeConferenceTag = true
): string {
  const blocks: string[] = [];
  for (const a of msg?.attachments ?? []) {
    if (!a) continue;
    if (a.textContent !== undefined) {
      blocks.push(`\n\n[Datei: ${a.name || 'Anhang'}]\n\`\`\`\n${a.textContent}\n\`\`\``);
    } else if (a.mimeType === 'application/pdf' && extractedPdfTextMap?.has(a.id)) {
      const pdfText = extractedPdfTextMap.get(a.id) ?? '';
      if (pdfText.trim()) {
        blocks.push(`\n\n[PDF-Dokument: ${a.name || 'Dokument.pdf'}]\n${pdfText}`);
      }
    }
  }
  const safeContent = msg?.content ?? '';
  const rawContent =
    msg.role === 'assistant' ? stripLeadingAssistantPrefixes(safeContent) : safeContent;
  const body = blocks.length === 0 ? rawContent : `${rawContent}${blocks.join('')}`.trim();
  if (!includeConferenceTag) return body;
  const tag = formatConferenceParticipantTag(msg);
  if (!body.trim()) return `[${tag}]:`;
  return `[${tag}]: ${body}`;
}

async function extractPdfTextsForMessages(
  messages: ChatMessage[]
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (isNativeApp()) {
    return map;
  }
  let authHeaders: Record<string, string> | null = null;
  for (const msg of messages) {
    for (const att of msg.attachments ?? []) {
      if (att.mimeType === 'application/pdf' && att.dataBase64 && !map.has(att.id)) {
        try {
          if (!authHeaders) {
            authHeaders = await getFirebaseAuthHeaders();
          }
          const res = await fetch('/api/pdf/extract', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...authHeaders },
            body: JSON.stringify({ dataBase64: att.dataBase64 }),
          });
          const ct = (res.headers.get('content-type') || '').toLowerCase();
          if (res.ok && ct.includes('application/json')) {
            const data = (await res.json()) as { text?: string };
            if (data.text) {
              map.set(att.id, data.text);
            }
          }
        } catch {
          // Skip PDF extraction failure gracefully
        }
      }
    }
  }
  return map;
}

const RECALL_CHAT_HISTORY_OPENAI_TOOL: Record<string, unknown> = {
  type: 'function',
  function: {
    name: 'recall_chat_history',
    description:
      'Lädt unkomprimierte Originalnachrichten und Original-Dateien aus dem älteren Chatverlauf ins Bewusstsein nach. Nutze dieses Tool immer dann, wenn der Nutzer nach Details, exaktem Wortlaut, älteren Blöcken („erster Block mit …“), den letzten N älteren Nachrichten oder Dateianhängen aus dem komprimierten Teil fragt.',
    parameters: {
      type: 'object',
      properties: {
        fromMsgIndex: {
          type: 'number',
          description: 'Start-Nachrichtennummer (Msg X) aus dem Logbuch.',
        },
        toMsgIndex: {
          type: 'number',
          description: 'End-Nachrichtennummer (Msg Y) aus dem Logbuch.',
        },
        lastCount: {
          type: 'number',
          description:
            'Anzahl der unmittelbar vor dem aktuellen Fenster liegenden älteren Originalnachrichten (1 bis 80), z. B. für „lies die letzten 35 Nachrichten“.',
        },
        filename: {
          type: 'string',
          description: 'Exakter oder teilweiser Dateiname eines älteren Anhangs.',
        },
        query: {
          type: 'string',
          description: 'Stichwort oder Suchanfrage für den älteren Originalverlauf.',
        },
      },
    },
  },
};

export interface StreamCallbacks {
  onStatus?: (status: string) => void;
  onStep?: (step: {
    id: string;
    label: string;
    detail?: string;
    status: 'active' | 'done' | 'error';
  }) => void;
  onRecall?: (range: RecalledRangeMetadata) => void;
  onModelChange?: (model: string) => void;
  onImage?: (attachment: Attachment) => void;
  onToken: (accumulatedText: string) => void;
  onComplete: (finalText: string, metrics?: MessageMetrics) => void;
  onError: (errorMessage: string) => void;
}

export interface WebSourceRef {
  title: string;
  url: string;
}

function extractUrlsFromPrompt(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s<>()[\]"']+/gi) ?? [];
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const raw of matches) {
    const cleaned = raw.replace(/[.,;:!?]+$/, '');
    try {
      const parsed = new URL(cleaned);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') continue;
      const key = parsed.toString();
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(key);
      }
      if (unique.length >= 3) break;
    } catch {
      // Ignore malformed URLs
    }
  }
  return unique;
}

function parseLocalQueryOutput(rawAnswer: string): string | null {
  const withoutThink = rawAnswer
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<think>[\s\S]*$/gi, '');

  const lines = withoutThink
    .split('\n')
    .map((l) =>
      l
        .trim()
        .replace(/^[-*•\d.)]+\s+/, '')
        .replace(/^(suchbegriff|suchanfrage|query|suche)\s*:\s*/i, '')
        .replace(/^["'„“‚‘`*]+|["'„“‚‘`*]+$/g, '')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter((l) => l.length > 0 && !/^(suchbegriff|suchanfrage|query|suche)$/i.test(l));

  const candidate = (lines[0] ?? '').slice(0, 120).trim();
  if (!candidate || /^NONE\b/i.test(candidate)) {
    return null;
  }
  return candidate;
}

async function formulateLocalSearchQuery(params: {
  profile: EngineProfile;
  model: string;
  userText: string;
  localContextSnippet: string;
  hasUrls: boolean;
  signal: AbortSignal;
}): Promise<{ query: string | null; status: 'query' | 'none' | 'error' }> {
  const { profile, model, userText, localContextSnippet, hasUrls, signal } = params;
  const trimmed = userText.trim();
  if (!trimmed) return { query: null, status: 'none' };

  const lang = getCurrentAppLanguage();
  const todayStr = formatCurrentGermanDate();
  const queryPrompt = translateKey(lang, 'llm.localSearchPrompt', {
    date: todayStr,
    history: localContextSnippet ? localContextSnippet.slice(0, 900) : '-',
    query: trimmed.slice(0, 1200) + (hasUrls ? ' (NOTE: URLs already included; return NONE if no additional search needed)' : ''),
  });

  try {
    let rawAnswer = '';

    if (profile.provider === 'ollama') {
      const numCtxOption =
        profile.numCtx > 0 ? { num_ctx: profile.numCtx } : {};
      const ollamaKeepAlive = `${Math.max(1, loadCacheCompressionPrefs().ttlMinutes)}m`;

      // 1st attempt: disable reasoning tokens cleanly via think: false (supported by Ollama for Gemma4/Qwen3/DeepSeek)
      let res = await fetchTarget(
        profile,
        '/api/chat',
        'POST',
        {
          model,
          messages: [{ role: 'user', content: queryPrompt }],
          stream: false,
          think: false,
          keep_alive: ollamaKeepAlive,
          options: {
            temperature: 0,
            num_predict: 96,
            ...numCtxOption,
          },
        },
        signal
      );

      if (res.ok) {
        const data = (await res.json()) as { message?: { content?: string; thinking?: string } };
        rawAnswer = data.message?.content ?? '';
      }

      // Fallback if older Ollama rejected `think: false` or returned empty content due to reasoning
      if (!res.ok || !rawAnswer.trim()) {
        res = await fetchTarget(
          profile,
          '/api/chat',
          'POST',
          {
            model,
            messages: [{ role: 'user', content: queryPrompt }],
            stream: false,
            keep_alive: ollamaKeepAlive,
            options: {
              temperature: 0,
              num_predict: 1200,
              ...numCtxOption,
            },
          },
          signal
        );
        if (!res.ok) {
          return { query: null, status: 'error' };
        }
        const data = (await res.json()) as { message?: { content?: string; thinking?: string } };
        rawAnswer = data.message?.content?.trim() || '';
        if (!rawAnswer && data.message?.thinking) {
          // Last-resort salvage if model spent all tokens inside thinking
          rawAnswer = '';
        }
      }
    } else {
      const cleanBase = normalizeBaseUrl(profile.baseUrl);
      const chatPath = cleanBase.endsWith('/v1') ? '/chat/completions' : '/v1/chat/completions';
      const res = await fetchTarget(
        profile,
        chatPath,
        'POST',
        {
          model,
          messages: [{ role: 'user', content: queryPrompt }],
          temperature: 0,
          max_tokens: 800,
          stream: false,
        },
        signal
      );
      if (!res.ok) {
        return { query: null, status: 'error' };
      }
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      rawAnswer = data.choices?.[0]?.message?.content ?? '';
    }

    if (!rawAnswer.trim()) {
      return { query: null, status: 'error' };
    }

    const parsed = parseLocalQueryOutput(rawAnswer);
    if (!parsed) {
      return { query: null, status: 'none' };
    }
    return { query: parsed, status: 'query' };
  } catch {
    return { query: null, status: 'error' };
  }
}

async function runLocalWebResearch(params: {
  profile: EngineProfile;
  model: string;
  userText: string;
  localContextSnippet: string;
  signal: AbortSignal;
  callbacks: StreamCallbacks;
}): Promise<{ contextText: string; sources: WebSourceRef[] }> {
  const { profile, model, userText, localContextSnippet, signal, callbacks } = params;
  const urls = extractUrlsFromPrompt(userText);

  const lang = getCurrentAppLanguage();
  callbacks.onStatus?.(translateKey(lang, 'llm.statusThinkingQuery'));
  callbacks.onStep?.({
    id: 'local-query',
    label: translateKey(lang, 'llm.statusThinkingQuery'),
    status: 'active',
  });

  const queryRes = await formulateLocalSearchQuery({
    profile,
    model,
    userText,
    localContextSnippet,
    hasUrls: urls.length > 0,
    signal,
  });
  if (signal.aborted) {
    return { contextText: '', sources: [] };
  }

  const query = queryRes.query;
  const queryDetail = query
    ? translateKey(lang, 'llm.researchStepFormulate', { query })
    : urls.length > 0
    ? urls[0]
    : queryRes.status === 'error'
    ? translateKey(lang, 'llm.researchStepFailed')
    : translateKey(lang, 'llm.statusSearchSkipped');

  callbacks.onStep?.({
    id: 'local-query',
    label: query
      ? translateKey(lang, 'llm.researchStepFormulate', { query })
      : translateKey(lang, 'llm.statusSearchSkipped'),
    detail: queryDetail,
    status: queryRes.status === 'error' && urls.length === 0 ? 'error' : 'done',
  });

  if (!query && urls.length === 0) {
    return { contextText: '', sources: [] };
  }

  callbacks.onStatus?.(
    query
      ? translateKey(lang, 'llm.statusSearchingWeb', { query })
      : translateKey(lang, 'llm.statusReadingSources', { count: urls.length })
  );
  callbacks.onStep?.({
    id: 'web-grounding',
    label: query
      ? translateKey(lang, 'llm.statusSearchingWeb', { query })
      : translateKey(lang, 'llm.statusReadingSources', { count: urls.length }),
    detail: query ? `„${query}“` : urls[0],
    status: 'active',
  });

  try {
    let sources: WebSourceRef[] = [];
    let contextText = '';

    if (isNativeApp()) {
      const nativeResult = await runNativeGeminiWebResearch({
        urls,
        ...(query ? { query } : {}),
        signal,
      });
      sources = nativeResult.sources;
      contextText = nativeResult.contextText.trim();
    } else {
      const authHeaders = await getFirebaseAuthHeaders();
      const res = await fetch('/api/web/research', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          urls,
          ...(query ? { query } : {}),
        }),
        signal,
      });
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (!res.ok || !contentType.includes('application/json')) {
        callbacks.onStep?.({
          id: 'web-grounding',
          label: translateKey(lang, 'llm.researchStepFailed'),
          status: 'error',
        });
        return { contextText: '', sources: [] };
      }
      const data = (await res.json()) as {
        contextText?: string;
        sources?: WebSourceRef[];
      };
      sources = Array.isArray(data.sources) ? data.sources : [];
      contextText = (data.contextText || '').trim();
    }

    callbacks.onStep?.({
      id: 'web-grounding',
      label: translateKey(lang, 'llm.researchStepResults', { count: sources.length }),
      detail:
        sources.length > 0
          ? `${translateKey(lang, 'llm.researchStepResults', { count: sources.length })}${
              query ? ` · „${query}“` : ''
            }`
          : translateKey(lang, 'llm.statusSearchSkipped'),
      status: 'done',
    });

    return { contextText, sources };
  } catch {
    callbacks.onStep?.({
      id: 'web-grounding',
      label: translateKey(lang, 'llm.researchStepFailed'),
      status: 'error',
    });
    return { contextText: '', sources: [] };
  }
}

export function formatCurrentGermanDate(date = new Date()): string {
  const lang = getCurrentAppLanguage();
  const locale = getLanguageOption(lang).locale;
  try {
    return date.toLocaleDateString(locale, {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  } catch {
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = date.getFullYear();
    return `${day}.${month}.${year}`;
  }
}

function normalizeComparableModelName(raw?: string): string {
  const trimmed = (raw ?? '').trim();
  const colonIdx = trimmed.indexOf(':');
  if (
    colonIdx > 0 &&
    /^(gemini|openrouter|anthropic|openai|mistral):/i.test(trimmed)
  ) {
    return trimmed.slice(colonIdx + 1).trim().toLowerCase();
  }
  return trimmed.toLowerCase();
}

function detectModelHandoff(
  messages: ChatMessage[],
  currentModelName: string,
  currentProviderLabel: string
): { switched: boolean; previousProviderLabel?: string; previousModelName?: string } {
  const lastAssistantMsg = [...messages]
    .reverse()
    .find((m) => m.role === 'assistant' && !m.isError);
  if (!lastAssistantMsg) {
    return { switched: false };
  }

  const prevMeta = getProviderDisplayMeta(
    lastAssistantMsg.modelProvider,
    lastAssistantMsg.modelLabel || lastAssistantMsg.modelName || lastAssistantMsg.senderName
  );
  const prevRawModel = (lastAssistantMsg.modelName || lastAssistantMsg.modelLabel || '').trim();
  const prevNorm = normalizeComparableModelName(prevRawModel);
  const currNorm = normalizeComparableModelName(currentModelName);

  const providerChanged =
    prevMeta.label.toLowerCase() !== currentProviderLabel.toLowerCase();
  const modelChanged = Boolean(prevNorm && currNorm && prevNorm !== currNorm);

  return {
    switched: providerChanged || modelChanged,
    previousProviderLabel: prevMeta.label,
    previousModelName: prevRawModel || undefined,
  };
}

export function buildDynamicSystemPrompt(
  basePrompt: string,
  options: {
    webSearchEnabled: boolean;
    provider: ProfileProviderType;
    localWebContext?: string;
    currentModelName?: string;
    currentProviderLabel?: string;
    switchedFromOtherModel?: boolean;
  }
): string {
  const lang = getCurrentAppLanguage();
  const langOption = getLanguageOption(lang);
  const todayStr = formatCurrentGermanDate();
  const dateDirective = translateKey(lang, 'llm.sysDateDirective', { date: todayStr });
  const languageDirective = translateKey(lang, 'llm.sysLanguageDirective', {
    language: langOption.englishName,
    nativeLanguage: langOption.label,
  });

  const webDirective = options.webSearchEnabled
    ? translateKey(lang, 'llm.sysWebOnlineDirective')
    : translateKey(lang, 'llm.sysWebOfflineDirective');

  const conferenceDirective = translateKey(lang, 'llm.sysConferenceDirective');

  const modelLabel = options.currentModelName?.trim() || 'AI';
  const providerLabel = options.currentProviderLabel?.trim() || 'Matrixel';
  const currentModelDisplayName =
    providerLabel &&
    providerLabel !== 'KI' &&
    modelLabel.toLowerCase() !== providerLabel.toLowerCase()
      ? `${providerLabel} • ${modelLabel}`
      : providerLabel && providerLabel !== 'KI'
      ? providerLabel
      : modelLabel;

  const conferenceIdentityRule = `WICHTIG (Konferenz-Modus): Deine eigene Identität ist "[KI ${currentModelDisplayName}]". Im Gesprächsverlauf können auch Antworten anderer KIs (z. B. "[KI ...]:") oder verschiedener menschlicher Teilnehmer ("[Name]:") stehen. Halte dich NIEMALS für eine andere KI aus dem Verlauf! Beginne deine Antwort nicht mit dem Namen einer anderen KI.`;

  const identityDirective = options.switchedFromOtherModel
    ? `Identity: You are currently ${modelLabel} (${providerLabel}). The user just switched to you; never adopt previous models' prefixes or identities.`
    : `Identity: You are ${modelLabel} (${providerLabel}). Respond from your own perspective without adopting prefixes from earlier turns.`;

  const noPrefixDirective = translateKey(lang, 'llm.sysNoPrefixDirective');

  return [
    basePrompt.trim(),
    dateDirective,
    languageDirective,
    webDirective,
    conferenceDirective,
    conferenceIdentityRule,
    identityDirective,
    noPrefixDirective,
  ]
    .filter(Boolean)
    .join('\n\n');
}

type ProfileProviderType = EngineProfile['provider'];

export async function streamChatCompletion(params: {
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
      const extProvider = cloudTarget.provider as Exclude<CloudProviderId, 'gemini'>;
      const extModel = cloudTarget.modelId;
      const providerMeta = CLOUD_PROVIDERS.find((p) => p.id === extProvider);
      const providerLabel = providerMeta?.shortName ?? extProvider;
      const useNativeDirectExt = await shouldUseNativeDirect(extProvider);

      let pdfTextMap: Map<string, string> | undefined;
      if (
        !useNativeDirectExt &&
        extProvider !== 'anthropic' &&
        messages.some((m) => m.attachments?.some((a) => a.mimeType === 'application/pdf'))
      ) {
        callbacks.onStatus?.('PDF-Text wird für das Cloud-Modell vorbereitet…');
        callbacks.onStep?.({ id: 'pdf-extract', label: 'PDF-Text extrahieren', status: 'active' });
        pdfTextMap = await extractPdfTextsForMessages(messages);
        callbacks.onStep?.({ id: 'pdf-extract', label: 'PDF-Text extrahiert', status: 'done' });
      }

      if (isWebEnabled && lastUserMessage?.content?.trim()) {
        const urls = extractUrlsFromPrompt(lastUserMessage.content);
        const query = lastUserMessage.content.replace(/https?:\/\/\S+/gi, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
        if (urls.length > 0 || query) {
          callbacks.onStatus?.('Web-Recherche wird abgerufen…');
          callbacks.onStep?.({
            id: 'web-grounding',
            label: 'Web-Recherche läuft',
            detail: urls[0] || query.slice(0, 60),
            status: 'active',
          });
          try {
            if (useNativeDirectExt || isNativeApp()) {
              const webData = await runNativeGeminiWebResearch({
                urls,
                ...(query ? { query } : {}),
                signal,
              });
              localWebContext = webData.contextText.trim();
              localWebSources = webData.sources;
            } else {
              const authHeaders = await getFirebaseAuthHeaders();
              const webRes = await fetch('/api/web/research', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...authHeaders },
                body: JSON.stringify({ urls, ...(query ? { query } : {}) }),
                signal,
              });
              const webCt = (webRes.headers.get('content-type') || '').toLowerCase();
              if (webRes.ok && webCt.includes('application/json')) {
                const webData = (await webRes.json()) as {
                  contextText?: string;
                  sources?: WebSourceRef[];
                };
                localWebContext = (webData.contextText || '').trim();
                localWebSources = Array.isArray(webData.sources) ? webData.sources : [];
              }
            }
          } catch {
            // Non-fatal web research failure
          }
          callbacks.onStep?.({
            id: 'web-grounding',
            label: localWebContext ? 'Web-Recherche abgeschlossen' : 'Keine zusätzlichen Web-Treffer',
            detail: localWebSources.length > 0 ? `${localWebSources.length} Quellen` : undefined,
            status: 'done',
          });
        }
      }

      const lastUserId = lastUserMessage?.id;
      const payloadMessages = messages.map((m) => {
        const baseText = buildTextWithFileAttachments(m, pdfTextMap);
        const isTargetLastUser = m.role === 'user' && m.id === lastUserId;
        const contentWithWeb =
          isTargetLastUser && localWebContext
            ? `${baseText}\n\n---\n[Aktuelle Web-Informationen (durch Matrixel-App abgerufen):]\n${localWebContext}\nNutze diese geprüften Informationen direkt für deine Antwort.`
            : baseText;
        return {
          role: m.role,
          content: contentWithWeb,
          attachments: (m.attachments ?? [])
            .filter(
              (a) =>
                (a.mimeType.startsWith('image/') ||
                  (extProvider === 'anthropic' && a.mimeType === 'application/pdf')) &&
                Boolean(a.dataBase64)
            )
            .map((a) => ({
              mimeType: a.mimeType,
              data: a.dataBase64,
              name: a.name,
            })),
        };
      });

      const isPureExtImageModel = isPureImageGenerationModel(extProvider, extModel);
      const extArchiveAllowed =
        allowArchiveAccess !== false &&
        (mutableArchivedMessages.length > 0 || Boolean(onLoadArchiveMessages));
      const supportsOpenAiTools = new Set([
        'openrouter',
        'openai',
        'mistral',
        'groq',
        'xai',
        'deepseek',
      ]).has(extProvider as string);
      let toolsEnabled = supportsOpenAiTools && !isPureExtImageModel;

      const baseExtSystemPrompt = buildDynamicSystemPrompt(systemPrompt, {
        webSearchEnabled: isWebEnabled,
        provider: 'openai-compatible',
        localWebContext,
        currentModelName,
        currentProviderLabel,
        switchedFromOtherModel: handoffInfo.switched,
      });
      const effectiveExtSystemPrompt =
        toolsEnabled && !isPureExtImageModel
          ? `${baseExtSystemPrompt}\n\n${CREATE_DOCUMENT_SYSTEM_HINT}`
          : baseExtSystemPrompt;

      const extMessages: Array<{
        role: 'user' | 'assistant' | 'system' | 'tool';
        content: string;
        attachments?: Array<{ mimeType: string; data: string; name: string }>;
        tool_calls?: OpenAiToolCall[];
        reasoning_details?: unknown[];
        tool_call_id?: string;
        name?: string;
      }> = payloadMessages.map((m) => ({
        role: m.role,
        content: m.content,
        attachments: m.attachments,
      }));

      const executeRecallToolCalls = async (
        calls: OpenAiToolCall[],
        assistantDraftText: string,
        reasoningDetails?: unknown[]
      ) => {
        extMessages.push({
          role: 'assistant',
          content: assistantDraftText || '',
          tool_calls: calls,
          ...(Array.isArray(reasoningDetails) && reasoningDetails.length > 0
            ? { reasoning_details: reasoningDetails }
            : {}),
        });
        for (const tc of calls) {
          let parsedArgs: Record<string, unknown> = {};
          try {
            parsedArgs = tc.function.arguments
              ? (JSON.parse(tc.function.arguments) as Record<string, unknown>)
              : {};
          } catch {
            parsedArgs = {};
          }
          if (tc.function.name === 'recall_chat_history') {
            callbacks.onStep?.({
              id: 'memory-recall',
              label: 'Originalverlauf wird durchsucht…',
              status: 'active',
            });
            callbacks.onStatus?.('Ältere Originalnachrichten werden geladen…');
            let recallRes = resolveArchiveRecallRequest(
              mutableArchivedMessages,
              memoryBlocks,
              parsedArgs
            );
            if (!recallRes.found && onLoadArchiveMessages && !remoteArchiveFetchedInTurn) {
              remoteArchiveFetchedInTurn = true;
              try {
                const loaded = await onLoadArchiveMessages(parsedArgs);
                if (loaded.length > 0) {
                  mutableArchivedMessages = loaded;
                  recallRes = resolveArchiveRecallRequest(
                    mutableArchivedMessages,
                    memoryBlocks,
                    parsedArgs
                  );
                }
              } catch {
                // Keep local recall resolution
              }
            }
            callbacks.onStep?.({
              id: 'memory-recall',
              label: recallRes.found
                ? `Originalverlauf nachgeladen (${recallRes.reasonLabel})`
                : 'Archiv-Suche ohne Treffer',
              status: 'done',
            });
            if (recallRes.found && recallRes.recalledRange) {
              callbacks.onRecall?.(recallRes.recalledRange);
            }
            extMessages.push({
              role: 'tool',
              tool_call_id: tc.id,
              name: tc.function.name,
              content: recallRes.transcript,
            });
          } else if (tc.function.name === 'create_document') {
            callbacks.onStep?.({
              id: 'doc-create',
              label: 'Dokument wird erstellt…',
              status: 'active',
            });
            callbacks.onStatus?.('Dokument wird erstellt…');
            const docAtt = await generateDocumentAttachment(parsedArgs);
            callbacks.onImage?.(docAtt);
            callbacks.onStep?.({
              id: 'doc-create',
              label: `Dokument erstellt (${docAtt.name})`,
              status: 'done',
            });
            extMessages.push({
              role: 'tool',
              tool_call_id: tc.id,
              name: tc.function.name,
              content: `Die Datei "${docAtt.name}" (${docAtt.mimeType}) wurde erfolgreich erstellt und direkt im Chat zum Download bereitgestellt.`,
            });
          } else if (isProjectInspectorToolName(tc.function.name)) {
            let inspectorArgs: Record<string, unknown> = {};
            try {
              const rawParsed = JSON.parse(tc.function.arguments || '{}');
              if (rawParsed && typeof rawParsed === 'object') {
                inspectorArgs = rawParsed as Record<string, unknown>;
              }
            } catch {
              // ignore malformed JSON
            }
            const inspectorOut = await executeProjectInspectorTool(
              tc.function.name,
              inspectorArgs,
              callbacks
            );
            extMessages.push({
              role: 'tool',
              tool_call_id: tc.id,
              name: tc.function.name,
              content: inspectorOut,
            });
          } else {
            extMessages.push({
              role: 'tool',
              tool_call_id: tc.id,
              name: tc.function.name,
              content: 'Unbekanntes Tool.',
            });
          }
        }
      };

      const isToolUnsupportedErr = (status: number | undefined, msg: string): boolean =>
        status === 400 ||
        status === 404 ||
        status === 422 ||
        /\b(tool|tools|function|tool_choice|support)/i.test(msg);

      const inspectorAvailable =
        toolsEnabled && allowInspectorForCall ? await probeWorkbenchInspectorAvailable() : false;
      const effectiveSystemWithInspector =
        inspectorAvailable && !effectiveExtSystemPrompt.includes('search_project_code')
          ? `${effectiveExtSystemPrompt}\n\n${PROJECT_INSPECTOR_SYSTEM_HINT}`
          : effectiveExtSystemPrompt;
      const maxToolRounds = 4;
      let forceFinalAnswerOnly = false;

      for (let round = 0; round < maxToolRounds; round++) {
        const isFinalSynthesisRound = forceFinalAnswerOnly || round >= maxToolRounds - 1;
        const roundTools = toolsEnabled
          ? [
              CREATE_DOCUMENT_OPENAI_TOOL,
              ...(extArchiveAllowed ? [RECALL_CHAT_HISTORY_OPENAI_TOOL] : []),
              ...(inspectorAvailable ? PROJECT_INSPECTOR_OPENAI_TOOLS : []),
            ]
          : undefined;

        if (useNativeDirectExt) {
          try {
            const nativeRes = await streamNativeExternalCloudChat({
              provider: extProvider,
              model: extModel,
              messages: extMessages,
              systemInstruction: effectiveSystemWithInspector,
              temperature: profile.temperature,
              thinkingLevel,
              ...(typeof maxOutputTokens === 'number' ? { maxOutputTokens } : {}),
              isWebEnabled,
              localWebSources,
              hasLocalWebContext: Boolean(localWebContext),
              ...(roundTools ? { tools: roundTools } : {}),
              signal,
              callbacks,
            });
            if (nativeRes.toolCalls && nativeRes.toolCalls.length > 0 && round < maxToolRounds - 1) {
              await executeRecallToolCalls(nativeRes.toolCalls, nativeRes.assistantText ?? '');
              continue;
            }
            return;
          } catch (nativeErr: unknown) {
            if (signal.aborted) throw nativeErr;
            const status = (nativeErr as { httpStatus?: number })?.httpStatus;
            const msg = nativeErr instanceof Error ? nativeErr.message : '';
            if (roundTools && round === 0 && !accumulated.trim() && isToolUnsupportedErr(status, msg)) {
              toolsEnabled = false;
              continue;
            }
            throw nativeErr;
          }
        }

        const authHeaders = await getFirebaseAuthHeaders();
        const res = await fetch('/api/cloud/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...authHeaders },
          body: JSON.stringify({
            provider: extProvider,
            model: extModel,
            messages: extMessages,
            systemInstruction: effectiveSystemWithInspector,
            temperature: profile.temperature,
            thinkingLevel,
            ...(typeof maxOutputTokens === 'number' ? { maxOutputTokens } : {}),
            ...(roundTools
              ? {
                  tools: roundTools,
                  ...(isFinalSynthesisRound ? { toolChoice: 'none' } : {}),
                }
              : {}),
          }),
          signal,
        });

        if (!res.ok) {
          const errJson = (await res.json().catch(() => null)) as { error?: string } | null;
          const errMsg = errJson?.error || `${providerLabel} Fehler (HTTP ${res.status})`;
          if (
            roundTools &&
            round === 0 &&
            !accumulated.trim() &&
            isToolUnsupportedErr(res.status, errMsg)
          ) {
            toolsEnabled = false;
            continue;
          }
          throw new Error(errMsg);
        }

        const respContentType = (res.headers.get('content-type') || '').toLowerCase();
        if (respContentType.includes('text/html')) {
          throw new Error(
            `${providerLabel}: Server antwortete mit einer Webseite statt eines Antwort-Streams (ggf. abgelaufene Vorschau-Sitzung oder falscher Server ohne Backend).`
          );
        }

        const reader = res.body?.getReader();
        if (!reader) throw new Error(`Kein Stream von ${providerLabel} erhalten.`);

        const decoder = new TextDecoder();
        let buffer = '';
        let extUsage: { inputTokens?: number; cachedInputTokens?: number; outputTokens?: number; totalTokens?: number } | undefined;
        let receivedAnySseEvent = false;
        let receivedDoneEvent = false;
        let roundToolCalls: OpenAiToolCall[] = [];
        let roundReasoningDetails: unknown[] | undefined;
        let roundAssistantText = '';
        let sseErrorHttpStatus: number | undefined;
        let extAttachmentCount = 0;

        const processClientSseLine = (rawLine: string) => {
          const trimmed = rawLine.trim();
          if (!trimmed.startsWith('data:')) return;
          const jsonStr = trimmed.slice(5).trim();
          if (!jsonStr) return;
          let parsed: {
            status?: string;
            step?: {
              id: string;
              label: string;
              detail?: string;
              status: 'active' | 'done' | 'error';
            };
            image?: {
              id: string;
              name: string;
              mimeType: string;
              dataBase64: string;
            };
            thought?: string;
            text?: string;
            error?: string;
            httpStatus?: number;
            done?: boolean;
            toolCalls?: OpenAiToolCall[];
            reasoningDetails?: unknown[];
            usage?: { inputTokens?: number; outputTokens?: number; totalTokens?: number };
          };
          try {
            parsed = JSON.parse(jsonStr);
          } catch {
            return;
          }
          receivedAnySseEvent = true;
          if (parsed.done) receivedDoneEvent = true;
          if (parsed.error) {
            sseErrorHttpStatus = parsed.httpStatus;
            throw new Error(parsed.error);
          }
          if (Array.isArray(parsed.toolCalls) && parsed.toolCalls.length > 0) {
            roundToolCalls = parsed.toolCalls;
          }
          if (Array.isArray(parsed.reasoningDetails) && parsed.reasoningDetails.length > 0) {
            roundReasoningDetails = parsed.reasoningDetails;
          }
          if (parsed.step) callbacks.onStep?.(parsed.step);
          if (parsed.status) callbacks.onStatus?.(parsed.status);
          if (parsed.image) {
            extAttachmentCount += 1;
            if (firstTokenMs === undefined) {
              firstTokenMs = Math.round(performance.now() - startTime);
            }
            callbacks.onImage?.({
              id: parsed.image.id,
              name: parsed.image.name,
              mimeType: parsed.image.mimeType,
              dataBase64: parsed.image.dataBase64,
              ...(parsed.image.mimeType.startsWith('image/')
                ? { previewUrl: `data:${parsed.image.mimeType};base64,${parsed.image.dataBase64}` }
                : {}),
            });
          }
          if (parsed.usage) extUsage = parsed.usage;
          if (parsed.thought) {
            if (firstTokenMs === undefined) {
              firstTokenMs = Math.round(performance.now() - startTime);
            }
            if (!inThoughtBlock) {
              accumulated += '<think>\n';
              inThoughtBlock = true;
            }
            accumulated += parsed.thought;
            callbacks.onToken(accumulated);
          }
          if (parsed.text) {
            if (firstTokenMs === undefined) {
              firstTokenMs = Math.round(performance.now() - startTime);
            }
            if (inThoughtBlock) {
              accumulated += '\n</think>\n\n';
              inThoughtBlock = false;
            }
            callbacks.onStatus?.('Antwort wird geschrieben…');
            accumulated += parsed.text;
            roundAssistantText += parsed.text;
            callbacks.onToken(accumulated);
          }
        };

        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() ?? '';

            for (const line of lines) {
              processClientSseLine(line);
            }
          }
          if (buffer.trim()) {
            processClientSseLine(buffer);
          }
        } catch (sseErr: unknown) {
          if (signal.aborted) throw sseErr;
          const msg = sseErr instanceof Error ? sseErr.message : '';
          if (
            roundTools &&
            round === 0 &&
            !accumulated.trim() &&
            isToolUnsupportedErr(sseErrorHttpStatus, msg)
          ) {
            toolsEnabled = false;
            continue;
          }
          throw sseErr;
        }

        if (roundToolCalls.length > 0 && !isFinalSynthesisRound) {
          if (inThoughtBlock) {
            accumulated += '\n</think>\n\n';
            inThoughtBlock = false;
          }
          await executeRecallToolCalls(roundToolCalls, roundAssistantText, roundReasoningDetails);
          continue;
        }

        if (
          round > 0 &&
          !roundAssistantText.trim() &&
          extAttachmentCount === 0 &&
          !isFinalSynthesisRound
        ) {
          if (inThoughtBlock) {
            accumulated += '\n</think>\n\n';
            inThoughtBlock = false;
          }
          forceFinalAnswerOnly = true;
          continue;
        }

        if (inThoughtBlock) {
          accumulated += '\n</think>';
        }
        if (localWebSources.length > 0 && accumulated.trim() && !accumulated.includes('**Quellen:**')) {
          const sourceLines = localWebSources.map((s) => `- [${s.title}](${s.url})`).join('\n');
          accumulated += `\n\n**Quellen:**\n${sourceLines}`;
          callbacks.onToken(accumulated);
        }
        if (!accumulated.trim() && extAttachmentCount === 0) {
          if (round > 0 && (toolsEnabled || !forceFinalAnswerOnly)) {
            forceFinalAnswerOnly = true;
            toolsEnabled = false;
            continue;
          }
          if (!receivedAnySseEvent) {
            throw new Error(
              `${providerLabel}: Stream vom Matrixel-Server kam leer an (WLAN/Proxy/Verbindung prüfen).`
            );
          }
          if (!receivedDoneEvent) {
            throw new Error(
              `${providerLabel}: Verbindung zum Server wurde vor dem ersten Antwort-Text unterbrochen.`
            );
          }
          throw new Error(`${providerLabel} hat eine leere Antwort zurückgegeben.`);
        }

        const durationMs = Math.max(1, Math.round(performance.now() - startTime));
        const outCount = extUsage?.outputTokens;
        callbacks.onComplete(accumulated, {
          inputTokens: extUsage?.inputTokens,
          cachedInputTokens: extUsage?.cachedInputTokens,
          outputTokens: outCount,
          totalTokens: extUsage?.totalTokens,
          tokensPerSec:
            outCount && durationMs > 0
              ? Number((outCount / (durationMs / 1000)).toFixed(1))
              : undefined,
          durationMs,
          ttftMs: firstTokenMs,
          webSearchEnabled: isWebEnabled,
          groundingUsed: Boolean(localWebContext || localWebSources.length > 0),
        });
        return;
      }
    }

    if (profile.provider === 'gemini') {
      const isDirectImage =
        Boolean(forceImage) ||
        model === 'gemini-3.1-flash-lite-image' ||
        model === 'gemini-nano-banana-2.1';
      const effectiveGeminiSystemPrompt = isDirectImage
        ? systemPrompt
        : buildDynamicSystemPrompt(systemPrompt, {
            webSearchEnabled: isWebEnabled,
            provider: 'gemini',
            currentModelName,
            currentProviderLabel,
            switchedFromOtherModel: handoffInfo.switched,
          });
      const prepLabel = hasCurrentPdf
        ? 'PDF-Dokument wird für Gemini vorbereitet'
        : hasCurrentImages
        ? 'Bildanhang wird für Gemini vorbereitet'
        : `Anfrage wird für ${model} vorbereitet`;
      callbacks.onStatus?.(`${prepLabel}…`);
      callbacks.onStep?.({ id: 'prepare', label: prepLabel, status: 'done' });

      const payloadMessages = messages.map((m) => ({
        role: m.role,
        content: buildTextWithFileAttachments(m, undefined, !isDirectImage),
        attachments: (m.attachments ?? [])
          .filter(
            (a) =>
              (a.mimeType.startsWith('image/') || a.mimeType === 'application/pdf') &&
              Boolean(a.dataBase64)
          )
          .map((a) => ({
            mimeType: a.mimeType,
            data: a.dataBase64,
            name: a.name,
          })),
      }));

      // Keep all archived text & textContent files, and include newest binary files up to 18 MB
      let archivedBinaryBudget = 18 * 1024 * 1024;
      const archivedPayloadReverse = [...(archivedMessages ?? [])]
        .reverse()
        .map((m) => {
          const atts = (m.attachments ?? []).map((a) => {
            const isBinary =
              (a.mimeType.startsWith('image/') || a.mimeType === 'application/pdf') &&
              Boolean(a.dataBase64);
            let data = '';
            if (isBinary && a.dataBase64.length <= archivedBinaryBudget) {
              data = a.dataBase64;
              archivedBinaryBudget -= a.dataBase64.length;
            }
            return {
              mimeType: a.mimeType,
              data,
              name: a.name,
            };
          });
          return {
            msgIndex: m.msgIndex,
            role: m.role,
            content: buildTextWithFileAttachments(m, undefined, !isDirectImage),
            attachments: atts,
          };
        });
      const archivedPayloadMessages =
        allowArchiveAccess === false ? [] : archivedPayloadReverse.reverse();

      if (await shouldUseNativeDirect('gemini')) {
        const formatArchivedForNative = (msgs: ChatMessage[]) => {
          let budget = 18 * 1024 * 1024;
          return [...msgs]
            .reverse()
            .map((m) => {
              const atts = (m.attachments ?? []).map((a) => {
                const isBinary =
                  (a.mimeType.startsWith('image/') || a.mimeType === 'application/pdf') &&
                  Boolean(a.dataBase64);
                let data = '';
                if (isBinary && a.dataBase64.length <= budget) {
                  data = a.dataBase64;
                  budget -= a.dataBase64.length;
                }
                return { mimeType: a.mimeType, data, name: a.name };
              });
              return {
                msgIndex: m.msgIndex,
                role: m.role,
                content: buildTextWithFileAttachments(m, undefined, !isDirectImage),
                attachments: atts,
              };
            })
            .reverse();
        };

        await streamNativeGeminiChat({
          model,
          messages: payloadMessages,
          archivedMessages:
            archivedPayloadMessages.length > 0 ? archivedPayloadMessages : undefined,
          allowArchiveAccess: allowArchiveAccess !== false,
          onLoadArchiveMessages:
            allowArchiveAccess !== false && onLoadArchiveMessages
              ? async (args) => {
                  const loaded = await onLoadArchiveMessages(args);
                  return formatArchivedForNative(loaded);
                }
              : undefined,
          systemInstruction: effectiveGeminiSystemPrompt,
          thinkingLevel,
          forceImage,
          webSearchEnabled: isWebEnabled,
          projectInspectorEnabled: !isDirectImage && allowInspectorForCall,
          signal,
          callbacks,
        });
        return;
      }

      let geminiUsage: { inputTokens?: number; cachedInputTokens?: number; outputTokens?: number; thinkingTokens?: number; totalTokens?: number } | undefined;

      const readGeminiSse = async (targetModel: string) => {
        const authHeaders = await getFirebaseAuthHeaders();
        const res = await fetch('/api/gemini/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'Matrixel', ...authHeaders },
          body: JSON.stringify({
            model: targetModel,
            messages: payloadMessages,
            archivedMessages:
              archivedPayloadMessages.length > 0 ? archivedPayloadMessages : undefined,
            allowArchiveAccess: allowArchiveAccess !== false,
            systemInstruction: effectiveGeminiSystemPrompt,
            thinkingLevel,
            forceImage,
            webSearchEnabled: isWebEnabled,
            projectInspectorEnabled: !isDirectImage && allowInspectorForCall,
          }),
          signal,
        });

        if (!res.ok) {
          const errJson = (await res.json().catch(() => null)) as { error?: string } | null;
          throw new Error(errJson?.error || `Serverfehler (HTTP ${res.status})`);
        }

        const reader = res.body?.getReader();
        if (!reader) throw new Error('Kein Stream vom Server erhalten.');

        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith('data:')) continue;
            const jsonStr = trimmed.slice(5).trim();
            if (!jsonStr) continue;
            let parsed: {
              status?: string;
              step?: {
                id: string;
                label: string;
                detail?: string;
                status: 'active' | 'done' | 'error';
              };
              recalledRange?: RecalledRangeMetadata;
              model?: string;
              image?: {
                id: string;
                name: string;
                mimeType: string;
                dataBase64: string;
              };
              thought?: string;
              text?: string;
              error?: string;
              done?: boolean;
              groundingUsed?: boolean;
              usage?: { inputTokens?: number; cachedInputTokens?: number; outputTokens?: number; thinkingTokens?: number; totalTokens?: number };
            };
            try {
              parsed = JSON.parse(jsonStr);
            } catch {
              continue;
            }
            if (parsed.error) throw new Error(parsed.error);
            if (parsed.model) {
              callbacks.onModelChange?.(parsed.model);
            }
            if (parsed.recalledRange) {
              callbacks.onRecall?.(parsed.recalledRange);
            }
            if (parsed.step) {
              if (parsed.step.id === 'web-grounding' && parsed.step.status === 'done') {
                geminiGroundingUsed = true;
              }
              callbacks.onStep?.(parsed.step);
            }
            if (parsed.status) {
              callbacks.onStatus?.(parsed.status);
            }
            if (parsed.image) {
              generatedImageCount += 1;
              if (firstTokenMs === undefined) {
                firstTokenMs = Math.round(performance.now() - startTime);
              }
              callbacks.onImage?.({
                id: parsed.image.id,
                name: parsed.image.name,
                mimeType: parsed.image.mimeType,
                dataBase64: parsed.image.dataBase64,
                ...(parsed.image.mimeType.startsWith('image/')
                  ? { previewUrl: `data:${parsed.image.mimeType};base64,${parsed.image.dataBase64}` }
                  : {}),
              });
            }
            if (parsed.groundingUsed) {
              geminiGroundingUsed = true;
            }
            if (parsed.usage) {
              geminiUsage = parsed.usage;
            }
            if (parsed.thought) {
              if (firstTokenMs === undefined) {
                firstTokenMs = Math.round(performance.now() - startTime);
              }
              if (!inThoughtBlock) {
                accumulated += '<think>\n';
                inThoughtBlock = true;
              }
              accumulated += parsed.thought;
              callbacks.onToken(accumulated);
            }
            if (parsed.text) {
              if (firstTokenMs === undefined) {
                firstTokenMs = Math.round(performance.now() - startTime);
              }
              if (inThoughtBlock) {
                accumulated += '\n</think>\n\n';
                inThoughtBlock = false;
              }
              callbacks.onStatus?.('Antwort wird geschrieben…');
              accumulated += parsed.text;
              callbacks.onToken(accumulated);
            }
          }
        }
      };

      try {
        await readGeminiSse(model);
      } catch (streamErr: unknown) {
        if (signal.aborted) throw streamErr;
        const msg = streamErr instanceof Error ? streamErr.message.toLowerCase() : '';
        const isStreamDrop =
          msg.includes('input stream') ||
          msg.includes('chunked') ||
          msg.includes('network') ||
          msg.includes('terminated');

        if (accumulated.trim().length > 0 && isStreamDrop) {
          // Preserve partial answer instead of discarding it on tail stream close
        } else if (isStreamDrop && !accumulated.trim()) {
          const retryModel =
            model === 'gemini-4-hydrogen' ? 'gemini-3.1-flash-lite' : model;
          if (retryModel !== model) {
            callbacks.onModelChange?.(retryModel);
            callbacks.onStatus?.(
              `Stream unterbrochen – verbinde direkt mit ${retryModel} neu…`
            );
            callbacks.onStep?.({
              id: 'retry',
              label: `Neuverbindung mit ${retryModel}`,
              status: 'active',
            });
          } else {
            callbacks.onStatus?.('Verbindung unterbrochen – verbinde neu…');
            callbacks.onStep?.({
              id: 'retry',
              label: 'Verbindung wird wiederhergestellt',
              status: 'active',
            });
          }
          accumulated = '';
          inThoughtBlock = false;
          await readGeminiSse(retryModel);
        } else {
          throw streamErr;
        }
      }

      if (inThoughtBlock) {
        accumulated += '\n</think>';
      }

      if (!accumulated.trim() && generatedImageCount === 0) {
        throw new Error('Das Modell hat eine leere Antwort zurückgegeben.');
      }

      const durationMs = Math.max(1, Math.round(performance.now() - startTime));
      const outCount = geminiUsage?.outputTokens;
      callbacks.onComplete(accumulated, {
        inputTokens: geminiUsage?.inputTokens,
        cachedInputTokens: geminiUsage?.cachedInputTokens,
        outputTokens: outCount,
        thinkingTokens: geminiUsage?.thinkingTokens,
        totalTokens: geminiUsage?.totalTokens,
        tokensPerSec:
          outCount && durationMs > 0
            ? Number((outCount / (durationMs / 1000)).toFixed(1))
            : undefined,
        durationMs,
        ttftMs: firstTokenMs,
        ...(isDirectImage
          ? {}
          : {
              webSearchEnabled: isWebEnabled,
              groundingUsed: geminiGroundingUsed,
            }),
      });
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

    if (profile.provider === 'ollama') {
      type OllamaToolCall = {
        function?: { name?: string; arguments?: Record<string, unknown> | string };
      };
      const ollamaInspectorAvailable = allowInspectorForCall
        ? await probeWorkbenchInspectorAvailable()
        : false;
      const ollamaSystemContent =
        ollamaInspectorAvailable && !effectiveLocalSystemPrompt.includes('search_project_code')
          ? `${effectiveLocalSystemPrompt.trim()}\n\n${PROJECT_INSPECTOR_SYSTEM_HINT}`.trim()
          : effectiveLocalSystemPrompt.trim();

      const ollamaMessages: Array<{
        role: 'system' | 'user' | 'assistant' | 'tool';
        content: string;
        images?: string[];
        tool_calls?: OllamaToolCall[];
        tool_name?: string;
      }> = [];

      if (ollamaSystemContent) {
        ollamaMessages.push({ role: 'system', content: ollamaSystemContent });
      }

      for (const m of messages) {
        const images = (m.attachments ?? [])
          .filter((a) => a.mimeType.startsWith('image/') && a.dataBase64)
          .map((a) => a.dataBase64);
        const baseContent = buildTextWithFileAttachments(m, pdfTextMap);
        const isTargetLastUser = m.role === 'user' && m.id === lastUserMessageId;
        ollamaMessages.push({
          role: m.role,
          content: appendLocalWebContext(baseContent, isTargetLastUser),
          ...(images.length > 0 ? { images } : {}),
        });
      }

      let ollamaToolsEnabled = ollamaInspectorAvailable;
      const maxOllamaRounds = ollamaInspectorAvailable ? 4 : 1;
      let metrics: MessageMetrics | undefined;
      let startedLocalWriting = false;
      let doneReason: string | undefined;

      for (let ollamaRound = 0; ollamaRound < maxOllamaRounds; ollamaRound++) {
        if (signal.aborted) break;
        const useOllamaTools = ollamaToolsEnabled && ollamaRound < maxOllamaRounds - 1;
        const res = await fetchTarget(
          profile,
          '/api/chat',
          'POST',
          {
            model,
            messages: ollamaMessages,
            stream: true,
            ...(useOllamaTools ? { tools: PROJECT_INSPECTOR_OPENAI_TOOLS } : {}),
            keep_alive: `${Math.max(1, loadCacheCompressionPrefs().ttlMinutes)}m`,
            options: {
              temperature: profile.temperature,
              ...(profile.numCtx > 0 ? { num_ctx: profile.numCtx } : {}),
            },
          },
          signal
        );

        if (!res.ok) {
          const errText = await res.text().catch(() => '');
          if (
            useOllamaTools &&
            ollamaRound === 0 &&
            !accumulated.trim() &&
            (res.status === 400 || /\b(tool|tools|function|support)/i.test(errText))
          ) {
            ollamaToolsEnabled = false;
            ollamaRound = -1;
            continue;
          }
          throw new Error(`Ollama Fehler (HTTP ${res.status}): ${errText.slice(0, 240)}`);
        }

        const reader = res.body?.getReader();
        if (!reader) throw new Error('Kein Stream von Ollama erhalten.');

        const decoder = new TextDecoder();
        let buffer = '';
        let roundOllamaContent = '';
        const roundOllamaToolCalls: OllamaToolCall[] = [];

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed) continue;
            const chunk = JSON.parse(trimmed) as {
              message?: {
                content?: string;
                thinking?: string;
                tool_calls?: OllamaToolCall[];
              };
              done?: boolean;
              done_reason?: string;
              error?: string;
              eval_count?: number;
              eval_duration?: number;
              prompt_eval_count?: number;
            };
            if (chunk.error) throw new Error(chunk.error);
            if (Array.isArray(chunk.message?.tool_calls)) {
              roundOllamaToolCalls.push(...chunk.message.tool_calls);
            }
            if (chunk.message?.content) {
              roundOllamaContent += chunk.message.content;
            }
          if (chunk.message?.thinking) {
            if (firstTokenMs === undefined) {
              firstTokenMs = Math.round(performance.now() - startTime);
            }
            if (!inThoughtBlock) {
              accumulated += '<think>\n';
              inThoughtBlock = true;
              callbacks.onStep?.({
                id: 'local-wait',
                label: `${model} verarbeitet Anfrage`,
                status: 'done',
              });
              callbacks.onStep?.({
                id: 'local-think',
                label: 'Modell denkt nach',
                status: 'active',
              });
              callbacks.onStatus?.('Modell denkt nach…');
            }
            accumulated += chunk.message.thinking;
            callbacks.onToken(accumulated);
          }
          if (chunk.message?.content) {
            if (firstTokenMs === undefined) {
              firstTokenMs = Math.round(performance.now() - startTime);
            }
            if (inThoughtBlock) {
              accumulated += '\n</think>\n\n';
              inThoughtBlock = false;
              callbacks.onStep?.({
                id: 'local-think',
                label: 'Modell denkt nach',
                status: 'done',
              });
            }
            if (!startedLocalWriting) {
              startedLocalWriting = true;
              callbacks.onStep?.({
                id: 'local-wait',
                label: `${model} verarbeitet Anfrage`,
                status: 'done',
              });
              callbacks.onStep?.({
                id: 'local-write',
                label: 'Antwort wird geschrieben',
                status: 'active',
              });
              callbacks.onStatus?.('Antwort wird geschrieben…');
            }
            accumulated += chunk.message.content;
            callbacks.onToken(accumulated);
          }
          if (chunk.done) {
            doneReason = chunk.done_reason;
            const tps =
              chunk.eval_count && chunk.eval_duration
                ? Number((chunk.eval_count / (chunk.eval_duration / 1e9)).toFixed(1))
                : undefined;
            const inputTokens = chunk.prompt_eval_count;
            const outputTokens = chunk.eval_count;
            metrics = {
              inputTokens,
              outputTokens,
              tokensPerSec: tps,
              totalTokens:
                inputTokens !== undefined || outputTokens !== undefined
                  ? (inputTokens ?? 0) + (outputTokens ?? 0)
                  : undefined,
              durationMs: Math.max(1, Math.round(performance.now() - startTime)),
              ttftMs: firstTokenMs,
            };
          }
        }
        }

        const ollamaInspectorCalls = roundOllamaToolCalls.filter((tc) =>
          isProjectInspectorToolName(tc.function?.name || '')
        );
        if (
          ollamaInspectorCalls.length > 0 &&
          ollamaRound < maxOllamaRounds - 1 &&
          !signal.aborted
        ) {
          if (inThoughtBlock) {
            accumulated += '\n</think>\n\n';
            inThoughtBlock = false;
          }
          ollamaMessages.push({
            role: 'assistant',
            content: roundOllamaContent,
            tool_calls: roundOllamaToolCalls,
          });
          for (const tc of ollamaInspectorCalls) {
            const fnName = tc.function?.name || '';
            let parsedArgs: Record<string, unknown> = {};
            const rawArgs = tc.function?.arguments;
            if (typeof rawArgs === 'string') {
              try {
                parsedArgs = JSON.parse(rawArgs) as Record<string, unknown>;
              } catch {
                parsedArgs = {};
              }
            } else if (rawArgs && typeof rawArgs === 'object') {
              parsedArgs = rawArgs;
            }
            const toolOut = await executeProjectInspectorTool(fnName, parsedArgs, {
              onStatus: callbacks.onStatus,
              onStep: callbacks.onStep,
            });
            ollamaMessages.push({
              role: 'tool',
              tool_name: fnName,
              content: toolOut,
            });
          }
          continue;
        }
        break;
      }

      if (inThoughtBlock) {
        accumulated += '\n</think>';
        inThoughtBlock = false;
        if (!startedLocalWriting) {
          if (doneReason === 'length') {
            const limitText =
              profile.numCtx > 0
                ? `${profile.numCtx.toLocaleString('de-DE')} Tokens`
                : 'Modelfile-Limit';
            accumulated += `\n\n⚠️ *Die Antwort wurde während des Nachdenkens beendet, weil das Kontextfenster (${limitText}) voll war. Tipp: Stelle in den Einstellungen das Kontextfenster auf „Modell-Standard“ oder 32.768 Tokens bzw. starte einen neuen Chat.*`;
          } else {
            accumulated +=
              '\n\n⚠️ *Das Modell hat nur einen Gedankengang erzeugt und danach keine finale Antwort ausgegeben.*';
          }
        }
      }

      if (localWebSources.length > 0 && accumulated.trim() && !accumulated.includes('**Quellen:**')) {
        const sourceLines = localWebSources
          .map((s) => `- [${s.title}](${s.url})`)
          .join('\n');
        accumulated += `\n\n**Quellen:**\n${sourceLines}`;
        callbacks.onToken(accumulated);
      }

      callbacks.onComplete(accumulated, {
        ...(metrics ?? {
          durationMs: Math.max(1, Math.round(performance.now() - startTime)),
          ttftMs: firstTokenMs,
        }),
        webSearchEnabled: isWebEnabled,
        groundingUsed: Boolean(localWebContext || localWebSources.length > 0),
      });
      return;
    }

    // OpenAI-compatible (LM Studio, llama.cpp server, LocalAI, Termux)
    const openAiMessages: Array<{
      role: 'system' | 'user' | 'assistant' | 'tool';
      content:
        | string
        | Array<{ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }>;
      tool_calls?: OpenAiToolCall[];
      tool_call_id?: string;
      name?: string;
    }> = [];

    const compatInspectorAvailable = allowInspectorForCall
      ? await probeWorkbenchInspectorAvailable()
      : false;
    const compatSystemPrompt =
      compatInspectorAvailable && !effectiveLocalSystemPrompt.includes('search_project_code')
        ? `${effectiveLocalSystemPrompt.trim()}\n\n${PROJECT_INSPECTOR_SYSTEM_HINT}`.trim()
        : effectiveLocalSystemPrompt.trim();
    if (compatSystemPrompt) {
      openAiMessages.push({ role: 'system', content: compatSystemPrompt });
    }

    for (const m of messages) {
      const imageAtts = (m.attachments ?? []).filter(
        (a) => a.mimeType.startsWith('image/') && a.dataBase64
      );
      const baseBody = buildTextWithFileAttachments(m, pdfTextMap);
      const isTargetLastUser = m.role === 'user' && m.id === lastUserMessageId;
      const textBody = appendLocalWebContext(baseBody, isTargetLastUser);
      if (imageAtts.length > 0 && m.role === 'user') {
        openAiMessages.push({
          role: 'user',
          content: [
            ...imageAtts.map((img) => ({
              type: 'image_url' as const,
              image_url: { url: `data:${img.mimeType};base64,${img.dataBase64}` },
            })),
            { type: 'text' as const, text: textBody || 'Beschreibe dieses Bild.' },
          ],
        });
      } else {
        openAiMessages.push({ role: m.role, content: textBody });
      }
    }

    const cleanBase = normalizeBaseUrl(profile.baseUrl);
    const chatPath = cleanBase.endsWith('/v1') ? '/chat/completions' : '/v1/chat/completions';

    const localRecallEnabled =
      allowArchiveAccess !== false &&
      (mutableArchivedMessages.length > 0 || Boolean(onLoadArchiveMessages));
    let localToolsEnabled = localRecallEnabled || compatInspectorAvailable;
    const maxCompatRounds = 4;
    let tokenApprox = 0;
    let startedOpenAiWriting = false;
    let openAiUsage: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } } | undefined;

    for (let round = 0; round < maxCompatRounds; round++) {
      const activeToolDefs = [
        ...(localRecallEnabled ? [RECALL_CHAT_HISTORY_OPENAI_TOOL] : []),
        ...(compatInspectorAvailable ? PROJECT_INSPECTOR_OPENAI_TOOLS : []),
      ];
      const roundTools =
        localToolsEnabled && round < maxCompatRounds - 1 && activeToolDefs.length > 0
          ? activeToolDefs
          : undefined;

      const res = await fetchTarget(
        profile,
        chatPath,
        'POST',
        {
          model,
          messages: openAiMessages,
          temperature: profile.temperature,
          stream: true,
          stream_options: { include_usage: true },
          ...(roundTools ? { tools: roundTools, tool_choice: 'auto' } : {}),
        },
        signal
      );

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        if (
          roundTools &&
          round === 0 &&
          !accumulated.trim() &&
          (res.status === 400 ||
            res.status === 404 ||
            res.status === 422 ||
            /\b(tool|tools|function|tool_choice|support)/i.test(errText))
        ) {
          localToolsEnabled = false;
          continue;
        }
        throw new Error(`Lokaler Server Fehler (HTTP ${res.status}): ${errText.slice(0, 240)}`);
      }

      const reader = res.body?.getReader();
      if (!reader) throw new Error('Kein Stream vom lokalen Server erhalten.');

      const decoder = new TextDecoder();
      let buffer = '';
      let roundAssistantText = '';
      const roundToolCallsMap = new Map<number, OpenAiToolCall>();

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data:')) continue;
          const payload = trimmed.slice(5).trim();
          if (payload === '[DONE]') continue;
          try {
            const parsed = JSON.parse(payload) as {
              choices?: Array<{
                delta?: {
                  content?: string;
                  reasoning_content?: string;
                  tool_calls?: Array<{
                    index?: number;
                    id?: string;
                    function?: { name?: string; arguments?: string };
                  }>;
                };
              }>;
              usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
              error?: { message?: string };
            };
            if (parsed.error?.message) throw new Error(parsed.error.message);
            if (parsed.usage) {
              openAiUsage = parsed.usage;
            }
            const rawToolCalls = parsed.choices?.[0]?.delta?.tool_calls;
            if (Array.isArray(rawToolCalls)) {
              for (let i = 0; i < rawToolCalls.length; i++) {
                const tc = rawToolCalls[i];
                const idx = typeof tc.index === 'number' ? tc.index : i;
                const existing = roundToolCallsMap.get(idx) ?? {
                  id: tc.id || `call_${idx}`,
                  type: 'function' as const,
                  function: { name: '', arguments: '' },
                };
                if (tc.id) existing.id = tc.id;
                if (tc.function?.name) existing.function.name += tc.function.name;
                if (tc.function?.arguments) existing.function.arguments += tc.function.arguments;
                roundToolCallsMap.set(idx, existing);
              }
            }
            const reasoningDelta = parsed.choices?.[0]?.delta?.reasoning_content;
            if (reasoningDelta) {
              if (firstTokenMs === undefined) {
                firstTokenMs = Math.round(performance.now() - startTime);
              }
              if (!inThoughtBlock) {
                accumulated += '<think>\n';
                inThoughtBlock = true;
                callbacks.onStep?.({
                  id: 'local-wait',
                  label: `${model} verarbeitet Anfrage`,
                  status: 'done',
                });
                callbacks.onStep?.({
                  id: 'local-think',
                  label: 'Modell denkt nach',
                  status: 'active',
                });
                callbacks.onStatus?.('Modell denkt nach…');
              }
              accumulated += reasoningDelta;
              callbacks.onToken(accumulated);
            }
            const delta = parsed.choices?.[0]?.delta?.content;
            if (delta) {
              if (firstTokenMs === undefined) {
                firstTokenMs = Math.round(performance.now() - startTime);
              }
              if (inThoughtBlock) {
                accumulated += '\n</think>\n\n';
                inThoughtBlock = false;
                callbacks.onStep?.({
                  id: 'local-think',
                  label: 'Modell denkt nach',
                  status: 'done',
                });
              }
              if (!startedOpenAiWriting) {
                startedOpenAiWriting = true;
                callbacks.onStep?.({
                  id: 'local-wait',
                  label: `${model} verarbeitet Anfrage`,
                  status: 'done',
                });
                callbacks.onStep?.({
                  id: 'local-write',
                  label: 'Antwort wird geschrieben',
                  status: 'active',
                });
                callbacks.onStatus?.('Antwort wird geschrieben…');
              }
              tokenApprox += 1;
              accumulated += delta;
              roundAssistantText += delta;
              callbacks.onToken(accumulated);
            }
          } catch (parseErr) {
            if (parseErr instanceof Error && parseErr.message && !parseErr.message.includes('JSON')) {
              throw parseErr;
            }
          }
        }
      }

      const collectedRoundTools = Array.from(roundToolCallsMap.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([, tc]) => tc)
        .filter((tc) => Boolean(tc.function.name));

      if (collectedRoundTools.length > 0 && round < maxCompatRounds - 1) {
        if (inThoughtBlock) {
          accumulated += '\n</think>\n\n';
          inThoughtBlock = false;
        }
        openAiMessages.push({
          role: 'assistant',
          content: roundAssistantText || '',
          tool_calls: collectedRoundTools,
        });
        for (const tc of collectedRoundTools) {
          let parsedArgs: Record<string, unknown> = {};
          try {
            parsedArgs = tc.function.arguments
              ? (JSON.parse(tc.function.arguments) as Record<string, unknown>)
              : {};
          } catch {
            parsedArgs = {};
          }
          if (tc.function.name === 'recall_chat_history') {
            callbacks.onStep?.({
              id: 'memory-recall',
              label: 'Originalverlauf wird durchsucht…',
              status: 'active',
            });
            let recallRes = resolveArchiveRecallRequest(
              mutableArchivedMessages,
              memoryBlocks,
              parsedArgs
            );
            if (!recallRes.found && onLoadArchiveMessages && !remoteArchiveFetchedInTurn) {
              remoteArchiveFetchedInTurn = true;
              try {
                const loaded = await onLoadArchiveMessages(parsedArgs);
                if (loaded.length > 0) {
                  mutableArchivedMessages = loaded;
                  recallRes = resolveArchiveRecallRequest(
                    mutableArchivedMessages,
                    memoryBlocks,
                    parsedArgs
                  );
                }
              } catch {
                // Keep local recall resolution
              }
            }
            callbacks.onStep?.({
              id: 'memory-recall',
              label: recallRes.found
                ? `Originalverlauf nachgeladen (${recallRes.reasonLabel})`
                : 'Archiv-Suche ohne Treffer',
              status: 'done',
            });
            if (recallRes.found && recallRes.recalledRange) {
              callbacks.onRecall?.(recallRes.recalledRange);
            }
            openAiMessages.push({
              role: 'tool',
              tool_call_id: tc.id,
              name: tc.function.name,
              content: recallRes.transcript,
            });
          } else if (isProjectInspectorToolName(tc.function.name)) {
            const inspectorOut = await executeProjectInspectorTool(tc.function.name, parsedArgs, {
              onStatus: callbacks.onStatus,
              onStep: callbacks.onStep,
            });
            openAiMessages.push({
              role: 'tool',
              tool_call_id: tc.id,
              name: tc.function.name,
              content: inspectorOut,
            });
          } else {
            openAiMessages.push({
              role: 'tool',
              tool_call_id: tc.id,
              name: tc.function.name,
              content: 'Unbekanntes Tool.',
            });
          }
        }
        continue;
      }

      break;
    }

    if (inThoughtBlock) {
      accumulated += '\n</think>';
      inThoughtBlock = false;
    }

    if (localWebSources.length > 0 && accumulated.trim() && !accumulated.includes('**Quellen:**')) {
      const sourceLines = localWebSources
        .map((s) => `- [${s.title}](${s.url})`)
        .join('\n');
      accumulated += `\n\n**Quellen:**\n${sourceLines}`;
      callbacks.onToken(accumulated);
    }

    const elapsedMs = Math.max(1, Math.round(performance.now() - startTime));
    const finalOutputTokens = openAiUsage?.completion_tokens;
    const speedBase = finalOutputTokens ?? (tokenApprox > 3 ? tokenApprox : undefined);
    callbacks.onComplete(accumulated, {
      inputTokens: openAiUsage?.prompt_tokens,
      cachedInputTokens: openAiUsage?.prompt_tokens_details?.cached_tokens || undefined,
      outputTokens: finalOutputTokens,
      totalTokens: openAiUsage?.total_tokens,
      tokensPerSec:
        speedBase !== undefined
          ? Number((speedBase / (elapsedMs / 1000)).toFixed(1))
          : undefined,
      durationMs: elapsedMs,
      ttftMs: firstTokenMs,
      webSearchEnabled: isWebEnabled,
      groundingUsed: Boolean(localWebContext || localWebSources.length > 0),
    });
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
