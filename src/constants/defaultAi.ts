import { getCloudModelCatalogItem, parseCloudModelKey } from '../services/llmClient';
import { translateGlobal } from '../i18n/LanguageContext';
import type { CustomCloudModelEntry, EngineProfile } from '../types/chat';

export const DEFAULT_AI_STORAGE_KEYS = {
  provider: 'matrixel_default_provider',
  model: 'matrixel_default_model',
} as const;

export interface DefaultAiConfig {
  providerId: string;
  model: string;
}

export function normalizeDefaultAiModel(providerId: string, model: string): string {
  const trimmed = model.trim();
  if (!trimmed) return '';
  if (providerId === 'gemini-cloud' || providerId === 'gemini') {
    return parseCloudModelKey(trimmed).qualifiedKey;
  }
  return trimmed;
}

export function loadDefaultAi(): DefaultAiConfig | null {
  if (typeof window === 'undefined') return null;
  try {
    const rawProvider = window.localStorage.getItem(DEFAULT_AI_STORAGE_KEYS.provider)?.trim();
    const rawModel = window.localStorage.getItem(DEFAULT_AI_STORAGE_KEYS.model)?.trim();
    if (!rawProvider || !rawModel) return null;
    const providerId =
      rawProvider === 'gemini'
        ? 'gemini-cloud'
        : rawProvider === 'ollama'
        ? 'ollama-local'
        : rawProvider === 'openai-compatible'
        ? 'openai-local'
        : rawProvider;
    const model = normalizeDefaultAiModel(providerId, rawModel);
    if (!model) return null;
    return { providerId, model };
  } catch {
    return null;
  }
}

export function saveDefaultAi(providerId: string, model: string): DefaultAiConfig | null {
  const cleanProvider = providerId.trim();
  const cleanModel = normalizeDefaultAiModel(cleanProvider, model);
  if (!cleanProvider || !cleanModel) return null;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(DEFAULT_AI_STORAGE_KEYS.provider, cleanProvider);
      window.localStorage.setItem(DEFAULT_AI_STORAGE_KEYS.model, cleanModel);
      window.dispatchEvent(new CustomEvent('matrixel:default-ai-changed'));
    } catch {
      // Ignore storage quota errors
    }
  }
  return { providerId: cleanProvider, model: cleanModel };
}

export function clearDefaultAi(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(DEFAULT_AI_STORAGE_KEYS.provider);
    window.localStorage.removeItem(DEFAULT_AI_STORAGE_KEYS.model);
      window.dispatchEvent(new CustomEvent('matrixel:default-ai-changed'));
  } catch {
    // Ignore storage errors
  }
}

export function isSameDefaultAi(
  config: DefaultAiConfig | null | undefined,
  providerId: string,
  model: string
): boolean {
  if (!config) return false;
  if (config.providerId !== providerId) return false;
  return (
    normalizeDefaultAiModel(config.providerId, config.model) ===
    normalizeDefaultAiModel(providerId, model)
  );
}

export function formatDefaultAiDisplay(
  config: DefaultAiConfig | null | undefined,
  profiles: EngineProfile[],
  customCloudModels?: CustomCloudModelEntry[]
): string | null {
  if (!config) return null;
  const profile =
    profiles.find((p) => p.id === config.providerId || p.provider === config.providerId) ??
    profiles[0];
  if (!profile) return config.model;
  if (profile.provider === 'gemini') {
    const meta = getCloudModelCatalogItem(config.model, customCloudModels);
    return meta.providerLabel
      ? `${meta.providerLabel} · ${meta.name}`
      : `${translateGlobal('common.cloudAi')} · ${meta.name}`;
  }
  const localizedProfileName =
    profile.provider === 'ollama' ? translateGlobal('common.ollamaLocal') : profile.name;
  return `${localizedProfileName.replace(/(\s*\((?:Lokal|Local)\))+$/i, ' (Lokal)')} · ${config.model}`;
}
