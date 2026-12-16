import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Globe, Image as ImageIcon, RefreshCw, Sparkles, Star } from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext';
import { fetchCloudProviderModels } from '../../services/llmClient';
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

  const curatedOptions = useMemo(() => liveOptions.filter((m) => m.isUserSelected), [liveOptions]);
  const effectiveCurated = curatedOptions.length > 0 ? curatedOptions : liveOptions;
  const hasExtraCatalogModels = liveOptions.length > effectiveCurated.length;

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q) {
      return liveOptions.filter(
        (m) => m.label.toLowerCase().includes(q) || m.id.toLowerCase().includes(q)
      );
    }
    return showAllCatalog ? liveOptions : effectiveCurated;
  }, [liveOptions, effectiveCurated, query, showAllCatalog]);

  const trimmedQuery = query.trim();
  const canUseCustomModelId =
    trimmedQuery.length >= 3 &&
    !trimmedQuery.includes(' ') &&
    !liveOptions.some((m) => m.id.toLowerCase() === trimmedQuery.toLowerCase());

  const visibleCount = query.trim() || showAllCatalog ? liveOptions.length : effectiveCurated.length;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-[11px] opacity-75">
        <span>{t('easel.modelPicker.activeLabel')}</span>
        <span className="font-medium">
          {loading ? t('easel.modelPicker.loading') : `${visibleCount} Modelle`}
        </span>
      </div>

      <MxPillButton
        buttonRef={btnRef}
        fullWidth
        compact={false}
        active={open}
        title={activeOption.label}
        subtitle={activeOption.id && activeOption.id !== activeOption.label ? activeOption.id : undefined}
        leadingIcon={<ImageIcon className="w-3.5 h-3.5 text-[var(--lumina-accent-text)]" />}
        onClick={() => setOpen((prev) => !prev)}
      />

      <MxPortalPopover
        isOpen={open}
        onClose={() => setOpen(false)}
        anchorRef={btnRef}
        width={350}
      >
        <div className="space-y-2 flex flex-col min-h-0 text-xs">
          <div className="flex items-center gap-1.5">
            <div className="flex-1 min-w-0">
              <MxInput
                value={query}
                onChange={setQuery}
                withSearchIcon
                clearable
                placeholder={t('easel.modelPicker.searchPlaceholder')}
              />
            </div>
            <button
              type="button"
              onClick={() => void loadModels(true)}
              disabled={loading}
              title={t('easel.modelPicker.refreshTitle')}
              className="mx-btn p-2 rounded-xl border shrink-0 disabled:opacity-50"
              style={{ borderColor: 'var(--mx-card-border)' }}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {hasExtraCatalogModels && !query.trim() && (
            <div
              className="grid grid-cols-2 gap-1 p-1 rounded-xl border"
              style={{
                backgroundColor: 'var(--mx-surface-bg, var(--mx-card-bg))',
                borderColor: 'var(--mx-card-border)',
              }}
            >
              <button
                type="button"
                onClick={() => setShowAllCatalog(false)}
                className={`rounded-lg px-2 py-1 text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors ${
                  !showAllCatalog
                    ? 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-text)]'
                    : 'opacity-75 hover:opacity-100'
                }`}
              >
                <Star className="w-3 h-3 shrink-0 text-amber-500" />
                <span className="truncate">{t('easel.modelPicker.filterCurated')}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowAllCatalog(true)}
                className={`rounded-lg px-2 py-1 text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors ${
                  showAllCatalog
                    ? 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-text)]'
                    : 'opacity-75 hover:opacity-100'
                }`}
              >
                <Globe className="w-3 h-3 shrink-0" />
                <span className="truncate">Alle ({liveOptions.length})</span>
              </button>
            </div>
          )}

          <div className="max-h-64 overflow-y-auto space-y-1 pr-0.5">
            {canUseCustomModelId && (
              <button
                type="button"
                onClick={() => {
                  onChange(trimmedQuery);
                  setOpen(false);
                  setQuery('');
                }}
                className="w-full rounded-xl px-2.5 py-1.5 text-left flex items-center justify-between gap-2 font-semibold text-[var(--lumina-accent-text)] hover:bg-black/5 dark:hover:bg-white/6"
              >
                <span className="truncate">Eigene Modell-ID nutzen: {trimmedQuery}</span>
                <Check className="w-3.5 h-3.5 shrink-0" />
              </button>
            )}

            {filteredOptions.map((opt) => {
              const isSelected = opt.id === value;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    onChange(opt.id);
                    setOpen(false);
                  }}
                  className={`w-full rounded-xl px-2.5 py-1.5 text-left flex items-center justify-between gap-2 transition-colors ${
                    isSelected
                      ? 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-soft-fg)]'
                      : 'hover:bg-black/5 dark:hover:bg-white/6'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-xs font-semibold truncate">
                      {opt.isUserSelected ? (
                        <Star className="w-3 h-3 shrink-0 text-amber-500 fill-current" />
                      ) : opt.isPreset ? (
                        <Sparkles className="w-3 h-3 shrink-0 text-[var(--lumina-accent-text)]" />
                      ) : null}
                      <span className="truncate">{opt.label}</span>
                    </div>
                    <div className="flex items-center gap-2 text-[10.5px] opacity-70">
                      <span className="truncate font-mono">{opt.id}</span>
                      {opt.priceHint && <span className="shrink-0 font-semibold">{opt.priceHint}</span>}
                    </div>
                  </div>
                  {isSelected && <Check className="w-4 h-4 shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      </MxPortalPopover>
    </div>
  );
}
