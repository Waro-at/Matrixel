import { STORAGE_KEYS } from '../../app/appConfigHelpers';
import {
  fetchCloudProviderModels,
  getEnabledCloudModelsList,
  parseCloudModelKey,
} from '../../services/llmClient';
import type { CustomCloudModelEntry } from '../../types/chat';
import { EASEL_CLOUD_MODEL_PRESETS } from './easelDb';
import type { EaselCloudProvider } from './easelTypes';

export interface EaselCloudModelPickerProps {
  provider: EaselCloudProvider;
  value: string;
  onChange: (modelId: string) => void;
}

export interface EaselModelOption {
  id: string;
  label: string;
  priceHint?: string;
  isPreset?: boolean;
  isUserSelected?: boolean;
  inputModalities?: string[];
  outputModalities?: string[];
}

export const OR_MODEL_ARCH_STORAGE_KEY = 'matrixel_or_model_arch_v2';

export interface CachedOrModelArch {
  in: string[];
  out: string[];
}

export function persistOpenRouterArchMap(rawModels: RawCatalogModel[]): void {
  if (typeof window === 'undefined') return;
  try {
    const existingRaw = window.localStorage.getItem(OR_MODEL_ARCH_STORAGE_KEY);
    const map: Record<string, CachedOrModelArch> = existingRaw ? JSON.parse(existingRaw) : {};
    let updated = false;
    for (const m of rawModels) {
      if (!m || typeof m.id !== 'string' || !m.id.trim()) continue;
      const arch = m.architecture;
      if (!arch) continue;
      const rawIn = Array.isArray(arch.input_modalities)
        ? arch.input_modalities.map((x) => String(x).toLowerCase())
        : [];
      const rawOut = Array.isArray(arch.output_modalities)
        ? arch.output_modalities.map((x) => String(x).toLowerCase())
        : [];
      const modStr = String(arch.modality || '').toLowerCase();
      if (rawIn.length === 0 && modStr.includes('->')) {
        const left = modStr.split('->')[0] || '';
        if (left.includes('text')) rawIn.push('text');
        if (left.includes('image')) rawIn.push('image');
      }
      if (rawOut.length === 0 && modStr.includes('->')) {
        const right = modStr.split('->')[1] || '';
        if (right.includes('image')) rawOut.push('image');
        if (right.includes('text')) rawOut.push('text');
      }
      if (rawIn.length > 0 || rawOut.length > 0) {
        map[m.id.trim().toLowerCase()] = {
          in: Array.from(new Set(rawIn)),
          out: Array.from(new Set(rawOut)),
        };
        updated = true;
      }
    }
    if (updated) {
      window.localStorage.setItem(OR_MODEL_ARCH_STORAGE_KEY, JSON.stringify(map));
    }
  } catch {
    // ignore storage quota errors
  }
}

function readStoredOpenRouterArchMap(): Record<string, CachedOrModelArch> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(OR_MODEL_ARCH_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, CachedOrModelArch>) : {};
  } catch {
    return {};
  }
}

function readUserSelectedImageModelsForProvider(
  provider: EaselCloudProvider,
  liveRawList: RawCatalogModel[] = []
): {
  enabledIds: Set<string>;
  customLabels: Map<string, string>;
} {
  const enabledIds = new Set<string>();
  const customLabels = new Map<string, string>();
  if (typeof window === 'undefined') {
    return { enabledIds, customLabels };
  }
  try {
    const raw =
      window.localStorage.getItem(STORAGE_KEYS.settings) ||
      window.localStorage.getItem('matrixel_settings_v1');
    if (!raw) return { enabledIds, customLabels };
    const parsed = JSON.parse(raw) as {
      enabledCloudModels?: string[];
      customCloudModels?: CustomCloudModelEntry[];
    };

    const customImageIds = new Set<string>();
    for (const c of parsed.customCloudModels ?? []) {
      if (c && c.provider === provider && typeof c.modelId === 'string' && c.modelId.trim()) {
        const cleanId =
          provider === 'gemini' ? c.modelId.replace(/^models\//i, '').trim() : c.modelId.trim();
        const low = cleanId.toLowerCase();
        if (c.name?.trim()) {
          customLabels.set(low, c.name.trim());
        }
        const optCat = (c as CustomCloudModelEntry & { category?: string }).category;
        if (optCat === 'image' || IMAGE_MODEL_ID_PATTERN.test(cleanId)) {
          customImageIds.add(low);
        }
      }
    }

    const liveImageIds = new Set<string>();
    for (const item of liveRawList) {
      if (!isImageCapableModel(item)) continue;
      const cleanId =
        provider === 'gemini' ? item.id.replace(/^models\//i, '').trim() : item.id.trim();
      if (cleanId) liveImageIds.add(cleanId.toLowerCase());
    }

    const archMap = provider === 'openrouter' ? readStoredOpenRouterArchMap() : {};
    const presetIds = new Set<string>(
      (EASEL_CLOUD_MODEL_PRESETS[provider] || []).map((p) => p.id.toLowerCase())
    );

    const enabledList = getEnabledCloudModelsList(
      parsed.enabledCloudModels,
      parsed.customCloudModels
    );

    const providerEnabledAll: string[] = [];
    const providerEnabledImage: string[] = [];

    for (const entry of enabledList) {
      const p = parseCloudModelKey(entry.id);
      if (p.provider !== provider || !p.modelId) continue;
      const cleanId =
        provider === 'gemini' ? p.modelId.replace(/^models\//i, '').trim() : p.modelId.trim();
      if (!cleanId) continue;
      const low = cleanId.toLowerCase();
      if (entry.name?.trim() && entry.name.trim() !== cleanId && !customLabels.has(low)) {
        customLabels.set(low, entry.name.trim());
      }
      providerEnabledAll.push(low);

      const archOut = archMap[low]?.out ?? [];
      const isKnownImage =
        entry.category === 'image' ||
        customImageIds.has(low) ||
        presetIds.has(low) ||
        liveImageIds.has(low) ||
        archOut.includes('image') ||
        IMAGE_MODEL_ID_PATTERN.test(cleanId);

      if (isKnownImage) {
        providerEnabledImage.push(low);
      }
    }

    if (providerEnabledImage.length > 0) {
      for (const id of providerEnabledImage) {
        enabledIds.add(id);
      }
    }
  } catch {
    // ignore storage parse issues
  }
  return { enabledIds, customLabels };
}

export interface RawCatalogModel {
  id: string;
  name?: string;
  priceHint?: string;
  tags?: string[];
  architecture?: {
    modality?: string;
    input_modalities?: string[];
    output_modalities?: string[];
  };
  pricing?: {
    image?: string | number;
    completion?: string | number;
  };
}

const IMAGE_MODEL_ID_PATTERN =
  /flux|imagen|ideogram|recraft|riverflow|stable-diffusion|dall-e|-image|image-generation|seedream|gpt-image|grok-.*image|photon/i;

export const liveImageModelsCache = new Map<EaselCloudProvider, EaselModelOption[]>();
export const liveRawModelsCache = new Map<EaselCloudProvider, RawCatalogModel[]>();

export function isImageCapableModel(raw: RawCatalogModel): boolean {
  if (!raw || typeof raw.id !== 'string' || !raw.id.trim()) return false;
  if (Array.isArray(raw.architecture?.output_modalities) && raw.architecture!.output_modalities!.length > 0) {
    return raw.architecture!.output_modalities!.some((m) => String(m).toLowerCase() === 'image');
  }
  const mod = String(raw.architecture?.modality || '').toLowerCase();
  if (mod.includes('->')) {
    const right = mod.split('->')[1] || '';
    return right.includes('image');
  }
  if (Array.isArray(raw.tags) && raw.tags.includes('image')) return true;
  return IMAGE_MODEL_ID_PATTERN.test(raw.id);
}

function formatOpenRouterPriceHint(raw: RawCatalogModel): string | undefined {
  if (raw.priceHint) return raw.priceHint;
  const imgPrice = raw.pricing?.image !== undefined ? Number(raw.pricing.image) : NaN;
  if (Number.isFinite(imgPrice) && imgPrice > 0) {
    return `$${imgPrice < 0.01 ? imgPrice.toFixed(4) : imgPrice.toFixed(3)}/img`;
  }
  return undefined;
}

export async function fetchPublicOpenRouterCatalog(): Promise<RawCatalogModel[]> {
  const [allRes, imgRes] = await Promise.all([
    fetch('https://openrouter.ai/api/v1/models?output_modalities=all', {
      method: 'GET',
      headers: { Accept: 'application/json' },
    }).catch(() => null),
    fetch('https://openrouter.ai/api/v1/models?output_modalities=image', {
      method: 'GET',
      headers: { Accept: 'application/json' },
    }).catch(() => null),
  ]);
  const byId = new Map<string, RawCatalogModel>();
  if (allRes && allRes.ok) {
    const json = (await allRes.json().catch(() => null)) as { data?: RawCatalogModel[] } | null;
    for (const item of json?.data ?? []) {
      if (item && typeof item.id === 'string' && item.id.trim()) {
        byId.set(item.id.trim(), item);
      }
    }
  }
  if (imgRes && imgRes.ok) {
    const json = (await imgRes.json().catch(() => null)) as { data?: RawCatalogModel[] } | null;
    const imgItems = json?.data ?? [];
    // Guard against OpenRouter ignoring query filters and returning the full text-LLM catalog (~300+ models)
    const looksFilteredToImages = imgItems.length > 0 && imgItems.length < 120;
    for (const item of imgItems) {
      if (item && typeof item.id === 'string' && item.id.trim()) {
        const idKey = item.id.trim();
        const prev = byId.get(idKey);
        const hasExplicitArchOut =
          Array.isArray(item.architecture?.output_modalities) &&
          item.architecture!.output_modalities!.length > 0;
        const confirmedImage = hasExplicitArchOut
          ? item.architecture!.output_modalities!.some((m) => String(m).toLowerCase() === 'image')
          : looksFilteredToImages && IMAGE_MODEL_ID_PATTERN.test(idKey);
        byId.set(idKey, {
          ...(prev || {}),
          ...item,
          tags: confirmedImage
            ? Array.from(new Set([...(prev?.tags ?? []), ...(item.tags ?? []), 'image']))
            : Array.from(new Set([...(prev?.tags ?? []), ...(item.tags ?? [])])),
        });
      }
    }
  }
  if (byId.size === 0 && allRes && !allRes.ok) {
    throw new Error(`OpenRouter HTTP ${allRes.status}`);
  }
  const list = Array.from(byId.values());
  persistOpenRouterArchMap(list);
  return list;
}

export function buildMergedImageOptions(
  provider: EaselCloudProvider,
  liveRawList: RawCatalogModel[]
): EaselModelOption[] {
  const presets = EASEL_CLOUD_MODEL_PRESETS[provider] || [];
  const { enabledIds, customLabels } = readUserSelectedImageModelsForProvider(
    provider,
    liveRawList
  );

  const liveById = new Map<string, RawCatalogModel>();
  for (const item of liveRawList) {
    if (!isImageCapableModel(item) && !enabledIds.has(item.id.toLowerCase())) continue;
    const cleanId =
      provider === 'gemini' ? item.id.replace(/^models\//i, '').trim() : item.id.trim();
    if (!cleanId) continue;
    liveById.set(cleanId.toLowerCase(), { ...item, id: cleanId });
  }

  const merged: EaselModelOption[] = [];
  const seen = new Set<string>();

  // 1. User-selected image models from Settings ("In Schnellauswahl") come first
  for (const lowId of enabledIds) {
    const liveMatch = liveById.get(lowId);
    const presetMatch = presets.find((p) => p.id.toLowerCase() === lowId);
    const realId = presetMatch?.id || liveMatch?.id || lowId;
    const label =
      presetMatch?.label ||
      customLabels.get(lowId) ||
      liveMatch?.name?.trim() ||
      realId;
    seen.add(lowId);
    merged.push({
      id: realId,
      label,
      priceHint: liveMatch ? formatOpenRouterPriceHint(liveMatch) : undefined,
      isPreset: Boolean(presetMatch),
      isUserSelected: true,
    });
  }

  // 2. Studio verified presets
  for (const preset of presets) {
    const key = preset.id.toLowerCase();
    if (seen.has(key)) continue;
    const liveMatch = liveById.get(key);
    seen.add(key);
    merged.push({
      id: preset.id,
      label: preset.label,
      priceHint: liveMatch ? formatOpenRouterPriceHint(liveMatch) : undefined,
      isPreset: true,
      isUserSelected: false,
    });
  }

  // 3. Remaining live image models
  const extras: EaselModelOption[] = [];
  for (const [key, item] of liveById.entries()) {
    if (seen.has(key)) continue;
    seen.add(key);
    extras.push({
      id: item.id,
      label: (customLabels.get(key) || item.name || item.id).trim(),
      priceHint: formatOpenRouterPriceHint(item),
      isPreset: false,
      isUserSelected: false,
    });
  }

  extras.sort((a, b) => {
    const aExp = a.id.includes('~') || a.label.startsWith('~') ? 1 : 0;
    const bExp = b.id.includes('~') || b.label.startsWith('~') ? 1 : 0;
    if (aExp !== bExp) return aExp - bExp;
    return a.label.localeCompare(b.label, undefined, { sensitivity: 'base' });
  });

  return [...merged, ...extras];
}

