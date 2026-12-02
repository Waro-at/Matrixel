import React, { useState } from 'react';
import { Check, Cloud, Copy, Download, Eye, EyeOff, KeyRound, LogOut, RefreshCw, Terminal, Users } from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext';
import { ct } from '../../i18n/translations';
import { type AppSettings, type CloudUser, type SyncProvider } from '../../types/chat';
import { linkPasswordToCurrentUser } from '../../firebase';
import { clearSupabaseCredentials, getStoredSupabaseEmail, getSupabaseConfigInfo, getSupabaseRoomId, registerWithSupabaseEmailPassword, sanitizeSupabaseUrl, saveSupabaseCredentials, setSupabaseRoomId, signInWithSupabaseEmailPassword, SUPABASE_SETUP_SQL, testSupabaseConnection } from '../../supabase';
import { SettingsE2EECard } from './SettingsE2EECard';

export interface SettingsCloudSyncSectionProps {
  activeConvHasMoreOlder: boolean;
  cloudSyncAvailable: boolean;
  cloudSyncEnabled: boolean;
  cloudSyncError: string | null;
  cloudSyncStatus: 'idle' | 'syncing' | 'synced' | 'paused' | 'error';
  cloudTransferProgress: {
    active: boolean;
    current: number;
    total: number;
    title: string;
    doneMessage?: string;
    errorMessage?: string;
  } | null;
  cloudUser: CloudUser | null;
  firebaseAvailable: boolean;
  firebaseUserEmail: string | null;
  isLoadingAllMessages: boolean;
  isOpen: boolean;
  loadLimit30Enabled: boolean;
  onChangeSyncProvider: (provider: SyncProvider) => void;
  onLoadAllMessages?: () => void;
  onManualSync?: () => void;
  onSignInGoogle: () => void;
  onSignOutGoogle: () => void;
  onToggleCloudSyncEnabled: (enabled: boolean) => void;
  onToggleLoadLimit30: (enabled: boolean) => void;
  onToggleQuotaGuard: (enabled: boolean) => void;
  onTransferAllChatsToCloud?: () => void;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  pendingVerificationUser: CloudUser | null;
  quotaGuardEnabled: boolean;
  setActiveTab: React.Dispatch<React.SetStateAction<'engines' | 'behavior' | 'data' | 'conference'>>;
  settings: AppSettings;
  supabaseConfigured: boolean;
  supabaseConnectedLabel: string | null;
  syncProvider: SyncProvider;
  totalChatsCount: number;
}

export const SettingsCloudSyncSection: React.FC<SettingsCloudSyncSectionProps> = ({
  activeConvHasMoreOlder,
  cloudSyncAvailable,
  cloudSyncEnabled,
  cloudSyncError,
  cloudSyncStatus,
  cloudTransferProgress,
  cloudUser,
  firebaseAvailable,
  firebaseUserEmail,
  isLoadingAllMessages,
  isOpen,
  loadLimit30Enabled,
  onChangeSyncProvider,
  onLoadAllMessages,
  onManualSync,
  onSignInGoogle,
  onSignOutGoogle,
  onToggleCloudSyncEnabled,
  onToggleLoadLimit30,
  onToggleQuotaGuard,
  onTransferAllChatsToCloud,
  onUpdateSettings,
  pendingVerificationUser,
  quotaGuardEnabled,
  setActiveTab,
  settings,
  supabaseConfigured,
  supabaseConnectedLabel,
  syncProvider,
  totalChatsCount,
}) => {
  const { language, t } = useTranslation();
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
    }
  }, [isOpen]);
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

  return (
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
                  {t('settings.ui.synchronizesAllOfYour')}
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

                <SettingsE2EECard
              isOpen={isOpen}
              settings={settings}
              syncProvider={syncProvider}
            />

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
  );
};
