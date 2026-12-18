import { defaultModelCapabilityParser, type ModelCapabilityProfile } from './ModelCapabilityParser';
import { defaultModelCapabilityRegistry } from './ModelCapabilityRegistry';

export type ExternalCloudCatalogProvider = 'openai' | 'anthropic' | 'openrouter' | 'mistral';

export interface NormalizedCloudCatalogModel {
  id: string;
  name: string;
  contextLength?: number;
  tags?: string[];
  priceHint?: string;
  capabilities?: ModelCapabilityProfile;
}

const STUDIO_OPENROUTER_IMAGE_FALLBACKS: ReadonlyArray<{ id: string; name: string }> = [
  { id: 'black-forest-labs/flux.2-pro', name: 'Black Forest Labs: FLUX.2 Pro' },
  { id: 'black-forest-labs/flux.2-flex', name: 'Black Forest Labs: FLUX.2 Flex' },
  { id: 'black-forest-labs/flux.2-klein-4b', name: 'Black Forest Labs: FLUX.2 Klein 4B' },
  { id: 'black-forest-labs/flux.2-max', name: 'Black Forest Labs: FLUX.2 Max' },
  { id: 'google/gemini-2.5-flash-image-preview', name: 'Google: Gemini 2.5 Flash Image Preview' },
  { id: 'bytedance-seed/seedream-4.5', name: 'ByteDance: Seedream 4.5' },
];

export class CloudModelCatalogPolicy {
  public static readonly OPENROUTER_AUTH_KEY_URL = 'https://openrouter.ai/api/v1/auth/key';
  public static readonly OPENROUTER_IMAGE_MODELS_URL = 'https://openrouter.ai/api/v1/models?output_modalities=image';

  public static isExperimentalWaveModel(id: string, name?: string): boolean {
    return id.includes('~') || Boolean(name && name.includes('~'));
  }

  public static formatOpenRouterAuthSuccess(latencyMs: number, payload: unknown): string {
    const data = (payload as { data?: { limit_remaining?: number | null } } | null)?.data;
    if (typeof data?.limit_remaining === 'number') {
      return `Schlüssel gültig (${latencyMs} ms · OpenRouter-Konto aktiv · Restlimit $${data.limit_remaining.toFixed(2)}).`;
    }
    return `Schlüssel gültig (${latencyMs} ms · OpenRouter-Konto verifiziert).`;
  }

  public static buildNormalizedCatalog(
    provider: ExternalCloudCatalogProvider,
    primaryPayload: unknown,
    openRouterImagePayload?: unknown
  ): NormalizedCloudCatalogModel[] {
    const rawData = (primaryPayload as { data?: Array<Record<string, any>> } | null)?.data;
    let list: Array<Record<string, any>> = Array.isArray(rawData) ? rawData : [];

    if (provider === 'openrouter') {
      const byId = new Map<string, Record<string, any>>();
      for (const item of list) {
        if (item && typeof item.id === 'string' && item.id.trim()) {
          byId.set(item.id.trim(), item);
        }
      }

      const imgData = (openRouterImagePayload as { data?: Array<Record<string, any>> } | null)?.data;
      if (Array.isArray(imgData)) {
        for (const item of imgData) {
          if (item && typeof item.id === 'string' && item.id.trim()) {
            const idKey = item.id.trim();
            const existing = byId.get(idKey);
            byId.set(idKey, {
              ...(existing || {}),
              ...item,
              architecture: {
                ...(existing?.architecture || {}),
                ...(item.architecture || {}),
                output_modalities: Array.from(
                  new Set([
                    ...(Array.isArray(existing?.architecture?.output_modalities)
                      ? existing.architecture.output_modalities
                      : []),
                    ...(Array.isArray(item.architecture?.output_modalities)
                      ? item.architecture.output_modalities
                      : []),
                    'image',
                  ])
                ),
              },
            });
          }
        }
      }

      for (const fb of STUDIO_OPENROUTER_IMAGE_FALLBACKS) {
        if (!byId.has(fb.id)) {
          byId.set(fb.id, {
            id: fb.id,
            name: fb.name,
            architecture: { modality: 'text->image', output_modalities: ['image'] },
          });
        }
      }

      list = Array.from(byId.values());
    }

    if (provider === 'openai') {
      list = list.filter((m) => {
        if (!m || typeof m.id !== 'string') return false;
        const id = m.id.toLowerCase();
        if (
          id.includes('embedding') ||
          id.includes('whisper') ||
          id.includes('tts') ||
          id.includes('dall-e') ||
          id.includes('moderation') ||
          id.includes('transcribe') ||
          id.includes('realtime') ||
          id.includes('audio') ||
          id.startsWith('babbage') ||
          id.startsWith('davinci')
        ) {
          return false;
        }
        return (
          id.startsWith('gpt-') ||
          id.startsWith('o1') ||
          id.startsWith('o3') ||
          id.startsWith('o4') ||
          id.startsWith('chatgpt-')
        );
      });
    }

    const normalized = list
      .filter((m) => Boolean(m && typeof m.id === 'string' && m.id.trim()))
      .map((m): NormalizedCloudCatalogModel => {
        const idStr = String(m.id).trim();
        const idLow = idStr.toLowerCase();
        const tags: string[] = [];
        const outMods: string[] = Array.isArray(m.architecture?.output_modalities)
          ? m.architecture.output_modalities
          : [];
        const modalityStr = String(m.architecture?.modality || '').toLowerCase();
        const supParams: string[] = Array.isArray(m.supported_parameters) ? m.supported_parameters : [];
        const pPrompt = m.pricing?.prompt !== undefined ? parseFloat(String(m.pricing.prompt)) : NaN;
        const pComp = m.pricing?.completion !== undefined ? parseFloat(String(m.pricing.completion)) : NaN;

        if (
          idLow.endsWith(':free') ||
          (!Number.isNaN(pPrompt) && pPrompt === 0 && !Number.isNaN(pComp) && pComp === 0)
        ) {
          tags.push('free');
        }
        if (
          outMods.includes('image') ||
          modalityStr.includes('->image') ||
          (modalityStr.includes('+image') && idLow.includes('image')) ||
          /flux|imagen|ideogram|recraft|riverflow|stable-diffusion|dall-e|-image|seedream|gpt-image|grok-.*image|photon/.test(
            idLow
          )
        ) {
          tags.push('image');
        }
        if (
          supParams.includes('reasoning') ||
          supParams.includes('include_reasoning') ||
          /coder|deepseek-r1|qwq|-pro\b|sonnet|opus|\bo1\b|\bo3\b|\bo4\b|argon|neon|carbon/.test(idLow)
        ) {
          tags.push('pro');
        }
        if (
          tags.includes('free') ||
          (!Number.isNaN(pPrompt) && pPrompt > 0 && pPrompt <= 0.00000045) ||
          /flash|lite|mini|nano|haiku|hydrogen|8b|7b|3b/.test(idLow)
        ) {
          tags.push('budget');
        }

        const pImg = m.pricing?.image !== undefined ? parseFloat(String(m.pricing.image)) : NaN;
        let priceHint: string | undefined;
        if (!Number.isNaN(pPrompt) && !Number.isNaN(pComp) && (pPrompt > 0 || pComp > 0)) {
          priceHint = `${(pPrompt * 1_000_000).toFixed(2)}/${(pComp * 1_000_000).toFixed(2)} pro 1M`;
        } else if (!Number.isNaN(pImg) && pImg > 0) {
          priceHint = `$${pImg < 0.01 ? pImg.toFixed(4) : pImg.toFixed(3)}/img`;
        }

        const caps = defaultModelCapabilityParser.parseFromExternalProviderRaw(provider, m);
        const nameStr = String(m.display_name || m.name || idStr);
        return {
          id: idStr,
          name: nameStr,
          contextLength: typeof m.context_length === 'number' ? m.context_length : undefined,
          tags,
          priceHint,
          capabilities: caps,
        };
      })
      .sort((a, b) => {
        const aExp = CloudModelCatalogPolicy.isExperimentalWaveModel(a.id, a.name) ? 1 : 0;
        const bExp = CloudModelCatalogPolicy.isExperimentalWaveModel(b.id, b.name) ? 1 : 0;
        if (aExp !== bExp) return aExp - bExp;
        return a.id.localeCompare(b.id);
      });
    if (typeof window !== 'undefined') {
      defaultModelCapabilityRegistry.registerMany(
        normalized.map((n) => n.capabilities).filter((c): c is ModelCapabilityProfile => Boolean(c))
      );
    }
    return normalized;
  }
}