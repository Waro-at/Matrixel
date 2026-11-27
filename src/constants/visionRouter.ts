import {
  DEFAULT_PROFILES,
  getCloudModelCatalogItem,
  getEnabledCloudModelsList,
  isCloudProviderConfigured,
  parseCloudModelKey,
  toCloudModelKey,
} from '../services/llmClient';
import { translateGlobal } from '../i18n/LanguageContext';
import type {
  AppSettings,
  CloudProviderId,
  CloudProvidersHealth,
  EngineProfile,
} from '../types/chat';

export const VISION_PROVIDER_STORAGE_KEY = 'visionProvider';
export const VISION_MODEL_STORAGE_KEY = 'visionModel';

export interface VisionTargetConfig {
  provider: string;
  model: string;
}

export interface VisionModelOption {
  provider: string;
  model: string;
  value: string;
  label: string;
  group: 'Ollama (Lokal)' | 'LM Studio / llama.cpp' | 'Cloud KI';
}

const CLOUD_PROVIDER_IDS: ReadonlySet<string> = new Set<CloudProviderId>([
  'gemini',
  'openrouter',
  'anthropic',
  'openai',
  'mistral',
]);

export function encodeVisionOptionValue(provider: string, model: string): string {
  const cleanProvider = provider.trim();
  const cleanModel = model.trim();
  if (!cleanProvider || !cleanModel) return '';
  return `${cleanProvider}::${cleanModel}`;
}

export function decodeVisionOptionValue(rawValue: string): VisionTargetConfig {
  const trimmed = rawValue.trim();
  if (!trimmed) return { provider: '', model: '' };
  const sepIdx = trimmed.indexOf('::');
  if (sepIdx <= 0) return { provider: '', model: '' };
  return {
    provider: trimmed.slice(0, sepIdx).trim(),
    model: trimmed.slice(sepIdx + 2).trim(),
  };
}

export function getDefaultVisionTarget(profiles: EngineProfile[]): VisionTargetConfig {
  const ollamaProfile = profiles.find((p) => p.provider === 'ollama');
  const hiddenSet = new Set(ollamaProfile?.hiddenModels ?? []);
  const ollamaModels = (ollamaProfile?.discoveredModels ?? [])
    .map((m) => m.id?.trim())
    .filter((id): id is string => Boolean(id && !hiddenSet.has(id)));

  const gemma4Match = ollamaModels.find((id) => id === 'gemma4' || id.startsWith('gemma4:'));
  if (gemma4Match) {
    return { provider: 'ollama', model: gemma4Match };
  }
  if (ollamaModels.length > 0) {
    return { provider: 'ollama', model: ollamaModels[0] };
  }
  const selectedOllama = ollamaProfile?.selectedModel?.trim();
  if (selectedOllama && selectedOllama !== 'llama3.2' && !hiddenSet.has(selectedOllama)) {
    return { provider: 'ollama', model: selectedOllama };
  }
  return { provider: 'ollama', model: 'gemma4' };
}

export function saveVisionTarget(provider: string, model: string): VisionTargetConfig {
  const cleanProvider = provider.trim();
  const cleanModel = model.trim();
  const normalized: VisionTargetConfig =
    cleanProvider && cleanModel
      ? { provider: cleanProvider, model: cleanModel }
      : { provider: '', model: '' };

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(VISION_PROVIDER_STORAGE_KEY, normalized.provider);
      window.localStorage.setItem(VISION_MODEL_STORAGE_KEY, normalized.model);
    } catch {
      // Ignore storage quota errors
    }
  }
  return normalized;
}

export function loadVisionTarget(profiles: EngineProfile[]): {
  config: VisionTargetConfig;
  wasExplicitlySaved: boolean;
} {
  if (typeof window === 'undefined') {
    return { config: getDefaultVisionTarget(profiles), wasExplicitlySaved: false };
  }
  try {
    const rawProvider = window.localStorage.getItem(VISION_PROVIDER_STORAGE_KEY);
    const rawModel = window.localStorage.getItem(VISION_MODEL_STORAGE_KEY);
    if (rawProvider !== null && rawModel !== null) {
      const cleanProvider = rawProvider.trim();
      const cleanModel = rawModel.trim();
      return {
        config:
          cleanProvider && cleanModel
            ? { provider: cleanProvider, model: cleanModel }
            : { provider: '', model: '' },
        wasExplicitlySaved: true,
      };
    }
  } catch {
    // Ignore storage read errors
  }
  const fallback = getDefaultVisionTarget(profiles);
  saveVisionTarget(fallback.provider, fallback.model);
  return { config: fallback, wasExplicitlySaved: false };
}

export function buildVisionModelOptions(params: {
  profiles: EngineProfile[];
  settings: AppSettings;
  cloudHealth: CloudProvidersHealth;
  currentTarget: VisionTargetConfig;
}): VisionModelOption[] {
  const { profiles, settings, cloudHealth, currentTarget } = params;
  const options: VisionModelOption[] = [];
  const seenValues = new Set<string>();

  const pushOption = (opt: Omit<VisionModelOption, 'value'>) => {
    const value = encodeVisionOptionValue(opt.provider, opt.model);
    if (!value || seenValues.has(value)) return;
    seenValues.add(value);
    options.push({ ...opt, value });
  };

  // 1. Ollama (Lokal)
  const ollamaProfile = profiles.find((p) => p.provider === 'ollama');
  if (ollamaProfile) {
    const hiddenOllama = new Set(ollamaProfile.hiddenModels ?? []);
    const discovered = (ollamaProfile.discoveredModels ?? [])
      .map((m) => m.id?.trim())
      .filter((id): id is string => Boolean(id && !hiddenOllama.has(id)));
    for (const id of discovered) {
      pushOption({
        provider: 'ollama',
        model: id,
        label: `Ollama · ${id}`,
        group: 'Ollama (Lokal)',
      });
    }
    const sel = ollamaProfile.selectedModel?.trim();
    if (sel && !hiddenOllama.has(sel)) {
      pushOption({
        provider: 'ollama',
        model: sel,
        label: `Ollama · ${sel}`,
        group: 'Ollama (Lokal)',
      });
    }
    if (discovered.length === 0) {
      pushOption({
        provider: 'ollama',
        model: 'gemma4',
        label: `Ollama · gemma4 (${translateGlobal('common.standard')})`,
        group: 'Ollama (Lokal)',
      });
    }
  }

  // 2. LM Studio / llama.cpp (OpenAI-kompatibel lokal)
  const localOpenAiProfiles = profiles.filter((p) => p.provider === 'openai-compatible');
  for (const prof of localOpenAiProfiles) {
    const hiddenLocal = new Set(prof.hiddenModels ?? []);
    const discovered = (prof.discoveredModels ?? [])
      .map((m) => m.id?.trim())
      .filter((id): id is string => Boolean(id && !hiddenLocal.has(id)));
    for (const id of discovered) {
      pushOption({
        provider: 'openai-compatible',
        model: id,
        label: `${prof.name} · ${id}`,
        group: 'LM Studio / llama.cpp',
      });
    }
    const sel = prof.selectedModel?.trim();
    if (sel && sel !== 'local-model' && !hiddenLocal.has(sel)) {
      pushOption({
        provider: 'openai-compatible',
        model: sel,
        label: `${prof.name} · ${sel}`,
        group: 'LM Studio / llama.cpp',
      });
    }
  }

  // 3. Cloud KI (aktive/konfigurierte Provider & freigeschaltete Modelle)
  const hiddenCloudSet = new Set(
    (settings.hiddenCloudModels ?? []).map((k) => parseCloudModelKey(k).qualifiedKey)
  );
  const enabledCloud = getEnabledCloudModelsList(
    settings.enabledCloudModels,
    settings.customCloudModels
  );
  for (const item of enabledCloud) {
    if (item.category === 'image') continue;
    const parsed = parseCloudModelKey(item.id);
    if (hiddenCloudSet.has(parsed.qualifiedKey)) continue;
    if (!isCloudProviderConfigured(cloudHealth, parsed.provider)) continue;
    pushOption({
      provider: parsed.provider,
      model: parsed.modelId,
      label: `${item.providerLabel ?? parsed.provider} · ${item.name}`,
      group: 'Cloud KI',
    });
  }

  // Keep currently configured target selectable even if offline/undiscovered
  if (currentTarget.provider && currentTarget.model) {
    const currentValue = encodeVisionOptionValue(currentTarget.provider, currentTarget.model);
    if (!seenValues.has(currentValue)) {
      if (currentTarget.provider === 'ollama') {
        pushOption({
          provider: 'ollama',
          model: currentTarget.model,
          label: `Ollama · ${currentTarget.model}`,
          group: 'Ollama (Lokal)',
        });
      } else if (
        currentTarget.provider === 'openai-compatible' ||
        currentTarget.provider === 'lmstudio'
      ) {
        pushOption({
          provider: currentTarget.provider,
          model: currentTarget.model,
          label: `LM Studio · ${currentTarget.model}`,
          group: 'LM Studio / llama.cpp',
        });
      } else if (CLOUD_PROVIDER_IDS.has(currentTarget.provider)) {
        const key = toCloudModelKey(
          currentTarget.provider as CloudProviderId,
          currentTarget.model
        );
        const meta = getCloudModelCatalogItem(key, settings.customCloudModels);
        pushOption({
          provider: currentTarget.provider,
          model: currentTarget.model,
          label: `${meta.providerLabel ?? currentTarget.provider} · ${meta.name}`,
          group: 'Cloud KI',
        });
      }
    }
  }

  return options;
}

export function resolveVisionEngineProfile(
  visionProvider: string,
  visionModel: string,
  profiles: EngineProfile[]
): EngineProfile | null {
  const provider = visionProvider.trim().toLowerCase();
  const model = visionModel.trim();
  if (!provider || !model) return null;

  if (provider === 'ollama') {
    const base =
      profiles.find((p) => p.provider === 'ollama') ??
      DEFAULT_PROFILES.find((p) => p.provider === 'ollama') ??
      profiles[0];
    if (!base) return null;
    return {
      ...base,
      selectedModel: model,
    };
  }

  if (provider === 'openai-compatible' || provider === 'lmstudio' || provider === 'llamacpp') {
    const base =
      profiles.find((p) => p.provider === 'openai-compatible') ??
      DEFAULT_PROFILES.find((p) => p.provider === 'openai-compatible') ??
      profiles[0];
    if (!base) return null;
    return {
      ...base,
      selectedModel: model,
    };
  }

  if (CLOUD_PROVIDER_IDS.has(provider) || provider === 'gemini-cloud') {
    const cloudProv = (provider === 'gemini-cloud' ? 'gemini' : provider) as CloudProviderId;
    const base =
      profiles.find((p) => p.provider === 'gemini') ??
      DEFAULT_PROFILES.find((p) => p.provider === 'gemini') ??
      profiles[0];
    if (!base) return null;
    const qualifiedKey = toCloudModelKey(cloudProv, model);
    return {
      ...base,
      selectedModel: qualifiedKey,
    };
  }

  return null;
}

export function isVisionSameAsActive(
  visionProvider: string,
  visionModel: string,
  activeProfile: EngineProfile,
  activeModel: string
): boolean {
  const vProv = visionProvider.trim().toLowerCase();
  const vModel = visionModel.trim();
  if (!vProv || !vModel) return false;

  const cleanActiveModel = activeModel.trim();
  if (activeProfile.provider === 'ollama') {
    return vProv === 'ollama' && vModel === cleanActiveModel;
  }
  if (activeProfile.provider === 'openai-compatible') {
    return (
      (vProv === 'openai-compatible' || vProv === 'lmstudio' || vProv === 'llamacpp') &&
      vModel === cleanActiveModel
    );
  }
  if (activeProfile.provider === 'gemini') {
    const parsedActive = parseCloudModelKey(cleanActiveModel);
    const normalizedVisionProv = vProv === 'gemini-cloud' ? 'gemini' : vProv;
    return (
      normalizedVisionProv === parsedActive.provider &&
      (vModel === parsedActive.modelId || vModel === parsedActive.qualifiedKey)
    );
  }
  return false;
}
