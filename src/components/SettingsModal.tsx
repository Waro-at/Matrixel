import React, { useRef, useState } from 'react';
import { Check, Copy, Cpu, Database, RotateCcw, Settings, Sliders, Star, Terminal, Users, X } from 'lucide-react';
import { useTranslation } from '../i18n/LanguageContext';
import { ct } from '../i18n/translations';
import { ConfirmDialog } from './ConfirmDialog';
import { SettingsConferenceTab } from './settings/SettingsConferenceTab';
import { SettingsSimpleModeView } from './settings/SettingsSimpleModeView';
import { SettingsBehaviorTab } from './settings/SettingsBehaviorTab';
import { HebammeWindowHelpButton } from '../modules/hebamme/HebammeWindowHelpButton';
import { loadEnabledModules, subscribeModuleRegistryChange, type EnabledModulesState } from '../modules/moduleRegistry';
import { type AppSettings, type CloudProvidersHealth, type CloudUser, type EngineProfile, type SyncProvider, type ThinkingMode } from '../types/chat';
import { CONTEXT_WINDOW_OPTIONS, formatNumCtxShort, getCloudModelCatalogItem, getModelDefaults } from '../services/llmClient';
import { formatDefaultAiDisplay, isSameDefaultAi, type DefaultAiConfig } from '../constants/defaultAi';
import { type VisionTargetConfig } from '../constants/visionRouter';
import { p2pSync, type P2PStatusSnapshot } from '../services/p2pSync';
import { type LocalUserProfile } from '../constants/avatars';
import { APP_FULL_VERSION } from '../version';
import { SettingsAppLockCard } from './settings/SettingsAppLockCard';
import { ResizableModalFrame } from './ui/ResizableModalFrame';
import { SettingsCloudEnginesSection } from './settings/SettingsCloudEnginesSection';
import { SettingsLocalEnginesSection } from './settings/SettingsLocalEnginesSection';
import { SettingsModulesAndLanguageCard } from './settings/SettingsModulesAndLanguageCard';
import { SettingsCloudSyncSection } from './settings/SettingsCloudSyncSection';
import { SettingsDataVaultSection } from './settings/SettingsDataVaultSection';

interface SettingsModalProps {
  isOpen: boolean;
  initialTab: 'engines' | 'behavior' | 'data' | 'conference';
  onClose: () => void;
  profiles: EngineProfile[];
  settings: AppSettings;
  cloudHealth: CloudProvidersHealth;
  onRefreshCloudHealth?: () => void | Promise<void>;
  onUpdateProfile: (profile: EngineProfile) => void;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  onExportAllChats: () => void;
  onImportChats: (file: File) => void;
  onClearAllChats: () => void;
  totalChatsCount?: number;
  syncProvider: SyncProvider;
  onChangeSyncProvider: (provider: SyncProvider) => void;
  cloudSyncEnabled: boolean;
  onToggleCloudSyncEnabled: (enabled: boolean) => void;
  firebaseAvailable?: boolean;
  supabaseConfigured?: boolean;
  firebaseUserEmail?: string | null;
  supabaseConnectedLabel?: string | null;
  cloudUser: CloudUser | null;
  pendingVerificationUser?: CloudUser | null;
  cloudSyncAvailable?: boolean;
  cloudSyncStatus: 'idle' | 'syncing' | 'synced' | 'paused' | 'error';
  cloudSyncError: string | null;
  onManualSync?: () => void;
  onTransferAllChatsToCloud?: () => void;
  cloudTransferProgress?: {
    active: boolean;
    current: number;
    total: number;
    title: string;
    doneMessage?: string;
    errorMessage?: string;
  } | null;
  onSignInGoogle: () => void;
  onSignOutGoogle: () => void;
  defaultAi: DefaultAiConfig | null;
  onSetDefaultAi: (providerId: string, modelId: string) => void;
  onClearDefaultAi: () => void;
  visionTarget: VisionTargetConfig;
  onUpdateVisionTarget: (provider: string, model: string) => void;
  quotaGuardEnabled: boolean;
  onToggleQuotaGuard: (enabled: boolean) => void;
  onLockAppNow?: () => void;
  userProfile: LocalUserProfile;
  matrixelDeviceId: string;
  onUpdateUserProfile: (next: LocalUserProfile) => void;
  activeConversationId: string | null;
  activeConversationTitle?: string;
  onStartConferenceForActiveChat: (roomCode: string) => Promise<void>;
  onStopConference: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  initialTab,
  onClose,
  profiles,
  settings,
  cloudHealth,
  onRefreshCloudHealth,
  onUpdateProfile,
  onUpdateSettings,
  onExportAllChats,
  onImportChats,
  onClearAllChats,
  totalChatsCount = 0,
  syncProvider,
  onChangeSyncProvider,
  cloudSyncEnabled,
  onToggleCloudSyncEnabled,
  firebaseAvailable = false,
  supabaseConfigured = false,
  firebaseUserEmail = null,
  supabaseConnectedLabel = null,
  cloudUser,
  pendingVerificationUser = null,
  cloudSyncAvailable = true,
  cloudSyncStatus,
  cloudSyncError,
  onManualSync,
  onTransferAllChatsToCloud,
  cloudTransferProgress = null,
  onSignInGoogle,
  onSignOutGoogle,
  defaultAi,
  onSetDefaultAi,
  onClearDefaultAi,
  visionTarget,
  onUpdateVisionTarget,
  quotaGuardEnabled,
  onToggleQuotaGuard,
  onLockAppNow,
  userProfile,
  matrixelDeviceId,
  onUpdateUserProfile,
  activeConversationId,
  activeConversationTitle,
  onStartConferenceForActiveChat,
  onStopConference,
}) => {
  const { language, setLanguage, languages, t } = useTranslation();
  const formatCtxShort = (numCtx: number): string =>
    !numCtx || numCtx <= 0 ? t('modal.ctx.stdShort') : formatNumCtxShort(numCtx);
  const [activeTab, setActiveTab] = useState<'engines' | 'behavior' | 'data' | 'conference'>(
    initialTab
  );

  React.useEffect(() => {
    const onSwitchTab = (ev: Event) => {
      const next = (ev as CustomEvent<string>).detail;
      if (next === 'engines' || next === 'behavior' || next === 'data' || next === 'conference') {
        setActiveTab(next);
      }
    };
    window.addEventListener('matrixel:hebamme-switch-settings-tab', onSwitchTab);
    return () => window.removeEventListener('matrixel:hebamme-switch-settings-tab', onSwitchTab);
  }, []);

  const [enabledModules, setEnabledModules] = useState<EnabledModulesState>(() =>
    loadEnabledModules()
  );
  React.useEffect(() => {
    return subscribeModuleRegistryChange((next) => {
      setEnabledModules(next);
      if (!next.conference) {
        setActiveTab((prev) => (prev === 'conference' ? 'data' : prev));
      }
    });
  }, []);
  const [testStatus, setTestStatus] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [editingModelId, setEditingModelId] = useState<string | null>(null);
  const [draftDefaults, setDraftDefaults] = useState<{
    temperature: number;
    numCtx: number;
    thinkingMode?: ThinkingMode;
  }>({
    temperature: 0.7,
    numCtx: 0,
    thinkingMode: 'auto',
  });
  const [savedDefaultsToast, setSavedDefaultsToast] = useState(false);

  const [p2pStatus, setP2pStatus] = useState<P2PStatusSnapshot>(() => p2pSync.getStatus());
  React.useEffect(() => {
    return p2pSync.subscribeStatus((snapshot) => {
      setP2pStatus(snapshot);
    });
  }, []);
  const modelDefaultsEditorRef = useRef<HTMLDivElement>(null);
  const savedDefaultsTimerRef = useRef<number | null>(null);

  const [hebammeActiveSpot, setHebammeActiveSpot] = useState<string | null>(null);
  React.useEffect(() => {
    const onSpot = (ev: Event) => setHebammeActiveSpot((ev as CustomEvent<string | null>).detail ?? null);
    window.addEventListener('matrixel:hebamme-active-spot', onSpot);
    return () => window.removeEventListener('matrixel:hebamme-active-spot', onSpot);
  }, []);

  const realActiveProfile =
    profiles.find((p) => p.id === settings.activeProfileId) ?? profiles[0];

  // Während der Hilfe-Tour decken wir nacheinander ALLE DREI KI-Engine-Buttons auf
  // (Cloud KI -> Ollama Lokal -> LM Studio / llama.cpp), ohne die echte Einstellung zu überschreiben!
  const activeProfile = React.useMemo(() => {
    if (!hebammeActiveSpot) return realActiveProfile;
    if (hebammeActiveSpot === 'set-engine-cloud' || hebammeActiveSpot.startsWith('set-cloud-')) {
      return profiles.find((p) => p.provider === 'gemini') ?? realActiveProfile;
    }
    if (hebammeActiveSpot === 'set-engine-lmstudio' || hebammeActiveSpot === 'set-local-token') {
      return (
        profiles.find((p) => p.provider !== 'gemini' && p.provider !== 'ollama') ??
        profiles.find((p) => p.provider !== 'gemini') ??
        realActiveProfile
      );
    }
    if (
      hebammeActiveSpot === 'set-engine-ollama' ||
      hebammeActiveSpot.startsWith('set-local-')
    ) {
      return profiles.find((p) => p.provider === 'ollama') ?? realActiveProfile;
    }
    return realActiveProfile;
  }, [hebammeActiveSpot, profiles, realActiveProfile]);

  const currentModelId = activeProfile.selectedModel.trim();
  const targetEditModelId = (editingModelId ?? currentModelId).trim();
  const savedModelDefaults = getModelDefaults(activeProfile, targetEditModelId);
  const savedCustomEntry = targetEditModelId
    ? activeProfile.modelDefaults?.[targetEditModelId]
    : undefined;
  const rawCloudMeta =
    activeProfile.provider === 'gemini'
      ? getCloudModelCatalogItem(targetEditModelId, settings.customCloudModels)
      : undefined;
  const targetCloudMeta =
    hebammeActiveSpot === 'set-cloud-defaults' &&
    (!rawCloudMeta || rawCloudMeta.category === 'image' || (!rawCloudMeta.supportsThinking && !rawCloudMeta.supportsTemperature))
      ? getCloudModelCatalogItem('gemini-2.5-flash', settings.customCloudModels)
      : rawCloudMeta;
  const baselineCloudThinking: ThinkingMode = targetCloudMeta?.defaultThinkingMode ?? 'auto';
  const effectiveCloudThinking: ThinkingMode =
    savedModelDefaults.thinkingMode ?? baselineCloudThinking;
  const [hebammeForceFull, setHebammeForceFull] = useState(false);
  React.useEffect(() => {
    const onTab = (ev: Event) => {
      const d = (ev as CustomEvent<{ tab?: 'engines' | 'behavior' | 'data' | 'conference'; forceFull?: boolean }>).detail;
      if (d?.tab) setActiveTab(d.tab);
      if (d?.forceFull) setHebammeForceFull(true);
    };
    window.addEventListener('matrixel:hebamme-tab', onTab);
    return () => window.removeEventListener('matrixel:hebamme-tab', onTab);
  }, []);
  React.useEffect(() => {
    if (!isOpen) setHebammeForceFull(false);
  }, [isOpen]);
  React.useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      setTestStatus(null);
      setConfirmClear(false);
      setEditingModelId(null);
      setSavedDefaultsToast(false);
      void onRefreshCloudHealth?.();
    }
  }, [isOpen, initialTab]);
  React.useEffect(() => {
    setEditingModelId(null);
    setSavedDefaultsToast(false);
  }, [activeProfile.id]);

  React.useEffect(() => {
    setDraftDefaults({
      temperature: savedModelDefaults.temperature,
      numCtx: savedModelDefaults.numCtx,
      thinkingMode: savedModelDefaults.thinkingMode ?? baselineCloudThinking,
    });
  }, [
    isOpen,
    activeProfile.id,
    targetEditModelId,
    savedModelDefaults.temperature,
    savedModelDefaults.numCtx,
    savedModelDefaults.thinkingMode,
    baselineCloudThinking,
  ]);
  React.useEffect(() => {
    return () => {
      if (savedDefaultsTimerRef.current !== null) {
        window.clearTimeout(savedDefaultsTimerRef.current);
      }
    };
  }, []);

  if (!isOpen) return null;

  const isTempDirty =
    (activeProfile.provider !== 'gemini' || Boolean(targetCloudMeta?.supportsTemperature)) &&
    Math.abs(draftDefaults.temperature - savedModelDefaults.temperature) > 0.01;
  const isNumCtxDirty =
    activeProfile.provider === 'ollama' && draftDefaults.numCtx !== savedModelDefaults.numCtx;
  const isThinkingDirty =
    activeProfile.provider === 'gemini' &&
    Boolean(targetCloudMeta?.supportsThinking) &&
    targetCloudMeta?.category !== 'image' &&
    (draftDefaults.thinkingMode ?? baselineCloudThinking) !== effectiveCloudThinking;
  const isDefaultsDirty = isTempDirty || isNumCtxDirty || isThinkingDirty;

  const handleSaveModelDefaults = () => {
    if (!targetEditModelId) return;
    const nextMap = {
      ...(activeProfile.modelDefaults ?? {}),
      [targetEditModelId]: {
        temperature: draftDefaults.temperature,
        numCtx: draftDefaults.numCtx,
        ...(activeProfile.provider === 'gemini' &&
        targetCloudMeta?.supportsThinking &&
        targetCloudMeta?.category !== 'image'
          ? { thinkingMode: draftDefaults.thinkingMode ?? baselineCloudThinking }
          : {}),
      },
    };
    onUpdateProfile({
      ...activeProfile,
      modelDefaults: nextMap,
    });
    setSavedDefaultsToast(true);
    if (savedDefaultsTimerRef.current !== null) {
      window.clearTimeout(savedDefaultsTimerRef.current);
    }
    savedDefaultsTimerRef.current = window.setTimeout(() => {
      setSavedDefaultsToast(false);
      savedDefaultsTimerRef.current = null;
    }, 2000);
  };

  const handleResetModelDefaultToBaseline = () => {
    if (!targetEditModelId || !activeProfile.modelDefaults?.[targetEditModelId]) return;
    const nextMap = { ...(activeProfile.modelDefaults ?? {}) };
    delete nextMap[targetEditModelId];
    onUpdateProfile({
      ...activeProfile,
      modelDefaults: nextMap,
    });
    setDraftDefaults({
      temperature: activeProfile.temperature,
      numCtx: activeProfile.numCtx,
      thinkingMode: baselineCloudThinking,
    });
  };
  const openInlineModelEditor = (modelId: string) => {
    setEditingModelId(modelId);
    setSavedDefaultsToast(false);
    window.requestAnimationFrame(() => {
      modelDefaultsEditorRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
      });
    });
  };

  const renderModelDefaultsEditor = (
    inputIdPrefix: string,
    attachRef: boolean
  ) => (
    <div
      ref={attachRef ? modelDefaultsEditorRef : undefined}
      data-hebamme-spot={inputIdPrefix === 'behavior-default' ? 'set-beh-localdef' : 'set-local-defaults'}
      className={`mt-3 rounded-xl border p-3.5 space-y-3 transition-colors ${
        editingModelId && editingModelId !== currentModelId
          ? 'border-[var(--lumina-accent)]/60 bg-white dark:bg-[#1E1F20]'
          : 'border-black/10 dark:border-white/10 bg-white dark:bg-[#1E1F20]'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex items-center gap-2">
          <span className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] truncate">
            {t('settings.engines.defaultsFor')}{' '}
            <span className="font-mono text-[var(--lumina-accent-text)]">
              {targetEditModelId ||
                (activeProfile.provider === 'ollama'
                  ? t('common.ollamaLocal')
                  : activeProfile.name)}
            </span>
          </span>
          {editingModelId && editingModelId !== currentModelId && (
            <button
              type="button"
              onClick={() => setEditingModelId(null)}
              className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3] underline underline-offset-2 shrink-0"
            >
              {t('modal.set.activeModelWithId', {
                model: currentModelId || t('common.standard'),
              })}
            </button>
          )}
        </div>
        <span className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
          {t('settings.engines.appliesForNewChats')}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-[#5F6368] dark:text-[#9AA0A6]">
              {t('settings.engines.defaultTemp')}
            </span>
            <div className="flex items-center gap-1.5">
              {isTempDirty && (
                <button
                  type="button"
                  onClick={() =>
                    setDraftDefaults((prev) => ({
                      ...prev,
                      temperature: savedModelDefaults.temperature,
                    }))
                  }
                  className="p-1 rounded-lg text-[var(--lumina-accent-text)] hover:bg-black/6 dark:hover:bg-white/8 transition-colors"
                  title={t('app.restoreSavedValue', {
                    value: savedModelDefaults.temperature.toFixed(1),
                  })}
                  aria-label={t('modal.set.restoreSavedTempAria')}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
              <span className="font-mono tabular-nums text-[#1F1F1F] dark:text-[#E3E3E3]">
                {draftDefaults.temperature.toFixed(1)}
              </span>
            </div>
          </div>
          <input
            type="range"
            min={0}
            max={1.5}
            step={0.1}
            value={draftDefaults.temperature}
            onChange={(e) =>
              setDraftDefaults((prev) => ({
                ...prev,
                temperature: Number(e.target.value),
              }))
            }
            className="w-full accent-[var(--lumina-accent)] cursor-pointer"
          />
        </div>

        {activeProfile.provider === 'ollama' ? (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <label
                htmlFor={`${inputIdPrefix}-num-ctx`}
                className="font-medium text-[#5F6368] dark:text-[#9AA0A6]"
              >
                {t('settings.engines.defaultNumCtx')}
              </label>
              {isNumCtxDirty && (
                <button
                  type="button"
                  onClick={() =>
                    setDraftDefaults((prev) => ({
                      ...prev,
                      numCtx: savedModelDefaults.numCtx,
                    }))
                  }
                  className="p-1 rounded-lg text-[var(--lumina-accent-text)] hover:bg-black/6 dark:hover:bg-white/8 transition-colors"
                  title={t('app.restoreSavedValue', {
                    value: formatCtxShort(savedModelDefaults.numCtx),
                  })}
                  aria-label={t('modal.set.restoreSavedCtxAria')}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <select
              id={`${inputIdPrefix}-num-ctx`}
              value={draftDefaults.numCtx}
              onChange={(e) =>
                setDraftDefaults((prev) => ({
                  ...prev,
                  numCtx: Number(e.target.value),
                }))
              }
              className="w-full min-h-[40px] rounded-xl bg-[#F8F9FA] dark:bg-[#131314] border border-black/12 dark:border-white/12 px-2.5 text-xs font-mono tabular-nums text-[#1F1F1F] dark:text-[#E3E3E3]"
            >
              {CONTEXT_WINDOW_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.value === 0
                    ? t('modal.ctx.modelDefault')
                    : t('modal.ctx.tokensCount', { count: opt.shortLabel })}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div className="flex items-center text-[11px] text-[#5F6368] dark:text-[#9AA0A6] leading-relaxed">
            {t('settings.engines.numCtxServerNote')}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-black/6 dark:border-white/6">
        <div className="flex items-center gap-2">
          {savedCustomEntry && (
            <button
              type="button"
              onClick={handleResetModelDefaultToBaseline}
              className="min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-medium border border-black/10 dark:border-white/10 text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/6 transition-colors"
            >
              {t('modal.set.resetProfileBaseline', {
                value: `${activeProfile.temperature.toFixed(1)}${
                  activeProfile.provider === 'ollama'
                    ? ` · ${formatCtxShort(activeProfile.numCtx)}`
                    : ''
                }`,
              })}
            </button>
          )}
          {isDefaultsDirty && (
            <button
              type="button"
              onClick={() =>
                setDraftDefaults({
                  temperature: savedModelDefaults.temperature,
                  numCtx: savedModelDefaults.numCtx,
                })
              }
              className="min-h-[34px] inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/6 transition-colors"
              title={t('modal.set.discardChangesTitle')}
            >
              <RotateCcw className="w-3 h-3" />
              <span>{t('common.undo')}</span>
            </button>
          )}
        </div>

        <button
          type="button"
          disabled={!targetEditModelId || (!isDefaultsDirty && Boolean(savedCustomEntry) && !savedDefaultsToast)}
          onClick={handleSaveModelDefaults}
          className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] px-3.5 py-1.5 text-xs font-medium hover:opacity-90 disabled:opacity-45 disabled:pointer-events-none transition-opacity"
        >
          {savedDefaultsToast ? (
            <>
              <Check className="w-3.5 h-3.5" />
              <span>{t('common.saved')}</span>
            </>
          ) : (
            <span>{t('settings.engines.saveAsDefault')}</span>
          )}
        </button>
      </div>

      <p className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] leading-relaxed">
        {t('settings.engines.defaultsHint')}
      </p>
    </div>
  );

  const copyCommand = async (cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCmd(cmd);
      window.setTimeout(() => setCopiedCmd(null), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };
  const renderAppLockSection = () => (
    <SettingsAppLockCard
              isOpen={isOpen}
              onClose={onClose}
              onLockAppNow={onLockAppNow}
              settings={settings}
            />
  );

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs sm:p-4">
      <ResizableModalFrame
        storageKey="settings"
        defaultWidth={680}
        minWidth={520}
        maxWidth={1180}
        ariaLabel={t('settings.title')}
        className="w-full max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[var(--lumina-surface-elevated)] border border-black/10 dark:border-white/10 shadow-2xl overflow-hidden"
      >
        {/* Mobile Drag Handle */}
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center">
          <div className="w-10 h-1.5 rounded-full bg-black/15 dark:bg-white/20" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-black/8 dark:border-white/8">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
              {(settings.uiMode === 'simple' && !hebammeForceFull) ? t('settings.titleSimple') : t('settings.title')}
            </h2>
            <div className="text-[11px] font-mono text-[#5F6368] dark:text-[#9AA0A6] select-none">
              {APP_FULL_VERSION}
            </div>
          </div>
          <div className="flex items-center gap-0.5 shrink-0">
            {settings.uiMode !== 'simple' && (
              <HebammeWindowHelpButton windowId="settings" currentTab={activeTab} />
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full hover:bg-black/6 dark:hover:bg-white/8 text-[#444746] dark:text-[#C4C7C5]"
              aria-label={t('settings.closeAria')}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Segmented Tabs */}
        {settings.uiMode !== 'simple' ? (
          <div className="px-5 pt-3 pb-2 border-b border-black/8 dark:border-white/8">
            <div
              className={`grid grid-cols-2 ${
                enabledModules.conference ? 'sm:grid-cols-4' : 'sm:grid-cols-3'
              } gap-1 p-1 rounded-2xl bg-[var(--lumina-surface)]`}
            >
              <button
                type="button"
                onClick={() => setActiveTab('engines')}
                className={`min-h-[40px] flex items-center justify-center gap-1.5 rounded-xl px-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                  activeTab === 'engines'
                    ? 'bg-white dark:bg-[#282A2C] text-[#1F1F1F] dark:text-[#E3E3E3] shadow-xs'
                    : 'text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3]'
                }`}
              >
                <Cpu className="w-4 h-4 shrink-0" />
                <span>{t('settings.tabEngines')}</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('behavior')}
                className={`min-h-[40px] flex items-center justify-center gap-1.5 rounded-xl px-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                  activeTab === 'behavior'
                    ? 'bg-white dark:bg-[#282A2C] text-[#1F1F1F] dark:text-[#E3E3E3] shadow-xs'
                    : 'text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3]'
                }`}
              >
                <Sliders className="w-4 h-4 shrink-0" />
                <span>{t('settings.tabBehavior')}</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('data')}
                className={`min-h-[40px] flex items-center justify-center gap-1.5 rounded-xl px-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                  activeTab === 'data'
                    ? 'bg-white dark:bg-[#282A2C] text-[#1F1F1F] dark:text-[#E3E3E3] shadow-xs'
                    : 'text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3]'
                }`}
              >
                <Database className="w-4 h-4 shrink-0" />
                <span>{t('settings.tabData')}</span>
              </button>
              {enabledModules.conference && (
                <button
                  type="button"
                  onClick={() => setActiveTab('conference')}
                  className={`min-h-[40px] flex items-center justify-center gap-1.5 rounded-xl px-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                    activeTab === 'conference'
                      ? 'bg-white dark:bg-[#282A2C] text-[#1F1F1F] dark:text-[#E3E3E3] shadow-xs'
                      : 'text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3]'
                  }`}
                >
                  <Users className="w-4 h-4 shrink-0" />
                  <span>{ct(language, 'tabConference')}</span>
                  {p2pStatus.connectedPeers.length > 0 && (
                    <span className="inline-flex items-center justify-center rounded-full bg-emerald-500/15 border border-emerald-500/30 px-1.5 py-0.2 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                      {p2pStatus.connectedPeers.length + 1}
                    </span>
                  )}
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="px-5 pt-3 pb-2 border-b border-black/8 dark:border-white/8">
            <div
              className={`grid ${
                enabledModules.conference ? 'grid-cols-2' : 'grid-cols-1'
              } gap-1 p-1 rounded-2xl bg-[var(--lumina-surface)]`}
            >
              <button
                type="button"
                onClick={() => setActiveTab('engines')}
                className={`min-h-[40px] flex items-center justify-center gap-1.5 rounded-xl px-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                  activeTab !== 'conference'
                    ? 'bg-white dark:bg-[#282A2C] text-[#1F1F1F] dark:text-[#E3E3E3] shadow-xs'
                    : 'text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3]'
                }`}
              >
                <Settings className="w-4 h-4 shrink-0" />
                <span>{t('settings.title')}</span>
              </button>
              {enabledModules.conference && (
                <button
                  type="button"
                  onClick={() => setActiveTab('conference')}
                  className={`min-h-[40px] flex items-center justify-center gap-1.5 rounded-xl px-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                    activeTab === 'conference'
                      ? 'bg-white dark:bg-[#282A2C] text-[#1F1F1F] dark:text-[#E3E3E3] shadow-xs'
                      : 'text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3]'
                  }`}
                >
                  <Users className="w-4 h-4 shrink-0" />
                  <span>{ct(language, 'tabConference')}</span>
                  {p2pStatus.connectedPeers.length > 0 && (
                    <span className="inline-flex items-center justify-center rounded-full bg-emerald-500/15 border border-emerald-500/30 px-1.5 py-0.2 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                      {p2pStatus.connectedPeers.length + 1}
                    </span>
                  )}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6 pb-safe">
          {activeTab === 'conference' && enabledModules.conference ? (
            <SettingsConferenceTab
              isOpen={isOpen}
              p2pStatus={p2pStatus}
              userProfile={userProfile}
              matrixelDeviceId={matrixelDeviceId}
              onUpdateUserProfile={onUpdateUserProfile}
              activeConversationId={activeConversationId}
              activeConversationTitle={activeConversationTitle}
              onStartConferenceForActiveChat={onStartConferenceForActiveChat}
              onStopConference={onStopConference}
            />
          ) : settings.uiMode === 'simple' ? (
            <SettingsSimpleModeView
              settings={settings}
              onUpdateSettings={onUpdateSettings}
              renderAppLockSection={renderAppLockSection}
              cloudSyncAvailable={cloudSyncAvailable}
              cloudUser={cloudUser}
              pendingVerificationUser={pendingVerificationUser}
              cloudSyncError={cloudSyncError}
              onSignInGoogle={onSignInGoogle}
              onSignOutGoogle={onSignOutGoogle}
            />
          ) : (
          <>
          {activeTab === 'engines' && (
            <div data-hebamme-spot="set-engines-overview" className="rounded-2xl p-1 -m-1 space-y-5">
              {/* Engine Selector */}
              <div data-hebamme-spot="set-engine-switch" className="space-y-2.5 rounded-2xl p-1 -m-1">
                <label className="block text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                  {t('settings.engines.selectActive')}
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {profiles.map((p) => {
                    const selected = p.id === activeProfile.id;
                    const displayProfileName =
                      p.provider === 'gemini'
                        ? t('common.cloudAi')
                        : p.provider === 'ollama'
                        ? t('common.ollamaLocal')
                        : p.name;
                    const activeLabel =
                      p.provider === 'gemini'
                        ? getCloudModelCatalogItem(p.selectedModel, settings.customCloudModels).name
                        : p.selectedModel;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        data-hebamme-spot={
                          p.provider === 'ollama'
                            ? 'set-engine-ollama'
                            : p.provider === 'gemini'
                            ? 'set-engine-cloud'
                            : 'set-engine-lmstudio'
                        }
                        onClick={() => {
                          onUpdateSettings({ activeProfileId: p.id });
                          setTestStatus(null);
                        }}
                        className={`min-h-[60px] flex flex-col items-start justify-center rounded-2xl border p-3.5 text-left transition-colors ${
                          selected
                            ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)]/45'
                            : 'border-black/10 dark:border-white/10 hover:bg-black/4 dark:hover:bg-white/4'
                        }`}
                      >
                        <div className="flex items-center justify-between w-full">
                          <span className="text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                            {displayProfileName}
                          </span>
                        </div>
                        <span className="mt-0.5 text-[11px] text-[#5F6368] dark:text-[#9AA0A6] truncate w-full font-mono">
                          {activeLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Standard-KI für neue Chats */}
              {(() => {
                const defaultAiDisplay = formatDefaultAiDisplay(
                  defaultAi,
                  profiles,
                  settings.customCloudModels
                );
                const currentIsDefault = isSameDefaultAi(
                  defaultAi,
                  activeProfile.id,
                  activeProfile.selectedModel
                );
                return (
                  <div data-hebamme-spot="set-default-ai" className="rounded-2xl border border-black/10 dark:border-white/10 bg-[#F8F9FA] dark:bg-[#131314] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 flex items-center gap-2.5">
                      <div
                        className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                          defaultAi
                            ? 'bg-amber-500/15 text-amber-500 dark:text-amber-400'
                            : 'bg-black/5 dark:bg-white/6 text-[#5F6368] dark:text-[#9AA0A6]'
                        }`}
                      >
                        <Star className={`w-4 h-4 ${defaultAi ? 'fill-current' : ''}`} />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                          {t('settings.engines.defaultAiTitle')}
                        </div>
                        <div className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] truncate">
                          {defaultAiDisplay
                            ? defaultAiDisplay
                            : t('settings.engines.defaultAiEmpty')}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {defaultAi && (
                        <button
                          type="button"
                          onClick={onClearDefaultAi}
                          className="min-h-[34px] rounded-xl border border-black/10 dark:border-white/10 px-2.5 py-1 text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/6 transition-colors"
                          title={t('settings.engines.defaultAiResetTitle')}
                        >
                          {t('common.reset')}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={!activeProfile.selectedModel.trim()}
                        onClick={() =>
                          onSetDefaultAi(activeProfile.id, activeProfile.selectedModel)
                        }
                        className={`min-h-[34px] inline-flex items-center gap-1.5 rounded-xl px-3 py-1 text-[11px] font-medium transition-colors disabled:opacity-40 ${
                          currentIsDefault
                            ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30'
                            : 'bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] hover:opacity-90'
                        }`}
                      >
                        <Star className={`w-3.5 h-3.5 ${currentIsDefault ? 'fill-current' : ''}`} />
                        <span>
                          {currentIsDefault
                            ? t('settings.engines.defaultAiIsActive')
                            : t('settings.engines.defaultAiSetBtn')}
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })()}

              {/* Active Engine Configuration */}
              {activeProfile.provider === 'gemini' ? (
                <SettingsCloudEnginesSection
              activeProfile={activeProfile}
              baselineCloudThinking={baselineCloudThinking}
              cloudHealth={cloudHealth}
              copiedCmd={copiedCmd}
              copyCommand={copyCommand}
              currentModelId={currentModelId}
              defaultAi={defaultAi}
              draftDefaults={draftDefaults}
              editingModelId={editingModelId}
              effectiveCloudThinking={effectiveCloudThinking}
              handleResetModelDefaultToBaseline={handleResetModelDefaultToBaseline}
              handleSaveModelDefaults={handleSaveModelDefaults}
              isDefaultsDirty={isDefaultsDirty}
              isOpen={isOpen}
              modelDefaultsEditorRef={modelDefaultsEditorRef}
              onClearDefaultAi={onClearDefaultAi}
              onRefreshCloudHealth={onRefreshCloudHealth}
              onSetDefaultAi={onSetDefaultAi}
              onUpdateProfile={onUpdateProfile}
              onUpdateSettings={onUpdateSettings}
              openInlineModelEditor={openInlineModelEditor}
              savedCustomEntry={savedCustomEntry}
              savedDefaultsToast={savedDefaultsToast}
              savedModelDefaults={savedModelDefaults}
              setDraftDefaults={setDraftDefaults}
              setEditingModelId={setEditingModelId}
              settings={settings}
              targetCloudMeta={targetCloudMeta}
              targetEditModelId={targetEditModelId}
            />
              ) : (
                <SettingsLocalEnginesSection
              activeProfile={activeProfile}
              defaultAi={defaultAi}
              editingModelId={editingModelId}
              onClearDefaultAi={onClearDefaultAi}
              onSetDefaultAi={onSetDefaultAi}
              onUpdateProfile={onUpdateProfile}
              openInlineModelEditor={openInlineModelEditor}
              renderModelDefaultsEditor={renderModelDefaultsEditor}
              setEditingModelId={setEditingModelId}
              setTestStatus={setTestStatus}
              settings={settings}
              targetEditModelId={targetEditModelId}
              testStatus={testStatus}
            />
              )}

              {/* Setup Guide for Linux & Android */}
              <details data-hebamme-spot="set-local-guide" open={hebammeActiveSpot === 'set-local-guide' ? true : undefined} className="rounded-2xl border border-black/10 dark:border-white/10 p-4">
                <summary className="cursor-pointer flex items-center gap-2 text-sm font-medium text-[#1F1F1F] dark:text-[#E3E3E3] select-none">
                  <Terminal className="w-4 h-4 text-[var(--lumina-accent-text)]" />
                  <span>{t('settings.engines.localGuideSummary')}</span>
                </summary>
                <div className="mt-3 space-y-3 text-xs leading-relaxed text-[#444746] dark:text-[#C4C7C5]">
                  <div>
                    <p className="font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                      {t('settings.engines.localGuideStep1')}
                    </p>
                    <div className="mt-1 flex items-center justify-between gap-2 rounded-xl bg-[#F0F4F9] dark:bg-[#131314] px-3 py-2 font-mono">
                      <code className="overflow-x-auto">
                        OLLAMA_ORIGINS="*" OLLAMA_HOST=0.0.0.0 ollama serve
                      </code>
                      <button
                        type="button"
                        onClick={() =>
                          void copyCommand('OLLAMA_ORIGINS="*" OLLAMA_HOST=0.0.0.0 ollama serve')
                        }
                        className="shrink-0 p-1.5 rounded-lg hover:bg-black/8 dark:hover:bg-white/10"
                        aria-label={t('settings.engines.copyCmdAria')}
                      >
                        {copiedCmd === 'OLLAMA_ORIGINS="*" OLLAMA_HOST=0.0.0.0 ollama serve' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                  <div>
                    <p className="font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                      {t('settings.engines.localGuideStep2')}
                    </p>
                    <p className="mt-0.5">
                      • {t('settings.engines.localGuideStep2Wifi')}
                      <br />• {t('settings.engines.localGuideStep2Termux')}
                    </p>
                  </div>
                </div>
              </details>
            </div>
          )}

          {activeTab === 'behavior' && (
            <div data-hebamme-spot="set-behavior-overview" className="rounded-2xl p-1 -m-1">
            <SettingsBehaviorTab
              settings={settings}
              onUpdateSettings={onUpdateSettings}
              profiles={profiles}
              cloudHealth={cloudHealth}
              visionTarget={visionTarget}
              onUpdateVisionTarget={onUpdateVisionTarget}
              enabledModules={enabledModules}
              activeProfile={activeProfile}
              renderModelDefaultsEditor={renderModelDefaultsEditor}
            />
            </div>
          )}

          {activeTab === 'data' && (
            <div data-hebamme-spot="set-data-overview" className="space-y-5 rounded-2xl p-1 -m-1">
              <SettingsModulesAndLanguageCard
              enabledModules={enabledModules}
              isOpen={isOpen}
              onUpdateSettings={onUpdateSettings}
              setEnabledModules={setEnabledModules}
              settings={settings}
            />
              <SettingsCloudSyncSection
              cloudSyncAvailable={cloudSyncAvailable}
              cloudSyncEnabled={cloudSyncEnabled}
              cloudSyncError={cloudSyncError}
              cloudSyncStatus={cloudSyncStatus}
              cloudTransferProgress={cloudTransferProgress}
              cloudUser={cloudUser}
              firebaseAvailable={firebaseAvailable}
              firebaseUserEmail={firebaseUserEmail}
              isOpen={isOpen}
              onChangeSyncProvider={onChangeSyncProvider}
              onManualSync={onManualSync}
              onSignInGoogle={onSignInGoogle}
              onSignOutGoogle={onSignOutGoogle}
              onToggleCloudSyncEnabled={onToggleCloudSyncEnabled}
              onToggleQuotaGuard={onToggleQuotaGuard}
              onTransferAllChatsToCloud={onTransferAllChatsToCloud}
              onUpdateSettings={onUpdateSettings}
              pendingVerificationUser={pendingVerificationUser}
              quotaGuardEnabled={quotaGuardEnabled}
              setActiveTab={setActiveTab}
              settings={settings}
              supabaseConfigured={supabaseConfigured}
              supabaseConnectedLabel={supabaseConnectedLabel}
              syncProvider={syncProvider}
              totalChatsCount={totalChatsCount}
            />
              <SettingsDataVaultSection
              cloudUser={cloudUser}
              onExportAllChats={onExportAllChats}
              onImportChats={onImportChats}
              onRefreshCloudHealth={onRefreshCloudHealth}
              onUpdateSettings={onUpdateSettings}
              renderAppLockSection={renderAppLockSection}
              setConfirmClear={setConfirmClear}
              settings={settings}
              totalChatsCount={totalChatsCount}
            />
            </div>
          )}
          </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-2.5 border-t border-black/8 dark:border-white/8 bg-[var(--lumina-surface)]/50 flex items-center justify-between text-[11px] text-[#5F6368] dark:text-[#9AA0A6] select-none">
          <span className="font-mono">
            {APP_FULL_VERSION}
          </span>
          <span className="pr-3">{t('settings.footerVault')}</span>
        </div>
      </ResizableModalFrame>

      <ConfirmDialog
        isOpen={confirmClear}
        title={t('settings.danger.confirmTitle')}
        description={
          <>
            <p>
              {t('settings.danger.confirmDescCount', { count: totalChatsCount })}
            </p>
            <p>
              {cloudUser
                ? t('settings.danger.confirmDescCloud')
                : t('settings.danger.confirmDescLocal')}
            </p>
          </>
        }
        requireText={t('settings.danger.confirmKeyword')}
        secondaryAction={{
          label: t('settings.danger.backupFirst'),
          onClick: onExportAllChats,
        }}
        confirmLabel={t('settings.danger.confirmBtn')}
        onConfirm={() => {
          onClearAllChats();
          setConfirmClear(false);
        }}
        onCancel={() => setConfirmClear(false)}
      />
    </div>
  );
};
