import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Globe, RefreshCw, Search, Sparkles, Star } from 'lucide-react';
import { STORAGE_KEYS } from '../../app/appConfigHelpers';
import { useTranslation } from '../../i18n/LanguageContext';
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

interface EaselModelOption {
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

function persistOpenRouterArchMap(rawModels: RawCatalogModel[]): void {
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

interface RawCatalogModel {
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

const liveImageModelsCache = new Map<EaselCloudProvider, EaselModelOption[]>();
const liveRawModelsCache = new Map<EaselCloudProvider, RawCatalogModel[]>();

function isImageCapableModel(raw: RawCatalogModel): boolean {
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

async function fetchPublicOpenRouterCatalog(): Promise<RawCatalogModel[]> {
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

function buildMergedImageOptions(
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

export function EaselCloudModelPicker({
  provider,
  value,
  onChange,
}: EaselCloudModelPickerProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [showAllCatalog, setShowAllCatalog] = useState(false);
  const [loading, setLoading] = useState(false);
  const [liveOptions, setLiveOptions] = useState<EaselModelOption[]>(() => {
    const cachedRaw = liveRawModelsCache.get(provider);
    if (cachedRaw) {
      return buildMergedImageOptions(provider, cachedRaw);
    }
    return liveImageModelsCache.get(provider) || buildMergedImageOptions(provider, []);
  });
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const loadModels = useCallback(
    async (forceRefresh = false) => {
      if (!forceRefresh && liveRawModelsCache.has(provider)) {
        const rebuilt = buildMergedImageOptions(provider, liveRawModelsCache.get(provider)!);
        liveImageModelsCache.set(provider, rebuilt);
        setLiveOptions(rebuilt);
        return;
      }
      setLoading(true);
      try {
        let fetched: RawCatalogModel[] = [];
        try {
          const cloudList = (await fetchCloudProviderModels(provider)) as RawCatalogModel[];
          if (Array.isArray(cloudList) && cloudList.length > 0) {
            fetched = cloudList;
          }
        } catch {
          fetched = [];
        }

        if (provider === 'openrouter') {
          const hasArchMetadata = fetched.some(
            (m) =>
              Array.isArray(m.architecture?.output_modalities) ||
              Array.isArray(m.architecture?.input_modalities)
          );
          const hasRichOpenRouterImages = fetched.filter(isImageCapableModel).length >= 5;
          if (!hasRichOpenRouterImages || !hasArchMetadata) {
            try {
              const pubList = await fetchPublicOpenRouterCatalog();
              if (pubList.length > 0) {
                fetched = pubList;
              }
            } catch {
              // keep whatever fetched had or fall back to presets
            }
          } else {
            persistOpenRouterArchMap(fetched);
          }
        }

        liveRawModelsCache.set(provider, fetched);
        const merged = buildMergedImageOptions(provider, fetched);
        liveImageModelsCache.set(provider, merged);
        setLiveOptions(merged);
      } finally {
        setLoading(false);
      }
    },
    [provider]
  );

  useEffect(() => {
    if (liveRawModelsCache.has(provider)) {
      const rebuilt = buildMergedImageOptions(provider, liveRawModelsCache.get(provider)!);
      liveImageModelsCache.set(provider, rebuilt);
      setLiveOptions(rebuilt);
    } else {
      setLiveOptions(buildMergedImageOptions(provider, []));
      void loadModels(false);
    }
  }, [provider, loadModels]);

  useEffect(() => {
    if (!value || liveOptions.length === 0) return;
    const activeLow = value.toLowerCase();
    const isValid = liveOptions.some((m) => m.id.toLowerCase() === activeLow);
    const isCustomImage = IMAGE_MODEL_ID_PATTERN.test(activeLow);
    
    if (!isValid && !isCustomImage) {
      const firstValid = liveOptions.find((m) => m.isUserSelected) || liveOptions[0];
      if (firstValid && firstValid.id !== value) {
        onChange(firstValid.id);
      }
    }
  }, [value, liveOptions, onChange]);

  useEffect(() => {
    if (open) {
      if (!liveRawModelsCache.has(provider)) {
        setLiveOptions(buildMergedImageOptions(provider, []));
        void loadModels(false);
      } else {
        // Rebuild freshly from latest STORAGE_KEYS.settings selection when opening
        const rebuilt = buildMergedImageOptions(provider, liveRawModelsCache.get(provider)!);
        liveImageModelsCache.set(provider, rebuilt);
        setLiveOptions(rebuilt);
      }
      const timer = setTimeout(() => searchInputRef.current?.focus(), 40);
      return () => clearTimeout(timer);
    }
  }, [open, provider, loadModels]);

  const activeOption = useMemo<EaselModelOption>(() => {
    const found = liveOptions.find((m) => m.id === value);
    if (found) return found;
    const presetFound = (EASEL_CLOUD_MODEL_PRESETS[provider] || []).find((m) => m.id === value);
    if (presetFound) return { id: presetFound.id, label: presetFound.label, isPreset: true };
    const cleanVal = (value || '').trim();
    return {
      id: cleanVal,
      label: cleanVal ? cleanVal.split('/').pop() || cleanVal : '—',
    };
  }, [liveOptions, provider, value]);

  const curatedOptions = useMemo(() => {
    const activeLow = (value || '').trim().toLowerCase();
    const userSelectedList = liveOptions.filter((m) => m.isUserSelected);
    if (userSelectedList.length > 0) {
      // Strict user selection: ONLY show models explicitly selected by the user (plus currently active model if not in list)
      return liveOptions.filter(
        (m) => m.isUserSelected || (activeLow && m.id.toLowerCase() === activeLow)
      );
    }
    return liveOptions.filter(
      (m) => m.isPreset || (activeLow && m.id.toLowerCase() === activeLow)
    );
  }, [liveOptions, value]);

  const hasExtraCatalogModels = liveOptions.length > curatedOptions.length;

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    // Searching always searches across ALL live models so typing "flux" always hits everything
    if (q) {
      return liveOptions.filter(
        (m) => m.label.toLowerCase().includes(q) || m.id.toLowerCase().includes(q)
      );
    }
    return showAllCatalog ? liveOptions : curatedOptions;
  }, [liveOptions, curatedOptions, query, showAllCatalog]);

  const trimmedQuery = query.trim();
  const canUseCustomModelId =
    trimmedQuery.length >= 3 &&
    !trimmedQuery.includes(' ') &&
    !liveOptions.some((m) => m.id.toLowerCase() === trimmedQuery.toLowerCase());

  const visibleCount = query.trim() || showAllCatalog ? liveOptions.length : curatedOptions.length;
  const countLabel = t('easel.modelPicker.modelsCount', { count: visibleCount })
    .replace(/\{?\{count\}\}?/g, String(visibleCount))
    .replace(`{${visibleCount}}`, String(visibleCount));

  const customIdLabel = t('easel.modelPicker.useCustomId', { id: trimmedQuery })
    .replace(/\{?\{id\}\}?/g, trimmedQuery)
    .replace(`{${trimmedQuery}}`, trimmedQuery);

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="block text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
          {t('easel.modelPicker.activeLabel')}
        </span>
        <span className="text-[10px] font-medium text-[#5F6368] dark:text-[#9AA0A6]">
          {loading ? t('easel.modelPicker.loading') : countLabel}
        </span>
      </div>

      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="mx-btn w-full rounded-xl px-2.5 py-2 text-left flex items-center justify-between gap-2 transition-colors"
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 truncate text-xs font-semibold">
            {activeOption.isPreset && (
              <Sparkles className="w-3 h-3 shrink-0 text-[var(--lumina-accent-text)]" />
            )}
            <span className="truncate">{activeOption.label}</span>
          </div>
          {activeOption.id && activeOption.id !== activeOption.label && (
            <div className="truncate text-[10px] opacity-70 font-mono">{activeOption.id}</div>
          )}
        </div>
        <ChevronDown
          className={`w-4 h-4 shrink-0 opacity-75 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div className="mx-menu relative rounded-xl p-2 space-y-1.5">
          <div className="flex items-center gap-1.5">
            <div className="relative flex-1 min-w-0">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 opacity-55 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('easel.modelPicker.searchPlaceholder')}
                className="mx-input w-full rounded-lg pl-7 pr-2 py-1.5 text-xs outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => void loadModels(true)}
              disabled={loading}
              title={t('easel.modelPicker.refreshTitle')}
              className="mx-btn p-1.5 rounded-lg shrink-0 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {hasExtraCatalogModels && !query.trim() && (
            <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-black/5 dark:bg-white/6">
              <button
                type="button"
                onClick={() => setShowAllCatalog(false)}
                className={`rounded-md px-2 py-1 text-[11px] font-medium flex items-center justify-center gap-1 transition-colors ${
                  !showAllCatalog
                    ? 'bg-white dark:bg-[#282A2C] text-[#1F1F1F] dark:text-[#E3E3E3] shadow-xs'
                    : 'text-[#5F6368] dark:text-[#9AA0A6]'
                }`}
              >
                <Star className="w-3 h-3 shrink-0 text-amber-500" />
                <span className="truncate">{t('easel.modelPicker.filterCurated')}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowAllCatalog(true)}
                className={`rounded-md px-2 py-1 text-[11px] font-medium flex items-center justify-center gap-1 transition-colors ${
                  showAllCatalog
                    ? 'bg-white dark:bg-[#282A2C] text-[#1F1F1F] dark:text-[#E3E3E3] shadow-xs'
                    : 'text-[#5F6368] dark:text-[#9AA0A6]'
                }`}
              >
                <Globe className="w-3 h-3 shrink-0" />
                <span className="truncate">
                  {t('easel.modelPicker.filterAll', { count: liveOptions.length })
                    .replace(/\{?\{count\}\}?/g, String(liveOptions.length))
                    .replace(`{${liveOptions.length}}`, String(liveOptions.length))}
                </span>
              </button>
            </div>
          )}

          <div className="max-h-64 overflow-y-auto space-y-0.5 pr-0.5">
            {canUseCustomModelId && (
              <button
                type="button"
                onClick={() => {
                  onChange(trimmedQuery);
                  setOpen(false);
                  setQuery('');
                }}
                className="mx-menuitem w-full rounded-lg px-2 py-1.5 text-left text-xs flex items-center justify-between gap-2 font-medium text-[var(--lumina-accent-text)]"
              >
                <span className="truncate">{customIdLabel}</span>
                <Check className="w-3.5 h-3.5 shrink-0 opacity-70" />
              </button>
            )}

            {filteredOptions.map((opt) => {
              const isSelected = opt.id === value;
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-active={isSelected ? 'true' : undefined}
                  onClick={() => {
                    onChange(opt.id);
                    setOpen(false);
                  }}
                  className="mx-menuitem w-full rounded-lg px-2 py-1.5 text-left flex items-center justify-between gap-2 transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-xs font-medium truncate">
                      {opt.isUserSelected ? (
                        <Star className="w-3 h-3 shrink-0 text-amber-500 fill-current" />
                      ) : opt.isPreset ? (
                        <Sparkles className="w-3 h-3 shrink-0 text-[var(--lumina-accent-text)]" />
                      ) : null}
                      <span className="truncate">{opt.label}</span>
                    </div>
                    <div className="flex items-center gap-2 text-[10px] opacity-65">
                      <span className="truncate font-mono">{opt.id}</span>
                      {opt.priceHint && (
                        <span className="shrink-0 font-semibold">{opt.priceHint}</span>
                      )}
                    </div>
                  </div>
                  {isSelected && (
                    <Check className="w-3.5 h-3.5 shrink-0 text-[var(--lumina-accent-text)]" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}