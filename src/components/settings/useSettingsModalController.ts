import { useEffect, useMemo, useRef, useState } from 'react';
import {
  loadEnabledModules,
  subscribeModuleRegistryChange,
  type EnabledModulesState,
} from '../../modules/moduleRegistry';
import type {
  AppSettings,
  CloudProvidersHealth,
  CloudUser,
  EngineProfile,
  SyncProvider,
  ThinkingMode,
} from '../../types/chat';
import {
  getCloudModelCatalogItem,
  getCloudModelDefaultThinking,
  getModelDefaults,
  parseCloudModelKey,
} from '../../services/llmClient';
import type { DefaultAiConfig } from '../../constants/defaultAi';
import type { VisionTargetConfig } from '../../constants/visionRouter';
import { p2pSync, type P2PStatusSnapshot } from '../../services/p2pSync';
import type { LocalUserProfile } from '../../constants/avatars';
import {
  ModelDefaultsDomain,
  type ModelDefaultsDraft,
} from '../../core/settings/ModelDefaultsDomain';
import {
  defaultSettingsJournal,
  type SettingsChangeEntry,
} from '../../core/settings/SettingsChangeJournal';
import {
  mapLegacyTabToBranch,
  type SettingsBranchId,
  type SettingsCardDescriptor,
  type SettingsPresentationDock,
} from '../../core/settings/SettingsGovernanceRegistry';
import { defaultWorkspaceFolderDomain } from '../../core/settings/WorkspaceFolderDomain';
import { defaultVerbindungenNetzwerkDomain } from '../../core/settings/VerbindungenNetzwerkDomain';
import { defaultOsBenutzerDomain } from '../../core/os/OsBenutzerDomain';
import { defaultOsLebensweltDomain, type OsLebensweltId } from '../../core/os/OsLebensweltDomain';
import { getE2EEEnabled } from '../../services/cryptoService';
import { useTranslation } from '../../i18n/LanguageContext';

export type CloudSyncStatusValue = 'idle' | 'syncing' | 'synced' | 'paused' | 'error';

export interface CloudTransferProgressState {
  active: boolean;
  current: number;
  total: number;
  title: string;
  doneMessage?: string;
  errorMessage?: string;
}

export interface SettingsModalProps {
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
  cloudSyncAvailable?: boolean;
  cloudUser: CloudUser | null;
  pendingVerificationUser?: CloudUser | null;
  cloudSyncStatus: CloudSyncStatusValue;
  cloudSyncError: string | null;
  onSignInGoogle: () => void;
  onManualSync?: () => void;
  onTransferAllChatsToCloud?: () => void;
  cloudTransferProgress?: CloudTransferProgressState | null;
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

export function useSettingsModalController(props: SettingsModalProps) {
  const {
    isOpen,
    initialTab,
    onClose,
    profiles,
    settings,
    onRefreshCloudHealth,
    onUpdateProfile,
    onUpdateSettings,
  } = props;
  const { language, languages } = useTranslation();

  const [activeTab, setActiveTab] = useState<'engines' | 'behavior' | 'data' | 'conference'>(
    initialTab
  );
  const [lebenswelt, setLebenswelt] = useState<OsLebensweltId>(() =>
    defaultOsLebensweltDomain.gibModus()
  );
  const [prioritizeAccessibility, setPrioritizeAccessibility] = useState<boolean>(() =>
    defaultOsLebensweltDomain.istBarrierefreiPriorisiert()
  );
  const [activeBranch, setActiveBranch] = useState<SettingsBranchId>(() =>
    mapLegacyTabToBranch(initialTab, defaultOsLebensweltDomain.istBarrierefreiPriorisiert())
  );
  const [dockMode, setDockMode] = useState<SettingsPresentationDock>(() =>
    defaultSettingsJournal.loadDockMode()
  );
  const [rolloHeightVh, setRolloHeightVh] = useState<number>(() =>
    defaultSettingsJournal.loadRolloHeightVh()
  );
  const [isDraggingRollo, setIsDraggingRollo] = useState(false);
  const [journalEntries, setJournalEntries] = useState<SettingsChangeEntry[]>(() =>
    defaultSettingsJournal.loadEntries()
  );
  const [enabledModules, setEnabledModules] = useState<EnabledModulesState>(() =>
    loadEnabledModules()
  );
  const [testStatus, setTestStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [editingModelId, setEditingModelId] = useState<string | null>(null);
  const [savedDefaultsToast, setSavedDefaultsToast] = useState(false);
  const [p2pStatus, setP2pStatus] = useState<P2PStatusSnapshot>(() => p2pSync.getStatus());

  const savedDefaultsTimerRef = useRef<number | null>(null);
  const bodyScrollRef = useRef<HTMLDivElement | null>(null);
  const modelDefaultsEditorRef = useRef<HTMLDivElement | null>(null);
  const dragStartRef = useRef<{ startY: number; startVh: number } | null>(null);
  const wasOpenRef = useRef(false);
  const refreshHealthRef = useRef(onRefreshCloudHealth);
  refreshHealthRef.current = onRefreshCloudHealth;

  const hebammeActiveSpot: string | null = null;
  const isLivingRoom = (settings.settingsViewMode ?? 'wohnzimmer') !== 'cockpit';

  const activeProfile = useMemo(
    () =>
      ModelDefaultsDomain.resolveTourProfile(
        profiles,
        settings.activeProfileId,
        hebammeActiveSpot
      ),
    [profiles, settings.activeProfileId, hebammeActiveSpot]
  );

  const { currentModelId, targetEditModelId } = useMemo(
    () =>
      ModelDefaultsDomain.resolveEditModelIds({
        activeProfile,
        enabledCloudModels: settings.enabledCloudModels,
        editingModelId,
        normalizeCloudKey: (raw) => parseCloudModelKey(raw).qualifiedKey,
      }),
    [activeProfile, settings.enabledCloudModels, editingModelId]
  );

  const savedModelDefaults = useMemo(
    () => getModelDefaults(activeProfile, targetEditModelId),
    [activeProfile, targetEditModelId]
  );

  const savedCustomEntry = targetEditModelId
    ? activeProfile.modelDefaults?.[targetEditModelId]
    : undefined;

  const targetCloudMeta = useMemo(
    () =>
      activeProfile.provider === 'gemini'
        ? getCloudModelCatalogItem(targetEditModelId, settings.customCloudModels)
        : undefined,
    [activeProfile.provider, targetEditModelId, settings.customCloudModels]
  );

  const baselineCloudThinking: ThinkingMode = useMemo(
    () => getCloudModelDefaultThinking(activeProfile, targetEditModelId) ?? 'auto',
    [activeProfile, targetEditModelId]
  );

  const effectiveCloudThinking: ThinkingMode =
    savedModelDefaults.thinkingMode ?? baselineCloudThinking;

  const defaultsDomain = useMemo(
    () =>
      new ModelDefaultsDomain({
        profile: activeProfile,
        savedDefaults: savedModelDefaults,
        baselineThinking: baselineCloudThinking,
        effectiveThinking: effectiveCloudThinking,
        cloudCaps: targetCloudMeta ?? null,
      }),
    [
      activeProfile,
      savedModelDefaults,
      baselineCloudThinking,
      effectiveCloudThinking,
      targetCloudMeta,
    ]
  );

  const [draftDefaults, setDraftDefaults] = useState<ModelDefaultsDraft>(() =>
    defaultsDomain.createSavedDraft()
  );

  const branchSummaries = useMemo<Record<SettingsBranchId, string>>(() => {
    const langObj = languages.find((l) => l.code === language);
    const ws = defaultWorkspaceFolderDomain.load();
    const activeModCount = Object.values(enabledModules).filter(Boolean).length;
    const themeLabel =
      settings.theme === 'dark' ? 'Dunkel' : settings.theme === 'light' ? 'Hell' : 'Auto';
    const osUser = defaultOsBenutzerDomain.gibAktivenBenutzer();
    const osState = defaultOsBenutzerDomain.gibZustand();
    const e2eeOn = getE2EEEnabled();
    return {
      account: `${osUser.emoji} ${osUser.name} · ${e2eeOn ? '🔑 E2EE aktiv' : 'Schlüssel offen'}`,
      appearance: `${themeLabel} · ${settings.design || 'studio'} · ${Math.round(settings.uiZoom ?? 100)} %`,
      voice: `${langObj ? `${langObj.flag} ${langObj.label}` : language} · ${settings.autoSpeak ? 'Vorlesen an' : 'Ruhig'}`,
      users: `${osState.benutzer.length} Konten · ${osState.aktiverRaumModus === 'gemeinsam' ? '🏠 Gemeinsam' : '👤 Mein Raum'}`,
      network: defaultVerbindungenNetzwerkDomain.gibKurzZusammenfassung(),
      intelligence: `${activeProfile?.name || 'KI'} (${activeProfile?.provider === 'gemini' ? 'Cloud' : 'Lokal'})`,
      storage: `${ws.homePath} · ${ws.defaultPolicy === 'zero-trust' ? '🛡️ Zero-Trust' : '🔒 Privat sicher'}`,
      system: `${props.totalChatsCount ?? 0} Chats · Tresor & ⏻ System`,
      modules: `${activeModCount} Werkzeuge eingeschaltet`,
      conference:
        p2pStatus.connectedPeers.length > 0
          ? p2pStatus.connectedPeers.length + ' Teilnehmer live'
          : 'Bereit für Direkt-Raum',
      accessibility: prioritizeAccessibility
        ? '🐯 Aktiv (#1) · ⚠️ Experimentell'
        : '⚠️ Experimentell · Verweil-Klick & Zitter-Hilfe',
    };
  }, [
    language,
    languages,
    settings.theme,
    settings.design,
    settings.uiZoom,
    settings.autoSpeak,
    activeProfile,
    enabledModules,
    props.cloudSyncEnabled,
    p2pStatus.connectedPeers.length,
    prioritizeAccessibility,
  ]);

  const trackedUpdateSettings = (partial: Partial<AppSettings>) => {
    const entry = defaultSettingsJournal.recordSettingPatch(settings, partial, 'human');
    if (entry) {
      setJournalEntries(defaultSettingsJournal.loadEntries());
    }
    onUpdateSettings(partial);
  };

  const handleUndoLastChange = () => {
    const popped = defaultSettingsJournal.popLatest();
    if (!popped) return;
    setJournalEntries(defaultSettingsJournal.loadEntries());
    onUpdateSettings(popped.previousPatch);
  };

  const handleChangeDockMode = (mode: SettingsPresentationDock) => {
    setDockMode(mode);
    defaultSettingsJournal.saveDockMode(mode);
  };

  const handleRolloPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    dragStartRef.current = { startY: e.clientY, startVh: rolloHeightVh };
    setIsDraggingRollo(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore pointer capture errors
    }
  };

  const handleRolloPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (!dragStartRef.current) return;
    const deltaVh = ((e.clientY - dragStartRef.current.startY) / window.innerHeight) * 100;
    const rawVh = dragStartRef.current.startVh + deltaVh;
    if (rawVh < 28) {
      dragStartRef.current = null;
      setIsDraggingRollo(false);
      onClose();
      return;
    }
    const clamped = Math.min(94, Math.max(36, Math.round(rawVh)));
    setRolloHeightVh(clamped);
  };

  const handleRolloPointerUp = () => {
    if (!dragStartRef.current) return;
    dragStartRef.current = null;
    setIsDraggingRollo(false);
    if (rolloHeightVh < 40) {
      onClose();
      return;
    }
    defaultSettingsJournal.saveRolloHeightVh(rolloHeightVh);
  };

  useEffect(
    () => subscribeModuleRegistryChange(() => setEnabledModules(loadEnabledModules())),
    []
  );

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    void defaultOsLebensweltDomain.hydriereFuerAktivenBenutzer();
    return defaultOsLebensweltDomain.abonniere(() => {
      setLebenswelt(defaultOsLebensweltDomain.gibModus());
      setPrioritizeAccessibility(defaultOsLebensweltDomain.istBarrierefreiPriorisiert());
    });
  }, []);

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      wasOpenRef.current = true;
      const a11yPrio = defaultOsLebensweltDomain.istBarrierefreiPriorisiert();
      setPrioritizeAccessibility(a11yPrio);
      setActiveTab(initialTab);
      setActiveBranch(mapLegacyTabToBranch(initialTab, a11yPrio));
      setJournalEntries(defaultSettingsJournal.loadEntries());
      void refreshHealthRef.current?.();
    } else if (!isOpen) {
      wasOpenRef.current = false;
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    const unsub = p2pSync.subscribeStatus(setP2pStatus);
    return () => {
      unsub();
    };
  }, []);

  useEffect(() => {
    setEditingModelId(null);
  }, [activeProfile.id]);

  useEffect(() => {
    setDraftDefaults(defaultsDomain.createSavedDraft());
    setSavedDefaultsToast(false);
  }, [defaultsDomain, targetEditModelId]);

  const handleSaveModelDefaults = () => {
    if (!targetEditModelId) return;
    onUpdateProfile(defaultsDomain.buildUpdatedProfile(targetEditModelId, draftDefaults));
    setSavedDefaultsToast(true);
    if (savedDefaultsTimerRef.current) window.clearTimeout(savedDefaultsTimerRef.current);
    savedDefaultsTimerRef.current = window.setTimeout(() => {
      setSavedDefaultsToast(false);
      savedDefaultsTimerRef.current = null;
    }, 2000);
  };

  const handleResetModelDefaultToBaseline = () => {
    if (!targetEditModelId || !activeProfile.modelDefaults?.[targetEditModelId]) return;
    onUpdateProfile(defaultsDomain.buildBaselineResetProfile(targetEditModelId));
    setDraftDefaults(defaultsDomain.createBaselineDraft());
  };

  const openInlineModelEditor = (modelId: string) => {
    setEditingModelId(modelId);
    setSavedDefaultsToast(false);
    window.requestAnimationFrame(() => {
      modelDefaultsEditorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  };

  const copyCommand = async (cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCmd(cmd);
      window.setTimeout(() => setCopiedCmd(null), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleSwitchDepth = (living: boolean) => {
    trackedUpdateSettings({ settingsViewMode: living ? 'wohnzimmer' : 'cockpit' });
  };

  const handleSelectLebenswelt = (next: OsLebensweltId) => {
    defaultOsLebensweltDomain.setzeModus(next);
    const nextUiMode = next === 'kinder' ? 'simple' : 'full';
    if (settings.uiMode !== nextUiMode) {
      trackedUpdateSettings({ uiMode: nextUiMode });
    }
    if (next === 'barrierefrei') {
      setActiveBranch('accessibility');
    }
  };

  const handleJumpToCard = (card: SettingsCardDescriptor) => {
    if (card.tier === 'machine-room' && isLivingRoom) {
      trackedUpdateSettings({ settingsViewMode: 'cockpit' });
    }
    setActiveTab(card.tab);
    setActiveBranch(card.branchId);
    window.requestAnimationFrame(() => {
      if (card.spotId && bodyScrollRef.current) {
        const el = bodyScrollRef.current.querySelector(`[data-hebamme-spot="${card.spotId}"]`);
        if (el instanceof HTMLElement) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
          return;
        }
      }
      bodyScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    });
  };

  return {
    activeTab,
    setActiveTab,
    activeBranch,
    setActiveBranch,
    branchSummaries,
    dockMode,
    rolloHeightVh,
    isDraggingRollo,
    isLivingRoom,
    lebenswelt,
    prioritizeAccessibility,
    journalEntries,
    enabledModules,
    setEnabledModules,
    testStatus,
    setTestStatus,
    copiedCmd,
    confirmClear,
    setConfirmClear,
    editingModelId,
    setEditingModelId,
    draftDefaults,
    setDraftDefaults,
    savedDefaultsToast,
    p2pStatus,
    bodyScrollRef,
    modelDefaultsEditorRef,
    hebammeActiveSpot,
    activeProfile,
    currentModelId,
    targetEditModelId,
    savedModelDefaults,
    savedCustomEntry,
    targetCloudMeta,
    baselineCloudThinking,
    effectiveCloudThinking,
    defaultsDomain,
    trackedUpdateSettings,
    handleSwitchDepth,
    handleSelectLebenswelt,
    handleChangeDockMode,
    handleRolloPointerDown,
    handleRolloPointerMove,
    handleRolloPointerUp,
    handleUndoLastChange,
    handleJumpToCard,
    handleSaveModelDefaults,
    handleResetModelDefaultToBaseline,
    openInlineModelEditor,
    copyCommand,
  };
}
