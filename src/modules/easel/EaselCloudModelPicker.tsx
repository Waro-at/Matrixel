import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Globe, Image as ImageIcon, RefreshCw, Sparkles, Star } from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext';
import { fetchCloudProviderModels } from '../../services/llmClient';
import type { MxModelEntry } from '../../core/models/ModelRegistry';
import { MxModelSelector, type MxModelCatalogAdapter } from '../../core/models/MxModelSelector';
import { EASEL_CLOUD_MODEL_PRESETS } from './easelDb';
import type { EaselCloudProvider } from './easelTypes';
import {
  buildMergedImageOptions,
  fetchPublicOpenRouterCatalog,
  isImageCapableModel,
  liveImageModelsCache,
  liveRawModelsCache,
  OR_MODEL_ARCH_STORAGE_KEY,
  persistOpenRouterArchMap,
  type CachedOrModelArch,
  type EaselModelOption,
  type RawCatalogModel,
} from './easelModelCatalog';
import { MxPillButton } from '../../core/ui/MxPillButton';
import { MxPortalPopover } from '../../core/ui/MxPortalPopover';
import { MxInput } from '../../core/ui/MxInput';

export { OR_MODEL_ARCH_STORAGE_KEY, type CachedOrModelArch };

export interface EaselCloudModelPickerProps {
  provider: EaselCloudProvider;
  value: string;
  onChange: (modelId: string) => void;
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
  const btnRef = useRef<HTMLButtonElement | null>(null);

  const [liveOptions, setLiveOptions] = useState<EaselModelOption[]>(() => {
    const cachedRaw = liveRawModelsCache.get(provider);
    if (cachedRaw) return buildMergedImageOptions(provider, cachedRaw);
    return liveImageModelsCache.get(provider) || buildMergedImageOptions(provider, []);
  });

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
          if (Array.isArray(cloudList) && cloudList.length > 0) fetched = cloudList;
        } catch {
          fetched = [];
        }

        if (provider === 'openrouter') {
          const hasArch = fetched.some(
            (m) =>
              Array.isArray(m.architecture?.output_modalities) ||
              Array.isArray(m.architecture?.input_modalities)
          );
          if (fetched.filter(isImageCapableModel).length < 5 || !hasArch) {
            try {
              const pubList = await fetchPublicOpenRouterCatalog();
              if (pubList.length > 0) fetched = pubList;
            } catch {
              // Presets behalten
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
    const sync = () => {
      const rebuilt = buildMergedImageOptions(provider, liveRawModelsCache.get(provider) || []);
      liveImageModelsCache.set(provider, rebuilt);
      setLiveOptions(rebuilt);
    };
    window.addEventListener('matrixel:easel-config-changed', sync);
    return () => window.removeEventListener('matrixel:easel-config-changed', sync);
  }, [provider]);

  useEffect(() => {
    if (open) {
      if (!liveRawModelsCache.has(provider)) void loadModels(false);
      else {
        const rebuilt = buildMergedImageOptions(provider, liveRawModelsCache.get(provider)!);
        liveImageModelsCache.set(provider, rebuilt);
        setLiveOptions(rebuilt);
      }
    }
  }, [open, provider, loadModels]);

  const activeOption = useMemo<EaselModelOption>(() => {
    const found = liveOptions.find((m) => m.id === value);
    if (found) return found;
    const presetFound = (EASEL_CLOUD_MODEL_PRESETS[provider] || []).find((m) => m.id === value);
    if (presetFound) return { id: presetFound.id, label: presetFound.label, isPreset: true };
    const cleanVal = (value || '').trim();
    return { id: cleanVal, label: cleanVal ? cleanVal.split('/').pop() || cleanVal : 'Bildmodell wählen…' };
  }, [liveOptions, provider, value]);

  const curatedCount = useMemo(
    () => liveOptions.filter((m) => m.isUserSelected).length,
    [liveOptions]
  );
  const visibleCount = curatedCount > 0 ? curatedCount : liveOptions.length;

  // Unbenutzte Alt-Variablen aus dem Kopf sicher binden, falls tsconfig noUnusedLocals aktiv ist
  void query;
  void setQuery;
  void showAllCatalog;
  void setShowAllCatalog;
  void btnRef;

  const catalogEntries = useMemo<MxModelEntry[]>(
    () =>
      liveOptions.map((m) => ({
        key: m.id,
        profileId: 'gemini-cloud',
        selectModelId: m.id,
        modelId: m.id,
        displayName: m.label,
        providerId: String(provider),
        providerLabel: String(provider),
        source: 'cloud',
        capability: 'image',
        supportsVision: false,
        supportsThinking: false,
        isExperimentalAlias: false,
        catalogMeta: {
          isCurated: Boolean(m.isUserSelected),
          isPreset: Boolean(m.isPreset),
          priceHint: (m as { priceHint?: string }).priceHint,
        },
      })),
    [liveOptions, provider]
  );

  const catalogAdapter = useMemo<MxModelCatalogAdapter>(
    () => ({
      entries: catalogEntries,
      buttonSubtitle:
        activeOption.id && activeOption.id !== activeOption.label ? activeOption.id : undefined,
      leadingIcon: <ImageIcon className="w-3.5 h-3.5 text-[var(--lumina-accent-text)]" />,
      searchPlaceholder: t('easel.modelPicker.searchPlaceholder'),
      searchActionSlot: (
        <button
          type="button"
          onClick={() => void loadModels(true)}
          disabled={loading}
          title={t('easel.modelPicker.refreshTitle')}
          className="mx-btn p-2 rounded-xl border shrink-0 disabled:opacity-50 cursor-pointer"
          style={{ borderColor: 'var(--mx-card-border)' }}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      ),
      curatedFilterLabels: {
        curated: t('easel.modelPicker.filterCurated'),
        allPrefix: t('mxModelSelector.tabAll'),
      },
      allowCustomModelId: true,
      onOpenChange: setOpen,
    }),
    [catalogEntries, activeOption, loading, loadModels, t]
  );

  const standardPresetId = (EASEL_CLOUD_MODEL_PRESETS[provider] || [])[0]?.id;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-[11px] opacity-75">
        <span>{t('easel.modelPicker.activeLabel')}</span>
        <span className="font-medium">
          {loading ? t('easel.modelPicker.loading') : `${visibleCount} / ${liveOptions.length}`}
        </span>
      </div>

      <MxModelSelector
        value={value}
        onChange={onChange}
        capability="image"
        compact={false}
        fullWidth
        buttonLabelOverride={activeOption.label}
        catalogAdapter={catalogAdapter}
        slotId={`atelier-bild-${provider}`}
        rememberSelection
        pinnedModelValue={standardPresetId}
      />
    </div>
  );
}
