import React, { useState } from 'react';
import { Check, Cloud, Copy, ExternalLink, Eye, EyeOff, KeyRound, Plus, RefreshCw, Settings, ShieldCheck, Star, Trash2, X } from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext';
import { localizeModelCapability, localizeModelContext, localizeModelRole, localizeModelSpeed, localizeModelTagline, localizeProviderSummary } from '../../i18n/translations';
import { type AppSettings, type CloudProviderId, type CloudProvidersHealth, type CustomCloudModelEntry, type EngineProfile, type ThinkingMode } from '../../types/chat';
import { ALL_CURATED_CLOUD_MODELS, CLOUD_PROVIDERS, DEFAULT_ENABLED_CLOUD_MODELS, fetchCloudProviderModels, getCloudModelCatalogItem, getCloudModelDefaultThinking, getModelDefaults, isCloudProviderConfigured, parseCloudModelKey, toCloudModelKey, type GeminiCloudModelOption } from '../../services/llmClient';
import { formatThinkingModeLabel } from '../../services/memoryService';
import { isSameDefaultAi, type DefaultAiConfig } from '../../constants/defaultAi';
import { getAllProviderKeyStatuses, isNativeApp, removeApiKey, setApiKey } from '../../services/secureKeyStore';
import { testNativeCloudApiKey } from '../../services/nativeCloudClient';
import { SettingsCloudModelDefaultsCard } from './SettingsCloudModelDefaultsCard';
import { purgeDeletedModelFromWorkbench } from '../../modules/workbench/workbenchAgent';
import { clearEaselCloudModelIfMatches } from '../../modules/easel/easelDb';

export interface SettingsCloudEnginesSectionProps {
  activeProfile: EngineProfile;
  baselineCloudThinking: ThinkingMode;
  cloudHealth: CloudProvidersHealth;
  copiedCmd: string | null;
  copyCommand: (cmd: string) => Promise<void>;
  currentModelId: string;
  defaultAi: DefaultAiConfig | null;
  draftDefaults: { temperature: number; numCtx: number; thinkingMode?: ThinkingMode };
  editingModelId: string | null;
  effectiveCloudThinking: ThinkingMode;
  handleResetModelDefaultToBaseline: () => void;
  handleSaveModelDefaults: () => void;
  isDefaultsDirty: boolean;
  isOpen: boolean;
  modelDefaultsEditorRef: React.RefObject<HTMLDivElement | null>;
  onClearDefaultAi: () => void;
  onRefreshCloudHealth?: () => void | Promise<void>;
  onSetDefaultAi: (providerId: string, modelId: string) => void;
  onUpdateProfile: (profile: EngineProfile) => void;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  openInlineModelEditor: (modelId: string) => void;
  savedCustomEntry: { temperature: number; numCtx: number; thinkingMode?: ThinkingMode } | undefined;
  savedDefaultsToast: boolean;
  savedModelDefaults: { temperature: number; numCtx: number; thinkingMode?: ThinkingMode };
  setDraftDefaults: React.Dispatch<React.SetStateAction<{ temperature: number; numCtx: number; thinkingMode?: ThinkingMode }>>;
  setEditingModelId: React.Dispatch<React.SetStateAction<string | null>>;
  settings: AppSettings;
  targetCloudMeta: GeminiCloudModelOption | undefined;
  targetEditModelId: string;
}

export const SettingsCloudEnginesSection: React.FC<SettingsCloudEnginesSectionProps> = ({
  activeProfile,
  baselineCloudThinking,
  cloudHealth,
  copiedCmd,
  copyCommand,
  currentModelId,
  defaultAi,
  draftDefaults,
  editingModelId,
  effectiveCloudThinking,
  handleResetModelDefaultToBaseline,
  handleSaveModelDefaults,
  isDefaultsDirty,
  isOpen,
  modelDefaultsEditorRef,
  onClearDefaultAi,
  onRefreshCloudHealth,
  onSetDefaultAi,
  onUpdateProfile,
  onUpdateSettings,
  openInlineModelEditor,
  savedCustomEntry,
  savedDefaultsToast,
  savedModelDefaults,
  setDraftDefaults,
  setEditingModelId,
  settings,
  targetCloudMeta,
  targetEditModelId,
}) => {
  const { t } = useTranslation();
  const [hebammeActiveSpot, setHebammeActiveSpot] = React.useState<string | null>(null);
  React.useEffect(() => {
    const onSpot = (ev: Event) => setHebammeActiveSpot((ev as CustomEvent<string | null>).detail ?? null);
    window.addEventListener('matrixel:hebamme-active-spot', onSpot);
    return () => window.removeEventListener('matrixel:hebamme-active-spot', onSpot);
  }, []);
  const [liveModelFilter, setLiveModelFilter] = useState('');
  const [liveModelTagFilter, setLiveModelTagFilter] = useState<'all' | 'budget' | 'pro' | 'image' | 'free'>('all');
  const [cloudCategoryFilter, setCloudCategoryFilter] = useState<
    'all' | 'text' | 'reasoning' | 'image'
  >('all');
  const [selectedCloudProvider, setSelectedCloudProvider] = useState<CloudProviderId>('gemini');
  const [liveCloudModels, setLiveCloudModels] = useState<
    Partial<
      Record<
        CloudProviderId,
        Array<{ id: string; name: string; contextLength?: number; tags?: string[]; priceHint?: string }>
      >
    >
  >({});
  const [fetchingCloudProvider, setFetchingCloudProvider] = useState<CloudProviderId | null>(null);
  const [cloudCatalogError, setCloudCatalogError] = useState<string | null>(null);
  const [customCloudInput, setCustomCloudInput] = useState('');
  const nativePlatform = isNativeApp();
  const isFullMode = settings.uiMode !== 'simple';
  const [nativeKeyStatuses, setNativeKeyStatuses] = useState<Record<CloudProviderId, boolean>>({
    gemini: false,
    openai: false,
    anthropic: false,
    openrouter: false,
    mistral: false,
  });
  const [nativeKeyInput, setNativeKeyInput] = useState('');
  const [showNativeKey, setShowNativeKey] = useState(false);
  const [expandServerKeyBox, setExpandServerKeyBox] = useState(false);
  const [nativeKeyBusy, setNativeKeyBusy] = useState<null | 'save' | 'test' | 'delete'>(null);
  const [nativeKeyFeedback, setNativeKeyFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const enabledCloudKeyList =
    Array.isArray(settings.enabledCloudModels)
      ? settings.enabledCloudModels
      : DEFAULT_ENABLED_CLOUD_MODELS;
  const enabledCloudKeySet = new Set(
    enabledCloudKeyList.map((k) => parseCloudModelKey(k).qualifiedKey)
  );
  React.useEffect(() => {
    if (isOpen) {
      setCloudCatalogError(null);
      const parsedActive = parseCloudModelKey(activeProfile.selectedModel);
      setSelectedCloudProvider(parsedActive.provider);
    }
  }, [isOpen]);
  React.useEffect(() => {
    if (!isOpen || !nativePlatform) return;
    void getAllProviderKeyStatuses().then((statuses) => {
      setNativeKeyStatuses(statuses);
    });
  }, [isOpen, nativePlatform]);

  React.useEffect(() => {
    setNativeKeyInput('');
    setShowNativeKey(false);
    setNativeKeyFeedback(null);
  }, [isOpen, selectedCloudProvider]);
  const handlePasteApiKeyFromClipboard = async () => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
        const clip = (await navigator.clipboard.readText()).trim();
        if (clip) {
          setNativeKeyInput(clip);
          setNativeKeyFeedback(null);
          return;
        }
      }
      setNativeKeyFeedback({
        ok: false,
        message: t('settings.engines.nativeKeyInsertFirst'),
      });
    } catch {
      setNativeKeyFeedback({
        ok: false,
        message: 'Zwischenablage nicht freigegeben – bitte ins Feld klicken und Strg+V drücken.',
      });
    }
  };

  const handleSaveNativeKey = async (providerId: CloudProviderId) => {
    const trimmed = nativeKeyInput.trim();
    if (!trimmed) {
      setNativeKeyFeedback({
        ok: false,
        message: t('settings.engines.nativeKeyInsertFirst'),
      });
      return;
    }
    setNativeKeyBusy('save');
    setNativeKeyFeedback(null);
    try {
      if (isNativeApp()) {
        await setApiKey(providerId, trimmed);
        const nextStatuses = await getAllProviderKeyStatuses();
        setNativeKeyStatuses(nextStatuses);
      } else {
        const res = await fetch('/api/config/import-keys', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'Matrixel',
          },
          body: JSON.stringify({ keys: { [providerId]: trimmed } }),
        });
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) {
          throw new Error(data.error || t('settings.engines.nativeKeySaveError'));
        }
        await onRefreshCloudHealth?.();
      }
      setNativeKeyInput('');
      setShowNativeKey(false);
      setExpandServerKeyBox(false);
      setNativeKeyFeedback({
        ok: true,
        message: t('settings.engines.nativeKeySavedMsg'),
      });
    } catch (err: unknown) {
      setNativeKeyFeedback({
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : t('settings.engines.nativeKeySaveError'),
      });
    } finally {
      setNativeKeyBusy(null);
    }
  };

  const handleTestNativeKey = async (providerId: CloudProviderId) => {
    setNativeKeyBusy('test');
    setNativeKeyFeedback(null);
    try {
      if (isNativeApp() || nativeKeyInput.trim()) {
        const result = await testNativeCloudApiKey(
          providerId,
          nativeKeyInput.trim() || undefined
        );
        setNativeKeyFeedback({ ok: result.ok, message: result.message });
      } else {
        const models = await fetchCloudProviderModels(providerId);
        setNativeKeyFeedback({
          ok: true,
          message: '✅ ' + String(models.length) + ' Modelos / Modelle erreichbar.',
        });
      }
    } catch (err: unknown) {
      setNativeKeyFeedback({
        ok: false,
        message: err instanceof Error ? err.message : t('settings.engines.nativeKeyTestError'),
      });
    } finally {
      setNativeKeyBusy(null);
    }
  };

  const handleDeleteNativeKey = async (providerId: CloudProviderId) => {
    setNativeKeyBusy('delete');
    setNativeKeyFeedback(null);
    try {
      if (isNativeApp()) {
        await removeApiKey(providerId);
        const nextStatuses = await getAllProviderKeyStatuses();
        setNativeKeyStatuses(nextStatuses);
      } else {
        const res = await fetch('/api/config/import-keys', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'Matrixel',
          },
          body: JSON.stringify({ keys: { [providerId]: '' } }),
        });
        if (!res.ok) {
          throw new Error(t('settings.engines.nativeKeyDeleteError'));
        }
        await onRefreshCloudHealth?.();
      }
      setNativeKeyInput('');
      setNativeKeyFeedback({
        ok: true,
        message: t('settings.engines.nativeKeyDeletedMsg'),
      });
    } catch (err: unknown) {
      setNativeKeyFeedback({
        ok: false,
        message: err instanceof Error ? err.message : t('settings.engines.nativeKeyDeleteError'),
      });
    } finally {
      setNativeKeyBusy(null);
    }
  };

  const toggleCloudModelEnabled = (qualifiedKey: string, displayName?: string) => {
    const parsed = parseCloudModelKey(qualifiedKey);
    const normalized = parsed.qualifiedKey;
    const isCurrentlyEnabled = enabledCloudKeySet.has(normalized);
    if (isCurrentlyEnabled) {
      if (enabledCloudKeySet.size <= 1) return;
      const nextList = enabledCloudKeyList.filter(
        (k) => parseCloudModelKey(k).qualifiedKey !== normalized
      );
      onUpdateSettings({ enabledCloudModels: nextList });
      if (parseCloudModelKey(activeProfile.selectedModel).qualifiedKey === normalized && nextList[0]) {
        onUpdateProfile({ ...activeProfile, selectedModel: nextList[0] });
      }
    } else {
      const nextList = [...enabledCloudKeyList, normalized];
      const inCurated = ALL_CURATED_CLOUD_MODELS.some((m) => m.id === normalized);
      const existingCustom = settings.customCloudModels ?? [];
      const inCustom = existingCustom.some(
        (c) => toCloudModelKey(c.provider, c.modelId) === normalized
      );
      const nextHidden = (settings.hiddenCloudModels ?? []).filter(
        (k) => parseCloudModelKey(k).qualifiedKey !== normalized
      );
      if (!inCurated && !inCustom) {
        onUpdateSettings({
          enabledCloudModels: nextList,
          hiddenCloudModels: nextHidden,
          customCloudModels: [
            ...existingCustom,
            {
              provider: parsed.provider,
              modelId: parsed.modelId,
              ...(displayName && displayName !== parsed.modelId ? { name: displayName } : {}),
            },
          ],
        });
      } else {
        onUpdateSettings({ enabledCloudModels: nextList, hiddenCloudModels: nextHidden });
      }
    }
  };

  const ensureCloudModelEnabledAndActive = (qualifiedKey: string) => {
    const normalized = parseCloudModelKey(qualifiedKey).qualifiedKey;
    const nextHidden = (settings.hiddenCloudModels ?? []).filter(
      (k) => parseCloudModelKey(k).qualifiedKey !== normalized
    );
    if (!enabledCloudKeySet.has(normalized) || nextHidden.length !== (settings.hiddenCloudModels ?? []).length) {
      onUpdateSettings({
        enabledCloudModels: enabledCloudKeySet.has(normalized)
          ? enabledCloudKeyList
          : [...enabledCloudKeyList, normalized],
        hiddenCloudModels: nextHidden,
      });
    }
    onUpdateProfile({
      ...activeProfile,
      selectedModel: normalized,
    });
    setEditingModelId(null);
  };

  const mergeCuratedOpenRouterImageModels = (
    rawList: Array<{ id: string; name: string; contextLength?: number; tags?: string[]; priceHint?: string }>
  ) => {
    const curatedOpenRouterImages: Array<{
      id: string;
      name: string;
      tags: string[];
    }> = [
      {
        id: 'black-forest-labs/flux.2-pro',
        name: 'Black Forest Labs: FLUX.2 Pro',
        tags: ['image', 'pro'],
      },
      {
        id: 'black-forest-labs/flux.2-flex',
        name: 'Black Forest Labs: FLUX.2 Flex',
        tags: ['image', 'pro'],
      },
      {
        id: 'black-forest-labs/flux.2-klein-4b',
        name: 'Black Forest Labs: FLUX.2 Klein 4B (Schnell)',
        tags: ['image', 'budget'],
      },
      {
        id: 'black-forest-labs/flux-1.1-pro',
        name: 'Black Forest Labs: FLUX 1.1 Pro',
        tags: ['image', 'pro'],
      },
      {
        id: 'black-forest-labs/flux-schnell',
        name: 'Black Forest Labs: FLUX.1 Schnell',
        tags: ['image', 'budget'],
      },
      {
        id: 'google/gemini-2.5-flash-image-preview',
        name: 'Google: Gemini 2.5 Flash Image',
        tags: ['image', 'budget'],
      },
      {
        id: 'google/gemini-3.1-flash-image-preview',
        name: 'Google: Gemini 3.1 Flash Image',
        tags: ['image', 'pro'],
      },
      {
        id: 'bytedance-seed/seedream-4.5',
        name: 'ByteDance: Seedream 4.5',
        tags: ['image', 'pro'],
      },
      {
        id: 'openai/gpt-5-image-mini',
        name: 'OpenAI: GPT-5 Image Mini',
        tags: ['image', 'budget'],
      },
    ];

    const byId = new Map<
      string,
      { id: string; name: string; contextLength?: number; tags?: string[]; priceHint?: string }
    >();

    for (const m of rawList) {
      if (!m || !m.id) continue;
      const cleanId = m.id.trim();
      const lower = cleanId.toLowerCase();
      const autoTags = new Set<string>(Array.isArray(m.tags) ? m.tags : []);
      if (
        /flux|imagen|ideogram|recraft|riverflow|stable-diffusion|dall-e|-image|gpt-image|nano-banana|seedream/i.test(
          lower
        )
      ) {
        autoTags.add('image');
      }
      byId.set(cleanId, {
        ...m,
        id: cleanId,
        tags: Array.from(autoTags),
      });
    }

    for (const cur of curatedOpenRouterImages) {
      const existing = byId.get(cur.id);
      if (existing) {
        const mergedTags = Array.from(new Set([...(existing.tags ?? []), ...cur.tags]));
        byId.set(cur.id, {
          ...existing,
          name: existing.name || cur.name,
          tags: mergedTags,
        });
      } else {
        byId.set(cur.id, {
          id: cur.id,
          name: cur.name,
          tags: cur.tags,
        });
      }
    }

    return Array.from(byId.values()).sort((a, b) => a.id.localeCompare(b.id));
  };

  const handleFetchLiveCloudModels = async (provider: CloudProviderId) => {
    setFetchingCloudProvider(provider);
    setCloudCatalogError(null);
    try {
      const rawModels = await fetchCloudProviderModels(provider);
      const models =
        provider === 'openrouter'
          ? mergeCuratedOpenRouterImageModels(rawModels as Array<{ id: string; name: string; contextLength?: number; tags?: string[]; priceHint?: string }>)
          : rawModels;
      setLiveCloudModels((prev) => ({ ...prev, [provider]: models }));
    } catch (err: unknown) {
      setCloudCatalogError(
        err instanceof Error ? err.message : t('settings.engines.fetchModelsError')
      );
    } finally {
      setFetchingCloudProvider(null);
    }
  };

  const handleAddCustomCloudModel = (provider: CloudProviderId) => {
    const rawId = customCloudInput.trim();
    if (!rawId) return;
    const qualifiedKey = toCloudModelKey(provider, rawId);
    const existingCustom = settings.customCloudModels ?? [];
    const alreadyInCurated = ALL_CURATED_CLOUD_MODELS.some((m) => m.id === qualifiedKey);
    const alreadyInCustom = existingCustom.some(
      (c) => toCloudModelKey(c.provider, c.modelId) === qualifiedKey
    );
    const nextCustom: CustomCloudModelEntry[] =
      alreadyInCurated || alreadyInCustom
        ? existingCustom
        : [...existingCustom, { provider, modelId: rawId }];
    const nextEnabled = enabledCloudKeySet.has(qualifiedKey)
      ? enabledCloudKeyList
      : [...enabledCloudKeyList, qualifiedKey];
    const nextHidden = (settings.hiddenCloudModels ?? []).filter(
      (k) => parseCloudModelKey(k).qualifiedKey !== qualifiedKey
    );
    onUpdateSettings({
      customCloudModels: nextCustom,
      enabledCloudModels: nextEnabled,
      hiddenCloudModels: nextHidden,
    });
    setCustomCloudInput('');
  };

  const handleRemoveCloudModel = (qualifiedKey: string) => {
    const parsedDeleted = parseCloudModelKey(qualifiedKey);
    const normalized = parsedDeleted.qualifiedKey;
    const rawDeletedId = parsedDeleted.modelId;
    const nextCustom = (settings.customCloudModels ?? []).filter((c) => toCloudModelKey(c.provider, c.modelId) !== normalized);
    const prevHiddenSet = new Set((settings.hiddenCloudModels ?? []).map((k) => parseCloudModelKey(k).qualifiedKey));
    if (ALL_CURATED_CLOUD_MODELS.some((m) => parseCloudModelKey(m.id).qualifiedKey === normalized)) {
      prevHiddenSet.add(normalized);
    }
    const nextEnabled = enabledCloudKeyList.filter((k) => parseCloudModelKey(k).qualifiedKey !== normalized);
    onUpdateSettings({
      customCloudModels: nextCustom,
      hiddenCloudModels: Array.from(prevHiddenSet),
      enabledCloudModels: nextEnabled,
    });
    const nextDefs: NonNullable<EngineProfile['modelDefaults']> = {};
    let hadDef = false;
    for (const [k, v] of Object.entries(activeProfile.modelDefaults ?? {})) {
      if (parseCloudModelKey(k).qualifiedKey === normalized || k === rawDeletedId) hadDef = true;
      else nextDefs[k] = v;
    }
    const activeNorm = activeProfile.selectedModel.trim() ? parseCloudModelKey(activeProfile.selectedModel).qualifiedKey : '';
    const resetSel = activeNorm === normalized || activeProfile.selectedModel.trim() === rawDeletedId || nextEnabled.length === 0;
    if (resetSel || hadDef) {
      onUpdateProfile({
        ...activeProfile,
        selectedModel: resetSel ? (nextEnabled[0] ?? '') : activeProfile.selectedModel,
        modelDefaults: nextDefs,
      });
    }
    if (defaultAi && (isSameDefaultAi(defaultAi, activeProfile.id, normalized) || isSameDefaultAi(defaultAi, activeProfile.id, rawDeletedId) || parseCloudModelKey(defaultAi.model).qualifiedKey === normalized)) {
      onClearDefaultAi();
    }
    purgeDeletedModelFromWorkbench(normalized, rawDeletedId);
    clearEaselCloudModelIfMatches(rawDeletedId, parsedDeleted.provider);
    if (nextEnabled.length === 0 || (editingModelId && parseCloudModelKey(editingModelId).qualifiedKey === normalized)) {
      setEditingModelId(null);
    }
  };

  const handleRestoreHiddenCloudModels = (provider: CloudProviderId) => {
    const remainingHidden = (settings.hiddenCloudModels ?? []).filter(
      (k) => parseCloudModelKey(k).provider !== provider
    );
    onUpdateSettings({ hiddenCloudModels: remainingHidden });
  };

  const handleRemoveLiveModelRow = (provider: CloudProviderId, modelId: string) => {
    const qKey = toCloudModelKey(provider, modelId);
    setLiveCloudModels((prev) => ({
      ...prev,
      [provider]: (prev[provider] ?? []).filter((item) => item.id !== modelId),
    }));
    if (
      enabledCloudKeySet.has(qKey) ||
      (settings.customCloudModels ?? []).some(
        (c) => toCloudModelKey(c.provider, c.modelId) === qKey
      )
    ) {
      handleRemoveCloudModel(qKey);
    }
  };

                const activeProviderMeta =
                  CLOUD_PROVIDERS.find((p) => p.id === selectedCloudProvider) ?? CLOUD_PROVIDERS[0];
                const providerConfigured = isCloudProviderConfigured(
                  cloudHealth,
                  activeProviderMeta.id
                );
                const hiddenCloudSet = new Set(
                  (settings.hiddenCloudModels ?? []).map((k) => parseCloudModelKey(k).qualifiedKey)
                );
                const hiddenForProviderCount = (settings.hiddenCloudModels ?? []).filter(
                  (k) => parseCloudModelKey(k).provider === activeProviderMeta.id
                ).length;
                const curatedForProvider = ALL_CURATED_CLOUD_MODELS.filter(
                  (m) =>
                    (m.provider ?? 'gemini') === activeProviderMeta.id &&
                    !hiddenCloudSet.has(parseCloudModelKey(m.id).qualifiedKey)
                );
                const customForProvider: GeminiCloudModelOption[] = (
                  settings.customCloudModels ?? []
                )
                  .filter(
                    (c) =>
                      c.provider === activeProviderMeta.id &&
                      !hiddenCloudSet.has(toCloudModelKey(c.provider, c.modelId))
                  )
                  .map((c) =>
                    getCloudModelCatalogItem(
                      toCloudModelKey(c.provider, c.modelId),
                      settings.customCloudModels
                    )
                  )
                  .filter((cm) => !curatedForProvider.some((cur) => cur.id === cm.id));

                const providerModels = [...curatedForProvider, ...customForProvider];
                const filteredProviderModels =
                  activeProviderMeta.id === 'gemini'
                    ? providerModels.filter(
                        (m) =>
                          cloudCategoryFilter === 'all' || m.category === cloudCategoryFilter
                      )
                    : providerModels;

                const rawLiveModelsForProvider = liveCloudModels[activeProviderMeta.id] ?? [];
                const liveModelsForProvider =
                  activeProviderMeta.id === 'openrouter' && rawLiveModelsForProvider.length > 0
                    ? mergeCuratedOpenRouterImageModels(rawLiveModelsForProvider)
                    : rawLiveModelsForProvider;

                const activeEnabledProvidersSummary = Array.from(
                  new Set(
                    enabledCloudKeyList.map((k) => {
                      const p = parseCloudModelKey(k).provider;
                      return CLOUD_PROVIDERS.find((m) => m.id === p)?.shortName ?? p;
                    })
                  )
                ).join(', ');
                const envLineSample = `${activeProviderMeta.envVar}="${t('modal.set.envPlaceholderValue')}"`;

                return (
    <div data-hebamme="api-keys" data-hebamme-spot="set-cloud-apikey" className="rounded-2xl border border-black/10 dark:border-white/10 bg-white/60 dark:bg-white/[0.04] p-4 space-y-4">
                    {/* Beginner Guide + Purpose */}
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                          {t('settings.engines.cloudHeader')}
                        </div>
                        <p className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] leading-relaxed">
                          {t('settings.engines.cloudHeaderDesc', {
                            count: enabledCloudKeySet.size,
                            providers: activeEnabledProvidersSummary,
                          })}
                        </p>
                      </div>
                    </div>

                    {/* Beginner Info Banner */}
                    <div className="rounded-xl border border-black/8 dark:border-white/8 bg-white/80 dark:bg-black/28 px-3.5 py-2.5 text-[11px] leading-relaxed text-[#444746] dark:text-[#C4C7C5]">
                      <span className="font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                        {t('settings.engines.beginnerTitle')}
                      </span>{' '}
                      {nativePlatform
                        ? t('settings.engines.beginnerNative')
                        : t('settings.engines.beginnerWeb')}
                    </div>

                    {/* Provider Tabs */}
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                      {CLOUD_PROVIDERS.map((prov) => {
                        const isSelected = prov.id === activeProviderMeta.id;
                        const isReady =
                          isCloudProviderConfigured(cloudHealth, prov.id) ||
                          (nativePlatform && nativeKeyStatuses[prov.id]);
                        return (
                          <button
                            key={prov.id}
                            type="button"
                            onClick={() => {
                              setSelectedCloudProvider(prov.id);
                              setCloudCatalogError(null);
                              setCustomCloudInput('');
                            }}
                            className={`min-h-[54px] flex flex-col items-start justify-between rounded-xl border px-2.5 py-2 text-left transition-colors ${
                              isSelected
                                ? 'border-[var(--lumina-accent)] bg-white dark:bg-white/[0.11]'
                                : 'border-black/10 dark:border-white/10 bg-white/60 dark:bg-black/25 hover:bg-white dark:hover:bg-white/[0.08]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1 w-full">
                              <span className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] truncate">
                                {prov.shortName}
                              </span>
                              {prov.beginnerBadge && (
                                <span className="text-[9px] font-medium text-[var(--lumina-accent-text)] shrink-0">
                                  {t('settings.engines.tipBadge')}
                                </span>
                              )}
                            </div>
                            <span
                              className={`text-[10px] font-medium truncate ${
                                isReady
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-[#5F6368] dark:text-[#9AA0A6]'
                              }`}
                            >
                              {isReady
                                ? t('settings.engines.ready')
                                : t('settings.engines.keyMissing')}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Active Provider Info & Setup Hint */}
                    <div className="rounded-xl border border-black/8 dark:border-white/8 bg-white/80 dark:bg-black/28 p-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                              {activeProviderMeta.name}
                            </span>
                            <span
                              className={`text-[11px] font-medium ${
                                providerConfigured || (nativePlatform && nativeKeyStatuses[activeProviderMeta.id])
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-amber-600 dark:text-amber-400'
                              }`}
                            >
                              ·{' '}
                              {nativePlatform
                                ? nativeKeyStatuses[activeProviderMeta.id] || providerConfigured
                                  ? t('settings.engines.deviceKeyActive')
                                  : t('settings.engines.noDeviceKey')
                                : providerConfigured
                                ? t('settings.engines.serverKeyActive')
                                : t('settings.engines.envNotFound', {
                                    envVar: activeProviderMeta.envVar,
                                  })}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] leading-snug">
                            {localizeProviderSummary(activeProviderMeta.id, t)}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <a
                            href={activeProviderMeta.consoleUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[32px] inline-flex items-center gap-1 rounded-lg border border-black/10 dark:border-white/10 px-2.5 py-1 text-[11px] font-medium text-[#1F1F1F] dark:text-[#E3E3E3] hover:bg-black/5 dark:hover:bg-white/6 transition-colors"
                          >
                            <span>{activeProviderMeta.consoleLabel}</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                          <button
                            type="button"
                            disabled={
                              !(providerConfigured || (nativePlatform && nativeKeyStatuses[activeProviderMeta.id])) ||
                              fetchingCloudProvider === activeProviderMeta.id
                            }
                            onClick={() => void handleFetchLiveCloudModels(activeProviderMeta.id)}
                            className="min-h-[32px] inline-flex items-center gap-1.5 rounded-lg bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] px-2.5 py-1 text-[11px] font-medium hover:opacity-90 disabled:opacity-40 disabled:pointer-events-none transition-opacity"
                            title={
                              providerConfigured || (nativePlatform && nativeKeyStatuses[activeProviderMeta.id])
                                ? t('settings.engines.fetchModelsTooltipReady', {
                                    name: activeProviderMeta.name,
                                  })
                                : nativePlatform
                                ? t('settings.engines.fetchModelsTooltipNoDevice')
                                : t('settings.engines.fetchModelsTooltipNoEnv', {
                                    envVar: activeProviderMeta.envVar,
                                  })
                            }
                          >
                            <RefreshCw
                              className={`w-3 h-3 ${
                                fetchingCloudProvider === activeProviderMeta.id ? 'animate-spin' : ''
                              }`}
                            />
                            <span>
                              {liveModelsForProvider.length > 0
                                ? t('settings.engines.reloadModels')
                                : t('settings.engines.loadLiveList')}
                            </span>
                          </button>
                        </div>
                      </div>

                      {/* Universal Interactive API Key Management (Android Keystore + Desktop/Linux/Server .env) */}
                      {(() => {
                        const keyIsActive = Boolean(
                          providerConfigured || (nativePlatform && nativeKeyStatuses[activeProviderMeta.id])
                        );
                        const showInputArea = !keyIsActive || expandServerKeyBox || nativePlatform;
                        return (
                          <div className="rounded-xl border border-black/10 dark:border-white/10 bg-white/60 dark:bg-white/[0.04] p-3 space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                                <KeyRound className="w-3.5 h-3.5 text-[var(--lumina-accent-text)]" />
                                <span>
                                  {t('settings.engines.nativeKeyTitle', {
                                    provider: activeProviderMeta.shortName,
                                  })}
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                <span
                                  className={
                                    'inline-flex items-center gap-1 text-[11px] font-medium ' +
                                    (keyIsActive
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : 'text-[#5F6368] dark:text-[#9AA0A6]')
                                  }
                                >
                                  {keyIsActive && <ShieldCheck className="w-3.5 h-3.5" />}
                                  {keyIsActive
                                    ? nativePlatform
                                      ? t('settings.engines.nativeKeyStored')
                                      : t('settings.engines.serverKeyActive')
                                    : t('settings.engines.nativeKeyNotStored')}
                                </span>
                                {keyIsActive && !nativePlatform && (
                                  <button
                                    type="button"
                                    onClick={() => setExpandServerKeyBox((prev) => !prev)}
                                    className="rounded-lg border border-black/10 dark:border-white/12 px-2 py-0.5 text-[11px] font-medium text-[#1F1F1F] dark:text-[#E3E3E3] hover:bg-black/5 dark:hover:bg-white/8 transition-colors"
                                  >
                                    {expandServerKeyBox ? '✕' : '🔑 ' + t('common.edit')}
                                  </button>
                                )}
                              </div>
                            </div>

                            {showInputArea && (
                              <>
                                <div className="flex items-center gap-1.5">
                                  <div className="relative flex-1 min-w-0">
                                    <input
                                      type={showNativeKey ? 'text' : 'password'}
                                      value={nativeKeyInput}
                                      onChange={(e) => setNativeKeyInput(e.target.value)}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter' && nativeKeyInput.trim()) {
                                          void handleSaveNativeKey(activeProviderMeta.id);
                                        }
                                      }}
                                      placeholder={
                                        keyIsActive
                                          ? t('settings.engines.nativeKeyOverwritePlaceholder')
                                          : t('settings.engines.nativeKeyInsertPlaceholder', {
                                              provider: activeProviderMeta.shortName,
                                            })
                                      }
                                      autoComplete="off"
                                      spellCheck={false}
                                      className="w-full min-h-[40px] rounded-lg border border-black/12 dark:border-white/12 bg-white/80 dark:bg-black/28 pl-3 pr-20 py-1.5 text-xs font-mono text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
                                    />
                                    <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
                                      <button
                                        type="button"
                                        onClick={() => void handlePasteApiKeyFromClipboard()}
                                        title="Clipboard / Einfügen"
                                        className="px-1.5 py-1 rounded-md text-[11px] font-semibold text-[var(--lumina-accent-text)] hover:bg-black/6 dark:hover:bg-white/10 transition-colors"
                                      >
                                        📋
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setShowNativeKey((prev) => !prev)}
                                        className="p-1 rounded-md text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/6 dark:hover:bg-white/10"
                                        title={
                                          showNativeKey
                                            ? t('settings.engines.nativeKeyHide')
                                            : t('settings.engines.nativeKeyShow')
                                        }
                                      >
                                        {showNativeKey ? (
                                          <EyeOff className="w-3.5 h-3.5" />
                                        ) : (
                                          <Eye className="w-3.5 h-3.5" />
                                        )}
                                      </button>
                                    </div>
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={nativeKeyBusy !== null || !nativeKeyInput.trim()}
                                    onClick={() => void handleSaveNativeKey(activeProviderMeta.id)}
                                    className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] px-3 py-1.5 text-xs font-semibold hover:opacity-90 disabled:opacity-40 disabled:pointer-events-none transition-opacity"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                    <span>{t('common.save')}</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={
                                      nativeKeyBusy !== null ||
                                      (!nativeKeyInput.trim() && !keyIsActive)
                                    }
                                    onClick={() => void handleTestNativeKey(activeProviderMeta.id)}
                                    className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-black/12 dark:border-white/12 bg-white/80 dark:bg-black/28 px-3 py-1.5 text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] hover:bg-black/5 dark:hover:bg-white/8 disabled:opacity-40 disabled:pointer-events-none transition-colors"
                                  >
                                    <RefreshCw
                                      className={'w-3.5 h-3.5 ' + (nativeKeyBusy === 'test' ? 'animate-spin' : '')}
                                    />
                                    <span>{t('settings.engines.nativeKeyTestBtn')}</span>
                                  </button>
                                  {keyIsActive && (
                                    <button
                                      type="button"
                                      disabled={nativeKeyBusy !== null}
                                      onClick={() => void handleDeleteNativeKey(activeProviderMeta.id)}
                                      className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-rose-500/25 bg-rose-500/8 px-3 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-500/15 disabled:opacity-40 disabled:pointer-events-none transition-colors"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                      <span>{t('common.delete')}</span>
                                    </button>
                                  )}
                                </div>
                              </>
                            )}

                            {nativeKeyFeedback && (
                              <div
                                className={
                                  'rounded-lg px-3 py-2 text-[11px] leading-relaxed ' +
                                  (nativeKeyFeedback.ok
                                    ? 'bg-emerald-500/12 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                                    : 'bg-rose-500/12 border border-rose-500/20 text-rose-700 dark:text-rose-300')
                                }
                              >
                                {nativeKeyFeedback.message}
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      {cloudCatalogError && (
                        <div className="rounded-lg bg-rose-500/10 border border-rose-500/20 px-3 py-2 text-[11px] text-rose-700 dark:text-rose-300">
                          {cloudCatalogError}
                        </div>
                      )}
                    </div>

                    {/* Category Filter (All Cloud Providers) */}
                    <div data-hebamme-spot="set-cloud-catalog" className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-black/5 dark:bg-white/6">
                        {(
                          [
                            { id: 'all', label: t('settings.engines.catAll') },
                            { id: 'text', label: t('settings.engines.catText') },
                            { id: 'reasoning', label: t('settings.engines.catReasoning') },
                            { id: 'image', label: t('settings.engines.catImage') },
                          ] as const
                        ).map((tab) => (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => setCloudCategoryFilter(tab.id)}
                            className={`min-h-[34px] rounded-lg px-2 py-1 text-xs font-medium whitespace-nowrap truncate transition-colors ${
                              cloudCategoryFilter === tab.id
                                ? 'bg-white dark:bg-white/[0.11] text-[#1F1F1F] dark:text-[#E3E3E3] shadow-xs'
                                : 'text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3]'
                            }`}
                          >
                            {tab.label}
                          </button>
                        ))}
                      </div>

                    {/* Curated + Custom Models for Selected Provider */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {filteredProviderModels.map((m) => {
                        const qualifiedKey = parseCloudModelKey(m.id).qualifiedKey;
                        const isChosen =
                          parseCloudModelKey(activeProfile.selectedModel).qualifiedKey === qualifiedKey;
                        const isInQuickMenu = enabledCloudKeySet.has(qualifiedKey);
                        const isEditingThis =
                          parseCloudModelKey(targetEditModelId).qualifiedKey === qualifiedKey &&
                          editingModelId !== null;
                        const customEntry = activeProfile.modelDefaults?.[qualifiedKey];
                        const defaultThinking = getCloudModelDefaultThinking(
                          activeProfile,
                          qualifiedKey
                        );
                        const modelDefaultsVal = getModelDefaults(activeProfile, qualifiedKey);
                        const isImageModel = m.category === 'image';
                        const canEditDefaults =
                          !isImageModel &&
                          (Boolean(m.supportsThinking) || Boolean(m.supportsTemperature));

                        return (
                          <div
                            key={qualifiedKey}
                            className={`rounded-xl border transition-colors flex flex-col justify-between ${
                              isChosen
                                ? 'border-[var(--lumina-accent)] bg-white dark:bg-white/[0.11]'
                                : isEditingThis
                                ? 'border-[var(--lumina-accent)]/60 bg-white/90 dark:bg-white/[0.08]'
                                : 'border-black/10 dark:border-white/10 bg-white/70 dark:bg-black/25 hover:bg-white dark:hover:bg-white/[0.10]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => ensureCloudModelEnabledAndActive(qualifiedKey)}
                              className="w-full p-3 pb-2 text-left space-y-1.5"
                            >
                              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-2 w-full">
                                <div className="min-w-0 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                                  <span className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] break-all sm:truncate">
                                    {m.name}
                                  </span>
                                  {m.recommended && (
                                    <span className="text-[10px] font-medium text-[var(--lumina-accent-text)] shrink-0">
                                      · {t('common.recommended')}
                                    </span>
                                  )}
                                </div>
                                <span className="text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6] shrink-0">
                                  {isChosen ? t('common.active') : localizeModelRole(m.roleLabel, t)}
                                </span>
                              </div>

                              <div className="text-[11px] leading-snug text-[#5F6368] dark:text-[#9AA0A6] line-clamp-2">
                                {localizeModelTagline(m, t)}
                              </div>

                              <div className="text-[10px] font-mono tabular-nums text-[#5F6368] dark:text-[#9AA0A6] break-words sm:truncate">
                                {[
                                  localizeModelContext(m.contextLabel, t),
                                  localizeModelSpeed(m.speedLabel, t),
                                  ...m.capabilities.slice(0, 2).map((cap) => localizeModelCapability(cap, t)),
                                  m.requiresPaidKey && activeProviderMeta.id === 'gemini'
                                    ? t('modal.model.paidKey')
                                    : null,
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </div>
                            </button>

                            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 border-t border-black/6 dark:border-white/6">
                              <label className="inline-flex items-center gap-1.5 cursor-pointer text-[11px] font-medium text-[#444746] dark:text-[#C4C7C5] select-none min-w-0">
                                <input
                                  type="checkbox"
                                  checked={isInQuickMenu}
                                  disabled={isInQuickMenu && enabledCloudKeySet.size <= 1}
                                  onChange={() => toggleCloudModelEnabled(qualifiedKey)}
                                  className="h-3.5 w-3.5 rounded accent-[var(--lumina-accent)] cursor-pointer shrink-0"
                                />
                                <span className="truncate">
                                  {isInQuickMenu
                                    ? t('settings.engines.inQuickMenu')
                                    : t('settings.engines.addToMenu')}
                                </span>
                              </label>

                              <div className="flex items-center gap-1 shrink-0">
                                <span className="text-[10px] font-mono tabular-nums text-[#5F6368] dark:text-[#9AA0A6]">
                                  {isImageModel
                                    ? t('settings.engines.imageTag')
                                    : m.supportsThinking && defaultThinking
                                    ? formatThinkingModeLabel(defaultThinking)
                                    : m.supportsTemperature
                                    ? `T ${modelDefaultsVal.temperature.toFixed(1)}`
                                    : ''}
                                  {customEntry ? ' · ✓' : ''}
                                </span>

                                <button
                                  type="button"
                                  onClick={() => handleRemoveCloudModel(qualifiedKey)}
                                  className="min-h-[28px] min-w-[28px] flex items-center justify-center rounded-lg text-[#5F6368] dark:text-[#9AA0A6] hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                                  title={t('settings.engines.removeFromList', { name: m.name })}
                                  aria-label={t('settings.engines.removeFromList', { name: m.name })}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>

                                {canEditDefaults && (
                                  <button
                                    type="button"
                                    onClick={() => openInlineModelEditor(qualifiedKey)}
                                    className={`min-h-[28px] min-w-[28px] flex items-center justify-center rounded-lg transition-colors ${
                                      isEditingThis
                                        ? 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-soft-fg)]'
                                        : 'text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/6 dark:hover:bg-white/8 hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3]'
                                    }`}
                                    title={t('settings.engines.editDefaultsTitle', { name: m.name })}
                                    aria-label={t('settings.engines.editDefaultsTitle', { name: m.name })}
                                  >
                                    <Settings className="w-3.5 h-3.5" />
                                  </button>
                                )}

                                {(() => {
                                  const isStdModel = isSameDefaultAi(
                                    defaultAi,
                                    activeProfile.id,
                                    qualifiedKey
                                  );
                                  return (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (isStdModel) {
                                          onClearDefaultAi();
                                        } else {
                                          onSetDefaultAi(activeProfile.id, qualifiedKey);
                                        }
                                      }}
                                      className={`min-h-[28px] min-w-[28px] flex items-center justify-center rounded-lg transition-colors ${
                                        isStdModel
                                          ? 'text-amber-500 dark:text-amber-400 bg-amber-500/12'
                                          : 'text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/6 dark:hover:bg-white/8 hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3]'
                                      }`}
                                      title={
                                        isStdModel
                                          ? t('app.modelIsDefaultTooltip', { name: m.name })
                                          : t('app.setModelAsDefaultTooltip', { name: m.name })
                                      }
                                      aria-label={
                                        isStdModel
                                          ? t('app.modelIsDefaultTooltip', { name: m.name })
                                          : t('app.setModelAsDefaultTooltip', { name: m.name })
                                      }
                                      aria-pressed={isStdModel}
                                    >
                                      <Star className={`w-3.5 h-3.5 ${isStdModel ? 'fill-current' : ''}`} />
                                    </button>
                                  );
                                })()}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {hiddenForProviderCount > 0 && (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => handleRestoreHiddenCloudModels(activeProviderMeta.id)}
                          className="text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6] hover:text-[var(--lumina-accent-text)] underline underline-offset-2 transition-colors"
                        >
                          {t('settings.engines.restoreHiddenCloud', {
                            count: hiddenForProviderCount,
                            provider: activeProviderMeta.shortName,
                          })}
                        </button>
                      </div>
                    )}

                    {/* Manual Model ID Adder + Live Model Picker (all Cloud Providers including Gemini) */}
                    <div data-hebamme-spot="set-cloud-custom" className="space-y-2.5 pt-1">
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={customCloudInput}
                          onChange={(e) => setCustomCloudInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleAddCustomCloudModel(activeProviderMeta.id);
                            }
                          }}
                          placeholder={
                            activeProviderMeta.id === 'gemini'
                              ? t('settings.engines.addModelPlaceholderGemini')
                              : activeProviderMeta.id === 'openrouter'
                              ? t('settings.engines.addModelPlaceholderOpenrouter')
                              : activeProviderMeta.id === 'anthropic'
                              ? t('settings.engines.addModelPlaceholderAnthropic')
                              : activeProviderMeta.id === 'openai'
                              ? t('settings.engines.addModelPlaceholderOpenai')
                              : t('settings.engines.addModelPlaceholderMistral')
                          }
                          className="flex-1 min-h-[38px] rounded-xl bg-white/80 dark:bg-black/28 border border-black/12 dark:border-white/12 px-3 text-xs font-mono text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
                        />
                        <button
                          type="button"
                          disabled={!customCloudInput.trim()}
                          onClick={() => handleAddCustomCloudModel(activeProviderMeta.id)}
                          className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-black/12 dark:border-white/12 bg-white/80 dark:bg-black/28 px-3 text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] hover:border-[var(--lumina-accent)] disabled:opacity-40 transition-colors shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>{t('common.add')}</span>
                        </button>
                      </div>

                      {liveModelsForProvider.length > 0 && (
                        <div className="rounded-xl border border-black/10 dark:border-white/10 bg-white/80 dark:bg-black/28 p-3 space-y-2">
                          <div className="space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                              <span>
                                {t('settings.engines.liveLoadedTitle', {
                                  provider: activeProviderMeta.shortName,
                                  count: liveModelsForProvider.length,
                                })}
                              </span>
                              <input
                                type="text"
                                value={liveModelFilter}
                                onChange={(e) => setLiveModelFilter(e.target.value)}
                                placeholder="🔍 Modell suchen (z. B. flash, lite, hydrogen, qwen)…"
                                className="min-w-[210px] flex-1 sm:flex-initial rounded-lg border border-black/12 dark:border-white/15 bg-white/60 dark:bg-white/[0.04] px-2.5 py-1 text-xs text-[#1F1F1F] dark:text-[#E3E3E3]"
                              />
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {([
                                ['all', 'Alle'],
                                ['budget', '⚡ Spar-Tipp'],
                                ['pro', '🧠 Profi & Code'],
                                ['image', '🎨 Bild-KI'],
                                ['free', '🆓 Kostenlos'],
                              ] as const).map(([tagId, tagLabel]) => {
                                const active = liveModelTagFilter === tagId;
                                return (
                                  <button
                                    key={tagId}
                                    type="button"
                                    onClick={() => setLiveModelTagFilter(tagId)}
                                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors border ${
                                      active
                                        ? 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-text)] border-transparent'
                                        : 'border-black/10 dark:border-white/10 text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/5'
                                    }`}
                                  >
                                    {tagLabel}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                          <div className="max-h-64 overflow-y-auto">
                            {liveModelsForProvider
                              .filter((lm) => {
                                const lmTags = ((lm: { id: string; name: string; contextLength?: number; tags?: string[]; priceHint?: string }): string[] => {
                                if (Array.isArray(lm.tags) && lm.tags.length > 0) return lm.tags;
                                const idLow = String(lm.id || '').toLowerCase();
                                const tgs: string[] = [];
                                if (idLow.endsWith(':free')) tgs.push('free');
                                if (/flux|imagen|ideogram|recraft|riverflow|stable-diffusion|dall-e|-image/.test(idLow)) tgs.push('image');
                                if (/coder|deepseek-r1|deepseek-pro|qwq|-pro\b|sonnet|opus|\bo1\b|\bo3\b|\bo4\b|argon|neon|carbon/.test(idLow)) tgs.push('pro');
                                if (tgs.includes('free') || /flash|lite|mini|nano|haiku|hydrogen|8b|7b|3b/.test(idLow)) tgs.push('budget');
                                return tgs;
                              })(lm);
                                if (liveModelTagFilter !== 'all' && !lmTags.includes(liveModelTagFilter)) return false;
                                const q = liveModelFilter.trim().toLowerCase();
                                if (!q) return true;
                                return lm.id.toLowerCase().includes(q) || (lm.name || '').toLowerCase().includes(q);
                              })
                              .map((lm) => {
                              const qKey = toCloudModelKey(activeProviderMeta.id, lm.id);
                              const isEnabled = enabledCloudKeySet.has(qKey);
                              const isChosenLive =
                                parseCloudModelKey(activeProfile.selectedModel).qualifiedKey === qKey;
                              return (
                                <div
                                  key={lm.id}
                                  className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 py-2 border-b border-black/5 dark:border-white/5 last:border-b-0 text-xs"
                                >
                                  <div className="min-w-0 flex-1 space-y-0.5">
                                    {(() => {
                                      const rowTags = ((lm: { id: string; name: string; contextLength?: number; tags?: string[]; priceHint?: string }): string[] => {
                                if (Array.isArray(lm.tags) && lm.tags.length > 0) return lm.tags;
                                const idLow = String(lm.id || '').toLowerCase();
                                const tgs: string[] = [];
                                if (idLow.endsWith(':free')) tgs.push('free');
                                if (/flux|imagen|ideogram|recraft|riverflow|stable-diffusion|dall-e|-image/.test(idLow)) tgs.push('image');
                                if (/coder|deepseek-r1|deepseek-pro|qwq|-pro\b|sonnet|opus|\bo1\b|\bo3\b|\bo4\b|argon|neon|carbon/.test(idLow)) tgs.push('pro');
                                if (tgs.includes('free') || /flash|lite|mini|nano|haiku|hydrogen|8b|7b|3b/.test(idLow)) tgs.push('budget');
                                return tgs;
                              })(lm);
                                      const ctxK = typeof lm.contextLength === 'number' && lm.contextLength > 0
                                        ? (lm.contextLength >= 1_000_000 ? `${(lm.contextLength / 1_000_000).toFixed(1).replace('.0', '')}M Kontext` : `${Math.round(lm.contextLength / 1000)}k Kontext`)
                                        : null;
                                      const pHint = (lm as { id: string; name: string; contextLength?: number; tags?: string[]; priceHint?: string }).priceHint;
                                      return (
                                        <div className="flex flex-wrap items-center gap-1.5">
                                          <span className="font-mono text-[11px] text-[#1F1F1F] dark:text-[#E3E3E3] break-all sm:truncate">{lm.id}</span>
                                          {rowTags.includes('free') && (
                                            <span className="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-emerald-500/12 text-emerald-700 dark:text-emerald-300">🆓 Gratis</span>
                                          )}
                                          {rowTags.includes('budget') && !rowTags.includes('free') && (
                                            <span className="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-sky-500/12 text-sky-700 dark:text-sky-300">⚡ Spar-Tipp</span>
                                          )}
                                          {rowTags.includes('pro') && (
                                            <span className="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-purple-500/12 text-purple-700 dark:text-purple-300">🧠 Profi</span>
                                          )}
                                          {rowTags.includes('image') && (
                                            <span className="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300">🎨 Bild-KI</span>
                                          )}
                                          {(ctxK || pHint) && (
                                            <span className="text-[9.5px] text-[#5F6368] dark:text-[#9AA0A6] font-mono">
                                              {[ctxK, pHint].filter(Boolean).join(' · ')}
                                            </span>
                                          )}
                                        </div>
                                      );
                                    })()}
                                    {lm.name && lm.name !== lm.id && (
                                      <div className="text-[10px] text-[#5F6368] dark:text-[#9AA0A6] break-words sm:truncate">
                                        {lm.name}
                                      </div>
                                    )}
                                  </div>
                                  <div className="flex items-center justify-end sm:justify-start gap-1.5 shrink-0 flex-wrap">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (!isEnabled) {
                                          toggleCloudModelEnabled(qKey, lm.name);
                                        }
                                        ensureCloudModelEnabledAndActive(qKey);
                                      }}
                                      className={`min-h-[28px] rounded-lg px-2 py-1 text-[11px] font-medium transition-colors ${
                                        isChosenLive
                                          ? 'bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)]'
                                          : 'border border-black/10 dark:border-white/10 text-[#1F1F1F] dark:text-[#E3E3E3] hover:border-[var(--lumina-accent)]'
                                      }`}
                                    >
                                      {isChosenLive ? t('common.active') : t('common.choose')}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => toggleCloudModelEnabled(qKey, lm.name)}
                                      className={`min-h-[28px] rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
                                        isEnabled
                                          ? 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-soft-fg)]'
                                          : 'border border-black/10 dark:border-white/10 text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3]'
                                      }`}
                                    >
                                      {isEnabled
                                        ? t('settings.engines.inMenuCheck')
                                        : t('settings.engines.addToMenu')}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleRemoveLiveModelRow(activeProviderMeta.id, lm.id)
                                      }
                                      className="min-h-[28px] min-w-[28px] flex items-center justify-center rounded-lg text-[#5F6368] dark:text-[#9AA0A6] hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                                      title={t('settings.engines.removeFromList', { name: lm.id })}
                                      aria-label={t('settings.engines.removeFromList', { name: lm.id })}
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>

                    {Boolean(targetEditModelId && targetCloudMeta) && (
<SettingsCloudModelDefaultsCard
              baselineCloudThinking={baselineCloudThinking}
              currentModelId={currentModelId}
              draftDefaults={draftDefaults}
              editingModelId={editingModelId}
              effectiveCloudThinking={effectiveCloudThinking}
              handleResetModelDefaultToBaseline={handleResetModelDefaultToBaseline}
              handleSaveModelDefaults={handleSaveModelDefaults}
              isDefaultsDirty={isDefaultsDirty}
              modelDefaultsEditorRef={modelDefaultsEditorRef}
              savedCustomEntry={savedCustomEntry}
              savedDefaultsToast={savedDefaultsToast}
              savedModelDefaults={savedModelDefaults}
              setDraftDefaults={setDraftDefaults}
              setEditingModelId={setEditingModelId}
              settings={settings}
              targetCloudMeta={targetCloudMeta}
            />
)}
                  </div>
                );
};
