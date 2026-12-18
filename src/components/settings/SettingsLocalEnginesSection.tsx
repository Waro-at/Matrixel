import React, { useState } from 'react';
import { ExternalLink, Eye, EyeOff, Globe, RefreshCw, Server, Settings, Smartphone, Star } from 'lucide-react';
import { WakePcIcon } from '../WakePcIcon';
import { EaselLocalServerCard } from './EaselLocalServerCard';
import { useTranslation } from '../../i18n/LanguageContext';
import { type AppSettings, type ConnectionTransport, type EngineProfile } from '../../types/chat';
import { clearLocalRouteCache, DEFAULT_WOL_MAC, DEFAULT_WOL_URL_VPN, discoverLocalModels, formatNumCtxShort, getActiveLocalRouteInfo, getModelDefaults, loadWolConfig, saveWolConfig, subscribeLocalRouteChange, subscribeWolConfigChange, triggerWakePc, type ResolvedLocalRouteInfo, type WolConfig } from '../../services/llmClient';
import { isSameDefaultAi, type DefaultAiConfig } from '../../constants/defaultAi';

const LINUX_ANDROID_PRESETS = [
  {
    labelKey: 'modal.preset.linuxOllama' as const,
    provider: 'ollama' as const,
    url: 'http://localhost:11434',
    transport: 'browser-direct' as ConnectionTransport,
  },
  {
    labelKey: 'modal.preset.lmStudio' as const,
    provider: 'openai-compatible' as const,
    url: 'http://localhost:1234/v1',
    transport: 'browser-direct' as ConnectionTransport,
  },
  {
    labelKey: 'modal.preset.llamaCpp' as const,
    provider: 'openai-compatible' as const,
    url: 'http://localhost:8080/v1',
    transport: 'browser-direct' as ConnectionTransport,
  },
];

export interface SettingsLocalEnginesSectionProps {
  activeProfile: EngineProfile;
  defaultAi: DefaultAiConfig | null;
  editingModelId: string | null;
  onClearDefaultAi: () => void;
  onSetDefaultAi: (providerId: string, modelId: string) => void;
  onUpdateProfile: (profile: EngineProfile) => void;
  openInlineModelEditor: (modelId: string) => void;
  renderModelDefaultsEditor: (inputIdPrefix: string, attachRef: boolean) => React.ReactNode;
  setEditingModelId: React.Dispatch<React.SetStateAction<string | null>>;
  setTestStatus: React.Dispatch<React.SetStateAction<{ ok: boolean; message: string } | null>>;
  settings: AppSettings;
  targetEditModelId: string;
  testStatus: { ok: boolean; message: string } | null;
}

export const SettingsLocalEnginesSection: React.FC<SettingsLocalEnginesSectionProps> = ({
  activeProfile,
  defaultAi,
  editingModelId,
  onClearDefaultAi,
  onSetDefaultAi,
  onUpdateProfile,
  openInlineModelEditor,
  renderModelDefaultsEditor,
  setEditingModelId,
  setTestStatus,
  settings,
  targetEditModelId,
  testStatus,
}) => {
  const { t } = useTranslation();
  const formatCtxShort = (numCtx: number): string =>
    !numCtx || numCtx <= 0 ? t('modal.ctx.stdShort') : formatNumCtxShort(numCtx);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [selectedVpnTip, setSelectedVpnTip] = useState<
    'tailscale' | 'netbird' | 'wireguard' | 'zerotier'
  >('tailscale');
  const [wolConfig, setWolConfig] = useState<WolConfig>(() => loadWolConfig());
  const [wolTestBusy, setWolTestBusy] = useState(false);
  const [wolTestFeedback, setWolTestFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  React.useEffect(() => {
    return subscribeWolConfigChange(() => {
      setWolConfig(loadWolConfig());
    });
  }, []);

  const handleUpdateWolConfig = (patch: Partial<WolConfig>) => {
    const next = saveWolConfig(patch);
    setWolConfig(next);
  };

  const handleTestWakePc = async () => {
    setWolTestBusy(true);
    setWolTestFeedback(null);
    try {
      const allMacs = (wolConfig.devices || []).map((d) => d.mac).filter(Boolean);
      const res = await triggerWakePc(allMacs.length > 0 ? { ...wolConfig, targetMacs: allMacs } : wolConfig);
      setWolTestFeedback({
        ok: res.ok,
        message: res.ok
          ? t('settings.ui.wakeSignalSent', { v1: res.detail })
          : t('settings.ui.wakeCommandFailed', { v1: res.detail }),
      });
    } catch (err: unknown) {
      setWolTestFeedback({
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : t('settings.ui.errorSendingWakeSignal'),
      });
    } finally {
      setWolTestBusy(false);
    }
  };
  const [activeLocalRoute, setActiveLocalRoute] = useState<ResolvedLocalRouteInfo | null>(() =>
    getActiveLocalRouteInfo(activeProfile.id)
  );
  React.useEffect(() => {
    setActiveLocalRoute(getActiveLocalRouteInfo(activeProfile.id));
    return subscribeLocalRouteChange(() => {
      setActiveLocalRoute(getActiveLocalRouteInfo(activeProfile.id));
    });
  }, [activeProfile.id]);
  const handleToggleHideLocalModel = (modelId: string) => {
    const hiddenSet = new Set(activeProfile.hiddenModels ?? []);
    const willHide = !hiddenSet.has(modelId);
    if (willHide) {
      hiddenSet.add(modelId);
    } else {
      hiddenSet.delete(modelId);
    }
    const visibleModels = activeProfile.discoveredModels.filter((m) => !hiddenSet.has(m.id));
    const nextSelected =
      willHide && activeProfile.selectedModel === modelId
        ? visibleModels[0]?.id ?? ''
        : !willHide && !activeProfile.selectedModel
        ? modelId
        : activeProfile.selectedModel;
    onUpdateProfile({
      ...activeProfile,
      hiddenModels: Array.from(hiddenSet),
      selectedModel: nextSelected,
    });
    if (willHide && editingModelId === modelId) {
      setEditingModelId(null);
    }
  };
  const handleTestConnection = async (profile: EngineProfile) => {
    setTestingId(profile.id);
    setTestStatus(null);
    try {
      const {
        models: rawModels,
        latencyMs,
        resolvedRoute,
        resolvedUrl,
      } = await discoverLocalModels(profile, { forceProbe: true });
      const hiddenLocalSet = new Set(profile.hiddenModels ?? []);
      const visibleModels = rawModels.filter((m) => !hiddenLocalSet.has(m.id));
      const nextSelected =
        visibleModels.length > 0 && !visibleModels.some((m) => m.id === profile.selectedModel)
          ? visibleModels[0].id
          : profile.selectedModel;

      onUpdateProfile({
        ...profile,
        discoveredModels: rawModels,
        selectedModel: nextSelected,
      });
      const models = rawModels;

      const routeTag =
        resolvedRoute === 'fallback'
          ? ` · ${t('settings.engines.localFallbackBadge')}`
          : profile.fallbackBaseUrl?.trim()
          ? ` · ${t('settings.engines.localHomeBadge')}`
          : '';
      const urlNote = resolvedUrl ? ` (${resolvedUrl})` : '';

      setTestStatus({
        ok: true,
        message:
          models.length > 0
            ? t('settings.engines.localConnectedModels', {
                ms: latencyMs,
                route: routeTag,
                url: urlNote,
                count: models.length,
              })
            : rawModels.length > 0
            ? t('settings.engines.localConnectedHidden', {
                ms: latencyMs,
                route: routeTag,
                count: rawModels.length,
              })
            : t('settings.engines.localConnectedEmpty', {
                ms: latencyMs,
                route: routeTag,
              }),
      });
    } catch (err: unknown) {
      setTestStatus({
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : t('settings.engines.localConnectFailed'),
      });
    } finally {
      setTestingId(null);
    }
  };

  return (
                <div data-hebamme-spot="set-local-presets" className="rounded-2xl border border-black/10 dark:border-white/10 bg-white/60 dark:bg-white/[0.04] p-4 space-y-4">
                  {/* Quick Presets */}
                  <div className="space-y-1.5">
                    <span className="block text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                      {t('settings.engines.localPresets')}
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {LINUX_ANDROID_PRESETS.filter(
                        (pr) => pr.provider === activeProfile.provider
                      ).map((preset) => (
                        <button
                          key={preset.labelKey}
                          type="button"
                          onClick={() =>
                            onUpdateProfile({
                              ...activeProfile,
                              baseUrl: preset.url,
                              transport: preset.transport,
                            })
                          }
                          className="min-h-[36px] rounded-xl border border-black/10 dark:border-white/10 bg-white/80 dark:bg-black/28 px-3 py-1.5 text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] hover:border-[var(--lumina-accent)] transition-colors"
                        >
                          {t(preset.labelKey)}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Dual Endpoint URLs (Heimnetz + Tailscale Fallback) */}
                  <div data-hebamme-spot="set-local-dualip" className="space-y-3">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label
                          htmlFor="local-endpoint-url"
                          className="block text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6]"
                        >
                          {t('settings.engines.localPrimaryUrl')}
                        </label>
                        {activeLocalRoute && (
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium border ${
                              activeLocalRoute.route === 'fallback'
                                ? 'bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/25'
                                : 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25'
                            }`}
                          >
                            {activeLocalRoute.route === 'fallback'
                              ? t('settings.engines.localFallbackBadge')
                              : t('settings.engines.localHomeBadge')}
                          </span>
                        )}
                      </div>
                      <input
                        id="local-endpoint-url"
                        type="url"
                        value={activeProfile.baseUrl}
                        onChange={(e) => {
                          clearLocalRouteCache(activeProfile.id);
                          onUpdateProfile({
                            ...activeProfile,
                            baseUrl: e.target.value,
                          });
                        }}
                        placeholder={
                          activeProfile.provider === 'ollama'
                            ? 'http://192.168.1.100:11434'
                            : 'http://localhost:1234/v1'
                        }
                        className="w-full min-h-[44px] rounded-xl bg-white/80 dark:bg-black/28 border border-black/12 dark:border-white/12 px-3 text-sm font-mono text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="local-fallback-url"
                        className="block text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6]"
                      >
                        {t('settings.ui.remoteVpnUrlTailscale')}
                      </label>
                      <input
                        id="local-fallback-url"
                        type="url"
                        value={activeProfile.fallbackBaseUrl ?? ''}
                        onChange={(e) => {
                          clearLocalRouteCache(activeProfile.id);
                          onUpdateProfile({
                            ...activeProfile,
                            fallbackBaseUrl: e.target.value,
                          });
                        }}
                        placeholder={
                          activeProfile.provider === 'ollama'
                            ? `http://100.64.0.1:11434 (${t('modal.common.optional')})`
                            : `http://100.64.0.1:1234/v1 (${t('modal.common.optional')})`
                        }
                        className="w-full min-h-[44px] rounded-xl bg-white/80 dark:bg-black/28 border border-black/12 dark:border-white/12 px-3 text-sm font-mono text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
                      />
                      <p className="text-[11px] leading-relaxed text-[#5F6368] dark:text-[#9AA0A6]">
                        {t('settings.engines.localFallbackHint')}
                      </p>

                      {/* Ausklappbarer Multi-VPN / Open-Source-Tipp */}
                      <details className="rounded-xl border border-black/8 dark:border-white/10 bg-white/65 dark:bg-black/25 px-3 py-2">
                        <summary className="cursor-pointer text-[11px] font-medium text-[#444746] dark:text-[#C4C7C5] select-none flex items-center gap-1.5">
                          <Globe className="w-3.5 h-3.5 text-[var(--lumina-accent-text)] shrink-0" />
                          <span>
                            {t('settings.ui.openSourceVpnGuide')}
                          </span>
                        </summary>
                        <div className="mt-2.5 space-y-2">
                          <div className="flex flex-wrap gap-1.5">
                            {(
                              [
                                { id: 'tailscale', label: 'Tailscale' },
                                {
                                  id: 'netbird',
                                  label: t('settings.ui.netbirdOpenSourceEu'),
                                },
                                {
                                  id: 'wireguard',
                                  label: t('settings.ui.wireguardFritzBoxNative'),
                                },
                                { id: 'zerotier', label: 'ZeroTier / Headscale' },
                              ] as const
                            ).map((vpn) => {
                              const activeVpn = selectedVpnTip === vpn.id;
                              return (
                                <button
                                  key={vpn.id}
                                  type="button"
                                  onClick={() => setSelectedVpnTip(vpn.id)}
                                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                                    activeVpn
                                      ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)]/50 text-[var(--lumina-accent-soft-fg)]'
                                      : 'border-black/10 dark:border-white/10 text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/6'
                                  }`}
                                >
                                  {vpn.label}
                                </button>
                              );
                            })}
                          </div>
                          <div className="rounded-lg bg-black/4 dark:bg-white/5 px-2.5 py-2 text-[11px] leading-relaxed text-[#444746] dark:text-[#C4C7C5]">
                            {selectedVpnTip === 'tailscale' && (
                              <span>
                                <strong className="text-[#1F1F1F] dark:text-[#E3E3E3]">
                                  Tailscale / Headscale:
                                </strong>{' '}
                                {t('settings.ui.enterYourVirtual100')}
                              </span>
                            )}
                            {selectedVpnTip === 'netbird' && (
                              <span>
                                <strong className="text-[#1F1F1F] dark:text-[#E3E3E3]">
                                  NetBird (100 % Open Source, EU/DSGVO):
                                </strong>{' '}
                                {t('settings.ui.enterYourHomePc')}
                              </span>
                            )}
                            {selectedVpnTip === 'wireguard' && (
                              <span>
                                <strong className="text-[#1F1F1F] dark:text-[#E3E3E3]">
                                  WireGuard (z. B. Fritz!Box VPN):
                                </strong>{' '}
                                {t('settings.ui.connectsDirectlyIntoYour')}
                              </span>
                            )}
                            {selectedVpnTip === 'zerotier' && (
                              <span>
                                <strong className="text-[#1F1F1F] dark:text-[#E3E3E3]">
                                  ZeroTier / Headscale:
                                </strong>{' '}
                                {t('settings.ui.enterTheVirtualPeer')}
                              </span>
                            )}
                          </div>
                        </div>
                      </details>
                    </div>
                  </div>

                  {/* Transport Mode */}
                  <div data-hebamme-spot="set-local-transport" className="space-y-1.5">
                    <span className="block text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                      {t('settings.engines.transportLabel')}
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateProfile({ ...activeProfile, transport: 'browser-direct' })
                        }
                        className={`min-h-[44px] flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs transition-colors ${
                          activeProfile.transport === 'browser-direct'
                            ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)]/40 text-[#1F1F1F] dark:text-[#E3E3E3]'
                            : 'border-black/10 dark:border-white/10 text-[#5F6368] dark:text-[#9AA0A6]'
                        }`}
                      >
                        <Smartphone className="w-4 h-4 shrink-0" />
                        <span>{t('settings.engines.transportBrowser')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateProfile({ ...activeProfile, transport: 'server-proxy' })
                        }
                        className={`min-h-[44px] flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs transition-colors ${
                          activeProfile.transport === 'server-proxy'
                            ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)]/40 text-[#1F1F1F] dark:text-[#E3E3E3]'
                            : 'border-black/10 dark:border-white/10 text-[#5F6368] dark:text-[#9AA0A6]'
                        }`}
                      >
                        <Server className="w-4 h-4 shrink-0" />
                        <span>{t('settings.engines.transportProxy')}</span>
                      </button>
                    </div>
                  </div>

                  {/* Optional API Key for OpenAI-compatible servers */}
                  {activeProfile.provider === 'openai-compatible' && (
                    <div data-hebamme-spot="set-local-token" className="space-y-1.5 rounded-xl p-1 -m-1">
                      <label
                        htmlFor="local-bearer-token"
                        className="block text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6]"
                      >
                        {t('settings.engines.localBearerLabel')}
                      </label>
                      <input
                        id="local-bearer-token"
                        type="password"
                        value={activeProfile.apiKey ?? ''}
                        onChange={(e) =>
                          onUpdateProfile({
                            ...activeProfile,
                            apiKey: e.target.value,
                          })
                        }
                        placeholder={t('settings.engines.localBearerPlaceholder')}
                        className="w-full min-h-[44px] rounded-xl bg-white/80 dark:bg-black/28 border border-black/12 dark:border-white/12 px-3 text-sm font-mono text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
                      />
                    </div>
                  )}

                  {/* Discover + Select Model */}
                  <div data-hebamme-spot="set-local-models" className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label
                        htmlFor="local-model-name"
                        className="text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6]"
                      >
                        {t('settings.engines.localModelLabel')}
                      </label>
                      <button
                        type="button"
                        onClick={() => void handleTestConnection(activeProfile)}
                        disabled={testingId === activeProfile.id}
                        className="min-h-[40px] inline-flex items-center gap-2 rounded-xl bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] px-3.5 py-1.5 text-xs font-medium hover:opacity-90 transition-opacity disabled:opacity-60"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${
                            testingId === activeProfile.id ? 'animate-spin' : ''
                          }`}
                        />
                        <span>{t('settings.engines.testAndLoadModels')}</span>
                      </button>
                    </div>

                    {testStatus && (
                      <div
                        className={`rounded-xl px-3.5 py-2.5 text-xs ${
                          testStatus.ok
                            ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20'
                            : 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border border-rose-500/20'
                        }`}
                      >
                        <div className="leading-relaxed">{testStatus.message}</div>
                        {!testStatus.ok &&
                          typeof window !== 'undefined' &&
                          (() => {
                            try {
                              return window.self !== window.top;
                            } catch {
                              return true;
                            }
                          })() && (
                            <div className="mt-2">
                              <a
                                href={window.location.href}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 rounded-xl bg-[#1F1F1F] dark:bg-[#E3E3E3] text-white dark:text-[#131314] px-3 py-1.5 text-[11px] font-medium hover:opacity-90 transition-opacity"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                <span>{t('settings.engines.openOwnTab')}</span>
                              </a>
                            </div>
                          )}
                      </div>
                    )}

                    {activeProfile.discoveredModels.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-56 overflow-y-auto pt-1">
                        {activeProfile.discoveredModels.map((m) => {
                          const isHidden = (activeProfile.hiddenModels ?? []).includes(m.id);
                          const isChosen = !isHidden && m.id === activeProfile.selectedModel;
                          const isEditingThis = !isHidden && targetEditModelId === m.id;
                          const customDef = activeProfile.modelDefaults?.[m.id];
                          const effectiveDef = getModelDefaults(activeProfile, m.id);
                          return (
                            <div
                              key={m.id}
                              className={`min-h-[48px] flex items-center justify-between gap-1 rounded-xl border transition-colors ${
                                isHidden
                                  ? 'border-black/6 dark:border-white/6 bg-black/[0.03] dark:bg-white/[0.02]'
                                  : isChosen
                                  ? 'border-[var(--lumina-accent)] bg-white dark:bg-white/[0.11]'
                                  : isEditingThis
                                  ? 'border-[var(--lumina-accent)]/60 bg-white/90 dark:bg-white/[0.08]'
                                  : 'border-black/8 dark:border-white/8 bg-white/60 dark:bg-black/25 hover:bg-white dark:hover:bg-white/[0.10]'
                              }`}
                            >
                              <button
                                type="button"
                                disabled={isHidden}
                                onClick={() => {
                                  if (isHidden) return;
                                  onUpdateProfile({
                                    ...activeProfile,
                                    selectedModel: m.id,
                                  });
                                  setEditingModelId(null);
                                }}
                                className={`flex-1 min-w-0 flex items-center justify-between gap-2 px-3 py-2 text-left transition-opacity ${
                                  isHidden ? 'opacity-40 grayscale cursor-not-allowed' : ''
                                }`}
                              >
                                <div className="min-w-0">
                                  <div className="text-xs font-mono font-medium truncate text-[#1F1F1F] dark:text-[#E3E3E3]">
                                    {m.name}
                                  </div>
                                  <div
                                    className={`text-[10px] font-mono tabular-nums mt-0.5 truncate ${
                                      customDef
                                        ? 'text-[var(--lumina-accent-text)] font-medium'
                                        : 'text-[#5F6368] dark:text-[#9AA0A6]'
                                    }`}
                                  >
                                    T {effectiveDef.temperature.toFixed(1)}
                                    {activeProfile.provider === 'ollama'
                                      ? ` · ${formatCtxShort(effectiveDef.numCtx)}`
                                      : ''}
                                    {customDef ? ` · ${t('modal.set.savedLower')}` : ''}
                                  </div>
                                </div>
                                {(m.parameterSize || m.sizeLabel) && (
                                  <span className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] shrink-0 tabular-nums">
                                    {[m.parameterSize, m.sizeLabel].filter(Boolean).join(' · ')}
                                  </span>
                                )}
                              </button>
                              <button
                                type="button"
                                disabled={isHidden}
                                onClick={() => openInlineModelEditor(m.id)}
                                className={`min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg transition-colors shrink-0 ${
                                  isHidden
                                    ? 'opacity-35 pointer-events-none text-[#5F6368] dark:text-[#9AA0A6]'
                                    : isEditingThis && editingModelId !== null
                                    ? 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-soft-fg)]'
                                    : 'text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/6 dark:hover:bg-white/8 hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3]'
                                }`}
                                title={t('settings.engines.editDefaultsTitle', { name: m.name })}
                                aria-label={t('settings.engines.editDefaultsTitle', { name: m.name })}
                              >
                                <Settings className="w-3.5 h-3.5" />
                              </button>
                              {(() => {
                                const isStdLocal = isSameDefaultAi(defaultAi, activeProfile.id, m.id);
                                return (
                                  <button
                                    type="button"
                                    disabled={isHidden}
                                    onClick={() => {
                                      if (isHidden) return;
                                      if (isStdLocal) {
                                        onClearDefaultAi();
                                      } else {
                                        onSetDefaultAi(activeProfile.id, m.id);
                                      }
                                    }}
                                    className={`min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg transition-colors shrink-0 ${
                                      isHidden
                                        ? 'opacity-35 pointer-events-none text-[#5F6368] dark:text-[#9AA0A6]'
                                        : isStdLocal
                                        ? 'text-amber-500 dark:text-amber-400 bg-amber-500/12'
                                        : 'text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/6 dark:hover:bg-white/8 hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3]'
                                    }`}
                                    title={
                                      isStdLocal
                                        ? t('app.modelIsDefaultTooltip', { name: m.name })
                                        : t('app.setModelAsDefaultTooltip', { name: m.name })
                                    }
                                    aria-label={
                                      isStdLocal
                                        ? t('app.modelIsDefaultTooltip', { name: m.name })
                                        : t('app.setModelAsDefaultTooltip', { name: m.name })
                                    }
                                    aria-pressed={isStdLocal}
                                  >
                                    <Star className={`w-3.5 h-3.5 ${isStdLocal ? 'fill-current' : ''}`} />
                                  </button>
                                );
                              })()}
                              <button
                                type="button"
                                onClick={() => handleToggleHideLocalModel(m.id)}
                                className={`mr-1.5 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg transition-colors shrink-0 ${
                                  isHidden
                                    ? 'text-[var(--lumina-accent-text)] bg-[var(--lumina-accent-soft)] hover:opacity-90'
                                    : 'text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3] hover:bg-black/6 dark:hover:bg-white/8'
                                }`}
                                title={isHidden ? `${m.name} wieder einblenden` : `${m.name} in der Auswahl ausblenden`}
                                aria-label={isHidden ? `${m.name} wieder einblenden` : `${m.name} in der Auswahl ausblenden`}
                                aria-pressed={isHidden}
                              >
                                {isHidden ? (
                                  <EyeOff className="w-3.5 h-3.5" />
                                ) : (
                                  <Eye className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <div className="flex items-center gap-2">
                      <input
                        id="local-model-name"
                        type="text"
                        value={activeProfile.selectedModel}
                        onChange={(e) => {
                          onUpdateProfile({
                            ...activeProfile,
                            selectedModel: e.target.value,
                          });
                          setEditingModelId(null);
                        }}
                        placeholder={t('settings.engines.localModelPlaceholder')}
                        className="flex-1 min-w-0 min-h-[44px] rounded-xl bg-white/80 dark:bg-black/28 border border-black/12 dark:border-white/12 px-3 text-sm font-mono text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
                      />
                      {(() => {
                        const isStdActiveLocal = isSameDefaultAi(
                          defaultAi,
                          activeProfile.id,
                          activeProfile.selectedModel
                        );
                        return (
                          <button
                            type="button"
                            disabled={!activeProfile.selectedModel.trim()}
                            onClick={() => {
                              if (isStdActiveLocal) {
                                onClearDefaultAi();
                              } else {
                                onSetDefaultAi(activeProfile.id, activeProfile.selectedModel);
                              }
                            }}
                            className={`min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors shrink-0 disabled:opacity-40 ${
                              isStdActiveLocal
                                ? 'border-amber-500/35 bg-amber-500/12 text-amber-700 dark:text-amber-300'
                                : 'border-black/12 dark:border-white/12 bg-white/80 dark:bg-black/28 text-[#1F1F1F] dark:text-[#E3E3E3] hover:border-[var(--lumina-accent)]'
                            }`}
                            title={t('modal.set.saveLocalModelDefaultTitle')}
                          >
                            <Star
                              className={`w-3.5 h-3.5 ${
                                isStdActiveLocal ? 'fill-current text-amber-500' : ''
                              }`}
                            />
                            <span className="hidden sm:inline">
                              {isStdActiveLocal
                                ? t('settings.engines.defaultAiIsActive')
                                : t('modal.set.defaultAiShort')}
                            </span>
                          </button>
                        );
                      })()}
                    </div>

                    {/* Per-Model Default Parameters */}
                    {renderModelDefaultsEditor('model-default', true)}
                  </div>

                  {/* Optionaler Wake-on-LAN ("Heim-PC aufwecken") Bereich */}
                  <div data-hebamme-spot="set-local-wol" className="pt-3 border-t border-black/8 dark:border-white/8 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] flex items-center gap-1.5">
                          <WakePcIcon className="w-4 h-4 text-[var(--lumina-accent-text)] shrink-0" />
                          <span>
                            {t('settings.ui.showWakeHomePc')}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] mt-0.5 leading-relaxed">
                          {t('settings.ui.optionalWakesYourLocal')}
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={wolConfig.enabled}
                        onClick={() => handleUpdateWolConfig({ enabled: !wolConfig.enabled })}
                        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                          wolConfig.enabled
                            ? 'bg-[var(--lumina-accent)]'
                            : 'bg-black/20 dark:bg-white/20'
                        }`}
                        aria-label={t('settings.ui.toggleWakeHomePc')}
                      >
                        <span
                          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform ${
                            wolConfig.enabled ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>

                    {wolConfig.enabled && (
                      <div className="rounded-xl border border-black/10 dark:border-white/10 bg-white/70 dark:bg-black/25 p-3 space-y-3">
                        <div className="space-y-1">
                          <label
                            htmlFor="wol-url-vpn"
                            className="block text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6]"
                          >
                            {t('settings.ui.wakeServerUrlVpn')}
                          </label>
                          <input
                            id="wol-url-vpn"
                            type="url"
                            value={wolConfig.urlVpn}
                            onChange={(e) => handleUpdateWolConfig({ urlVpn: e.target.value })}
                            placeholder={DEFAULT_WOL_URL_VPN}
                            className="w-full min-h-[40px] rounded-xl bg-white/85 dark:bg-black/35 border border-black/12 dark:border-white/12 px-3 text-xs font-mono text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
                          />
                        </div>

                        <div className="space-y-1">
                          <label
                            htmlFor="wol-url-lan"
                            className="block text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6]"
                          >
                            {t('settings.ui.wakeServerUrlHome')}
                          </label>
                          <input
                            id="wol-url-lan"
                            type="url"
                            value={wolConfig.urlLan}
                            onChange={(e) => handleUpdateWolConfig({ urlLan: e.target.value })}
                            placeholder="http://192.168.0.10:8080/wake"
                            className="w-full min-h-[40px] rounded-xl bg-white/85 dark:bg-black/35 border border-black/12 dark:border-white/12 px-3 text-xs font-mono text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
                          />
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateWolConfig({
                                urlLan: 'http://192.168.0.145:3000/api/wake-pc',
                                urlVpn: 'http://100.122.208.56:3000/api/wake-pc',
                                mac: '30:C5:99:CF:5F:DB',
                                devices: [
                                  { id: 'walter-pc', name: 'Walters PC (Tempel)', mac: '30:C5:99:CF:5F:DB' },
                                  { id: 'romana-pc', name: 'Romanas Linux-PC', mac: '9C:6B:00:C1:4C:76' },
                                ],
                              })
                            }
                            className="rounded-xl border border-emerald-500/35 bg-emerald-500/12 px-3 py-1.5 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-500/20 cursor-pointer"
                          >
                            🍓⚡ 1-TB-Raspberry-Pi + Walters & Romanas PC eintragen
                          </button>
                        </div>

                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-semibold text-[#5F6368] dark:text-[#9AA0A6]">
                              🖥️ Aufweckbare PCs im Heimnetz (über Raspberry Pi weckbar)
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                const cur = wolConfig.devices && wolConfig.devices.length > 0
                                  ? wolConfig.devices
                                  : [{ id: 'pc-1', name: 'Heim-PC', mac: wolConfig.mac || '' }];
                                handleUpdateWolConfig({
                                  devices: [
                                    ...cur,
                                    { id: `pc-${Date.now()}`, name: `PC ${cur.length + 1}`, mac: '' },
                                  ],
                                });
                              }}
                              className="rounded-lg border border-black/15 dark:border-white/15 px-2.5 py-1 text-[11px] font-semibold hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                            >
                              + Weiterer PC
                            </button>
                          </div>

                          {(wolConfig.devices && wolConfig.devices.length > 0
                            ? wolConfig.devices
                            : [{ id: 'pc-1', name: 'Heim-PC', mac: wolConfig.mac }]
                          ).map((dev, idx, arr) => (
                            <div key={dev.id} className="grid grid-cols-1 sm:grid-cols-12 gap-1.5 items-center">
                              <input
                                type="text"
                                value={dev.name}
                                onChange={(e) => {
                                  const next = arr.map((item, i) =>
                                    i === idx ? { ...item, name: e.target.value } : item
                                  );
                                  handleUpdateWolConfig({ devices: next, mac: next[0]?.mac || wolConfig.mac });
                                }}
                                placeholder="Name (z. B. Romanas PC)"
                                className="sm:col-span-5 min-h-[38px] rounded-xl bg-white/85 dark:bg-black/35 border border-black/12 dark:border-white/12 px-2.5 text-xs text-[#1F1F1F] dark:text-[#E3E3E3]"
                              />
                              <input
                                type="text"
                                value={dev.mac}
                                onChange={(e) => {
                                  const next = arr.map((item, i) =>
                                    i === idx ? { ...item, mac: e.target.value } : item
                                  );
                                  handleUpdateWolConfig({ devices: next, mac: next[0]?.mac || wolConfig.mac });
                                }}
                                placeholder="AA:BB:CC:DD:EE:FF"
                                className="sm:col-span-5 min-h-[38px] rounded-xl bg-white/85 dark:bg-black/35 border border-black/12 dark:border-white/12 px-2.5 text-xs font-mono text-[#1F1F1F] dark:text-[#E3E3E3]"
                              />
                              <div className="sm:col-span-2 flex items-center justify-end gap-1">
                                <button
                                  type="button"
                                  title={`${dev.name || 'PC'} jetzt wecken`}
                                  onClick={() => void triggerWakePc({ ...wolConfig, targetMacs: [dev.mac] })}
                                  className="min-h-[36px] px-2.5 rounded-xl bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-text)] text-xs font-bold hover:brightness-95 cursor-pointer"
                                >
                                  ⚡
                                </button>
                                {arr.length > 1 && (
                                  <button
                                    type="button"
                                    title="Gerät entfernen"
                                    onClick={() => {
                                      const next = arr.filter((_, i) => i !== idx);
                                      handleUpdateWolConfig({ devices: next, mac: next[0]?.mac || '' });
                                    }}
                                    className="min-h-[36px] px-2 rounded-xl text-rose-500 hover:bg-rose-500/10 text-xs font-bold cursor-pointer"
                                  >
                                    ✕
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                          <button
                            type="button"
                            disabled={wolTestBusy}
                            onClick={() => void handleTestWakePc()}
                            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] px-3.5 py-1.5 text-xs font-medium hover:opacity-90 transition-opacity disabled:opacity-60"
                          >
                            <WakePcIcon className={`w-4 h-4 shrink-0 ${wolTestBusy ? 'animate-pulse' : ''}`} />
                            <span>
                              {wolTestBusy
                                ? t('settings.ui.sendingWakeSignal')
                                : t('settings.ui.testNowWakePc')}
                            </span>
                          </button>
                          {wolTestFeedback && (
                            <span
                              className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                                wolTestFeedback.ok
                                  ? 'text-emerald-700 dark:text-emerald-300'
                                  : 'text-rose-700 dark:text-rose-300'
                              }`}
                            >
                              {wolTestFeedback.ok && <WakePcIcon className="w-3.5 h-3.5 shrink-0" />}
                              <span>{wolTestFeedback.message}</span>
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  <EaselLocalServerCard activeHomeRouteUrl={activeLocalRoute?.url ?? activeProfile.baseUrl} />
                </div>
  );
};
