import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Cloud,
  Copy,
  Cpu,
  Database,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  RotateCcw,
  Server,
  Settings,
  ShieldCheck,
  Sliders,
  Smartphone,
  Star,
  Terminal,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { WakePcIcon } from './WakePcIcon';
import { useTranslation } from '../i18n/LanguageContext';
import type { LanguageCode } from '../i18n/translations';
import { ct } from '../i18n/conferenceTranslations';
import {
  getLocalizedDefaultSystemPrompt,
  isDefaultSystemPrompt,
  localizeModelCapability,
  localizeModelContext,
  localizeModelRole,
  localizeModelSpeed,
  localizeModelTagline,
  localizePaletteName,
  localizePaletteSubtitle,
  localizeProviderSummary,
  localizeUtilityModelNote,
} from '../i18n/modalTranslations';
import { ConfirmDialog } from './ConfirmDialog';
import { exportFileCrossPlatform } from '../utils/exportFile';
import {
  loadEnabledModules,
  MATRIXEL_MODULES,
  setModuleEnabled,
  subscribeModuleRegistryChange,
  type EnabledModulesState,
  type MatrixelModuleId,
} from '../modules/moduleRegistry';
import {
  getWorkbenchDbStats,
  loadWorkbenchDb,
  subscribeWorkbenchDbChange,
  type WorkbenchDbStats,
} from '../modules/workbench/workbenchDb';
import type {
  AppSettings,
  CloudProviderId,
  CloudProvidersHealth,
  CloudUser,
  ColorPaletteId,
  ConnectionTransport,
  CustomCloudModelEntry,
  EngineProfile,
  SyncProvider,
  ThemePreference,
  ThinkingMode,
  UiMode,
} from '../types/chat';
import {
  ALL_CURATED_CLOUD_MODELS,
  clearLocalRouteCache,
  CLOUD_PROVIDERS,
  CONTEXT_WINDOW_OPTIONS,
  DEFAULT_ENABLED_CLOUD_MODELS,
  DEFAULT_WOL_MAC,
  DEFAULT_WOL_URL_VPN,
  discoverLocalModels,
  fetchCloudProviderModels,
  formatNumCtxShort,
  getActiveLocalRouteInfo,
  getCloudModelCatalogItem,
  getCloudModelDefaultThinking,
  getModelDefaults,
  isCloudProviderConfigured,
  loadWolConfig,
  parseCloudModelKey,
  saveWolConfig,
  subscribeLocalRouteChange,
  subscribeWolConfigChange,
  toCloudModelKey,
  triggerWakePc,
  type GeminiCloudModelOption,
  type ResolvedLocalRouteInfo,
  type WolConfig,
} from '../services/llmClient';
import { formatThinkingModeLabel, UTILITY_MODEL_OPTIONS } from '../services/memoryService';
import { buildAllAssistantModelGroups,
  pickFirstAvailableAssistantModel, checkVisionTargetWarning, isEmbeddingOnlyModel } from '../utils/modelHealth';
import { getWorkbenchAgentSettings, saveWorkbenchAgentSettings } from '../modules/workbench/workbenchAgent';
import { COLOR_PALETTES } from '../constants/palettes';
import {
  formatDefaultAiDisplay,
  isSameDefaultAi,
  type DefaultAiConfig,
} from '../constants/defaultAi';
import {
  buildVisionModelOptions,
  decodeVisionOptionValue,
  encodeVisionOptionValue,
  type VisionTargetConfig,
} from '../constants/visionRouter';
import {
  getAllProviderKeyStatuses,
  isNativeApp,
  removeApiKey,
  setApiKey,
} from '../services/secureKeyStore';
import {
  decryptAndRestoreSettingsBackup,
  encryptSettingsBackup,
  SETTINGS_BACKUP_FILENAME,
} from '../services/settingsBackupCrypto';
import { testNativeCloudApiKey } from '../services/nativeCloudClient';
import { linkPasswordToCurrentUser } from '../firebase';
import {
  clearSupabaseCredentials,
  getStoredSupabaseEmail,
  getSupabaseConfigInfo,
  getSupabaseRoomId,
  registerWithSupabaseEmailPassword,
  sanitizeSupabaseUrl,
  saveSupabaseCredentials,
  setSupabaseRoomId,
  signInWithSupabaseEmailPassword,
  SUPABASE_SETUP_SQL,
  testSupabaseConnection,
} from '../supabase';
import {
  computeE2EEKeyCheckId,
  getE2EEEnabled,
  getE2EEPassphrase,
  setE2EEEnabled,
  setE2EEPassphrase,
  subscribeE2EEConfigChange,
} from '../services/cryptoService';
import {
  getAppLockEnabled,
  getAppLockTimeout,
  hasAppLockHash,
  setAppLockEnabled,
  setAppLockSecret,
  setAppLockTimeout,
  subscribeAppLockConfigChange,
  type AppLockTimeout,
} from '../services/appLockService';
import {
  generateRoomCode,
  getStoredP2PRoomCode,
  p2pSync,
  setStoredP2PRoomCode,
  type P2PStatusSnapshot,
} from '../services/p2pSync';
import {
  COSMOS_AVATARS,
  DEFAULT_USER_AVATAR,
  DEFAULT_USER_NAME,
  resizeAvatarImageToDataUrl,
  sanitizeUserName,
  type LocalUserProfile,
} from '../constants/avatars';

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
  loadLimit30Enabled: boolean;
  onToggleLoadLimit30: (enabled: boolean) => void;
  onLoadAllMessages?: () => void;
  activeConvHasMoreOlder?: boolean;
  isLoadingAllMessages?: boolean;
  onLockAppNow?: () => void;
  userProfile: LocalUserProfile;
  matrixelDeviceId: string;
  onUpdateUserProfile: (next: LocalUserProfile) => void;
  activeConversationId: string | null;
  activeConversationTitle?: string;
  onStartConferenceForActiveChat: (roomCode: string) => Promise<void>;
  onStopConference: () => void;
}

import { APP_FULL_VERSION } from '../version';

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
  loadLimit30Enabled,
  onToggleLoadLimit30,
  onLoadAllMessages,
  activeConvHasMoreOlder = false,
  isLoadingAllMessages = false,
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
  const l = (de: string, en: string) => (language === 'de' ? de : en);
  const formatCtxShort = (numCtx: number): string =>
    !numCtx || numCtx <= 0 ? t('modal.ctx.stdShort') : formatNumCtxShort(numCtx);
  const [activeTab, setActiveTab] = useState<'engines' | 'behavior' | 'data' | 'conference'>(
    initialTab
  );
  const [liveModelFilter, setLiveModelFilter] = useState('');
  const [liveModelTagFilter, setLiveModelTagFilter] = useState<'all' | 'budget' | 'pro' | 'image' | 'free'>('all');
  const [enabledModules, setEnabledModules] = useState<EnabledModulesState>(() =>
    loadEnabledModules()
  );
  const [workbenchDbStats, setWorkbenchDbStats] = useState<WorkbenchDbStats>(() =>
    getWorkbenchDbStats(null)
  );
  const [testingId, setTestingId] = useState<string | null>(null);

  React.useEffect(() => {
    return subscribeModuleRegistryChange((next) => {
      setEnabledModules(next);
      if (!next.conference) {
        setActiveTab((prev) => (prev === 'conference' ? 'data' : prev));
      }
    });
  }, []);

  React.useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    void loadWorkbenchDb().then((db) => {
      if (!cancelled) {
        setWorkbenchDbStats(getWorkbenchDbStats(db));
      }
    });
    const unsub = subscribeWorkbenchDbChange((db) => {
      if (!cancelled) {
        setWorkbenchDbStats(getWorkbenchDbStats(db));
      }
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, [isOpen]);
  const [testStatus, setTestStatus] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [cloudCategoryFilter, setCloudCategoryFilter] = useState<
    'all' | 'text' | 'reasoning' | 'image'
  >('all');
  const [selectedCloudProvider, setSelectedCloudProvider] = useState<CloudProviderId>('gemini');
  const [liveCloudModels, setLiveCloudModels] = useState<
    Partial<Record<CloudProviderId, Array<{ id: string; name: string; contextLength?: number }>>>
  >({});
  const [fetchingCloudProvider, setFetchingCloudProvider] = useState<CloudProviderId | null>(null);
  const [cloudCatalogError, setCloudCatalogError] = useState<string | null>(null);
  const [customCloudInput, setCustomCloudInput] = useState('');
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
  const [nativeKeyBusy, setNativeKeyBusy] = useState<null | 'save' | 'test' | 'delete'>(null);
  const [nativeKeyFeedback, setNativeKeyFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [linkPwdInput, setLinkPwdInput] = useState('');
  const [linkPwdBusy, setLinkPwdBusy] = useState(false);
  const [linkPwdFeedback, setLinkPwdFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const [supabaseUrlInput, setSupabaseUrlInput] = useState('');
  const [supabaseKeyInput, setSupabaseKeyInput] = useState('');
  const [showSupabaseKey, setShowSupabaseKey] = useState(false);
  const [supabaseTestBusy, setSupabaseTestBusy] = useState(false);
  const [supabaseTestFeedback, setSupabaseTestFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [supabaseEmailInput, setSupabaseEmailInput] = useState('');
  const [supabasePasswordInput, setSupabasePasswordInput] = useState('');
  const [supabaseAuthMode, setSupabaseAuthMode] = useState<'login' | 'register'>('login');
  const [supabaseAuthBusy, setSupabaseAuthBusy] = useState(false);
  const [supabaseAuthFeedback, setSupabaseAuthFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [supabaseRoomInput, setSupabaseRoomInput] = useState('');
  const [supabaseSqlCopied, setSupabaseSqlCopied] = useState(false);

  const [p2pStatus, setP2pStatus] = useState<P2PStatusSnapshot>(() => p2pSync.getStatus());
  const [p2pRoomInput, setP2pRoomInput] = useState<string>(
    () => p2pSync.getStatus().roomCode || getStoredP2PRoomCode() || ''
  );
  const [p2pConnectBusy, setP2pConnectBusy] = useState(false);
  const [p2pFeedback, setP2pFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [p2pManualOfferOut, setP2pManualOfferOut] = useState('');
  const [p2pManualRemoteIn, setP2pManualRemoteIn] = useState('');
  const [p2pManualAnswerOut, setP2pManualAnswerOut] = useState('');
  const [p2pManualBusy, setP2pManualBusy] = useState(false);
  const [p2pManualCopiedKey, setP2pManualCopiedKey] = useState<string | null>(null);
  const [confNameInput, setConfNameInput] = useState<string>(() => userProfile.userName);
  const [showCosmosPicker, setShowCosmosPicker] = useState(false);
  const [deviceIdCopied, setDeviceIdCopied] = useState(false);
  const [confAvatarUploading, setConfAvatarUploading] = useState(false);
  const confAvatarFileRef = useRef<HTMLInputElement>(null);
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
    setConfNameInput(userProfile.userName);
  }, [userProfile.userName, isOpen]);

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
      const res = await triggerWakePc(wolConfig);
      setWolTestFeedback({
        ok: res.ok,
        message: res.ok
          ? l(
              `Weck-Befehl gesendet! (${res.detail})`,
              `Wake signal sent! (${res.detail})`
            )
          : l(
              `Weck-Befehl fehlgeschlagen: ${res.detail}`,
              `Wake command failed: ${res.detail}`
            ),
      });
    } catch (err: unknown) {
      setWolTestFeedback({
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : l('Fehler beim Senden des Weck-Signals.', 'Error sending wake signal.'),
      });
    } finally {
      setWolTestBusy(false);
    }
  };

  React.useEffect(() => {
    return p2pSync.subscribeStatus((snapshot) => {
      setP2pStatus(snapshot);
      if (snapshot.roomCode) {
        setP2pRoomInput((prev) => (prev.trim() ? prev : snapshot.roomCode || ''));
      }
    });
  }, []);

  const commitConferenceProfileName = (rawName: string) => {
    const clean = sanitizeUserName(rawName);
    setConfNameInput(clean);
    if (clean !== userProfile.userName) {
      onUpdateUserProfile({
        ...userProfile,
        userName: clean,
      });
    }
  };

  const handleSelectConferenceAvatar = (avatarPath: string) => {
    onUpdateUserProfile({
      ...userProfile,
      userName: sanitizeUserName(confNameInput),
      userAvatar: avatarPath,
    });
  };

  const handleUploadConferenceAvatar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !file.type.startsWith('image/')) return;
    setConfAvatarUploading(true);
    try {
      const dataUrl = await resizeAvatarImageToDataUrl(file);
      onUpdateUserProfile({
        ...userProfile,
        userName: sanitizeUserName(confNameInput),
        userAvatar: dataUrl,
      });
      setShowCosmosPicker(false);
    } catch {
      // Ignore invalid image error
    } finally {
      setConfAvatarUploading(false);
    }
  };

  const handleCopyDeviceId = async () => {
    if (!matrixelDeviceId) return;
    try {
      await navigator.clipboard.writeText(matrixelDeviceId);
      setDeviceIdCopied(true);
      window.setTimeout(() => setDeviceIdCopied(false), 1800);
    } catch {
      // Ignore clipboard error
    }
  };

  const handleConnectP2PRoom = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    commitConferenceProfileName(confNameInput);
    const targetCode = p2pRoomInput.trim() || generateRoomCode();
    setP2pRoomInput(targetCode);
    setStoredP2PRoomCode(targetCode);
    setP2pConnectBusy(true);
    setP2pFeedback(null);
    try {
      await onStartConferenceForActiveChat(targetCode);
      setP2pFeedback({
        ok: true,
        message: ct(language, 'confRoomActiveToast', { room: targetCode }),
      });
    } catch (err) {
      setP2pFeedback({
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : ct(language, 'confStartError'),
      });
    } finally {
      setP2pConnectBusy(false);
    }
  };

  const handleDisconnectP2PRoom = () => {
    onStopConference();
    setP2pFeedback(null);
  };

  const handleCreateManualP2POffer = async () => {
    setP2pManualBusy(true);
    setP2pFeedback(null);
    try {
      const code = await p2pSync.createManualOffer();
      setP2pManualOfferOut(code);
      setP2pManualAnswerOut('');
    } catch (err) {
      setP2pFeedback({
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : ct(language, 'confManualError'),
      });
    } finally {
      setP2pManualBusy(false);
    }
  };

  const handleApplyManualP2PCode = async () => {
    const raw = p2pManualRemoteIn.trim();
    if (!raw) return;
    setP2pManualBusy(true);
    setP2pFeedback(null);
    try {
      if (p2pManualOfferOut) {
        await p2pSync.completeManualHandshake(raw);
        setP2pManualRemoteIn('');
        setP2pManualOfferOut('');
        setP2pFeedback({
          ok: true,
          message: ct(language, 'confManualDoneToast'),
        });
      } else {
        const answerCode = await p2pSync.acceptManualOffer(raw);
        setP2pManualAnswerOut(answerCode);
        setP2pManualRemoteIn('');
        setP2pFeedback({
          ok: true,
          message: ct(language, 'confManualAnswerToast'),
        });
      }
    } catch (err) {
      setP2pFeedback({
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : ct(language, 'confManualError'),
      });
    } finally {
      setP2pManualBusy(false);
    }
  };

  const handleCopyManualP2PCode = async (key: string, text: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setP2pManualCopiedKey(key);
      window.setTimeout(() => {
        setP2pManualCopiedKey((prev) => (prev === key ? null : prev));
      }, 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const [e2eeEnabledState, setE2eeEnabledState] = useState<boolean>(() => getE2EEEnabled());
  const [e2eePassphraseInput, setE2eePassphraseInput] = useState<string>(() => getE2EEPassphrase());
  const [showE2eePassphrase, setShowE2eePassphrase] = useState(false);
  const [e2eeKeyCheckId, setE2eeKeyCheckId] = useState<string>('');
  const e2eeSaveTimerRef = useRef<number | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    const trimmed = e2eePassphraseInput.trim();
    if (!trimmed) {
      setE2eeKeyCheckId('');
      return;
    }
    void computeE2EEKeyCheckId(trimmed).then((id) => {
      if (!cancelled) {
        setE2eeKeyCheckId(id);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [e2eePassphraseInput]);

  const [appLockEnabledState, setAppLockEnabledState] = useState<boolean>(() => getAppLockEnabled());
  const [appLockHasHashState, setAppLockHasHashState] = useState<boolean>(() => hasAppLockHash());
  const [appLockTimeoutState, setAppLockTimeoutState] = useState<AppLockTimeout>(() =>
    getAppLockTimeout()
  );
  const [appLockSecretInput, setAppLockSecretInput] = useState('');
  const [showAppLockSecret, setShowAppLockSecret] = useState(false);
  const [appLockSaving, setAppLockSaving] = useState(false);
  const [appLockFeedback, setAppLockFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const appLockInputRef = useRef<HTMLInputElement>(null);

  const importInputRef = useRef<HTMLInputElement>(null);
  const settingsBackupFileInputRef = useRef<HTMLInputElement>(null);
  const [settingsBackupPassword, setSettingsBackupPassword] = useState('');
  const [showSettingsBackupPassword, setShowSettingsBackupPassword] = useState(false);
  const [settingsBackupBusy, setSettingsBackupBusy] = useState<'save' | 'load' | null>(null);
  const [settingsBackupFeedback, setSettingsBackupFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const modelDefaultsEditorRef = useRef<HTMLDivElement>(null);
  const savedDefaultsTimerRef = useRef<number | null>(null);

  const handleExportEncryptedSettings = async () => {
    const pw = settingsBackupPassword.trim();
    if (!pw) {
      setSettingsBackupFeedback({
        ok: false,
        message: l(
          'Bitte zuerst ein Passwort für die AES-256-Verschlüsselung eingeben.',
          'Please enter a password for AES-256 encryption first.'
        ),
      });
      return;
    }
    setSettingsBackupBusy('save');
    setSettingsBackupFeedback(null);
    try {
      const envelope = await encryptSettingsBackup(pw);
      const exportResult = await exportFileCrossPlatform(
        SETTINGS_BACKUP_FILENAME,
        JSON.stringify(envelope, null, 2),
        'application/json'
      );
      if (exportResult.cancelled) {
        return;
      }
      setSettingsBackupFeedback({
        ok: true,
        message:
          exportResult.method === 'share'
            ? l(
                `Verschlüsselte Datei "${SETTINGS_BACKUP_FILENAME}" über den System-Teilen-Dialog bereitgestellt.`,
                `Encrypted file "${SETTINGS_BACKUP_FILENAME}" shared via the system share sheet.`
              )
            : exportResult.method === 'clipboard'
              ? l(
                  `Verschlüsseltes Backup "${SETTINGS_BACKUP_FILENAME}" wurde in die Zwischenablage kopiert.`,
                  `Encrypted backup "${SETTINGS_BACKUP_FILENAME}" was copied to your clipboard.`
                )
              : l(
                  `Verschlüsselte Datei "${SETTINGS_BACKUP_FILENAME}" wurde erstellt und heruntergeladen.`,
                  `Encrypted file "${SETTINGS_BACKUP_FILENAME}" was created and downloaded.`
                ),
      });
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      setSettingsBackupFeedback({
        ok: false,
        message:
          code === 'WEB_CRYPTO_UNAVAILABLE'
            ? l(
                'Web Crypto API ist in dieser Umgebung nicht verfügbar (HTTPS oder localhost erforderlich).',
                'Web Crypto API is unavailable in this environment (HTTPS or localhost required).'
              )
            : l(
                'Einstellungen konnten nicht verschlüsselt gespeichert werden.',
                'Failed to encrypt and save settings.'
              ),
      });
    } finally {
      setSettingsBackupBusy(null);
    }
  };

  const handleImportEncryptedSettingsFile = async (file: File) => {
    const pw = settingsBackupPassword.trim();
    if (!pw) {
      setSettingsBackupFeedback({
        ok: false,
        message: l(
          'Bitte zuerst das Backup-Passwort eingeben, bevor du eine Datei lädst.',
          'Please enter the backup password before loading a file.'
        ),
      });
      return;
    }
    setSettingsBackupBusy('load');
    setSettingsBackupFeedback(null);
    try {
      const text = await file.text();
      const {
        restoredStorageCount,
        restoredKeyCount,
        serverSyncedKeyCount,
        restoredGlobalMemory,
      } = await decryptAndRestoreSettingsBackup(text, pw);
      const effectiveKeys = Math.max(restoredKeyCount, serverSyncedKeyCount);
      if (serverSyncedKeyCount > 0) {
        await Promise.resolve(onRefreshCloudHealth?.()).catch(() => {});
      }
      const extras: string[] = [];
      if (effectiveKeys > 0) {
        extras.push(l(`${effectiveKeys} API-Schlüssel`, `${effectiveKeys} API keys`));
      }
      if (restoredGlobalMemory) {
        extras.push(l('Ebene-3-Über-Gedächtnis', 'Level 3 Global Memory'));
      }
      const extraSuffix = extras.length > 0 ? `, ${extras.join(', ')}` : '';
      setSettingsBackupFeedback({
        ok: true,
        message: l(
          `Einstellungen wiederhergestellt (${restoredStorageCount} Einträge${extraSuffix}). App wird neu geladen…`,
          `Settings restored (${restoredStorageCount} entries${extraSuffix}). Reloading app…`
        ),
      });
      window.setTimeout(() => {
        window.location.reload();
      }, 900);
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      let msg: string;
      if (code === 'DECRYPT_FAILED') {
        msg = l(
          'Entschlüsselung fehlgeschlagen – falsches Passwort oder beschädigte Datei.',
          'Decryption failed – wrong password or corrupted file.'
        );
      } else if (code === 'INVALID_FORMAT' || code === 'INVALID_PAYLOAD') {
        msg = l(
          'Ungültige Backup-Datei. Erwartet wird eine Matrixel-Datei (matrixel-encrypted-settings-v1).',
          'Invalid backup file. Expected a Matrixel encrypted settings file (matrixel-encrypted-settings-v1).'
        );
      } else if (code === 'WEB_CRYPTO_UNAVAILABLE') {
        msg = l(
          'Web Crypto API ist in dieser Umgebung nicht verfügbar (HTTPS oder localhost erforderlich).',
          'Web Crypto API is unavailable in this environment (HTTPS or localhost required).'
        );
      } else {
        msg = l(
          'Einstellungen konnten nicht geladen werden.',
          'Failed to load settings backup.'
        );
      }
      setSettingsBackupFeedback({ ok: false, message: msg });
      setSettingsBackupBusy(null);
    }
  };

  const activeProfile =
    profiles.find((p) => p.id === settings.activeProfileId) ?? profiles[0];
  const [activeLocalRoute, setActiveLocalRoute] = useState<ResolvedLocalRouteInfo | null>(() =>
    getActiveLocalRouteInfo(activeProfile.id)
  );
  React.useEffect(() => {
    setActiveLocalRoute(getActiveLocalRouteInfo(activeProfile.id));
    return subscribeLocalRouteChange(() => {
      setActiveLocalRoute(getActiveLocalRouteInfo(activeProfile.id));
    });
  }, [activeProfile.id]);
  const currentModelId = activeProfile.selectedModel.trim();
  const targetEditModelId = (editingModelId ?? currentModelId).trim();
  const savedModelDefaults = getModelDefaults(activeProfile, targetEditModelId);
  const savedCustomEntry = targetEditModelId
    ? activeProfile.modelDefaults?.[targetEditModelId]
    : undefined;
  const targetCloudMeta =
    activeProfile.provider === 'gemini'
      ? getCloudModelCatalogItem(targetEditModelId, settings.customCloudModels)
      : undefined;
  const baselineCloudThinking: ThinkingMode = targetCloudMeta?.defaultThinkingMode ?? 'auto';
  const effectiveCloudThinking: ThinkingMode =
    savedModelDefaults.thinkingMode ?? baselineCloudThinking;

  const enabledCloudKeyList =
    Array.isArray(settings.enabledCloudModels) && settings.enabledCloudModels.length > 0
      ? settings.enabledCloudModels
      : DEFAULT_ENABLED_CLOUD_MODELS;
  const enabledCloudKeySet = new Set(
    enabledCloudKeyList.map((k) => parseCloudModelKey(k).qualifiedKey)
  );

  React.useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      setTestStatus(null);
      setConfirmClear(false);
      setEditingModelId(null);
      setSavedDefaultsToast(false);
      setCloudCatalogError(null);
      const parsedActive = parseCloudModelKey(activeProfile.selectedModel);
      setSelectedCloudProvider(parsedActive.provider);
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

  React.useEffect(() => {
    if (isOpen) {
      setLinkPwdInput('');
      setLinkPwdFeedback(null);
      const supaCfg = getSupabaseConfigInfo();
      setSupabaseUrlInput(supaCfg.storedUrl || supaCfg.envUrl || '');
      setSupabaseKeyInput(supaCfg.storedAnonKey || supaCfg.envAnonKey || '');
      setSupabaseRoomInput(getSupabaseRoomId());
      setSupabaseEmailInput((prev) => prev || getStoredSupabaseEmail());
      setSupabaseTestFeedback(null);
      setSupabaseAuthFeedback(null);
      setSupabasePasswordInput('');
      setSupabaseSqlCopied(false);
      setE2eeEnabledState(getE2EEEnabled());
      setE2eePassphraseInput(getE2EEPassphrase());
      setShowE2eePassphrase(false);
      setAppLockEnabledState(getAppLockEnabled());
      setAppLockHasHashState(hasAppLockHash());
      setAppLockTimeoutState(getAppLockTimeout());
      setAppLockSecretInput('');
      setShowAppLockSecret(false);
      setAppLockFeedback(null);
    }
  }, [isOpen]);

  React.useEffect(() => {
    return subscribeE2EEConfigChange(() => {
      setE2eeEnabledState(getE2EEEnabled());
    });
  }, []);

  React.useEffect(() => {
    return subscribeAppLockConfigChange(() => {
      setAppLockEnabledState(getAppLockEnabled());
      setAppLockHasHashState(hasAppLockHash());
      setAppLockTimeoutState(getAppLockTimeout());
    });
  }, []);

  React.useEffect(() => {
    return () => {
      if (savedDefaultsTimerRef.current !== null) {
        window.clearTimeout(savedDefaultsTimerRef.current);
      }
      if (e2eeSaveTimerRef.current !== null) {
        window.clearTimeout(e2eeSaveTimerRef.current);
      }
    };
  }, []);

  if (!isOpen) return null;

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
      await setApiKey(providerId, trimmed);
      setNativeKeyInput('');
      setShowNativeKey(false);
      const nextStatuses = await getAllProviderKeyStatuses();
      setNativeKeyStatuses(nextStatuses);
      await onRefreshCloudHealth?.();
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
      const result = await testNativeCloudApiKey(
        providerId,
        nativeKeyInput.trim() || undefined
      );
      setNativeKeyFeedback({ ok: result.ok, message: result.message });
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
      await removeApiKey(providerId);
      setNativeKeyInput('');
      const nextStatuses = await getAllProviderKeyStatuses();
      setNativeKeyStatuses(nextStatuses);
      await onRefreshCloudHealth?.();
      setNativeKeyFeedback({
        ok: true,
        message: t('settings.engines.nativeKeyDeletedMsg'),
      });
    } catch {
      setNativeKeyFeedback({
        ok: false,
        message: t('settings.engines.nativeKeyDeleteError'),
      });
    } finally {
      setNativeKeyBusy(null);
    }
  };

  const handleLinkPasswordForMobile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (linkPwdBusy) return;
    setLinkPwdBusy(true);
    setLinkPwdFeedback(null);
    try {
      await linkPasswordToCurrentUser(linkPwdInput);
      setLinkPwdInput('');
      setLinkPwdFeedback({
        ok: true,
        message: t('settings.data.linkPwdSuccess'),
      });
    } catch (err: unknown) {
      setLinkPwdFeedback({
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : t('settings.data.linkPwdFailed'),
      });
    } finally {
      setLinkPwdBusy(false);
    }
  };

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

  const handleFetchLiveCloudModels = async (provider: CloudProviderId) => {
    setFetchingCloudProvider(provider);
    setCloudCatalogError(null);
    try {
      const models = await fetchCloudProviderModels(provider);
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
    const normalized = parseCloudModelKey(qualifiedKey).qualifiedKey;
    const nextCustom = (settings.customCloudModels ?? []).filter(
      (c) => toCloudModelKey(c.provider, c.modelId) !== normalized
    );
    const prevHiddenSet = new Set(
      (settings.hiddenCloudModels ?? []).map((k) => parseCloudModelKey(k).qualifiedKey)
    );
    const isCurated = ALL_CURATED_CLOUD_MODELS.some((m) => m.id === normalized);
    if (isCurated) {
      prevHiddenSet.add(normalized);
    }
    const nextHidden = Array.from(prevHiddenSet);
    const filteredEnabled = enabledCloudKeyList.filter(
      (k) => parseCloudModelKey(k).qualifiedKey !== normalized
    );
    const fallbackPool = [
      ...ALL_CURATED_CLOUD_MODELS.map((m) => m.id),
      ...nextCustom.map((c) => toCloudModelKey(c.provider, c.modelId)),
    ].filter((id) => !prevHiddenSet.has(parseCloudModelKey(id).qualifiedKey));
    const nextEnabled =
      filteredEnabled.length > 0
        ? filteredEnabled
        : fallbackPool.length > 0
        ? [fallbackPool[0]]
        : [DEFAULT_ENABLED_CLOUD_MODELS[0]];

    onUpdateSettings({
      customCloudModels: nextCustom,
      hiddenCloudModels: nextHidden,
      enabledCloudModels: nextEnabled,
    });
    if (parseCloudModelKey(activeProfile.selectedModel).qualifiedKey === normalized && nextEnabled[0]) {
      onUpdateProfile({
        ...activeProfile,
        selectedModel: nextEnabled[0],
      });
    }
    if (editingModelId && parseCloudModelKey(editingModelId).qualifiedKey === normalized) {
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

  const handleRemoveLocalModel = (modelId: string) => {
    const nextDiscovered = activeProfile.discoveredModels.filter((m) => m.id !== modelId);
    const hiddenSet = new Set(activeProfile.hiddenModels ?? []);
    hiddenSet.add(modelId);
    const nextSelected =
      activeProfile.selectedModel === modelId
        ? nextDiscovered[0]?.id ?? ''
        : activeProfile.selectedModel;
    onUpdateProfile({
      ...activeProfile,
      discoveredModels: nextDiscovered,
      hiddenModels: Array.from(hiddenSet),
      selectedModel: nextSelected,
    });
    if (editingModelId === modelId) {
      setEditingModelId(null);
    }
  };

  const handleRestoreHiddenLocalModels = () => {
    const clearedProfile: EngineProfile = {
      ...activeProfile,
      hiddenModels: [],
    };
    onUpdateProfile(clearedProfile);
    void handleTestConnection(clearedProfile);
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
      const models = rawModels.filter((m) => !hiddenLocalSet.has(m.id));
      const nextSelected =
        models.length > 0 && !models.some((m) => m.id === profile.selectedModel)
          ? models[0].id
          : profile.selectedModel;

      onUpdateProfile({
        ...profile,
        discoveredModels: models,
        selectedModel: nextSelected,
      });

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

  const copyCommand = async (cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCmd(cmd);
      window.setTimeout(() => setCopiedCmd(null), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleSaveAndTestSupabase = async () => {
    if (supabaseTestBusy) return;
    setSupabaseTestBusy(true);
    setSupabaseTestFeedback(null);
    try {
      const cfg = getSupabaseConfigInfo();
      const nextUrl = sanitizeSupabaseUrl(supabaseUrlInput);
      const nextKey = supabaseKeyInput.trim();
      if (nextUrl !== supabaseUrlInput) {
        setSupabaseUrlInput(nextUrl);
      }
      if (nextUrl && nextKey) {
        if (nextUrl !== cfg.envUrl || nextKey !== cfg.envAnonKey || cfg.storedUrl || cfg.storedAnonKey) {
          saveSupabaseCredentials(nextUrl, nextKey);
        }
      } else if (!nextUrl && !nextKey) {
        clearSupabaseCredentials();
      }
      const res = await testSupabaseConnection();
      setSupabaseTestFeedback({
        ok: res.ok && res.tablesReady !== false,
        message: res.message,
      });
    } catch (err: unknown) {
      setSupabaseTestFeedback({
        ok: false,
        message: err instanceof Error ? err.message : t('settings.engines.nativeKeyTestError'),
      });
    } finally {
      setSupabaseTestBusy(false);
    }
  };

  const handleSupabaseAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (supabaseAuthBusy) return;
    setSupabaseAuthBusy(true);
    setSupabaseAuthFeedback(null);
    try {
      if (supabaseAuthMode === 'login') {
        await signInWithSupabaseEmailPassword(supabaseEmailInput, supabasePasswordInput);
        setSupabasePasswordInput('');
        setSupabaseAuthFeedback({
          ok: true,
          message: t('settings.data.supaLoginSuccess'),
        });
      } else {
        const res = await registerWithSupabaseEmailPassword(
          supabaseEmailInput,
          supabasePasswordInput
        );
        setSupabasePasswordInput('');
        setSupabaseAuthFeedback({
          ok: true,
          message: res.verificationSent
            ? t('settings.data.supaRegisterVerify', {
                email: res.user.email || supabaseEmailInput.trim(),
              })
            : t('settings.data.supaRegisterSuccess'),
        });
      }
    } catch (err: unknown) {
      setSupabaseAuthFeedback({
        ok: false,
        message: err instanceof Error ? err.message : t('settings.data.supaAuthFailed'),
      });
    } finally {
      setSupabaseAuthBusy(false);
    }
  };

  const handleActivateSupabaseRoom = () => {
    const clean = supabaseRoomInput.trim();
    if (clean.length < 4) {
      setSupabaseAuthFeedback({
        ok: false,
        message: t('settings.data.supaRoomMinChars'),
      });
      return;
    }
    setSupabaseRoomId(clean);
    setSupabaseAuthFeedback({
      ok: true,
      message: t('settings.data.supaRoomActivated', { room: clean }),
    });
  };

  const handleClearSupabaseRoom = () => {
    setSupabaseRoomInput('');
    setSupabaseRoomId('');
    setSupabaseAuthFeedback(null);
  };

  const handleCopySupabaseSql = async () => {
    try {
      await navigator.clipboard.writeText(SUPABASE_SETUP_SQL);
      setSupabaseSqlCopied(true);
      window.setTimeout(() => setSupabaseSqlCopied(false), 2400);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleSaveAppLockSecret = async () => {
    if (!appLockSecretInput) {
      setAppLockFeedback({
        ok: false,
        message: t('appLock.enterSecretFirst'),
      });
      appLockInputRef.current?.focus();
      return;
    }

    setAppLockSaving(true);
    setAppLockFeedback(null);
    try {
      await setAppLockSecret(appLockSecretInput);
      setAppLockHasHashState(true);
      if (!appLockEnabledState) {
        setAppLockEnabled(true);
        setAppLockEnabledState(true);
      }
      setAppLockSecretInput('');
      setShowAppLockSecret(false);
      setAppLockFeedback({
        ok: true,
        message: t('appLock.savedSuccess'),
      });
    } catch (err) {
      setAppLockFeedback({
        ok: false,
        message: err instanceof Error ? err.message : t('appLock.saveFailed'),
      });
    } finally {
      setAppLockSaving(false);
    }
  };

  const handleTestAppLockNow = () => {
    if (!appLockHasHashState) {
      setAppLockFeedback({
        ok: false,
        message: t('appLock.setAndSaveFirst'),
      });
      appLockInputRef.current?.focus();
      return;
    }
    if (!appLockEnabledState) {
      setAppLockEnabled(true);
      setAppLockEnabledState(true);
    }
    onClose();
    onLockAppNow?.();
  };

  const renderAppLockSection = () => {
    const isActive = appLockEnabledState && appLockHasHashState;
    return (
      <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[#F8F9FA] dark:bg-[#131314] p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Lock className="w-4 h-4 shrink-0 text-[var(--lumina-accent-text)]" />
            <span className="text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
              {t('appLock.sectionTitle')}
            </span>
          </div>

          {isActive ? (
            <span className="inline-flex items-center rounded-lg bg-emerald-500/12 border border-emerald-500/25 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
              {t('appLock.statusActive')}
            </span>
          ) : appLockEnabledState ? (
            <span className="inline-flex items-center rounded-lg bg-amber-500/12 border border-amber-500/25 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-200">
              {t('appLock.statusMissingSecret')}
            </span>
          ) : (
            <span className="inline-flex items-center rounded-lg bg-black/5 dark:bg-white/8 border border-black/10 dark:border-white/10 px-2.5 py-0.5 text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6]">
              {t('appLock.statusOff')}
            </span>
          )}
        </div>

        <div className="flex items-start justify-between gap-3 rounded-xl border border-black/8 dark:border-white/8 bg-white dark:bg-[#1E1F20] px-3.5 py-2.5">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
              {t('appLock.enableTitle')}
            </div>
            <p className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] leading-snug mt-0.5">
              {t('appLock.enableDesc')}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={appLockEnabledState}
            onClick={() => {
              const next = !appLockEnabledState;
              setAppLockEnabledState(next);
              setAppLockEnabled(next);
              if (next && !appLockHasHashState) {
                window.setTimeout(() => appLockInputRef.current?.focus(), 20);
              }
            }}
            className={`shrink-0 mt-0.5 relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
              appLockEnabledState
                ? 'bg-emerald-600 dark:bg-emerald-500'
                : 'bg-black/20 dark:bg-white/20'
            }`}
            aria-label={t('appLock.toggleAria')}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                appLockEnabledState ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="settings-applock-secret"
            className="block text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6]"
          >
            {appLockHasHashState
              ? t('appLock.newSecretLabel')
              : t('appLock.setSecretLabel')}
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <input
                id="settings-applock-secret"
                ref={appLockInputRef}
                type={showAppLockSecret ? 'text' : 'password'}
                value={appLockSecretInput}
                autoComplete="new-password"
                onChange={(e) => {
                  setAppLockSecretInput(e.target.value);
                  if (appLockFeedback) setAppLockFeedback(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleSaveAppLockSecret();
                  }
                }}
                placeholder={
                  appLockHasHashState
                    ? t('appLock.secretStoredPlaceholder')
                    : t('appLock.secretInputPlaceholder')
                }
                className="w-full min-h-[42px] rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#1E1F20] pl-3 pr-10 py-1.5 text-xs text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
              />
              <button
                type="button"
                onClick={() => setShowAppLockSecret((prev) => !prev)}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/6 dark:hover:bg-white/8"
                title={showAppLockSecret ? t('appLock.hideInput') : t('appLock.showInput')}
                aria-label={showAppLockSecret ? t('appLock.hideInput') : t('appLock.showInput')}
              >
                {showAppLockSecret ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
            <button
              type="button"
              disabled={appLockSaving}
              onClick={() => void handleSaveAppLockSecret()}
              className="min-h-[42px] shrink-0 rounded-xl bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] px-3.5 py-2 text-xs font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
            >
              {appLockSaving ? t('common.saving') : t('appLock.saveSecret')}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end">
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6]">
              {t('appLock.autoLockLabel')}
            </span>
            <select
              value={appLockTimeoutState}
              onChange={(e) => {
                const next = e.target.value as AppLockTimeout;
                setAppLockTimeoutState(next);
                setAppLockTimeout(next);
              }}
              className="w-full min-h-[42px] rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#1E1F20] px-3 py-1.5 text-xs text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
            >
              <option value="start">{t('appLock.timeoutStart')}</option>
              <option value="1">{t('appLock.timeout1')}</option>
              <option value="5">{t('appLock.timeout5')}</option>
              <option value="15">{t('appLock.timeout15')}</option>
            </select>
          </label>

          <button
            type="button"
            onClick={handleTestAppLockNow}
            className="min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#1E1F20] hover:bg-black/5 dark:hover:bg-white/6 px-3.5 py-2 text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] transition-colors"
          >
            <span>{t('appLock.lockNowTest')}</span>
          </button>
        </div>

        {appLockFeedback && (
          <div
            className={`rounded-xl px-3 py-2 text-[11px] leading-relaxed ${
              appLockFeedback.ok
                ? 'bg-emerald-500/12 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                : 'bg-rose-500/12 border border-rose-500/20 text-rose-700 dark:text-rose-300'
            }`}
          >
            {appLockFeedback.message}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('settings.title')}
        className="w-full sm:max-w-2xl max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[var(--lumina-surface-elevated)] border border-black/10 dark:border-white/10 shadow-2xl overflow-hidden"
      >
        {/* Mobile Drag Handle */}
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center">
          <div className="w-10 h-1.5 rounded-full bg-black/15 dark:bg-white/20" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-black/8 dark:border-white/8">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
              {settings.uiMode === 'simple' ? t('settings.titleSimple') : t('settings.title')}
            </h2>
            <div className="text-[11px] font-mono text-[#5F6368] dark:text-[#9AA0A6] select-none">
              {APP_FULL_VERSION}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full hover:bg-black/6 dark:hover:bg-white/8 text-[#444746] dark:text-[#C4C7C5]"
            aria-label={t('settings.closeAria')}
          >
            <X className="w-5 h-5" />
          </button>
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
            <div className="space-y-4">
              {/* a) Kurze Erklärung Box oben */}
              <div className="rounded-2xl border border-[var(--lumina-accent)]/30 bg-[var(--lumina-accent-soft)]/30 p-4 text-xs leading-relaxed text-[#1F1F1F] dark:text-[#E3E3E3]">
                <div className="flex items-start gap-2.5">
                  <Users className="w-4 h-4 mt-0.5 shrink-0 text-[var(--lumina-accent-text)]" />
                  <p className="text-xs leading-relaxed text-[#1F1F1F] dark:text-[#E3E3E3]">
                    {ct(language, 'confDesc')}
                  </p>
                </div>
              </div>

              {/* b) Meine Konferenz-Identität (Visitenkarte) */}
              <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[#F8F9FA] dark:bg-[#131314] p-4 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                      {ct(language, 'confIdentityTitle')}
                    </div>
                    <div className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
                      {ct(language, 'confIdentityHint')}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyDeviceId()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--lumina-accent)]/35 bg-[var(--lumina-accent-soft)]/55 hover:bg-[var(--lumina-accent-soft)] px-2.5 py-1 text-xs font-mono font-semibold text-[var(--lumina-accent-soft-fg)] transition-colors"
                    title={ct(language, 'confCopyIdTitle')}
                  >
                    <span>ID: {matrixelDeviceId}</span>
                    {deviceIdCopied ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 opacity-80" />
                    )}
                  </button>
                </div>

                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3.5 rounded-xl border border-black/8 dark:border-white/8 bg-white dark:bg-[#1E1F20] p-3">
                  <img
                    src={userProfile.userAvatar || DEFAULT_USER_AVATAR}
                    alt={confNameInput || DEFAULT_USER_NAME}
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).src = DEFAULT_USER_AVATAR;
                    }}
                    className="w-14 h-14 rounded-full object-cover border-2 border-amber-400/70 shadow-sm bg-[#0f172a] shrink-0"
                  />
                  <div className="flex-1 w-full space-y-1.5">
                    <label className="block text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                      {ct(language, 'confYourName')}
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        maxLength={48}
                        value={confNameInput}
                        onChange={(e) => setConfNameInput(e.target.value)}
                        onBlur={() => commitConferenceProfileName(confNameInput)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            commitConferenceProfileName(confNameInput);
                          }
                        }}
                        placeholder={ct(language, 'confNamePlaceholder')}
                        className="flex-1 min-h-[38px] rounded-xl border border-black/12 dark:border-white/12 bg-[#F8F9FA] dark:bg-[#131314] px-3 py-1.5 text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowCosmosPicker((prev) => !prev)}
                        className="min-h-[38px] shrink-0 inline-flex items-center justify-center gap-1.5 rounded-xl border border-black/12 dark:border-white/12 px-3 py-1.5 text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                      >
                        <span>
                          {showCosmosPicker
                            ? ct(language, 'confHideAvatars')
                            : ct(language, 'confChangeAvatar')}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>

                {showCosmosPicker && (
                  <div className="rounded-xl border border-black/8 dark:border-white/8 bg-white dark:bg-[#1E1F20] p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                        {ct(language, 'confChooseAvatarHint')}
                      </span>
                      <input
                        ref={confAvatarFileRef}
                        type="file"
                        accept="image/*"
                        onChange={(e) => void handleUploadConferenceAvatar(e)}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={confAvatarUploading}
                        onClick={() => confAvatarFileRef.current?.click()}
                        className="inline-flex items-center gap-1 rounded-lg border border-black/12 dark:border-white/12 px-2.5 py-1 text-[11px] font-medium text-[#1F1F1F] dark:text-[#E3E3E3] hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-50"
                      >
                        <Upload className="w-3 h-3" />
                        <span>
                          {confAvatarUploading
                            ? ct(language, 'confLoading')
                            : ct(language, 'confCustomImage')}
                        </span>
                      </button>
                    </div>
                    <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                      {COSMOS_AVATARS.map((item) => {
                        const selected = userProfile.userAvatar === item.path;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleSelectConferenceAvatar(item.path)}
                            className={`flex flex-col items-center gap-1 rounded-xl p-1.5 border transition-all ${
                              selected
                                ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)]/50'
                                : 'border-black/8 dark:border-white/10 hover:bg-black/4 dark:hover:bg-white/5'
                            }`}
                          >
                            <img
                              src={item.path}
                              alt={item.label}
                              className="w-9 h-9 rounded-full object-cover bg-[#0f172a]"
                            />
                            <span className="text-[10px] font-medium text-[#1F1F1F] dark:text-[#E3E3E3] truncate max-w-full">
                              {item.label.split('-').pop()}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* c) Konferenz-Raum Steuerung (🫏 P2P Direkt-Tunnel) */}
              <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[#F8F9FA] dark:bg-[#131314] p-4 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                      {ct(language, 'confRoomTitle')}
                    </div>
                    <div className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
                      {activeConversationId
                        ? ct(language, 'confSharedSingleChat', {
                            title:
                              activeConversationTitle ||
                              ct(language, 'confCurrentChatFallback'),
                          })
                        : ct(language, 'confAutoOpenHint')}
                    </div>
                  </div>

                  {p2pStatus.connectedPeers.length > 0 ? (
                    <span className="inline-flex items-center rounded-lg bg-emerald-500/12 border border-emerald-500/25 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                      {ct(language, 'confConnectedBadge', {
                        count: p2pStatus.connectedPeers.length + 1,
                      })}
                    </span>
                  ) : p2pStatus.connectionState === 'signaling' ||
                    p2pStatus.connectionState === 'connecting' ? (
                    <span className="inline-flex items-center rounded-lg bg-amber-500/12 border border-amber-500/25 px-2.5 py-1 text-[11px] font-semibold text-amber-800 dark:text-amber-200">
                      {ct(language, 'confWaitingRoomBadge', {
                        room: p2pStatus.roomCode || '',
                      })}
                    </span>
                  ) : (
                    <span className="inline-flex items-center rounded-lg bg-black/5 dark:bg-white/8 border border-black/10 dark:border-white/10 px-2.5 py-1 text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                      {ct(language, 'confInactiveBadge')}
                    </span>
                  )}
                </div>

                <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.07] px-3 py-2.5 flex items-start gap-2 text-xs leading-relaxed text-[#1F1F1F] dark:text-[#E3E3E3]">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span>{ct(language, 'confE2eeInfo')}</span>
                </div>

                <form
                  onSubmit={(e) => void handleConnectP2PRoom(e)}
                  className="rounded-xl border border-black/8 dark:border-white/8 bg-white dark:bg-[#1E1F20] p-3.5 space-y-3"
                >
                  <label className="block space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3]">
                        {ct(language, 'confRoomCodeLabel')}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const code = generateRoomCode();
                          setP2pRoomInput(code);
                          setStoredP2PRoomCode(code);
                        }}
                        className="text-[11px] font-medium text-[var(--lumina-accent-text)] hover:underline"
                      >
                        {ct(language, 'confSuggestCode')}
                      </button>
                    </div>
                    <input
                      type="text"
                      value={p2pRoomInput}
                      onChange={(e) => {
                        setP2pRoomInput(e.target.value);
                        setStoredP2PRoomCode(e.target.value);
                      }}
                      placeholder={ct(language, 'confRoomPlaceholder')}
                      autoComplete="off"
                      className="w-full min-h-[42px] rounded-xl border border-black/12 dark:border-white/12 bg-[#F8F9FA] dark:bg-[#131314] px-3.5 py-2 text-xs font-mono text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
                    />
                  </label>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <button
                      type="submit"
                      disabled={p2pConnectBusy}
                      className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 text-xs font-semibold transition-colors disabled:opacity-50"
                    >
                      <span>
                        {p2pConnectBusy
                          ? ct(language, 'confConnectingBtn')
                          : ct(language, 'confStartBtn')}
                      </span>
                    </button>

                    {(p2pStatus.connectionState !== 'disconnected' || Boolean(p2pStatus.roomCode)) && (
                      <button
                        type="button"
                        onClick={handleDisconnectP2PRoom}
                        className="min-h-[42px] shrink-0 inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/12 hover:bg-rose-500/20 px-3.5 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300 transition-colors"
                      >
                        <span>{ct(language, 'confStopBtn')}</span>
                      </button>
                    )}
                  </div>
                </form>

                {/* Live-Liste der aktuell anwesenden Teilnehmer im Raum */}
                <div className="rounded-xl border border-black/8 dark:border-white/8 bg-white dark:bg-[#1E1F20] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                      {ct(language, 'confParticipants')}
                    </span>
                    <span className="text-[11px] font-mono text-[#5F6368] dark:text-[#9AA0A6]">
                      {p2pStatus.roomCode || p2pStatus.connectedPeers.length > 0
                        ? ct(language, 'confInRoomCount', {
                            count: p2pStatus.connectedPeers.length + 1,
                          })
                        : ct(language, 'confOffline')}
                    </span>
                  </div>

                  <div className="space-y-2">
                    {/* Eigene Karte */}
                    <div className="flex items-center justify-between gap-2.5 rounded-xl border border-black/8 dark:border-white/10 bg-[#F8F9FA] dark:bg-[#131314] px-3 py-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={userProfile.userAvatar || DEFAULT_USER_AVATAR}
                          alt={userProfile.userName}
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).src = DEFAULT_USER_AVATAR;
                          }}
                          className="w-8 h-8 rounded-full object-cover border border-amber-400/60 bg-[#0f172a] shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] truncate">
                              {userProfile.userName || DEFAULT_USER_NAME}
                            </span>
                            <span className="text-[10px] font-medium text-[var(--lumina-accent-text)]">
                              ({ct(language, 'confYou')})
                            </span>
                          </div>
                        </div>
                      </div>
                      <span className="shrink-0 inline-flex items-center rounded-md border border-black/10 dark:border-white/12 bg-white dark:bg-[#1E1F20] px-2 py-0.5 text-[11px] font-mono font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                        {matrixelDeviceId}
                      </span>
                    </div>

                    {/* Verbundene Konferenz-Teilnehmer */}
                    {p2pStatus.connectedPeers.map((peer) => {
                      const peerName =
                        peer.senderName ||
                        peer.displayName ||
                        ct(language, 'confPeerFallback');
                      const peerAvatar =
                        peer.senderAvatar || peer.avatar || DEFAULT_USER_AVATAR;
                      const peerDevId = peer.senderDeviceId || 'MX-????';
                      return (
                        <div
                          key={peer.peerId}
                          className="flex items-center justify-between gap-2.5 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] px-3 py-2"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <img
                              src={peerAvatar}
                              alt={peerName}
                              onError={(e) => {
                                (e.currentTarget as HTMLImageElement).src = DEFAULT_USER_AVATAR;
                              }}
                              className="w-8 h-8 rounded-full object-cover border border-emerald-500/50 bg-[#0f172a] shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0" />
                                <span className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] truncate">
                                  {peerName}
                                </span>
                                <span className="text-[10px] text-[#5F6368] dark:text-[#9AA0A6]">
                                  {peer.transport === 'webrtc' ? 'WebRTC' : 'E2EE-Relay'}
                                </span>
                              </div>
                            </div>
                          </div>
                          <span className="shrink-0 inline-flex items-center rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-mono font-semibold text-emerald-700 dark:text-emerald-300">
                            {peerDevId}
                          </span>
                        </div>
                      );
                    })}

                    {p2pStatus.connectedPeers.length === 0 && (
                      <div className="rounded-xl border border-dashed border-black/12 dark:border-white/12 px-3 py-2.5 text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
                        {p2pStatus.roomCode
                          ? ct(language, 'confWaitingPeers', { room: p2pStatus.roomCode })
                          : ct(language, 'confNoPeersYet')}
                      </div>
                    )}
                  </div>
                </div>

                {p2pStatus.activeTransfers.length > 0 && (
                  <div className="space-y-1.5">
                    {p2pStatus.activeTransfers.map((tr) => (
                      <div
                        key={tr.transferId}
                        className="rounded-xl border border-black/8 dark:border-white/8 bg-white dark:bg-[#1E1F20] px-3 py-2 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="truncate font-medium text-[#1F1F1F] dark:text-[#E3E3E3]">
                            {tr.direction === 'send' ? '↑ ' : '↓ '}
                            {tr.fileName}
                          </span>
                          <span className="font-mono text-[#5F6368] dark:text-[#9AA0A6] shrink-0">
                            {tr.progress}%
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                          <svg
                            className="w-full h-1.5 block text-[var(--lumina-accent)]"
                            aria-hidden="true"
                          >
                            <rect
                              x="0"
                              y="0"
                              width={`${Math.max(0, Math.min(100, tr.progress))}%`}
                              height="100%"
                              rx="3"
                              fill="currentColor"
                            />
                          </svg>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {(p2pFeedback || p2pStatus.lastError) && (
                  <div
                    className={`rounded-xl px-3 py-2 text-xs leading-relaxed ${
                      p2pStatus.lastError || (p2pFeedback && !p2pFeedback.ok)
                        ? 'bg-rose-500/12 border border-rose-500/20 text-rose-700 dark:text-rose-300'
                        : 'bg-emerald-500/12 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    {p2pStatus.lastError || p2pFeedback?.message}
                  </div>
                )}

                {/* Optionaler manueller Serverless-Handshake (100% ohne Broker) */}
                <details className="group rounded-xl border border-black/8 dark:border-white/8 bg-white dark:bg-[#1E1F20] p-3">
                  <summary className="cursor-pointer flex items-center justify-between gap-2 text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] select-none list-none">
                    <span className="inline-flex items-center gap-2">
                      <KeyRound className="w-3.5 h-3.5 text-[var(--lumina-accent-text)]" />
                      <span>{ct(language, 'confManualTitle')}</span>
                    </span>
                    <span className="text-[11px] font-normal text-[#5F6368] dark:text-[#9AA0A6]">
                      <span className="group-open:hidden">{t('common.show')}</span>
                      <span className="hidden group-open:inline">{t('common.hide')}</span>
                    </span>
                  </summary>

                  <div className="mt-3 pt-3 border-t border-black/8 dark:border-white/8 space-y-2.5">
                    <p className="text-[11px] leading-relaxed text-[#5F6368] dark:text-[#9AA0A6]">
                      {ct(language, 'confManualDesc')}
                    </p>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={p2pManualBusy}
                        onClick={() => void handleCreateManualP2POffer()}
                        className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-black/12 dark:border-white/12 px-3 py-1.5 text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-50"
                      >
                        <span>{ct(language, 'confManualCreateInvite')}</span>
                      </button>

                      {p2pManualOfferOut && (
                        <button
                          type="button"
                          onClick={() => void handleCopyManualP2PCode('offer', p2pManualOfferOut)}
                          className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] px-3 py-1.5 text-xs font-medium hover:opacity-90"
                        >
                          {p2pManualCopiedKey === 'offer' ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {p2pManualCopiedKey === 'offer'
                              ? ct(language, 'confManualCopied')
                              : ct(language, 'confManualCopyInvite')}
                          </span>
                        </button>
                      )}
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={p2pManualRemoteIn}
                        onChange={(e) => setP2pManualRemoteIn(e.target.value)}
                        placeholder={
                          p2pManualOfferOut
                            ? ct(language, 'confManualAnswerPlaceholder')
                            : ct(language, 'confManualOfferPlaceholder')
                        }
                        className="flex-1 min-h-[38px] rounded-xl border border-black/12 dark:border-white/12 bg-[#F8F9FA] dark:bg-[#131314] px-3 py-1.5 text-xs font-mono text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
                      />
                      <button
                        type="button"
                        disabled={p2pManualBusy || !p2pManualRemoteIn.trim()}
                        onClick={() => void handleApplyManualP2PCode()}
                        className="min-h-[38px] shrink-0 rounded-xl bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] px-3.5 py-1.5 text-xs font-medium hover:opacity-90 disabled:opacity-50"
                      >
                        {p2pManualOfferOut
                          ? ct(language, 'confManualCompleteBtn')
                          : ct(language, 'confManualGenerateAnswerBtn')}
                      </button>
                    </div>

                    {p2pManualAnswerOut && (
                      <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2">
                        <span className="text-[11px] text-emerald-700 dark:text-emerald-300 truncate font-mono">
                          {p2pManualAnswerOut}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopyManualP2PCode('answer', p2pManualAnswerOut)}
                          className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-emerald-600 text-white px-2.5 py-1 text-[11px] font-medium hover:opacity-90"
                        >
                          {p2pManualCopiedKey === 'answer' ? (
                            <Check className="w-3 h-3" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>{ct(language, 'confManualCopy')}</span>
                        </button>
                      </div>
                    )}
                  </div>
                </details>
              </div>
            </div>
          ) : settings.uiMode === 'simple' ? (
            <div className="space-y-5">
              {/* Switch between Simple & Full View */}
              <div className="rounded-2xl border border-[var(--lumina-accent)]/30 bg-[var(--lumina-accent-soft)]/25 p-4 space-y-3">
                <div>
                  <div className="text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                    {t('settings.simple.viewTitle')}
                  </div>
                  <p className="text-xs text-[#5F6368] dark:text-[#9AA0A6] mt-0.5 leading-relaxed">
                    {t('settings.simple.viewDesc')}
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ uiMode: 'simple' })}
                    className="min-h-[44px] rounded-xl border border-[var(--lumina-accent)] bg-white dark:bg-[#1E1F20] px-3 py-2 text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] shadow-xs"
                  >
                    {t('settings.simple.activeBtn')}
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ uiMode: 'full' })}
                    className="min-h-[44px] rounded-xl border border-black/12 dark:border-white/12 bg-white/70 dark:bg-white/5 hover:bg-white dark:hover:bg-white/10 px-3 py-2 text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] transition-colors"
                  >
                    {t('settings.simple.switchFullBtn')}
                  </button>
                </div>
              </div>

              {/* Everyday Auto-Speak Toggle */}
              <label className="flex items-center justify-between gap-4 rounded-2xl border border-black/10 dark:border-white/10 p-4 cursor-pointer">
                <div>
                  <div className="text-sm font-medium text-[#1F1F1F] dark:text-[#E3E3E3]">
                    {t('settings.simple.autoSpeakTitle')}
                  </div>
                  <div className="text-xs text-[#5F6368] dark:text-[#9AA0A6]">
                    {t('settings.simple.autoSpeakDesc')}
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.autoSpeak}
                  onChange={(e) => onUpdateSettings({ autoSpeak: e.target.checked })}
                  className="h-5 w-5 rounded accent-[var(--lumina-accent)]"
                />
              </label>

              {/* Theme Light / Dark / System */}
              <div className="space-y-2">
                <span className="block text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                  {t('settings.simple.themeLabel')}
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'system', label: t('settings.themeSystem') },
                      { id: 'light', label: t('settings.themeLight') },
                      { id: 'dark', label: t('settings.themeDark') },
                    ] as Array<{ id: ThemePreference; label: string }>
                  ).map((themeOpt) => (
                    <button
                      key={themeOpt.id}
                      type="button"
                      onClick={() => onUpdateSettings({ theme: themeOpt.id })}
                      className={`min-h-[44px] rounded-xl border text-xs sm:text-sm font-medium transition-colors ${
                        settings.theme === themeOpt.id
                          ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)]/50 text-[#1F1F1F] dark:text-[#E3E3E3]'
                          : 'border-black/10 dark:border-white/10 text-[#5F6368] dark:text-[#9AA0A6]'
                      }`}
                    >
                      {themeOpt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Color Palette */}
              <div className="space-y-2">
                <span className="block text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                  {t('settings.paletteLabel')}
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {COLOR_PALETTES.map((pal) => {
                    const activePalette: ColorPaletteId = settings.palette ?? 'ocean';
                    const isChosen = activePalette === pal.id;
                    return (
                      <button
                        key={pal.id}
                        type="button"
                        onClick={() => onUpdateSettings({ palette: pal.id })}
                        className={`min-h-[64px] flex flex-col items-start justify-between rounded-xl border p-2.5 text-left transition-colors ${
                          isChosen
                            ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)]/50 text-[#1F1F1F] dark:text-[#E3E3E3]'
                            : 'border-black/10 dark:border-white/10 hover:bg-black/4 dark:hover:bg-white/4 text-[#5F6368] dark:text-[#9AA0A6]'
                        }`}
                      >
                        <div className="flex items-center gap-1.5">
                          {pal.swatches.map((hex, idx) => (
                            <span
                              key={idx}
                              className="w-3.5 h-3.5 rounded-full border border-black/10 dark:border-white/15"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </div>
                        <div className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] truncate w-full">
                          {localizePaletteName(pal.id, t)}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* App-Sperre (in Einfach-Ansicht & Voll-Modus erreichbar) */}
              {renderAppLockSection()}

              {/* Optional Cloud Sync if configured */}
              {cloudSyncAvailable && (
                <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[#F8F9FA] dark:bg-[#131314] p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                        {t('settings.simple.syncTitle')}
                      </div>
                      <div className="text-xs text-[#5F6368] dark:text-[#9AA0A6] truncate">
                        {cloudUser
                          ? t('settings.simple.syncSignedIn', {
                              user: cloudUser.email || cloudUser.displayName || '',
                            })
                          : pendingVerificationUser
                          ? t('settings.simple.syncPending', {
                              email: pendingVerificationUser.email || '',
                            })
                          : t('settings.simple.syncSignedOut')}
                      </div>
                    </div>
                    {cloudUser ? (
                      <button
                        type="button"
                        onClick={onSignOutGoogle}
                        className="min-h-[40px] shrink-0 rounded-xl border border-black/12 dark:border-white/12 px-3 py-1.5 text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3]"
                      >
                        {t('settings.simple.signOut')}
                      </button>
                    ) : pendingVerificationUser ? (
                      <button
                        type="button"
                        onClick={onSignInGoogle}
                        className="min-h-[40px] shrink-0 rounded-xl bg-amber-500 text-white px-3.5 py-1.5 text-xs font-medium"
                      >
                        {t('settings.simple.verifyEmail')}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={onSignInGoogle}
                        className="min-h-[40px] shrink-0 rounded-xl bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] px-3.5 py-1.5 text-xs font-medium"
                      >
                        {t('settings.simple.signIn')}
                      </button>
                    )}
                  </div>
                  {cloudSyncError && !cloudUser && (
                    <div className="rounded-xl bg-rose-500/12 border border-rose-500/20 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                      {cloudSyncError}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
          <>
          {activeTab === 'engines' && (
            <>
              {/* Engine Selector */}
              <div className="space-y-2.5">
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
                  <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[#F8F9FA] dark:bg-[#131314] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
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
              {activeProfile.provider === 'gemini' ? (() => {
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

                const liveModelsForProvider = liveCloudModels[activeProviderMeta.id] ?? [];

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
                  <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[#F8F9FA] dark:bg-[#131314] p-4 space-y-4">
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
                    <div className="rounded-xl border border-black/8 dark:border-white/8 bg-white dark:bg-[#1E1F20] px-3.5 py-2.5 text-[11px] leading-relaxed text-[#444746] dark:text-[#C4C7C5]">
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
                                ? 'border-[var(--lumina-accent)] bg-white dark:bg-[#282A2C]'
                                : 'border-black/10 dark:border-white/10 bg-white/60 dark:bg-[#1E1F20]/70 hover:bg-white dark:hover:bg-[#242628]'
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
                    <div className="rounded-xl border border-black/8 dark:border-white/8 bg-white dark:bg-[#1E1F20] p-3.5 space-y-2.5">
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

                      {/* Stage 2.0 Native Device Keystore Management (strictly native app + Full Mode) */}
                      {nativePlatform && isFullMode ? (
                        <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#F8F9FA] dark:bg-[#131314] p-3 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                              <KeyRound className="w-3.5 h-3.5 text-[var(--lumina-accent-text)]" />
                              <span>
                                {t('settings.engines.nativeKeyTitle', {
                                  provider: activeProviderMeta.shortName,
                                })}
                              </span>
                            </div>
                            <span
                              className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                                nativeKeyStatuses[activeProviderMeta.id]
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-[#5F6368] dark:text-[#9AA0A6]'
                              }`}
                            >
                              {nativeKeyStatuses[activeProviderMeta.id] && (
                                <ShieldCheck className="w-3.5 h-3.5" />
                              )}
                              {nativeKeyStatuses[activeProviderMeta.id]
                                ? t('settings.engines.nativeKeyStored')
                                : t('settings.engines.nativeKeyNotStored')}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <div className="relative flex-1 min-w-0">
                              <input
                                type={showNativeKey ? 'text' : 'password'}
                                value={nativeKeyInput}
                                onChange={(e) => setNativeKeyInput(e.target.value)}
                                placeholder={
                                  nativeKeyStatuses[activeProviderMeta.id]
                                    ? t('settings.engines.nativeKeyOverwritePlaceholder')
                                    : t('settings.engines.nativeKeyInsertPlaceholder', {
                                        provider: activeProviderMeta.shortName,
                                      })
                                }
                                autoComplete="off"
                                spellCheck={false}
                                className="w-full min-h-[40px] rounded-lg border border-black/12 dark:border-white/12 bg-white dark:bg-[#1E1F20] pl-3 pr-9 py-1.5 text-xs font-mono text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
                              />
                              <button
                                type="button"
                                onClick={() => setShowNativeKey((prev) => !prev)}
                                className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/10"
                                title={
                                  showNativeKey
                                    ? t('settings.engines.nativeKeyHide')
                                    : t('settings.engines.nativeKeyShow')
                                }
                                aria-label={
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

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={nativeKeyBusy !== null || !nativeKeyInput.trim()}
                              onClick={() => void handleSaveNativeKey(activeProviderMeta.id)}
                              className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] px-3 py-1.5 text-xs font-medium hover:opacity-90 disabled:opacity-40 disabled:pointer-events-none transition-opacity"
                            >
                              {nativeKeyBusy === 'save' ? (
                                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Check className="w-3.5 h-3.5" />
                              )}
                              <span>{t('common.save')}</span>
                            </button>

                            <button
                              type="button"
                              disabled={
                                nativeKeyBusy !== null ||
                                (!nativeKeyInput.trim() && !nativeKeyStatuses[activeProviderMeta.id])
                              }
                              onClick={() => void handleTestNativeKey(activeProviderMeta.id)}
                              className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-black/12 dark:border-white/12 bg-white dark:bg-[#1E1F20] px-3 py-1.5 text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] hover:bg-black/4 dark:hover:bg-white/6 disabled:opacity-40 disabled:pointer-events-none transition-colors"
                            >
                              <RefreshCw
                                className={`w-3.5 h-3.5 ${nativeKeyBusy === 'test' ? 'animate-spin' : ''}`}
                              />
                              <span>{t('common.test')}</span>
                            </button>

                            {nativeKeyStatuses[activeProviderMeta.id] && (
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

                          {nativeKeyFeedback && (
                            <div
                              className={`rounded-lg px-3 py-2 text-[11px] leading-relaxed ${
                                nativeKeyFeedback.ok
                                  ? 'bg-emerald-500/12 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-rose-500/12 border border-rose-500/20 text-rose-700 dark:text-rose-300'
                              }`}
                            >
                              {nativeKeyFeedback.message}
                            </div>
                          )}
                        </div>
                      ) : (
                        !providerConfigured && (
                          <div className="space-y-2">
                            <div className="flex items-center justify-between gap-2 rounded-lg bg-[#F8F9FA] dark:bg-[#131314] border border-black/8 dark:border-white/8 px-3 py-2 text-[11px]">
                              <code className="font-mono text-[#1F1F1F] dark:text-[#E3E3E3] overflow-x-auto">
                                {envLineSample}
                              </code>
                              <button
                                type="button"
                                onClick={() => void copyCommand(envLineSample)}
                                className="shrink-0 p-1 rounded-md hover:bg-black/8 dark:hover:bg-white/10"
                                title={t('settings.engines.envCopyTitle')}
                                aria-label={t('settings.engines.envCopyTitle')}
                              >
                                {copiedCmd === envLineSample ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5 text-[#5F6368] dark:text-[#9AA0A6]" />
                                )}
                              </button>
                            </div>
                            <p className="text-[11px] leading-relaxed text-[#5F6368] dark:text-[#9AA0A6]">
                              {t('settings.engines.envHint', {
                                envVar: activeProviderMeta.envVar,
                              })}
                            </p>
                          </div>
                        )
                      )}

                      {cloudCatalogError && (
                        <div className="rounded-lg bg-rose-500/10 border border-rose-500/20 px-3 py-2 text-[11px] text-rose-700 dark:text-rose-300">
                          {cloudCatalogError}
                        </div>
                      )}
                    </div>

                    {/* Category Filter (Gemini) */}
                    {activeProviderMeta.id === 'gemini' && (
                      <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-black/5 dark:bg-white/6">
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
                                ? 'bg-white dark:bg-[#282A2C] text-[#1F1F1F] dark:text-[#E3E3E3] shadow-xs'
                                : 'text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3]'
                            }`}
                          >
                            {tab.label}
                          </button>
                        ))}
                      </div>
                    )}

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
                                ? 'border-[var(--lumina-accent)] bg-white dark:bg-[#282A2C]'
                                : isEditingThis
                                ? 'border-[var(--lumina-accent)]/60 bg-white/95 dark:bg-[#242628]'
                                : 'border-black/10 dark:border-white/10 bg-white/75 dark:bg-[#1E1F20] hover:bg-white dark:hover:bg-[#282A2C]'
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
                    <div className="space-y-2.5 pt-1">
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
                          className="flex-1 min-h-[38px] rounded-xl bg-white dark:bg-[#1E1F20] border border-black/12 dark:border-white/12 px-3 text-xs font-mono text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
                        />
                        <button
                          type="button"
                          disabled={!customCloudInput.trim()}
                          onClick={() => handleAddCustomCloudModel(activeProviderMeta.id)}
                          className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#1E1F20] px-3 text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] hover:border-[var(--lumina-accent)] disabled:opacity-40 transition-colors shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>{t('common.add')}</span>
                        </button>
                      </div>

                      {liveModelsForProvider.length > 0 && (
                        <div className="rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#1E1F20] p-3 space-y-2">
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
                                className="min-w-[210px] flex-1 sm:flex-initial rounded-lg border border-black/12 dark:border-white/15 bg-[#F8F9FA] dark:bg-[#131314] px-2.5 py-1 text-xs text-[#1F1F1F] dark:text-[#E3E3E3]"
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
                                const lmTags = ((lm: any): string[] => {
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
                                      const rowTags = ((lm: any): string[] => {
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
                                      const pHint = (lm as any).priceHint as string | undefined;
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

                    {/* Inline Cloud Model Default Editor (Thinking and/or Temperature) */}
                    {targetCloudMeta &&
                      targetCloudMeta.category !== 'image' &&
                      (targetCloudMeta.supportsThinking || targetCloudMeta.supportsTemperature) && (
                        <div
                          ref={modelDefaultsEditorRef}
                          className="rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#1E1F20] p-3.5 space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0 flex items-center gap-2">
                              <span className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] truncate">
                                {t('settings.engines.defaultsFor')}{' '}
                                <span className="text-[var(--lumina-accent-text)]">
                                  {targetCloudMeta.name}
                                </span>
                              </span>
                              {editingModelId && editingModelId !== currentModelId && (
                                <button
                                  type="button"
                                  onClick={() => setEditingModelId(null)}
                                  className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3] underline underline-offset-2 shrink-0"
                                >
                                  {t('settings.engines.activeModelLink')}
                                </button>
                              )}
                            </div>
                            <span className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
                              {t('settings.engines.appliesForNewChats')}
                            </span>
                          </div>

                          {targetCloudMeta.supportsThinking && (
                            <div className="grid grid-cols-4 gap-1.5">
                              {(
                                [
                                  { id: 'auto', label: t('composer.thinkingShortAuto') },
                                  { id: 'off_min', label: t('composer.thinkingShortOff') },
                                  { id: 'medium', label: t('composer.thinkingShortMedium') },
                                  { id: 'high', label: t('composer.thinkingShortHigh') },
                                ] as Array<{ id: ThinkingMode; label: string }>
                              ).map((opt) => {
                                const currentVal =
                                  draftDefaults.thinkingMode ?? baselineCloudThinking;
                                return (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() =>
                                      setDraftDefaults((prev) => ({
                                        ...prev,
                                        thinkingMode: opt.id,
                                      }))
                                    }
                                    className={`min-h-[38px] rounded-xl border px-2 py-1.5 text-xs font-medium transition-colors ${
                                      currentVal === opt.id
                                        ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)]/50 text-[#1F1F1F] dark:text-[#E3E3E3]'
                                        : 'border-black/10 dark:border-white/10 text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/4 dark:hover:bg-white/4'
                                    }`}
                                  >
                                    {opt.label}
                                  </button>
                                );
                              })}
                            </div>
                          )}

                          {targetCloudMeta.supportsTemperature && (
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                                  {t('settings.engines.defaultTemp')}
                                </span>
                                <span className="font-mono tabular-nums text-[#1F1F1F] dark:text-[#E3E3E3]">
                                  {draftDefaults.temperature.toFixed(1)}
                                </span>
                              </div>
                              <input
                                type="range"
                                min={0}
                                max={targetCloudMeta.provider === 'anthropic' ? 1 : 1.5}
                                step={0.1}
                                value={
                                  targetCloudMeta.provider === 'anthropic'
                                    ? Math.min(1, draftDefaults.temperature)
                                    : draftDefaults.temperature
                                }
                                onChange={(e) =>
                                  setDraftDefaults((prev) => ({
                                    ...prev,
                                    temperature: Number(e.target.value),
                                  }))
                                }
                                className="w-full accent-[var(--lumina-accent)] cursor-pointer"
                              />
                            </div>
                          )}

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-black/6 dark:border-white/6">
                            <div className="flex items-center gap-2">
                              {savedCustomEntry && (
                                <button
                                  type="button"
                                  onClick={handleResetModelDefaultToBaseline}
                                  className="min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-medium border border-black/10 dark:border-white/10 text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/6 transition-colors"
                                >
                                  {t('settings.engines.resetToBaseline')}
                                </button>
                              )}
                              {isDefaultsDirty && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDraftDefaults({
                                      temperature: savedModelDefaults.temperature,
                                      numCtx: savedModelDefaults.numCtx,
                                      thinkingMode: effectiveCloudThinking,
                                    })
                                  }
                                  className="min-h-[34px] inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/6 transition-colors"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  <span>{t('common.undo')}</span>
                                </button>
                              )}
                            </div>

                            <button
                              type="button"
                              disabled={!isDefaultsDirty && Boolean(savedCustomEntry) && !savedDefaultsToast}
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
                        </div>
                      )}
                  </div>
                );
              })() : (
                <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[#F8F9FA] dark:bg-[#131314] p-4 space-y-4">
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
                          className="min-h-[36px] rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#1E1F20] px-3 py-1.5 text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] hover:border-[var(--lumina-accent)] transition-colors"
                        >
                          {t(preset.labelKey)}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Dual Endpoint URLs (Heimnetz + Tailscale Fallback) */}
                  <div className="space-y-3">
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
                        className="w-full min-h-[44px] rounded-xl bg-white dark:bg-[#1E1F20] border border-black/12 dark:border-white/12 px-3 text-sm font-mono text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="local-fallback-url"
                        className="block text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6]"
                      >
                        {l(
                          '🌐 Fernzugriffs- / VPN-URL (Tailscale · NetBird · WireGuard · ZeroTier)',
                          '🌐 Remote / VPN URL (Tailscale · NetBird · WireGuard · ZeroTier)'
                        )}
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
                        className="w-full min-h-[44px] rounded-xl bg-white dark:bg-[#1E1F20] border border-black/12 dark:border-white/12 px-3 text-sm font-mono text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
                      />
                      <p className="text-[11px] leading-relaxed text-[#5F6368] dark:text-[#9AA0A6]">
                        {t('settings.engines.localFallbackHint')}
                      </p>

                      {/* Ausklappbarer Multi-VPN / Open-Source-Tipp */}
                      <details className="rounded-xl border border-black/8 dark:border-white/10 bg-white/70 dark:bg-[#1E1F20]/70 px-3 py-2">
                        <summary className="cursor-pointer text-[11px] font-medium text-[#444746] dark:text-[#C4C7C5] select-none flex items-center gap-1.5">
                          <Globe className="w-3.5 h-3.5 text-[var(--lumina-accent-text)] shrink-0" />
                          <span>
                            {l(
                              'Open-Source-VPN-Tipp (Tailscale · NetBird · WireGuard · ZeroTier / Headscale)',
                              'Open-Source VPN Guide (Tailscale · NetBird · WireGuard · ZeroTier / Headscale)'
                            )}
                          </span>
                        </summary>
                        <div className="mt-2.5 space-y-2">
                          <div className="flex flex-wrap gap-1.5">
                            {(
                              [
                                { id: 'tailscale', label: 'Tailscale' },
                                {
                                  id: 'netbird',
                                  label: l('NetBird (Open Source / EU)', 'NetBird (Open Source / EU)'),
                                },
                                {
                                  id: 'wireguard',
                                  label: l('WireGuard (Fritz!Box / Nativ)', 'WireGuard (Fritz!Box / Native)'),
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
                                {l(
                                  'Virtuelle 100.x.x.x:11434 IP eintragen (z. B. http://100.64.0.1:11434). Bestehende Tailscale-Setups laufen unverändert mit automatischem 1,5s-Failover weiter.',
                                  'Enter your virtual 100.x.x.x:11434 IP (e.g. http://100.64.0.1:11434). Existing Tailscale setups keep working with automatic 1.5s failover.'
                                )}
                              </span>
                            )}
                            {selectedVpnTip === 'netbird' && (
                              <span>
                                <strong className="text-[#1F1F1F] dark:text-[#E3E3E3]">
                                  NetBird (100 % Open Source, EU/DSGVO):
                                </strong>{' '}
                                {l(
                                  'Virtuelle 100.x.x.x:11434 NetBird-Peer-IP deines Heim-PCs oben als Fernzugriffs-URL eintragen – funktioniert nahtlos mit dem 2-IP-Auto-Failover.',
                                  'Enter your home PC’s virtual 100.x.x.x:11434 NetBird peer IP as the Remote/VPN URL above — works seamlessly with 2-IP auto-failover.'
                                )}
                              </span>
                            )}
                            {selectedVpnTip === 'wireguard' && (
                              <span>
                                <strong className="text-[#1F1F1F] dark:text-[#E3E3E3]">
                                  WireGuard (z. B. Fritz!Box VPN):
                                </strong>{' '}
                                {l(
                                  'Verbindet direkt ins Heimnetz – deine normale Heimnetz-IP (192.168.x.x:11434) funktioniert damit auch weltweit! Optional kannst du zusätzlich eine zweite VPN-IP hinterlegen.',
                                  'Connects directly into your home LAN — your regular home IP (192.168.x.x:11434) works worldwide! You can still add a secondary VPN IP if needed.'
                                )}
                              </span>
                            )}
                            {selectedVpnTip === 'zerotier' && (
                              <span>
                                <strong className="text-[#1F1F1F] dark:text-[#E3E3E3]">
                                  ZeroTier / Headscale:
                                </strong>{' '}
                                {l(
                                  'Virtuelle Peer-IP (100.x.x.x, 10.x.x.x oder 172.x.x.x) inkl. Port :11434 (Ollama) bzw. :1234/v1 (LM Studio) als Fernzugriffs-URL eintragen.',
                                  'Enter the virtual peer IP (100.x.x.x, 10.x.x.x, or 172.x.x.x) including port :11434 (Ollama) or :1234/v1 (LM Studio) as the Remote/VPN URL.'
                                )}
                              </span>
                            )}
                          </div>
                        </div>
                      </details>
                    </div>
                  </div>

                  {/* Transport Mode */}
                  <div className="space-y-1.5">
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
                    <div className="space-y-1.5">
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
                        className="w-full min-h-[44px] rounded-xl bg-white dark:bg-[#1E1F20] border border-black/12 dark:border-white/12 px-3 text-sm font-mono text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
                      />
                    </div>
                  )}

                  {/* Discover + Select Model */}
                  <div className="space-y-2">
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
                          const isChosen = m.id === activeProfile.selectedModel;
                          const isEditingThis = targetEditModelId === m.id;
                          const customDef = activeProfile.modelDefaults?.[m.id];
                          const effectiveDef = getModelDefaults(activeProfile, m.id);
                          return (
                            <div
                              key={m.id}
                              className={`min-h-[48px] flex items-center justify-between gap-1 rounded-xl border transition-colors ${
                                isChosen
                                  ? 'border-[var(--lumina-accent)] bg-white dark:bg-[#282A2C]'
                                  : isEditingThis
                                  ? 'border-[var(--lumina-accent)]/60 bg-white/90 dark:bg-[#242628]'
                                  : 'border-black/8 dark:border-white/8 bg-white/60 dark:bg-[#1E1F20]/60 hover:bg-white dark:hover:bg-[#282A2C]'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  onUpdateProfile({
                                    ...activeProfile,
                                    selectedModel: m.id,
                                  });
                                  setEditingModelId(null);
                                }}
                                className="flex-1 min-w-0 flex items-center justify-between gap-2 px-3 py-2 text-left"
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
                                onClick={() => openInlineModelEditor(m.id)}
                                className={`min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg transition-colors shrink-0 ${
                                  isEditingThis && editingModelId !== null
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
                                    onClick={() => {
                                      if (isStdLocal) {
                                        onClearDefaultAi();
                                      } else {
                                        onSetDefaultAi(activeProfile.id, m.id);
                                      }
                                    }}
                                    className={`min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg transition-colors shrink-0 ${
                                      isStdLocal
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
                                onClick={() => handleRemoveLocalModel(m.id)}
                                className="mr-1.5 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#5F6368] dark:text-[#9AA0A6] hover:text-rose-500 hover:bg-rose-500/10 transition-colors shrink-0"
                                title={t('settings.engines.removeFromList', { name: m.name })}
                                aria-label={t('settings.engines.removeFromList', { name: m.name })}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {(activeProfile.hiddenModels?.length ?? 0) > 0 && (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={handleRestoreHiddenLocalModels}
                          className="text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6] hover:text-[var(--lumina-accent-text)] underline underline-offset-2 transition-colors"
                        >
                          {t('settings.engines.restoreHiddenLocal', {
                            count: activeProfile.hiddenModels?.length ?? 0,
                          })}
                        </button>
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
                        className="flex-1 min-w-0 min-h-[44px] rounded-xl bg-white dark:bg-[#1E1F20] border border-black/12 dark:border-white/12 px-3 text-sm font-mono text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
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
                                : 'border-black/12 dark:border-white/12 bg-white dark:bg-[#1E1F20] text-[#1F1F1F] dark:text-[#E3E3E3] hover:border-[var(--lumina-accent)]'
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
                  <div className="pt-3 border-t border-black/8 dark:border-white/8 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] flex items-center gap-1.5">
                          <WakePcIcon className="w-4 h-4 text-[var(--lumina-accent-text)] shrink-0" />
                          <span>
                            {l(
                              '"Heim-PC aufwecken"-Button (Wake-on-LAN) in der Kopfleiste anzeigen',
                              'Show "Wake Home PC" (Wake-on-LAN) button in top header'
                            )}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] mt-0.5 leading-relaxed">
                          {l(
                            'Optional: Weckt deinen KI-Rechner per Raspberry-Pi-Wächter oder direkt im LAN und prüft automatisch, wann Ollama bereit ist.',
                            'Optional: Wakes your local AI PC via a Raspberry Pi wake server or direct LAN Magic Packet and automatically checks when Ollama is ready.'
                          )}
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
                        aria-label={l(
                          'Heim-PC aufwecken Button umschalten',
                          'Toggle Wake Home PC button'
                        )}
                      >
                        <span
                          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform ${
                            wolConfig.enabled ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>

                    {wolConfig.enabled && (
                      <div className="rounded-xl border border-black/10 dark:border-white/10 bg-white/75 dark:bg-[#1E1F20]/75 p-3 space-y-3">
                        <div className="space-y-1">
                          <label
                            htmlFor="wol-url-vpn"
                            className="block text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6]"
                          >
                            {l(
                              'Wake-Server URL (VPN / Tailscale / NetBird)',
                              'Wake Server URL (VPN / Tailscale / NetBird)'
                            )}
                          </label>
                          <input
                            id="wol-url-vpn"
                            type="url"
                            value={wolConfig.urlVpn}
                            onChange={(e) => handleUpdateWolConfig({ urlVpn: e.target.value })}
                            placeholder={DEFAULT_WOL_URL_VPN}
                            className="w-full min-h-[40px] rounded-xl bg-white dark:bg-[#131314] border border-black/12 dark:border-white/12 px-3 text-xs font-mono text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
                          />
                        </div>

                        <div className="space-y-1">
                          <label
                            htmlFor="wol-url-lan"
                            className="block text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6]"
                          >
                            {l(
                              'Wake-Server URL (Heimnetz / LAN – optional)',
                              'Wake Server URL (Home LAN – optional)'
                            )}
                          </label>
                          <input
                            id="wol-url-lan"
                            type="url"
                            value={wolConfig.urlLan}
                            onChange={(e) => handleUpdateWolConfig({ urlLan: e.target.value })}
                            placeholder="http://192.168.0.10:8080/wake"
                            className="w-full min-h-[40px] rounded-xl bg-white dark:bg-[#131314] border border-black/12 dark:border-white/12 px-3 text-xs font-mono text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
                          />
                        </div>

                        <div className="space-y-1">
                          <label
                            htmlFor="wol-mac-address"
                            className="block text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6]"
                          >
                            {l(
                              'MAC-Adresse des Ziel-PCs (für direktes Aufwecken im LAN)',
                              'Target PC MAC Address (for direct LAN Wake-on-LAN)'
                            )}
                          </label>
                          <input
                            id="wol-mac-address"
                            type="text"
                            value={wolConfig.mac}
                            onChange={(e) => handleUpdateWolConfig({ mac: e.target.value })}
                            placeholder={DEFAULT_WOL_MAC}
                            className="w-full min-h-[40px] rounded-xl bg-white dark:bg-[#131314] border border-black/12 dark:border-white/12 px-3 text-xs font-mono text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
                          />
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
                                ? l('Sende Weck-Signal…', 'Sending wake signal…')
                                : l('Jetzt testen: PC aufwecken', 'Test now: Wake PC')}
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
                </div>
              )}

              {/* Setup Guide for Linux & Android */}
              <details className="rounded-2xl border border-black/10 dark:border-white/10 p-4">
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
            </>
          )}

          {activeTab === 'behavior' && (
            <div className="space-y-5">
              {/* UI Complexity Switcher: Full vs Simple Mode */}
              <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[#F8F9FA] dark:bg-[#131314] p-4 space-y-3">
                <div>
                  <div className="text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                    {t('settings.behavior.uiModeTitle')}
                  </div>
                  <p className="text-xs text-[#5F6368] dark:text-[#9AA0A6] mt-0.5 leading-relaxed">
                    {t('settings.behavior.uiModeDesc')}
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {(
                    [
                      {
                        id: 'full' as UiMode,
                        title: t('settings.behavior.fullTitle'),
                        desc: t('settings.behavior.fullDesc'),
                      },
                      {
                        id: 'simple' as UiMode,
                        title: t('settings.behavior.simpleTitle'),
                        desc: t('settings.behavior.simpleDesc'),
                      },
                    ]
                  ).map((opt) => {
                    const currentUiMode: UiMode = settings.uiMode ?? 'full';
                    const isActive = currentUiMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onUpdateSettings({ uiMode: opt.id })}
                        className={`min-h-[54px] flex flex-col items-start justify-center rounded-xl border px-3 py-2 text-left transition-colors ${
                          isActive
                            ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)]/45 text-[#1F1F1F] dark:text-[#E3E3E3]'
                            : 'border-black/10 dark:border-white/10 text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/4 dark:hover:bg-white/4'
                        }`}
                      >
                        <span className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                          {opt.title}
                        </span>
                        <span className="text-[11px] opacity-80 leading-snug mt-0.5">
                          {opt.desc}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="system-prompt-input"
                  className="block text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6]"
                >
                  {t('settings.behavior.systemPromptLabel')}
                </label>
                <textarea
                  id="system-prompt-input"
                  rows={4}
                  value={settings.systemPrompt}
                  onChange={(e) => onUpdateSettings({ systemPrompt: e.target.value })}
                  placeholder={t('settings.behavior.systemPromptPlaceholder')}
                  className="w-full rounded-2xl bg-[#F8F9FA] dark:bg-[#131314] border border-black/12 dark:border-white/12 p-3 text-sm text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
                />
              </div>

              <div className="space-y-4">
                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                    {t('settings.behavior.thinkingDefaultLabel')}
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(
                      [
                        { id: 'auto', label: t('settings.behavior.thinkingAuto') },
                        { id: 'off_min', label: t('settings.behavior.thinkingOff') },
                        { id: 'medium', label: t('settings.behavior.thinkingMedium') },
                        { id: 'high', label: t('settings.behavior.thinkingHigh') },
                      ] as Array<{ id: ThinkingMode; label: string }>
                    ).map((opt) => {
                      const activeMode: ThinkingMode = settings.thinkingMode ?? 'auto';
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onUpdateSettings({ thinkingMode: opt.id })}
                          className={`min-h-[44px] rounded-xl border px-2.5 text-xs font-medium transition-colors ${
                            activeMode === opt.id
                              ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)]/50 text-[#1F1F1F] dark:text-[#E3E3E3]'
                              : 'border-black/10 dark:border-white/10 text-[#5F6368] dark:text-[#9AA0A6]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
                    {t('settings.behavior.thinkingHint')}
                  </p>
                </div>

                <div className="space-y-1.5">
                  {(() => {
                    const allGroups = buildAllAssistantModelGroups({ profiles, settings, cloudHealth, currentValue: settings.utilityModel });
                    const isAuto = !settings.utilityModel || settings.utilityModel === 'auto';
                    return (
                      <>
                        <div className="flex items-center justify-between gap-2">
                          <label htmlFor="utility-model-select" className="block text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                            {t('settings.behavior.utilityModelLabel')}
                          </label>
                          <label className="inline-flex items-center gap-1.5 cursor-pointer text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] select-none">
                            <input
                              type="checkbox"
                              checked={isAuto}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  onUpdateSettings({ lastCustomUtilityModel: (!isAuto && settings.utilityModel) ? settings.utilityModel : settings.lastCustomUtilityModel, utilityModel: 'auto' });
                                } else {
                                  const next = pickFirstAvailableAssistantModel(allGroups, settings.lastCustomUtilityModel);
                                  onUpdateSettings({ utilityModel: next, lastCustomUtilityModel: next });
                                }
                              }}
                              className="h-3.5 w-3.5 rounded accent-[var(--lumina-accent)] cursor-pointer"
                            />
                            <span>Aktive KI verwenden</span>
                          </label>
                        </div>
                        <select
                          id="utility-model-select"
                          disabled={isAuto}
                          value={isAuto ? 'auto' : (settings.utilityModel ?? 'auto')}
                          onChange={(e) => onUpdateSettings({ utilityModel: e.target.value, lastCustomUtilityModel: e.target.value })}
                          className={`w-full min-h-[44px] rounded-xl bg-[#F8F9FA] dark:bg-[#131314] border border-black/12 dark:border-white/12 px-3 text-xs sm:text-sm text-[#1F1F1F] dark:text-[#E3E3E3] transition-opacity ${isAuto ? 'opacity-50 cursor-not-allowed' : ''}`}
                        >
                          {isAuto && <option value="auto">Aktive KI wird automatisch verwendet</option>}
                          {!isAuto && allGroups.length === 0 && <option value="auto">Bitte zuerst unter „Anbieter & Modelle“ Modelle ins Menü aufnehmen</option>}
                          {allGroups.map((grp) => (
                            <optgroup key={grp.groupLabel} label={grp.groupLabel}>
                              {grp.items.map((it) => (<option key={it.value} value={it.value}>{it.label}</option>))}
                            </optgroup>
                          ))}
                        </select>
                      </>
                    );
                  })()}
                  <p className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">{t('settings.behavior.utilityModelHint')}</p>
                </div>

                {(() => {
                  const visionGroups = buildAllAssistantModelGroups({
                    profiles, settings, cloudHealth,
                    currentValue: visionTarget.model ? (visionTarget.provider === 'gemini' ? visionTarget.model : `${visionTarget.provider}::${visionTarget.model}`) : undefined,
                  });
                  const currentVisionKey = !visionTarget.provider || !visionTarget.model ? 'auto' : (visionTarget.provider === 'gemini' ? visionTarget.model : `${visionTarget.provider}::${visionTarget.model}`);
                  const isVisionAuto = currentVisionKey === 'auto';
                  const applyVisionKey = (rawVal: string) => {
                    if (!rawVal || rawVal === 'auto') { onUpdateVisionTarget('', ''); return; }
                    if (rawVal.startsWith('ollama::')) onUpdateVisionTarget('ollama', rawVal.slice('ollama::'.length));
                    else if (rawVal.startsWith('lmstudio::')) onUpdateVisionTarget('lmstudio', rawVal.slice('lmstudio::'.length));
                    else onUpdateVisionTarget('gemini', rawVal);
                  };
                  return (
                    <>
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label htmlFor="vision-router-select" className="block text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6]">{t('settings.behavior.visionRouterLabel')}</label>
                        <label className="inline-flex items-center gap-1.5 cursor-pointer text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] select-none">
                          <input
                            type="checkbox"
                            checked={isVisionAuto}
                            onChange={(e) => {
                              if (e.target.checked) {
                                if (!isVisionAuto) onUpdateSettings({ lastCustomVisionValue: currentVisionKey });
                                applyVisionKey('auto');
                              } else {
                                const next = pickFirstAvailableAssistantModel(visionGroups, settings.lastCustomVisionValue);
                                onUpdateSettings({ lastCustomVisionValue: next });
                                applyVisionKey(next);
                              }
                            }}
                            className="h-3.5 w-3.5 rounded accent-[var(--lumina-accent)] cursor-pointer"
                          />
                          <span>Aktive KI verwenden</span>
                        </label>
                      </div>
                      <select
                        id="vision-router-select"
                        disabled={isVisionAuto}
                        value={isVisionAuto ? 'auto' : currentVisionKey}
                        onChange={(e) => { onUpdateSettings({ lastCustomVisionValue: e.target.value }); applyVisionKey(e.target.value); }}
                        className={`w-full min-h-[44px] rounded-xl bg-[#F8F9FA] dark:bg-[#131314] border border-black/12 dark:border-white/12 px-3 text-xs sm:text-sm text-[#1F1F1F] dark:text-[#E3E3E3] transition-opacity ${isVisionAuto ? 'opacity-50 cursor-not-allowed' : ''}`}
                      >
                        {isVisionAuto && <option value="auto">Aktive KI wird automatisch verwendet</option>}
                        {visionGroups.map((grp) => (
                          <optgroup key={grp.groupLabel} label={grp.groupLabel}>
                            {grp.items.map((it) => (<option key={it.value} value={it.value}>{it.label}</option>))}
                          </optgroup>
                        ))}
                      </select>
                      {(() => {
                        const vWarn = checkVisionTargetWarning(visionTarget, profiles, cloudHealth);
                        return vWarn ? (<div className="rounded-xl bg-rose-500/12 border border-rose-500/30 px-3 py-2 text-xs text-rose-700 dark:text-rose-300 font-medium">{vWarn}</div>) : null;
                      })()}
                      <p className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">{t('settings.behavior.visionRouterHint')}</p>
                    </div>

                    {(() => {
                      const searchGroups = buildAllAssistantModelGroups({ profiles, settings, cloudHealth, includeEmbeddingsOnly: true, currentValue: settings.searchGuardModel });
                      const isSearchAuto = !settings.searchGuardModel || settings.searchGuardModel === 'auto';
                      return (
                        <div className="space-y-1.5 pt-2">
                          <div className="flex items-center justify-between gap-2">
                            <label htmlFor="search-guard-select" className="block text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6]">🔍 Suchbegriff-Schutz & Lokale Index-KI (Web-Anonymisierung / Embeddings)</label>
                            <label className="inline-flex items-center gap-1.5 cursor-pointer text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] select-none shrink-0">
                              <input
                                type="checkbox"
                                checked={isSearchAuto}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    onUpdateSettings({ lastCustomSearchGuardModel: (!isSearchAuto && settings.searchGuardModel) ? settings.searchGuardModel : settings.lastCustomSearchGuardModel, searchGuardModel: 'auto' });
                                  } else {
                                    const next = pickFirstAvailableAssistantModel(searchGroups, settings.lastCustomSearchGuardModel);
                                    onUpdateSettings({ searchGuardModel: next, lastCustomSearchGuardModel: next });
                                  }
                                }}
                                className="h-3.5 w-3.5 rounded accent-[var(--lumina-accent)] cursor-pointer"
                              />
                              <span>Aktive KI verwenden</span>
                            </label>
                          </div>
                          <select
                            id="search-guard-select"
                            disabled={isSearchAuto}
                            value={isSearchAuto ? 'auto' : (settings.searchGuardModel ?? 'auto')}
                            onChange={(e) => onUpdateSettings({ searchGuardModel: e.target.value, lastCustomSearchGuardModel: e.target.value })}
                            className={`w-full min-h-[44px] rounded-xl bg-[#F8F9FA] dark:bg-[#131314] border border-black/12 dark:border-white/12 px-3 text-xs sm:text-sm text-[#1F1F1F] dark:text-[#E3E3E3] transition-opacity ${isSearchAuto ? 'opacity-50 cursor-not-allowed' : ''}`}
                          >
                            {isSearchAuto && <option value="auto">Aktive KI wird automatisch verwendet</option>}
                            {searchGroups.map((grp) => (
                              <optgroup key={grp.groupLabel} label={grp.groupLabel}>
                                {grp.items.map((it) => (<option key={it.value} value={it.value}>{it.label}</option>))}
                              </optgroup>
                            ))}
                          </select>
                          <p className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">Neutralisiert private Angaben vor Web-Suchen und ordnet lokale Such-/Index-Modelle (wie nomic-embed-text) sauber ein.</p>
                        </div>
                      );
                    })()}

                    {enabledModules.workbench && (() => {
                      const maintGroups = buildAllAssistantModelGroups({ profiles, settings, cloudHealth, currentValue: settings.workbenchMaintenanceModel });
                      const currentMaint = settings.workbenchMaintenanceModel ?? 'auto';
                      const isMaintAuto = !currentMaint || currentMaint === 'auto';
                      return (
                        <div className="space-y-1.5 pt-2">
                          <div className="flex items-center justify-between gap-2">
                            <label htmlFor="wb-maint-select" className="block text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6]">🛠️ Werkbank-Wartung & Stenoblock-KI (Standard für neue Chats)</label>
                            <label className="inline-flex items-center gap-1.5 cursor-pointer text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] select-none shrink-0">
                              <input
                                type="checkbox"
                                checked={isMaintAuto}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    saveWorkbenchAgentSettings({ maintenanceModel: 'auto' });
                                    onUpdateSettings({ lastCustomWbMaintModel: (!isMaintAuto && currentMaint) ? currentMaint : settings.lastCustomWbMaintModel, workbenchMaintenanceModel: 'auto' });
                                  } else {
                                    const next = pickFirstAvailableAssistantModel(maintGroups, settings.lastCustomWbMaintModel);
                                    saveWorkbenchAgentSettings({ maintenanceModel: next });
                                    onUpdateSettings({ workbenchMaintenanceModel: next, lastCustomWbMaintModel: next });
                                  }
                                }}
                                className="h-3.5 w-3.5 rounded accent-[var(--lumina-accent)] cursor-pointer"
                              />
                              <span>Aktive KI verwenden</span>
                            </label>
                          </div>
                          <select
                            id="wb-maint-select"
                            disabled={isMaintAuto}
                            value={isMaintAuto ? 'auto' : currentMaint}
                            onChange={(e) => { const val = e.target.value; saveWorkbenchAgentSettings({ maintenanceModel: val }); onUpdateSettings({ workbenchMaintenanceModel: val, lastCustomWbMaintModel: val }); }}
                            className={`w-full min-h-[44px] rounded-xl bg-[#F8F9FA] dark:bg-[#131314] border border-black/12 dark:border-white/12 px-3 text-xs sm:text-sm text-[#1F1F1F] dark:text-[#E3E3E3] transition-opacity ${isMaintAuto ? 'opacity-50 cursor-not-allowed' : ''}`}
                          >
                            {isMaintAuto && <option value="auto">Aktive KI wird automatisch verwendet</option>}
                            {maintGroups.map((grp) => (
                              <optgroup key={grp.groupLabel} label={grp.groupLabel}>
                                {grp.items.map((it) => (<option key={it.value} value={it.value}>{it.label}</option>))}
                              </optgroup>
                            ))}
                          </select>
                          <p className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">Standard-Vorgabe für neue Chats. Im Werkbank-⚙️ jedes Chats kannst du jederzeit eine eigene Einstellung für genau diesen Chat wählen.</p>
                        </div>
                      );
                    })()}
                    </>
                  );
                })()}
              </div>

              {activeProfile.provider !== 'gemini' && renderModelDefaultsEditor('behavior-default', false)}

              <label className="flex items-center justify-between gap-4 rounded-2xl border border-black/10 dark:border-white/10 p-4 cursor-pointer">
                <div>
                  <div className="text-sm font-medium text-[#1F1F1F] dark:text-[#E3E3E3]">
                    {t('settings.simple.autoSpeakTitle')}
                  </div>
                  <div className="text-xs text-[#5F6368] dark:text-[#9AA0A6]">
                    {t('settings.behavior.autoSpeakDesc')}
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.autoSpeak}
                  onChange={(e) => onUpdateSettings({ autoSpeak: e.target.checked })}
                  className="h-5 w-5 rounded accent-[var(--lumina-accent)]"
                />
              </label>
            </div>
          )}

          {activeTab === 'data' && (
            <div className="space-y-5">
              {/* Language Switcher (exclusively inside App & Daten) */}
              <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[#F8F9FA] dark:bg-[#131314] px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                <div className="flex items-start gap-2.5 min-w-0">
                  <Globe className="w-4 h-4 shrink-0 text-[var(--lumina-accent-text)] mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                      {t('language.title')}
                    </div>
                    <div className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] leading-snug">
                      {t('language.subtitle')}
                    </div>
                  </div>
                </div>
                <select
                  aria-label={t('language.selectLabel')}
                  value={language}
                  onChange={(e) => {
                    const nextLang = e.target.value as LanguageCode;
                    setLanguage(nextLang);
                    if (isDefaultSystemPrompt(settings.systemPrompt)) {
                      onUpdateSettings({
                        systemPrompt: getLocalizedDefaultSystemPrompt(nextLang),
                      });
                    }
                  }}
                  className="min-h-[40px] sm:w-56 shrink-0 rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#1E1F20] px-3 py-1.5 text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)] cursor-pointer"
                >
                  {languages.map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.flag} {lang.label} ({lang.englishName})
                    </option>
                  ))}
                </select>
              </div>

              {/* 🧩 Erweiterungs-Module (Matrixel Modules Add-ons) */}
              <div className="rounded-2xl border border-[var(--lumina-accent)]/30 bg-[#F8F9FA] dark:bg-[#131314] p-4 space-y-3.5">
                <div className="space-y-0.5">
                  <h3 className="text-xs sm:text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                    {l('🧩 Erweiterungs-Module (Add-ons)', '🧩 Extension Modules (Add-ons)')}
                  </h3>
                  <p className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] leading-relaxed">
                    {l(
                      'Aktiviere oder deaktiviere nachladbare Matrixel-OS-Module je nach Gerät und Einsatzzweck. Gespeicherte Daten bleiben beim Deaktivieren sicher erhalten.',
                      'Enable or disable modular Matrixel OS add-ons per device and workflow. Stored data stays safely preserved when disabled.'
                    )}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {MATRIXEL_MODULES.map((mod) => {
                    const isEnabled = enabledModules[mod.id];
                    const statusLabel =
                      mod.id === 'workbench'
                        ? isEnabled
                          ? workbenchDbStats.isPopulated
                            ? l(
                                `Datenbank aktiv • ${workbenchDbStats.blockCount} Blöcke / ${workbenchDbStats.fileCount} Dateien`,
                                `Database active • ${workbenchDbStats.blockCount} blocks / ${workbenchDbStats.fileCount} files`
                              )
                            : l('Modul geladen • Datenbank bereit', 'Module loaded • Database ready')
                          : l('Deaktiviert', 'Disabled')
                        : isEnabled
                          ? l('Modul geladen • Aktiv', 'Module loaded • Active')
                          : l('Deaktiviert', 'Disabled');

                    return (
                      <div
                        key={mod.id}
                        className={`rounded-xl border p-3.5 flex flex-col justify-between gap-3 transition-colors ${
                          isEnabled
                            ? 'border-[var(--lumina-accent)]/35 bg-white dark:bg-[#1E1F20]'
                            : 'border-black/10 dark:border-white/10 bg-white/60 dark:bg-[#1E1F20]/55 opacity-80'
                        }`}
                      >
                        <div className="space-y-2">
                          <div className="flex items-start justify-between gap-2.5">
                            <div className="min-w-0">
                              <div className="text-xs sm:text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                                {mod.icon} {language === 'de' ? mod.nameDe : mod.nameEn}
                              </div>
                              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                <span className="rounded-md border border-black/10 dark:border-white/12 bg-black/4 dark:bg-white/6 px-1.5 py-0.5 text-[10px] font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                                  {language === 'de'
                                    ? mod.platformBadgeDe
                                    : mod.platformBadgeEn}
                                </span>
                              </div>
                            </div>

                            <button
                              type="button"
                              role="switch"
                              aria-checked={isEnabled}
                              aria-label={language === 'de' ? mod.nameDe : mod.nameEn}
                              onClick={() => {
                                const updated = setModuleEnabled(
                                  mod.id as MatrixelModuleId,
                                  !isEnabled
                                );
                                setEnabledModules(updated);
                              }}
                              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors duration-200 ${
                                isEnabled
                                  ? 'bg-[var(--lumina-accent)]'
                                  : 'bg-black/20 dark:bg-white/20'
                              }`}
                            >
                              <span
                                className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${
                                  isEnabled ? 'translate-x-5' : 'translate-x-0.5'
                                }`}
                              />
                            </button>
                          </div>

                          <p className="text-[11px] leading-relaxed text-[#5F6368] dark:text-[#9AA0A6]">
                            {language === 'de' ? mod.descriptionDe : mod.descriptionEn}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 pt-2 border-t border-black/6 dark:border-white/8 text-[11px]">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              isEnabled ? 'bg-emerald-500' : 'bg-zinc-400 dark:bg-zinc-600'
                            }`}
                          />
                          <span
                            className={`font-medium truncate ${
                              isEnabled
                                ? 'text-emerald-700 dark:text-emerald-300'
                                : 'text-[#5F6368] dark:text-[#9AA0A6]'
                            }`}
                          >
                            {statusLabel}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Cross-Device Personal Cloud Sync (Firebase / Supabase / Lokal) */}
              <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[#F8F9FA] dark:bg-[#131314] p-4 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Cloud
                      className={`w-5 h-5 shrink-0 ${
                        syncProvider === 'none'
                          ? 'text-[#5F6368] dark:text-[#9AA0A6]'
                          : !cloudSyncEnabled
                          ? 'text-amber-500'
                          : cloudUser
                          ? cloudSyncStatus === 'error'
                            ? 'text-rose-500'
                            : cloudSyncStatus === 'paused'
                            ? 'text-amber-500'
                            : 'text-emerald-600 dark:text-emerald-400'
                          : 'text-[#5F6368] dark:text-[#9AA0A6]'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                        {t('settings.data.syncTitle')}
                      </div>
                      <div className="text-xs text-[#5F6368] dark:text-[#9AA0A6] truncate">
                        {syncProvider === 'none'
                          ? t('settings.data.statusLocal')
                          : !cloudSyncEnabled
                          ? t('settings.data.statusPaused')
                          : !cloudSyncAvailable
                          ? syncProvider === 'supabase'
                            ? t('settings.data.statusSupaUnconfigured')
                            : t('settings.data.statusFbUnconfigured')
                          : cloudUser
                          ? t('settings.data.statusSignedIn', {
                              user: cloudUser.email || cloudUser.displayName || '',
                            })
                          : pendingVerificationUser
                          ? t('settings.data.statusVerifyPending', {
                              email: pendingVerificationUser.email || '',
                            })
                          : t('settings.data.statusNotSignedIn')}
                      </div>
                    </div>
                  </div>
                  {(syncProvider === 'firebase' || syncProvider === 'supabase') &&
                    (cloudUser ? (
                      <button
                        type="button"
                        onClick={onSignOutGoogle}
                        className="min-h-[38px] shrink-0 inline-flex items-center gap-1.5 rounded-xl border border-black/12 dark:border-white/12 px-3 py-1.5 text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>
                          {cloudUser.provider === 'supabase-room'
                            ? t('settings.data.disconnectRoom')
                            : t('auth.signOut')}
                        </span>
                      </button>
                    ) : syncProvider === 'firebase' && pendingVerificationUser ? (
                      <button
                        type="button"
                        onClick={onSignInGoogle}
                        className="min-h-[38px] shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-amber-500 text-white px-3.5 py-1.5 text-xs font-medium hover:opacity-90 transition-opacity"
                      >
                        <Cloud className="w-3.5 h-3.5" />
                        <span>{t('settings.simple.verifyEmail')}</span>
                      </button>
                    ) : syncProvider === 'firebase' && cloudSyncAvailable ? (
                      <button
                        type="button"
                        onClick={onSignInGoogle}
                        className="min-h-[38px] shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] px-3.5 py-1.5 text-xs font-medium hover:opacity-90 transition-opacity"
                      >
                        <Cloud className="w-3.5 h-3.5" />
                        <span>{t('auth.loginTab')}</span>
                      </button>
                    ) : null)}
                </div>

                <p className="text-xs leading-relaxed text-[#5F6368] dark:text-[#9AA0A6]">
                  {l(
                    'Synchronisiert alle deine eigenen Chats zwischen deinen persönlichen Geräten (PC, Handy, Tablet).',
                    'Synchronizes all of your own chats across your personal devices (PC, phone, tablet).'
                  )}
                </p>

                {/* Provider-Umschalter */}
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                      {t('settings.data.chooseProvider')}
                    </span>
                    <span className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
                      {t('settings.data.keepLoginsHint')}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {(
                      [
                        {
                          id: 'firebase' as SyncProvider,
                          label: t('settings.data.providerFirebase'),
                          hint: firebaseUserEmail
                            ? t('settings.data.providerReady', { user: firebaseUserEmail })
                            : firebaseAvailable
                            ? t('settings.data.providerFbHint')
                            : t('settings.data.providerNotConfigured'),
                        },
                        {
                          id: 'supabase' as SyncProvider,
                          label: t('settings.data.providerSupabase'),
                          hint: supabaseConnectedLabel
                            ? t('settings.data.providerReady', { user: supabaseConnectedLabel })
                            : supabaseConfigured
                            ? t('settings.data.providerSupaHint')
                            : t('settings.data.providerSupaEnterUrl'),
                        },
                        {
                          id: 'none' as SyncProvider,
                          label: t('settings.data.providerLocal'),
                          hint: t('settings.data.providerLocalHint'),
                        },
                      ]
                    ).map((opt) => {
                      const active = syncProvider === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onChangeSyncProvider(opt.id)}
                          className={`min-h-[50px] flex flex-col items-start justify-center rounded-xl border px-3 py-2 text-left transition-colors ${
                            active
                              ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)]/50 text-[#1F1F1F] dark:text-[#E3E3E3]'
                              : 'border-black/10 dark:border-white/10 bg-white dark:bg-[#1E1F20] text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/4 dark:hover:bg-white/4'
                          }`}
                        >
                          <span className="text-xs leading-4 font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] truncate w-full">
                            {opt.label}
                          </span>
                          <span className="text-[11px] opacity-80 leading-snug mt-0.5 truncate w-full">
                            {opt.hint}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Cloud-Sync-Hauptschalter (Circuit Breaker) */}
                {(syncProvider === 'firebase' || syncProvider === 'supabase') && (
                  <div className="flex items-start justify-between gap-3 rounded-xl border border-black/8 dark:border-white/8 bg-white dark:bg-[#1E1F20] px-3 py-2.5">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                        {t('settings.data.masterSwitchTitle')}
                      </div>
                      <p className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] leading-snug mt-0.5">
                        {t('settings.data.masterSwitchDesc')}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={cloudSyncEnabled}
                      onClick={() => onToggleCloudSyncEnabled(!cloudSyncEnabled)}
                      className={`shrink-0 mt-0.5 relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                        cloudSyncEnabled
                          ? 'bg-[var(--lumina-accent)]'
                          : 'bg-black/20 dark:bg-white/20'
                      }`}
                      aria-label={t('settings.data.masterSwitchAria')}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                          cloudSyncEnabled ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>
                )}

                {/* Firebase-spezifische Details */}
                {syncProvider === 'firebase' && (
                  <>
                    <p className="text-xs leading-relaxed text-[#5F6368] dark:text-[#9AA0A6]">
                      {firebaseAvailable
                        ? t('settings.data.firebaseDescConfigured')
                        : t('settings.data.firebaseDescMissing')}
                    </p>

                    {cloudUser &&
                      cloudUser.provider === 'firebase' &&
                      cloudUser.email &&
                      !cloudUser.hasPasswordProvider && (
                        <form
                          onSubmit={(e) => void handleLinkPasswordForMobile(e)}
                          className="rounded-xl border border-black/8 dark:border-white/8 bg-white dark:bg-[#1E1F20] p-3 space-y-2"
                        >
                          <div className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                            {t('settings.data.linkPwdTitle')}
                          </div>
                          <p className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] leading-relaxed">
                            {t('settings.data.linkPwdDesc', { email: cloudUser.email })}
                          </p>
                          <div className="flex flex-col sm:flex-row gap-2">
                            <input
                              type="password"
                              minLength={6}
                              required
                              value={linkPwdInput}
                              onChange={(e) => setLinkPwdInput(e.target.value)}
                              placeholder={t('settings.data.linkPwdPlaceholder')}
                              autoComplete="new-password"
                              className="flex-1 min-h-[38px] rounded-lg border border-black/12 dark:border-white/12 bg-[#F8F9FA] dark:bg-[#131314] px-3 py-1.5 text-xs text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
                            />
                            <button
                              type="submit"
                              disabled={linkPwdBusy || linkPwdInput.length < 6}
                              className="min-h-[38px] shrink-0 rounded-lg bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] px-3 py-1.5 text-xs font-medium hover:opacity-90 disabled:opacity-40 transition-opacity"
                            >
                              {linkPwdBusy
                                ? t('settings.data.linkPwdSaving')
                                : t('settings.data.linkPwdBtn')}
                            </button>
                          </div>
                          {linkPwdFeedback && (
                            <div
                              className={`rounded-lg px-2.5 py-2 text-[11px] leading-relaxed ${
                                linkPwdFeedback.ok
                                  ? 'bg-emerald-500/12 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-rose-500/12 border border-rose-500/20 text-rose-700 dark:text-rose-300'
                              }`}
                            >
                              {linkPwdFeedback.message}
                            </div>
                          )}
                        </form>
                      )}
                  </>
                )}

                {/* Supabase-spezifische Konfiguration, Login & 1-Klick-SQL-Setup */}
                {syncProvider === 'supabase' && (
                  <div className="space-y-3">
                    {/* URL & Anon Key */}
                    <div className="rounded-xl border border-black/8 dark:border-white/8 bg-white dark:bg-[#1E1F20] p-3.5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                          {t('settings.data.supaConnTitle')}
                        </span>
                        {getSupabaseConfigInfo().source === 'env' ||
                        getSupabaseConfigInfo().source === 'server' ? (
                          <span className="text-[10px] font-medium rounded-md px-2 py-0.5 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300">
                            {t('settings.data.supaFromEnv')}
                          </span>
                        ) : null}
                      </div>

                      <div className="space-y-2.5">
                        <label className="block space-y-1">
                          <span className="text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                            {t('settings.data.supaUrlLabel')}
                          </span>
                          <input
                            type="url"
                            value={supabaseUrlInput}
                            onChange={(e) => {
                              const raw = e.target.value;
                              const schemeMatches = raw.match(/https?:\/\//gi);
                              if (/\/rest\/v1/i.test(raw) || (schemeMatches && schemeMatches.length > 1)) {
                                setSupabaseUrlInput(sanitizeSupabaseUrl(raw));
                              } else {
                                setSupabaseUrlInput(raw);
                              }
                            }}
                            onBlur={() => {
                              if (supabaseUrlInput.trim()) {
                                setSupabaseUrlInput(sanitizeSupabaseUrl(supabaseUrlInput));
                              }
                            }}
                            placeholder={t('modal.supa.urlPlaceholder')}
                            className="w-full min-h-[40px] rounded-xl border border-black/12 dark:border-white/12 bg-[#F8F9FA] dark:bg-[#131314] px-3 py-1.5 text-xs font-mono text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
                          />
                        </label>

                        <label className="block space-y-1">
                          <span className="text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                            {t('settings.data.supaKeyLabel')}
                          </span>
                          <div className="relative">
                            <input
                              type={showSupabaseKey ? 'text' : 'password'}
                              value={supabaseKeyInput}
                              onChange={(e) => setSupabaseKeyInput(e.target.value)}
                              placeholder={t('modal.supa.anonKeyPlaceholder')}
                              className="w-full min-h-[40px] rounded-xl border border-black/12 dark:border-white/12 bg-[#F8F9FA] dark:bg-[#131314] pl-3 pr-10 py-1.5 text-xs font-mono text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
                            />
                            <button
                              type="button"
                              onClick={() => setShowSupabaseKey((prev) => !prev)}
                              className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/6 dark:hover:bg-white/8"
                              aria-label={
                                showSupabaseKey
                                  ? t('settings.data.supaKeyHide')
                                  : t('settings.data.supaKeyShow')
                              }
                            >
                              {showSupabaseKey ? (
                                <EyeOff className="w-3.5 h-3.5" />
                              ) : (
                                <Eye className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        </label>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={supabaseTestBusy}
                          onClick={() => void handleSaveAndTestSupabase()}
                          className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] px-3.5 py-1.5 text-xs font-medium hover:opacity-90 disabled:opacity-50 transition-opacity"
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 ${supabaseTestBusy ? 'animate-spin' : ''}`}
                          />
                          <span>
                            {supabaseTestBusy
                              ? t('settings.data.supaTesting')
                              : t('settings.data.supaSaveAndTest')}
                          </span>
                        </button>
                        {(getSupabaseConfigInfo().storedUrl ||
                          getSupabaseConfigInfo().storedAnonKey) && (
                          <button
                            type="button"
                            onClick={() => {
                              clearSupabaseCredentials();
                              const env = getSupabaseConfigInfo();
                              setSupabaseUrlInput(env.envUrl || '');
                              setSupabaseKeyInput(env.envAnonKey || '');
                              setSupabaseTestFeedback(null);
                            }}
                            className="min-h-[38px] rounded-xl border border-black/10 dark:border-white/10 px-3 py-1.5 text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/5"
                          >
                            {t('common.reset')}
                          </button>
                        )}
                      </div>

                      {supabaseTestFeedback && (
                        <div
                          className={`rounded-xl px-3 py-2 text-xs leading-relaxed ${
                            supabaseTestFeedback.ok
                              ? 'bg-emerald-500/12 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                              : 'bg-amber-500/12 border border-amber-500/25 text-amber-800 dark:text-amber-200'
                          }`}
                        >
                          {supabaseTestFeedback.message}
                        </div>
                      )}
                    </div>

                    {/* Supabase Auth & Direkter Raum-Sync */}
                    {supabaseConfigured && (
                      <div className="rounded-xl border border-black/8 dark:border-white/8 bg-white dark:bg-[#1E1F20] p-3.5 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                            {t('settings.data.supaAuthTitle')}
                          </span>
                          {cloudUser && (
                            <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                              {t('settings.data.supaActiveUser', {
                                user: cloudUser.email || cloudUser.displayName || '',
                              })}
                            </span>
                          )}
                        </div>

                        {!cloudUser && (
                          <>
                            <form
                              onSubmit={(e) => void handleSupabaseAuthSubmit(e)}
                              className="space-y-2.5"
                            >
                              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-black/5 dark:bg-white/6">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSupabaseAuthMode('login');
                                    setSupabaseAuthFeedback(null);
                                  }}
                                  className={`min-h-[34px] rounded-lg px-2 text-xs font-medium transition-colors ${
                                    supabaseAuthMode === 'login'
                                      ? 'bg-white dark:bg-[#282A2C] text-[#1F1F1F] dark:text-[#E3E3E3] shadow-xs'
                                      : 'text-[#5F6368] dark:text-[#9AA0A6]'
                                  }`}
                                >
                                  {t('auth.loginTab')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSupabaseAuthMode('register');
                                    setSupabaseAuthFeedback(null);
                                  }}
                                  className={`min-h-[34px] rounded-lg px-2 text-xs font-medium transition-colors ${
                                    supabaseAuthMode === 'register'
                                      ? 'bg-white dark:bg-[#282A2C] text-[#1F1F1F] dark:text-[#E3E3E3] shadow-xs'
                                      : 'text-[#5F6368] dark:text-[#9AA0A6]'
                                  }`}
                                >
                                  {t('auth.registerTab')}
                                </button>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <input
                                  type="email"
                                  required
                                  value={supabaseEmailInput}
                                  onChange={(e) => setSupabaseEmailInput(e.target.value)}
                                  placeholder={t('auth.emailPlaceholder')}
                                  autoComplete="email"
                                  className="min-h-[38px] rounded-xl border border-black/12 dark:border-white/12 bg-[#F8F9FA] dark:bg-[#131314] px-3 py-1.5 text-xs text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
                                />
                                <input
                                  type="password"
                                  required
                                  minLength={6}
                                  value={supabasePasswordInput}
                                  onChange={(e) => setSupabasePasswordInput(e.target.value)}
                                  placeholder={t('auth.passwordPlaceholder')}
                                  autoComplete={
                                    supabaseAuthMode === 'register'
                                      ? 'new-password'
                                      : 'current-password'
                                  }
                                  className="min-h-[38px] rounded-xl border border-black/12 dark:border-white/12 bg-[#F8F9FA] dark:bg-[#131314] px-3 py-1.5 text-xs text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
                                />
                              </div>

                              <button
                                type="submit"
                                disabled={supabaseAuthBusy}
                                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] px-3.5 py-1.5 text-xs font-medium hover:opacity-90 disabled:opacity-50"
                              >
                                <KeyRound className="w-3.5 h-3.5" />
                                <span>
                                  {supabaseAuthBusy
                                    ? t('common.pleaseWait')
                                    : supabaseAuthMode === 'login'
                                    ? t('settings.data.supaLoginBtn')
                                    : t('settings.data.supaRegisterBtn')}
                                </span>
                              </button>
                            </form>

                            <div className="pt-2 border-t border-black/8 dark:border-white/8 space-y-2">
                              <div className="text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                                {t('settings.data.supaRoomHint')}
                              </div>
                              <div className="flex flex-col sm:flex-row gap-2">
                                <input
                                  type="text"
                                  value={supabaseRoomInput}
                                  onChange={(e) => setSupabaseRoomInput(e.target.value)}
                                  placeholder={t('settings.data.supaRoomPlaceholder')}
                                  className="flex-1 min-h-[38px] rounded-xl border border-black/12 dark:border-white/12 bg-[#F8F9FA] dark:bg-[#131314] px-3 py-1.5 text-xs font-mono text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
                                />
                                <button
                                  type="button"
                                  onClick={handleActivateSupabaseRoom}
                                  className="min-h-[38px] shrink-0 rounded-xl border border-black/12 dark:border-white/12 px-3 py-1.5 text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] hover:bg-black/5 dark:hover:bg-white/5"
                                >
                                  {t('settings.data.supaRoomStart')}
                                </button>
                              </div>
                            </div>
                          </>
                        )}

                        {cloudUser?.provider === 'supabase-room' && (
                          <div className="flex items-center justify-between gap-2 rounded-lg bg-[#F8F9FA] dark:bg-[#131314] px-3 py-2 text-xs">
                            <span className="text-[#5F6368] dark:text-[#9AA0A6]">
                              {t('settings.data.supaRoomActive', {
                                name: cloudUser.displayName || '',
                              })}
                            </span>
                            <button
                              type="button"
                              onClick={handleClearSupabaseRoom}
                              className="text-rose-600 dark:text-rose-400 font-medium hover:underline"
                            >
                              {t('settings.data.supaRoomDisconnect')}
                            </button>
                          </div>
                        )}

                        {supabaseAuthFeedback && (
                          <div
                            className={`rounded-lg px-2.5 py-2 text-[11px] leading-relaxed ${
                              supabaseAuthFeedback.ok
                                ? 'bg-emerald-500/12 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                                : 'bg-rose-500/12 border border-rose-500/20 text-rose-700 dark:text-rose-300'
                            }`}
                          >
                            {supabaseAuthFeedback.message}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Aufklappbarer SQL-Setup Hilfe-Block */}
                    <details className="group rounded-xl border border-black/8 dark:border-white/8 bg-white dark:bg-[#1E1F20] p-3">
                      <summary className="cursor-pointer flex items-center justify-between gap-2 text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] select-none list-none">
                        <span className="inline-flex items-center gap-2">
                          <Terminal className="w-3.5 h-3.5 text-[var(--lumina-accent-text)]" />
                          <span>{t('settings.data.supaSqlTitle')}</span>
                        </span>
                        <span className="text-[11px] font-normal text-[#5F6368] dark:text-[#9AA0A6]">
                          <span className="group-open:hidden">{t('common.show')}</span>
                          <span className="hidden group-open:inline">{t('common.hide')}</span>
                        </span>
                      </summary>

                      <div className="mt-3 pt-3 border-t border-black/8 dark:border-white/8 space-y-2.5">
                        <p className="text-[11px] leading-relaxed text-[#5F6368] dark:text-[#9AA0A6]">
                          {t('settings.data.supaSqlDesc')}
                        </p>
                        <button
                          type="button"
                          onClick={() => void handleCopySupabaseSql()}
                          className="min-h-[38px] inline-flex items-center gap-2 rounded-xl bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] px-3.5 py-1.5 text-xs font-medium hover:opacity-90 transition-opacity"
                        >
                          {supabaseSqlCopied ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {supabaseSqlCopied
                              ? t('settings.data.supaSqlCopied')
                              : t('settings.data.supaSqlCopyBtn')}
                          </span>
                        </button>
                        <pre className="max-h-48 overflow-auto rounded-xl bg-[#F8F9FA] dark:bg-[#131314] border border-black/8 dark:border-white/8 p-2.5 text-[10px] leading-relaxed font-mono text-[#444746] dark:text-[#C4C7C5]">
                          {SUPABASE_SETUP_SQL}
                        </pre>
                      </div>
                    </details>
                  </div>
                )}

                {/* Hinweis auf den eigenen Konferenz-Reiter */}
                <div className="rounded-xl border border-black/8 dark:border-white/8 bg-white dark:bg-[#1E1F20] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
                    {ct(language, 'confDataTabHint')}
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveTab('conference')}
                    className="shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-black/10 dark:border-white/12 px-2.5 py-1 text-[11px] font-semibold text-[var(--lumina-accent-text)] hover:bg-black/5 dark:hover:bg-white/6 transition-colors"
                  >
                    <Users className="w-3.5 h-3.5 shrink-0" />
                    <span>{ct(language, 'tabConference')}</span>
                  </button>
                </div>

                {cloudUser && (syncProvider === 'firebase' || syncProvider === 'supabase') && (
                  <div className="space-y-2 pt-1 border-t border-black/8 dark:border-white/8">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                        {t('settings.data.syncModeLabel')}
                      </span>
                      {onManualSync && (
                        <button
                          type="button"
                          onClick={onManualSync}
                          disabled={cloudSyncStatus === 'syncing' || !cloudSyncEnabled}
                          className="min-h-[34px] inline-flex items-center gap-1.5 rounded-xl border border-black/12 dark:border-white/12 px-2.5 py-1 text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-50"
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 ${
                              cloudSyncStatus === 'syncing' ? 'animate-spin' : ''
                            }`}
                          />
                          <span>{t('settings.data.syncNowBtn')}</span>
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {(
                        [
                          {
                            id: 'auto' as const,
                            label: t('settings.data.syncAutoLabel'),
                            hint: t('settings.data.syncAutoHint'),
                          },
                          {
                            id: 'manual' as const,
                            label: t('settings.data.syncManualLabel'),
                            hint: t('settings.data.syncManualHint'),
                          },
                        ]
                      ).map((opt) => {
                        const activeSyncMode = settings.syncMode ?? 'auto';
                        const selected = activeSyncMode === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => onUpdateSettings({ syncMode: opt.id })}
                            className={`min-h-[54px] flex flex-col items-start justify-center rounded-xl border px-3 py-2 text-left transition-colors ${
                              selected
                                ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)]/50 text-[#1F1F1F] dark:text-[#E3E3E3]'
                                : 'border-black/10 dark:border-white/10 text-[#5F6368] dark:text-[#9AA0A6]'
                            }`}
                          >
                            <span className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                              {opt.label}
                            </span>
                            <span className="text-[11px] opacity-80 leading-snug mt-0.5">
                              {opt.hint}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {onTransferAllChatsToCloud && (
                      <div className="pt-2 space-y-2">
                        <button
                          type="button"
                          onClick={onTransferAllChatsToCloud}
                          disabled={
                            Boolean(cloudTransferProgress?.active) ||
                            !cloudSyncEnabled ||
                            totalChatsCount === 0
                          }
                          className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--lumina-accent)]/35 bg-[var(--lumina-accent-soft)]/45 hover:bg-[var(--lumina-accent-soft)]/75 px-3.5 py-2 text-xs font-semibold text-[var(--lumina-accent-soft-fg)] disabled:opacity-50 transition-colors"
                        >
                          {cloudTransferProgress?.active ? (
                            <>
                              <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                              <span className="truncate">
                                {t('settings.data.transferProgress', {
                                  current: cloudTransferProgress.current,
                                  total: cloudTransferProgress.total,
                                  title: cloudTransferProgress.title
                                    ? ` (${cloudTransferProgress.title})`
                                    : '',
                                })}
                              </span>
                            </>
                          ) : (
                            <span>
                              {t('settings.data.transferBtn', { count: totalChatsCount })}
                            </span>
                          )}
                        </button>

                        {cloudTransferProgress?.active && cloudTransferProgress.total > 0 && (
                          <div className="w-full h-1.5 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                            <div
                              className="h-full bg-[var(--lumina-accent)] transition-all duration-200"
                              style={{
                                width: `${Math.min(
                                  100,
                                  Math.round(
                                    (cloudTransferProgress.current /
                                      cloudTransferProgress.total) *
                                      100
                                  )
                                )}%`,
                              }}
                            />
                          </div>
                        )}

                        {cloudTransferProgress?.doneMessage && (
                          <div className="rounded-xl bg-emerald-500/12 border border-emerald-500/20 px-3 py-2 text-[11px] text-emerald-700 dark:text-emerald-300">
                            {cloudTransferProgress.doneMessage}
                          </div>
                        )}

                        {cloudTransferProgress?.errorMessage && (
                          <div className="rounded-xl bg-rose-500/12 border border-rose-500/20 px-3 py-2 text-[11px] text-rose-700 dark:text-rose-300">
                            {cloudTransferProgress.errorMessage}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Ende-zu-Ende-Verschlüsselung (Zero-Knowledge E2EE) */}
                <div className="rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#1E1F20] p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                      {t('e2ee.title')}
                    </div>
                    {e2eeEnabledState && e2eePassphraseInput.trim().length > 0 ? (
                      <span className="inline-flex items-center rounded-lg bg-emerald-500/12 border border-emerald-500/25 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                        {t('e2ee.statusActive')}
                      </span>
                    ) : e2eeEnabledState ? (
                      <span className="inline-flex items-center rounded-lg bg-amber-500/12 border border-amber-500/25 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-200">
                        {t('e2ee.statusMissingPwd')}
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-lg bg-black/5 dark:bg-white/8 border border-black/10 dark:border-white/10 px-2 py-0.5 text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                        {t('e2ee.statusPlaintext')}
                      </span>
                    )}
                  </div>

                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3]">
                        {t('e2ee.toggleLabel')}
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={e2eeEnabledState}
                      onClick={() => {
                        const next = !e2eeEnabledState;
                        setE2eeEnabledState(next);
                        if (e2eeSaveTimerRef.current !== null) {
                          window.clearTimeout(e2eeSaveTimerRef.current);
                          e2eeSaveTimerRef.current = null;
                        }
                        if (e2eePassphraseInput !== getE2EEPassphrase()) {
                          setE2EEPassphrase(e2eePassphraseInput);
                        }
                        setE2EEEnabled(next);
                      }}
                      className={`shrink-0 relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                        e2eeEnabledState
                          ? 'bg-emerald-600 dark:bg-emerald-500'
                          : 'bg-black/20 dark:bg-white/20'
                      }`}
                      aria-label={t('e2ee.toggleAria')}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                          e2eeEnabledState ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>

                  <label className="block space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                        {t('e2ee.passphraseLabel')}
                      </span>
                      {e2eeKeyCheckId && (
                        <span
                          title={t('e2ee.keyCheckIdTitle')}
                          className="inline-flex items-center rounded-md border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-mono font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums"
                        >
                          {t('e2ee.keyCheckIdBadge', { id: e2eeKeyCheckId.replace(/^#/, '') })}
                        </span>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        type={showE2eePassphrase ? 'text' : 'password'}
                        value={e2eePassphraseInput}
                        autoComplete="off"
                        onChange={(e) => {
                          const val = e.target.value;
                          setE2eePassphraseInput(val);
                          if (e2eeSaveTimerRef.current !== null) {
                            window.clearTimeout(e2eeSaveTimerRef.current);
                          }
                          e2eeSaveTimerRef.current = window.setTimeout(() => {
                            e2eeSaveTimerRef.current = null;
                            setE2EEPassphrase(val.trim());
                          }, 450);
                        }}
                        onBlur={() => {
                          if (e2eeSaveTimerRef.current !== null) {
                            window.clearTimeout(e2eeSaveTimerRef.current);
                            e2eeSaveTimerRef.current = null;
                          }
                          const trimmed = e2eePassphraseInput.trim();
                          if (trimmed !== e2eePassphraseInput) {
                            setE2eePassphraseInput(trimmed);
                          }
                          if (trimmed !== getE2EEPassphrase()) {
                            setE2EEPassphrase(trimmed);
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            if (e2eeSaveTimerRef.current !== null) {
                              window.clearTimeout(e2eeSaveTimerRef.current);
                              e2eeSaveTimerRef.current = null;
                            }
                            const trimmed = e2eePassphraseInput.trim();
                            if (trimmed !== e2eePassphraseInput) {
                              setE2eePassphraseInput(trimmed);
                            }
                            setE2EEPassphrase(trimmed);
                          }
                        }}
                        placeholder={t('e2ee.passphrasePlaceholder')}
                        className="w-full min-h-[40px] rounded-xl border border-black/12 dark:border-white/12 bg-[#F8F9FA] dark:bg-[#131314] pl-3 pr-10 py-1.5 text-xs text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowE2eePassphrase((prev) => !prev)}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/6 dark:hover:bg-white/8"
                        title={
                          showE2eePassphrase
                            ? t('e2ee.hidePassphrase')
                            : t('e2ee.showPassphrase')
                        }
                        aria-label={
                          showE2eePassphrase
                            ? t('e2ee.hidePassphrase')
                            : t('e2ee.showPassphrase')
                        }
                      >
                        {showE2eePassphrase ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </label>

                  <p className="text-[11px] leading-relaxed text-[#5F6368] dark:text-[#9AA0A6]">
                    {syncProvider === 'p2p' ? (
                      l(
                        'Im P2P-Modus werden Chat-Nachrichten und Titel zusätzlich zum WebRTC-Tunnel Ende-zu-Ende mit deinem Tresor-Passwort verschlüsselt (AES-256-GCM). Beide Partner benötigen dasselbe E2EE-Passwort.',
                        'In P2P mode, chat messages and titles are additionally end-to-end encrypted with your vault passphrase (AES-256-GCM) on top of the WebRTC tunnel. Both peers need the same E2EE passphrase.'
                      )
                    ) : (
                      <>
                        {t('e2ee.hintPrefix')}
                        <strong className="text-[#1F1F1F] dark:text-[#E3E3E3]">
                          {t('e2ee.hintActionName')}
                        </strong>
                        {t('e2ee.hintSuffix')}
                      </>
                    )}
                  </p>
                </div>

                {(syncProvider === 'firebase' || syncProvider === 'supabase') &&
                  cloudSyncAvailable && (
                  <div className="space-y-2.5 pt-2 border-t border-black/8 dark:border-white/8">
                    {syncProvider === 'firebase' && (
                      <div className="flex items-start justify-between gap-3 rounded-xl border border-black/8 dark:border-white/8 bg-white dark:bg-[#1E1F20] px-3 py-2.5">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                            {t('settings.data.quotaGuardTitle')}
                          </div>
                          <p className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] leading-snug mt-0.5">
                            {t('settings.data.quotaGuardDesc')}
                          </p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={quotaGuardEnabled}
                          onClick={() => onToggleQuotaGuard(!quotaGuardEnabled)}
                          className={`shrink-0 mt-0.5 relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                            quotaGuardEnabled
                              ? 'bg-[var(--lumina-accent)]'
                              : 'bg-black/20 dark:bg-white/20'
                          }`}
                          aria-label={t('settings.data.quotaGuardAria')}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                              quotaGuardEnabled ? 'translate-x-6' : 'translate-x-1'
                            }`}
                          />
                        </button>
                      </div>
                    )}

                    <div className="flex items-start justify-between gap-3 rounded-xl border border-black/8 dark:border-white/8 bg-white dark:bg-[#1E1F20] px-3 py-2.5">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                          {t('settings.data.limit30Title')}
                        </div>
                        <p className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] leading-snug mt-0.5">
                          {t('settings.data.limit30Desc')}
                        </p>
                        {cloudUser && onLoadAllMessages && activeConvHasMoreOlder && (
                          <button
                            type="button"
                            onClick={onLoadAllMessages}
                            disabled={isLoadingAllMessages || !cloudSyncEnabled}
                            className="mt-2 min-h-[32px] inline-flex items-center gap-1.5 rounded-lg border border-[var(--lumina-accent)]/35 bg-[var(--lumina-accent-soft)]/50 px-2.5 py-1 text-[11px] font-semibold text-[var(--lumina-accent-soft-fg)] hover:bg-[var(--lumina-accent-soft)] disabled:opacity-50 transition-colors"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>
                              {isLoadingAllMessages
                                ? t('settings.data.loadingFullHistory')
                                : t('settings.data.loadFullHistory')}
                            </span>
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={loadLimit30Enabled}
                        onClick={() => onToggleLoadLimit30(!loadLimit30Enabled)}
                        className={`shrink-0 mt-0.5 relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                          loadLimit30Enabled
                            ? 'bg-[var(--lumina-accent)]'
                            : 'bg-black/20 dark:bg-white/20'
                        }`}
                        aria-label={t('settings.data.limit30Aria')}
                      >
                        <span
                          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                            loadLimit30Enabled ? 'translate-x-6' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </div>
                  </div>
                )}

                {cloudSyncError && (
                  <div
                    className={`rounded-xl px-3 py-2 text-xs ${
                      cloudSyncStatus === 'paused'
                        ? 'bg-amber-500/12 border border-amber-500/25 text-amber-800 dark:text-amber-200'
                        : 'bg-rose-500/12 border border-rose-500/20 text-rose-700 dark:text-rose-300'
                    }`}
                  >
                    {cloudSyncError}
                  </div>
                )}
              </div>

              {/* Geräte-Schutz (App-Sperre per PIN / Passwort) */}
              {renderAppLockSection()}

              <div className="space-y-2">
                <span className="block text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                  {t('settings.paletteLabelFull')}
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {COLOR_PALETTES.map((pal) => {
                    const activePalette: ColorPaletteId = settings.palette ?? 'ocean';
                    const isChosen = activePalette === pal.id;
                    return (
                      <button
                        key={pal.id}
                        type="button"
                        onClick={() => onUpdateSettings({ palette: pal.id })}
                        className={`min-h-[68px] flex flex-col items-start justify-between rounded-xl border p-2.5 text-left transition-colors ${
                          isChosen
                            ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)]/50 text-[#1F1F1F] dark:text-[#E3E3E3]'
                            : 'border-black/10 dark:border-white/10 hover:bg-black/4 dark:hover:bg-white/4 text-[#5F6368] dark:text-[#9AA0A6]'
                        }`}
                      >
                        <div className="flex items-center gap-1.5">
                          {pal.swatches.map((hex, idx) => (
                            <span
                              key={idx}
                              className="w-3.5 h-3.5 rounded-full border border-black/10 dark:border-white/15"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </div>
                        <div className="min-w-0 w-full">
                          <div className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] truncate">
                            {localizePaletteName(pal.id, t)}
                          </div>
                          <div className="text-[10px] text-[#5F6368] dark:text-[#9AA0A6] truncate">
                            {localizePaletteSubtitle(pal.id, t)}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <span className="block text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                  {t('settings.designModeLabel')}
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'system', label: t('settings.themeSystemShort') },
                      { id: 'light', label: t('settings.themeLight') },
                      { id: 'dark', label: t('settings.themeDark') },
                    ] as Array<{ id: ThemePreference; label: string }>
                  ).map((themeOpt) => (
                    <button
                      key={themeOpt.id}
                      type="button"
                      onClick={() => onUpdateSettings({ theme: themeOpt.id })}
                      className={`min-h-[44px] rounded-xl border text-xs sm:text-sm font-medium transition-colors ${
                        settings.theme === themeOpt.id
                          ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)]/50 text-[#1F1F1F] dark:text-[#E3E3E3]'
                          : 'border-black/10 dark:border-white/10 text-[#5F6368] dark:text-[#9AA0A6]'
                      }`}
                    >
                      {themeOpt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <span className="block text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                  {t('settings.data.backupTitle')}
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={onExportAllChats}
                    className="min-h-[44px] flex items-center justify-center gap-2 rounded-xl border border-black/12 dark:border-white/12 px-4 py-2.5 text-sm font-medium text-[#1F1F1F] dark:text-[#E3E3E3] hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                  >
                    <Download className="w-4 h-4" />
                    <span>{t('settings.data.exportJson')}</span>
                  </button>

                  <input
                    ref={importInputRef}
                    type="file"
                    accept=".json,application/json"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) onImportChats(file);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => importInputRef.current?.click()}
                    className="min-h-[44px] flex items-center justify-center gap-2 rounded-xl border border-black/12 dark:border-white/12 px-4 py-2.5 text-sm font-medium text-[#1F1F1F] dark:text-[#E3E3E3] hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                  >
                    <Upload className="w-4 h-4" />
                    <span>{t('settings.data.importJson')}</span>
                  </button>
                </div>
              </div>

              {/* AES-256-GCM Encrypted Settings Backup & Restore */}
              <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[#F8F9FA] dark:bg-[#1A1C20] p-4 space-y-3">
                <div className="flex items-start gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-[var(--lumina-accent-soft)]/70 flex items-center justify-center shrink-0 mt-0.5">
                    <Lock className="w-4 h-4 text-[var(--lumina-accent)]" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                      {l(
                        '🔒 Einstellungen sichern & wiederherstellen (AES-256 verschlüsselt)',
                        '🔒 Back up & restore settings (AES-256 encrypted)'
                      )}
                    </div>
                    <p className="text-[11px] leading-relaxed text-[#5F6368] dark:text-[#9AA0A6] mt-0.5">
                      {l(
                        'Sichert alle App-Einstellungen (Profil, Avatar, Sprache, Theme, Ollama-/VPN-URLs, Wake-on-LAN, Sync-/Supabase-Daten, Raum-Code, E2EE, Ebene-3-Über-Gedächtnis & alle 5 Provider-API-Keys inkl. Server-.env) clientseitig mit AES-256-GCM – ohne große Chat-Verläufe.',
                        'Client-side AES-256-GCM backup of all app settings (profile, avatar, language, theme, Ollama/VPN URLs, Wake-on-LAN, sync/Supabase config, room code, E2EE, Level 3 Global Memory & all 5 provider API keys incl. server .env) — excluding large chat histories.'
                      )}
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                    {l('Backup-Passwort (AES-256-GCM)', 'Backup password (AES-256-GCM)')}
                  </label>
                  <div className="relative">
                    <input
                      type={showSettingsBackupPassword ? 'text' : 'password'}
                      value={settingsBackupPassword}
                      onChange={(e) => {
                        setSettingsBackupPassword(e.target.value);
                        if (settingsBackupFeedback) setSettingsBackupFeedback(null);
                      }}
                      autoComplete="new-password"
                      placeholder={l(
                        'Sicheres Passwort zum Verschlüsseln / Entschlüsseln…',
                        'Strong password to encrypt / decrypt…'
                      )}
                      className="w-full min-h-[42px] rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#131417] pl-3.5 pr-11 py-2 text-xs sm:text-sm text-[#1F1F1F] dark:text-[#E3E3E3] placeholder:text-[#80868B] focus:outline-none focus:border-[var(--lumina-accent)]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowSettingsBackupPassword((prev) => !prev)}
                      aria-label={
                        showSettingsBackupPassword
                          ? l('Passwort verbergen', 'Hide password')
                          : l('Passwort anzeigen', 'Show password')
                      }
                      className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
                    >
                      {showSettingsBackupPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={settingsBackupBusy !== null}
                    onClick={() => {
                      void handleExportEncryptedSettings();
                    }}
                    className="min-h-[44px] flex items-center justify-center gap-2 rounded-xl border border-[var(--lumina-accent)]/40 bg-[var(--lumina-accent-soft)]/50 hover:bg-[var(--lumina-accent-soft)]/80 px-3.5 py-2.5 text-xs sm:text-sm font-medium text-[#1F1F1F] dark:text-[#E3E3E3] transition-colors disabled:opacity-50"
                  >
                    <Download className="w-4 h-4 shrink-0" />
                    <span>
                      {settingsBackupBusy === 'save'
                        ? l('Verschlüssele…', 'Encrypting…')
                        : l(
                            '💾 Einstellungen verschlüsselt speichern',
                            '💾 Save encrypted settings'
                          )}
                    </span>
                  </button>

                  <input
                    ref={settingsBackupFileInputRef}
                    type="file"
                    accept=".json,application/json"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        void handleImportEncryptedSettingsFile(file);
                      }
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    disabled={settingsBackupBusy !== null}
                    onClick={() => {
                      if (!settingsBackupPassword.trim()) {
                        setSettingsBackupFeedback({
                          ok: false,
                          message: l(
                            'Bitte zuerst das Backup-Passwort eingeben, bevor du eine Datei lädst.',
                            'Please enter the backup password before loading a file.'
                          ),
                        });
                        return;
                      }
                      settingsBackupFileInputRef.current?.click();
                    }}
                    className="min-h-[44px] flex items-center justify-center gap-2 rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#131417] hover:bg-black/5 dark:hover:bg-white/5 px-3.5 py-2.5 text-xs sm:text-sm font-medium text-[#1F1F1F] dark:text-[#E3E3E3] transition-colors disabled:opacity-50"
                  >
                    <Upload className="w-4 h-4 shrink-0" />
                    <span>
                      {settingsBackupBusy === 'load'
                        ? l('Entschlüssele…', 'Decrypting…')
                        : l('📂 Einstellungen laden', '📂 Load settings')}
                    </span>
                  </button>
                </div>

                {settingsBackupFeedback && (
                  <div
                    className={`rounded-xl border px-3 py-2 text-xs leading-relaxed flex items-start gap-2 ${
                      settingsBackupFeedback.ok
                        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                        : 'border-rose-500/30 bg-rose-500/10 text-rose-800 dark:text-rose-200'
                    }`}
                  >
                    {settingsBackupFeedback.ok ? (
                      <Check className="w-4 h-4 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    )}
                    <span>{settingsBackupFeedback.message}</span>
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-black/10 dark:border-white/10 p-4 text-xs leading-relaxed text-[#444746] dark:text-[#C4C7C5]">
                <div className="font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] mb-1">
                  {t('settings.data.pwaTitle')}
                </div>
                <p>{t('settings.data.pwaDesc')}</p>
              </div>

              <div className="pt-2 border-t border-black/8 dark:border-white/8">
                <details className="group rounded-2xl border border-rose-500/25 bg-rose-500/[0.04] p-3.5">
                  <summary className="cursor-pointer flex items-center justify-between gap-2 text-xs font-semibold text-rose-700 dark:text-rose-300 select-none list-none">
                    <span className="inline-flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>{t('settings.data.dangerTitle')}</span>
                    </span>
                    <span className="text-[11px] font-normal text-rose-600/80 dark:text-rose-400/80">
                      <span className="group-open:hidden">{t('settings.data.dangerExpand')}</span>
                      <span className="hidden group-open:inline">{t('settings.data.dangerCollapse')}</span>
                    </span>
                  </summary>

                  <div className="mt-3 pt-3 border-t border-rose-500/15 space-y-3">
                    <p className="text-xs leading-relaxed text-[#444746] dark:text-[#C4C7C5]">
                      {cloudUser
                        ? t('settings.data.dangerCloudWarn', { count: totalChatsCount })
                        : t('settings.data.dangerLocalWarn', { count: totalChatsCount })}
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={totalChatsCount === 0}
                        onClick={() => setConfirmClear(true)}
                        className="min-h-[42px] inline-flex items-center gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/20 px-3.5 py-2 text-xs font-medium text-rose-700 dark:text-rose-300 transition-colors disabled:opacity-40 disabled:pointer-events-none"
                      >
                        <Trash2 className="w-4 h-4" />
                        <span>
                          {totalChatsCount === 0
                            ? t('settings.data.dangerNoChats')
                            : t('settings.data.dangerDeleteBtn', { count: totalChatsCount })}
                        </span>
                      </button>
                    </div>
                  </div>
                </details>
              </div>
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
          <span>{t('settings.footerVault')}</span>
        </div>
      </div>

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
