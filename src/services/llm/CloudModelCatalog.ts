import { defaultModelCapabilityRegistry } from '../../core/models/ModelCapabilityRegistry';
import type {
  CloudProviderId,
  CloudProvidersHealth,
  CustomCloudModelEntry,
  EngineProfile,
  ModelParameterDefaults,
  ThinkingMode,
} from '../../types/chat';
import {
  ALL_CURATED_CLOUD_MODELS,
  CLOUD_PROVIDERS,
  CONTEXT_WINDOW_OPTIONS,
  DEFAULT_ENABLED_CLOUD_MODELS,
  type GeminiCloudModelOption,
} from './cloudModelCatalogData';

const EXTERNAL_PROVIDER_PREFIXES = ['openai', 'anthropic', 'openrouter', 'mistral', 'gemini'] as const;

export interface ParsedCloudModelKey {
  provider: CloudProviderId;
  modelId: string;
  qualifiedKey: string;
}

/**
 * OOP-Katalog für Cloud-Modelle, Provider-Metadaten, Key-Normalisierung & Modell-Defaults.
 */
export class CloudModelCatalog {
  public parseKey(rawKey: string): ParsedCloudModelKey {
    const trimmed = (
      typeof rawKey === 'string'
        ? rawKey
        : String((rawKey as { id?: unknown })?.id ?? rawKey ?? '')
    ).trim();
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

  public toKey(provider: CloudProviderId, modelId: string): string {
    const clean = modelId.trim();
    if (provider === 'gemini') return clean;
    return `${provider}:${clean}`;
  }

  public isProviderConfigured(health: CloudProvidersHealth, provider: CloudProviderId): boolean {
    const meta = CLOUD_PROVIDERS.find((p) => p.id === provider);
    if (!meta) return false;
    return Boolean(health[meta.healthKey]);
  }

  public getCatalogItem(
    rawKey: string,
    customCloudModels?: CustomCloudModelEntry[]
  ): GeminiCloudModelOption {
    const parsed = this.parseKey(rawKey);
    const curated = ALL_CURATED_CLOUD_MODELS.find(
      (m) => m.id === parsed.qualifiedKey || m.id === (typeof rawKey === 'string' ? rawKey.trim() : '')
    );
    if (curated) return curated;

    const custom = customCloudModels?.find(
      (c) => this.toKey(c.provider, c.modelId) === parsed.qualifiedKey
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
    const resolvedCaps = defaultModelCapabilityRegistry.resolve(parsed.provider, parsed.modelId);
    const supportsThinking =
      resolvedCaps.source === 'provider_api'
        ? resolvedCaps.supportsThinking
        : !isPureImage &&
          (resolvedCaps.supportsThinking ||
            parsed.provider === 'gemini' ||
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
      category: isPureImage
        ? 'image'
        : isGeminiReasoning || isOpenAiReasoning || isOpenRouterReasoning
        ? 'reasoning'
        : 'text',
      roleLabel: custom?.roleLabel?.trim() || providerMeta?.shortName || 'modelRole.cloud',
      contextLabel: 'modelCtx.cloud',
      speedLabel: 'modelSpeed.flexible',
      capabilities: [providerMeta?.shortName ?? parsed.provider],
      supportsThinking,
      supportsTemperature: resolvedCaps.source === 'provider_api' ? resolvedCaps.supportsTemperature : !isOpenAiReasoning && parsed.provider !== 'gemini',
      defaultThinkingMode: supportsThinking ? 'auto' : undefined,
      requiresPaidKey: parsed.provider !== 'gemini' ? true : undefined,
      tagline: 'modal.model.customTagline',
    };
  }

  public getEnabledModels(
    enabledCloudModels: string[] | undefined,
    customCloudModels?: CustomCloudModelEntry[]
  ): GeminiCloudModelOption[] {
    const baseKeys = Array.isArray(enabledCloudModels)
      ? enabledCloudModels
      : DEFAULT_ENABLED_CLOUD_MODELS;
    const seen = new Set<string>();
    const result: GeminiCloudModelOption[] = [];
    for (const key of baseKeys) {
      const normalized = this.parseKey(key).qualifiedKey;
      if (!normalized || seen.has(normalized)) continue;
      seen.add(normalized);
      result.push(this.getCatalogItem(normalized, customCloudModels));
    }
    return result;
  }

  public formatNumCtxShort(numCtx: number): string {
    const match = CONTEXT_WINDOW_OPTIONS.find((o) => o.value === numCtx);
    if (match) return match.shortLabel;
    if (numCtx <= 0) return 'Std';
    if (numCtx >= 1024 && numCtx % 1024 === 0) return `${numCtx / 1024}k`;
    return numCtx.toLocaleString('de-DE');
  }

  public getDefaultThinking(profile: EngineProfile, modelId?: string): ThinkingMode | undefined {
    if (profile.provider !== 'gemini') return undefined;
    const key = (modelId ?? profile.selectedModel).trim();
    const cloudMeta = this.getCatalogItem(key);
    if (cloudMeta.category === 'image' || !cloudMeta.supportsThinking) return undefined;
    const saved = key ? profile.modelDefaults?.[key]?.thinkingMode : undefined;
    if (saved) return saved;
    return cloudMeta.defaultThinkingMode ?? 'auto';
  }

  public getModelDefaults(profile: EngineProfile, modelId?: string): ModelParameterDefaults {
    const key = (modelId ?? profile.selectedModel).trim();
    const saved = key ? profile.modelDefaults?.[key] : undefined;
    const thinkingMode = this.getDefaultThinking(profile, key);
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
}

export const defaultCloudModelCatalog = new CloudModelCatalog();

export function parseCloudModelKey(rawKey: string): ParsedCloudModelKey {
  return defaultCloudModelCatalog.parseKey(rawKey);
}

export function toCloudModelKey(provider: CloudProviderId, modelId: string): string {
  return defaultCloudModelCatalog.toKey(provider, modelId);
}

export function isCloudProviderConfigured(
  health: CloudProvidersHealth,
  provider: CloudProviderId
): boolean {
  return defaultCloudModelCatalog.isProviderConfigured(health, provider);
}

export function getCloudModelCatalogItem(
  rawKey: string,
  customCloudModels?: CustomCloudModelEntry[]
): GeminiCloudModelOption {
  return defaultCloudModelCatalog.getCatalogItem(rawKey, customCloudModels);
}

export function getEnabledCloudModelsList(
  enabledCloudModels: string[] | undefined,
  customCloudModels?: CustomCloudModelEntry[],
  _ensureIncludeKey?: string
): GeminiCloudModelOption[] {
  return defaultCloudModelCatalog.getEnabledModels(enabledCloudModels, customCloudModels);
}

export function formatNumCtxShort(numCtx: number): string {
  return defaultCloudModelCatalog.formatNumCtxShort(numCtx);
}

export function getCloudModelDefaultThinking(
  profile: EngineProfile,
  modelId?: string
): ThinkingMode | undefined {
  return defaultCloudModelCatalog.getDefaultThinking(profile, modelId);
}

export function getModelDefaults(
  profile: EngineProfile,
  modelId?: string
): ModelParameterDefaults {
  return defaultCloudModelCatalog.getModelDefaults(profile, modelId);
}
