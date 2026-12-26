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
  clearDefaultAi,
  isSameDefaultAi,
  loadDefaultAi,
  normalizeDefaultAiModel,
  saveDefaultAi,
  type DefaultAiConfig,
} from '../constants/defaultAi';
import { translateGlobal, useTranslation } from '../i18n/LanguageContext';
import { modelRegistry } from '../core/models/ModelRegistry';
import { defaultKiOrchesterRegistry } from '../core/orchester/KiOrchesterRegistry';

export function mapFirebaseUserToCloudUser(user: FirebaseUser | null): CloudUser | null {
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

export const STORAGE_KEYS = {
  conversations: 'lumina.conversations.v1',
  profiles: 'lumina.profiles.v1',
  settings: 'lumina.settings.v1',
  deviceChatConfigs: 'matrixel.deviceChatConfigs.v1',
};

export interface DeviceChatConfig {
  profileId?: string;
  modelOverride?: string;
  temperatureOverride?: number;
  numCtxOverride?: number;
  thinkingMode?: ThinkingMode;
}

export function loadDeviceChatConfigs(): Record<string, DeviceChatConfig> {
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

export function saveDeviceChatConfigs(map: Record<string, DeviceChatConfig>): void {
  try {
    localStorage.setItem(STORAGE_KEYS.deviceChatConfigs, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  palette: 'ocean',
  uiMode: 'full',
  uiZoom: 100,
  thinkingLevel: 'MEDIUM',
  thinkingMode: 'auto',
  utilityModel: 'gemini-3.1-flash-lite',
  systemPrompt:
    'Du bist Matrixel, ein präziser, hilfsbereiter KI-Assistent. Antworte klar, strukturiert und auf Deutsch, sofern der Nutzer keine andere Sprache verwendet.',
  activeProfileId: 'gemini-cloud',
  autoSpeak: false,
  audioGreetingEnabled: true,
  syncMode: 'auto',
};

export function safeLoadJSON<T>(key: string, fallback: T): T {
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

export function makeTitleFromPrompt(
  text: string,
  fallbackTitle = translateGlobal('common.untitled')
): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return fallbackTitle;
  return clean.length > 42 ? `${clean.slice(0, 42)}…` : clean;
}

export interface DraftChatConfig {
  profileId?: string;
  modelOverride?: string;
  temperatureOverride?: number;
  numCtxOverride?: number;
  thinkingMode?: ThinkingMode;
}

export function buildDraftConfigFromDefaultAi(
  profilesList: EngineProfile[],
  savedDefault: DefaultAiConfig | null = loadDefaultAi()
): DraftChatConfig | null {
  const orchRaw =
    defaultKiOrchesterRegistry.gibEffektivesModell('st.chat.haupt') ||
    defaultKiOrchesterRegistry.gibEffektivesModell('hb.dirigent') ||
    '';
  if (orchRaw && orchRaw !== 'auto') {
    const entry = modelRegistry.resolveEntry(orchRaw);
    if (entry) {
      const orchProf = profilesList.find((p) => p.id === entry.profileId || p.provider === entry.providerId);
      if (orchProf) {
        const defs = getModelDefaults(orchProf, entry.selectModelId);
        return {
          profileId: orchProf.id,
          modelOverride: entry.selectModelId,
          temperatureOverride: defs.temperature,
          numCtxOverride: defs.numCtx,
          ...(defs.thinkingMode ? { thinkingMode: defs.thinkingMode } : {}),
        };
      }
    }
  }

  if (!savedDefault) return null;
  const resolvedEntry = modelRegistry.resolveEntry(savedDefault.model);
  const effectiveProviderId = resolvedEntry?.profileId || savedDefault.providerId;
  const effectiveModelId = resolvedEntry?.selectModelId || savedDefault.model;
  const target = profilesList.find(
    (p) => p.id === effectiveProviderId || p.provider === effectiveProviderId
  );
  if (!target) return null;
  const defs = getModelDefaults(target, effectiveModelId);
  return {
    profileId: target.id,
    modelOverride: effectiveModelId,
    temperatureOverride: defs.temperature,
    numCtxOverride: defs.numCtx,
    ...(defs.thinkingMode ? { thinkingMode: defs.thinkingMode } : {}),
  };
}

export const NO_AI_PROFILE: EngineProfile = {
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

export function isNoAiConfig(profileId?: string | null, model?: string | null): boolean {
  return profileId === 'none' || model === 'none';
}

export const LAST_ACTIVE_AI_KEYS = {
  provider: 'matrixel.lastActiveProvider',
  model: 'matrixel.lastActiveModel',
} as const;

