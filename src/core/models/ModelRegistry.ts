import { defaultModelCapabilityRegistry, type CapabilityProviderId } from './ModelCapabilityRegistry';
import type { AppSettings, CloudProviderId, CloudProvidersHealth, EngineProfile } from '../../types/chat';
import { isEmbeddingOnlyModel } from '../../utils/modelHealth';
import { getCloudModelCatalogItem, isCloudProviderConfigured } from '../../services/llmClient';
import { CloudModelCatalogPolicy } from './CloudModelCatalogPolicy';

export type MxModelSource = 'local' | 'cloud';
export type MxModelCapability = 'text' | 'image' | 'embedding';

export interface MxModelCatalogMeta {
  isCurated?: boolean;
  isPreset?: boolean;
  priceHint?: string;
}

export interface MxModelEntry {
  key: string;
  profileId: string;
  selectModelId: string;
  modelId: string;
  displayName: string;
  providerId: string;
  providerLabel: string;
  source: MxModelSource;
  capability: MxModelCapability;
  supportsVision: boolean;
  supportsThinking: boolean;
  isExperimentalAlias: boolean;
  catalogMeta?: MxModelCatalogMeta;
}

export interface MxModelQuery {
  source?: 'all' | MxModelSource;
  capability?: 'all' | 'text' | 'image';
  includeEmbeddings?: boolean;
  search?: string;
}

type RegistryListener = () => void;

export class ModelRegistry {
  private static instance: ModelRegistry | null = null;

  private entries: MxModelEntry[] = [];
  private entryMap = new Map<string, MxModelEntry>();
  private listeners = new Set<RegistryListener>();
  private versionCounter = 0;

  public static getInstance(): ModelRegistry {
    if (!ModelRegistry.instance) {
      ModelRegistry.instance = new ModelRegistry();
    }
    return ModelRegistry.instance;
  }

  public subscribe = (listener: RegistryListener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  public getVersion = (): number => this.versionCounter;

  private notify(): void {
    this.versionCounter += 1;
    for (const fn of this.listeners) {
      try {
        fn();
      } catch {
        // Listener-Fehler isolieren
      }
    }
  }

  public static cleanDisplayName(rawName: string): string {
    const trimmed = (rawName || '').trim();
    if (!trimmed) return 'KI-Modell';
    const colonIdx = trimmed.indexOf(':');
    if (colonIdx > 0 && trimmed[colonIdx + 1] === ' ') {
      const rest = trimmed.slice(colonIdx + 1).trim();
      if (rest.length >= 2) return rest;
    }
    return trimmed;
  }

  private static detectLocalTraits(id: string): { vision: boolean; thinking: boolean } {
    const low = id.toLowerCase();
    const vision = /vision|llava|moondream|minicpm-v|qwen2\.5-vl|qwen2-vl|gemma3|pixtral|bakllava/i.test(low);
    const thinking = /deepseek-r1|qwq|o1|o3|thinking|reason/i.test(low);
    return { vision, thinking };
  }

  private static parseCloudProvider(rawKey: string): { providerId: string; providerLabel: string; modelId: string } {
    const clean = rawKey.startsWith('gemini-cloud::') ? rawKey.slice('gemini-cloud::'.length) : rawKey;
    if (!clean.includes(':')) {
      return { providerId: 'gemini', providerLabel: 'Google Gemini', modelId: clean };
    }
    const idx = clean.indexOf(':');
    const prov = clean.slice(0, idx).toLowerCase();
    const rest = clean.slice(idx + 1);
    const labelMap: Record<string, string> = {
      openrouter: 'OpenRouter',
      openai: 'OpenAI',
      anthropic: 'Claude',
      mistral: 'Mistral',
      gemini: 'Google Gemini',
    };
    return {
      providerId: prov,
      providerLabel: labelMap[prov] || prov,
      modelId: rest,
    };
  }

  public syncSnapshot(params: { profiles: EngineProfile[]; settings?: AppSettings; cloudHealth?: CloudProvidersHealth | null }): void {
    const { profiles, settings, cloudHealth } = params;
    const next: MxModelEntry[] = [];
    const seen = new Set<string>();

    // 1. Lokale Profile (Ollama & LM Studio)
    for (const p of profiles || []) {
      if (p.provider === 'gemini') continue;
      const prefix = p.provider === 'ollama' ? 'ollama' : 'lmstudio';
      const provLabel = p.provider === 'ollama' ? 'Ollama' : 'LM Studio';
      const hidden = new Set(p.hiddenModels ?? []);
      const candidates = [...(p.discoveredModels || []).map((d) => ({ id: d.id, name: d.name || d.id }))];
      if (p.selectedModel && !candidates.some((c) => c.id === p.selectedModel)) {
        candidates.push({ id: p.selectedModel, name: p.selectedModel });
      }
      for (const c of candidates) {
        if (!c.id || hidden.has(c.id)) continue;
        const key = `${prefix}::${c.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const isEmb = isEmbeddingOnlyModel(c.id);
        const traits = ModelRegistry.detectLocalTraits(c.id);
        next.push({
          key,
          profileId: p.id,
          selectModelId: c.id,
          modelId: c.id,
          displayName: ModelRegistry.cleanDisplayName(c.name || c.id),
          providerId: prefix,
          providerLabel: provLabel,
          source: 'local',
          capability: isEmb ? 'embedding' : 'text',
          supportsVision:
            !isEmb &&
            (() => {
              const localCaps = defaultModelCapabilityRegistry.getExact(
                prefix === 'ollama' ? 'ollama' : 'openai-compatible',
                c.id
              );
              return localCaps?.source === 'provider_api' ? localCaps.supportsVision : traits.vision;
            })(),
          supportsThinking:
            !isEmb &&
            (() => {
              const localCaps = defaultModelCapabilityRegistry.getExact(
                prefix === 'ollama' ? 'ollama' : 'openai-compatible',
                c.id
              );
              return localCaps?.source === 'provider_api' ? localCaps.supportsThinking : traits.thinking;
            })(),
          isExperimentalAlias: false,
        });
      }
    }

    // 2. Freigeschaltete Cloud-Modelle
    const cloudProfileId = (profiles || []).find((p) => p.provider === 'gemini')?.id || 'gemini-cloud';
    const ghostGeminiRe = /^(gemini-1\.|gemini-2\.0|gemini-pro$|gemini-nano-banana-2\.1$|gemini-3\.1-flash-lite-image$|gemini-3\.8-)/i;
    const hiddenCloudSet = new Set(
      (settings?.hiddenCloudModels ?? []).map((h) => String(h || '').trim())
    );
    const customNames = new Map<string, string>();
    for (const cm of settings?.customCloudModels ?? []) {
      const k = cm.provider === 'gemini' ? cm.modelId : `${cm.provider}:${cm.modelId}`;
      const disp =
        cm.name ||
        (cm as { label?: string; displayName?: string }).label ||
        (cm as { displayName?: string }).displayName;
      if (disp) customNames.set(k, disp);
    }

    for (const raw of settings?.enabledCloudModels ?? []) {
      const cleanKey = (typeof raw === 'string' ? raw : String((raw as { id?: string })?.id || '')).trim();
      if (!cleanKey || hiddenCloudSet.has(cleanKey) || seen.has(cleanKey)) continue;

      const parsed = ModelRegistry.parseCloudProvider(cleanKey);
      if (parsed.providerId === 'gemini' && ghostGeminiRe.test(parsed.modelId)) continue;
      if (
        cloudHealth &&
        !isCloudProviderConfigured(cloudHealth, parsed.providerId as CloudProviderId)
      ) {
        continue;
      }
      seen.add(cleanKey);

      const catalogMeta = getCloudModelCatalogItem(cleanKey, settings?.customCloudModels);
      const rawLabel = customNames.get(cleanKey) || catalogMeta?.name || parsed.modelId;
      const isEmb = isEmbeddingOnlyModel(cleanKey);
      const isImg =
        catalogMeta?.category === 'image' ||
        defaultModelCapabilityRegistry.isImageGenerationModel(
          parsed.modelId,
          parsed.providerId as CapabilityProviderId
        ) ||
        /nano banana/i.test(rawLabel);
      const isWaveAlias = CloudModelCatalogPolicy.isExperimentalWaveModel(parsed.modelId, rawLabel);
      const resolvedCaps = defaultModelCapabilityRegistry.resolve(
        parsed.providerId as CapabilityProviderId,
        parsed.modelId
      );
      const supportsVision =
        !isEmb &&
        !isImg &&
        (resolvedCaps.source === 'provider_api'
          ? resolvedCaps.supportsVision
          : Boolean(resolvedCaps.supportsVision));
      const supportsThinking =
        !isEmb &&
        !isImg &&
        (resolvedCaps.source === 'provider_api'
          ? resolvedCaps.supportsThinking
          : Boolean(catalogMeta?.supportsThinking || resolvedCaps.supportsThinking));

      next.push({
        key: cleanKey,
        profileId: cloudProfileId,
        selectModelId: cleanKey,
        modelId: parsed.modelId,
        displayName: ModelRegistry.cleanDisplayName(rawLabel),
        providerId: parsed.providerId,
        providerLabel: catalogMeta?.providerLabel || parsed.providerLabel,
        source: 'cloud',
        capability: isEmb ? 'embedding' : isImg ? 'image' : 'text',
        supportsVision,
        supportsThinking,
        isExperimentalAlias: isWaveAlias,
      });
    }

    next.sort((a, b) => {
      if (a.isExperimentalAlias !== b.isExperimentalAlias) {
        return a.isExperimentalAlias ? 1 : -1;
      }
      if (a.source !== b.source) {
        return a.source === 'local' ? -1 : 1;
      }
      const pCmp = a.providerLabel.localeCompare(b.providerLabel);
      if (pCmp !== 0) return pCmp;
      return a.displayName.localeCompare(b.displayName);
    });

    const prevSig = this.entries.map((e) => `${e.key}|${e.displayName}|${e.capability}|${e.supportsVision}|${e.supportsThinking}`).join('\n');
    const nextSig = next.map((e) => `${e.key}|${e.displayName}|${e.capability}|${e.supportsVision}|${e.supportsThinking}`).join('\n');

    this.entries = next;
    this.entryMap.clear();
    for (const e of next) {
      this.entryMap.set(e.key, e);
      if (e.source === 'cloud') {
        this.entryMap.set(`gemini-cloud::${e.key}`, e);
      }
    }

    if (prevSig !== nextSig) {
      this.notify();
    }
  }

  public query(q?: MxModelQuery): MxModelEntry[] {
    const source = q?.source ?? 'all';
    const capability = q?.capability ?? 'text';
    const includeEmb = q?.includeEmbeddings ?? false;
    const needle = (q?.search || '').trim().toLowerCase();

    return this.entries.filter((e) => {
      if (!includeEmb && e.capability === 'embedding') return false;
      if (source !== 'all' && e.source !== source) return false;
      if (capability === 'image' && e.capability !== 'image') return false;
      if (capability === 'text' && e.capability === 'image') return false;
      if (needle) {
        const hay = `${e.displayName} ${e.providerLabel} ${e.modelId} ${e.key}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }

  public resolveEntry(rawValue?: string | null): MxModelEntry | null {
    const v = (rawValue || '').trim();
    if (!v || v === 'auto') return null;
    const direct = this.entryMap.get(v);
    if (direct) return direct;
    if (v.startsWith('gemini-cloud::')) {
      const hit = this.entryMap.get(v.slice('gemini-cloud::'.length));
      if (hit) return hit;
    }
    const suffixHit = this.entries.find(
      (e) => e.key.endsWith(`::${v}`) || e.key.endsWith(`:${v}`) || e.modelId === v || e.selectModelId === v
    );
    if (suffixHit) return suffixHit;

    const waveMatch = v.match(/^gemini-4-(carbon|argon|neon|hydrogen)$/i);
    if (waveMatch) {
      const waveToken = waveMatch[1].toLowerCase();
      const migrated = this.entries.find(
        (e) => e.capability === 'text' && e.modelId.toLowerCase().includes(`gemini-${waveToken}`)
      );
      if (migrated) return migrated;
    }
    return null;
  }

  public formatLabel(rawValue?: string | null, autoFallback = 'Aktive KI (Automatisch)'): string {
    const v = (rawValue || '').trim();
    if (!v || v === 'auto') return autoFallback;
    const hit = this.resolveEntry(v);
    return hit ? `${hit.providerLabel} · ${hit.displayName}` : v;
  }
}

export const modelRegistry = ModelRegistry.getInstance();
