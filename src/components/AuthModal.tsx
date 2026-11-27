import React, { useEffect, useState } from 'react';
import {
  Check,
  Cloud,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  Mail,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  registerWithEmailPassword,
  requestPasswordReset,
  signInWithEmailPassword,
} from '../firebase';
import {
  getStoredSupabaseEmail,
  registerWithSupabaseEmailPassword,
  signInWithSupabaseEmailPassword,
} from '../supabase';
import { isNativeApp } from '../services/secureKeyStore';
import type { CloudUser, SyncProvider } from '../types/chat';
import { useTranslation } from '../i18n/LanguageContext';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  syncProvider?: SyncProvider;
  cloudUser: CloudUser | null;
  pendingVerificationUser: CloudUser | null;
  onGoogleSignIn: () => Promise<boolean>;
  onRefreshVerification: () => Promise<boolean>;
  onResendVerification: () => Promise<void>;
  onSignOut: () => Promise<void>;
  externalError?: string | null;
}

type AuthDialogMode = 'login' | 'register' | 'reset';

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  syncProvider = 'firebase',
  cloudUser,
  pendingVerificationUser,
  onGoogleSignIn,
  onRefreshVerification,
  onResendVerification,
  onSignOut,
  externalError,
}) => {
  const { t } = useTranslation();
  const [mode, setMode] = useState<AuthDialogMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState<null | 'submit' | 'google' | 'verify' | 'resend'>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const nativePlatform = isNativeApp();
  const isSupabaseMode = syncProvider === 'supabase';

  useEffect(() => {
    if (isOpen) {
      setErrorMsg(null);
      setInfoMsg(null);
      setPassword('');
      setShowPassword(false);
      if (isSupabaseMode && mode === 'reset') {
        setMode('login');
      }
      if (pendingVerificationUser?.email && !email) {
        setEmail(pendingVerificationUser.email);
      } else if (isSupabaseMode && !email) {
        const storedEmail = getStoredSupabaseEmail();
        if (storedEmail) setEmail(storedEmail);
      }
    }
  }, [isOpen, pendingVerificationUser, isSupabaseMode]);

  useEffect(() => {
    if (isOpen && cloudUser) {
      onClose();
    }
  }, [isOpen, cloudUser, onClose]);

  if (!isOpen) return null;

  const displayedError = errorMsg || externalError || null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy('submit');

    try {
      if (isSupabaseMode) {
        if (mode === 'login') {
          const user = await signInWithSupabaseEmailPassword(email, password);
          if (user.emailVerified) {
            setPassword('');
            onClose();
          } else {
            setInfoMsg(t('authUi.supaUnverified'));
          }
        } else if (mode === 'register') {
          const { user, verificationSent } = await registerWithSupabaseEmailPassword(
            email,
            password
          );
          setPassword('');
          if (user.emailVerified) {
            onClose();
          } else {
            setInfoMsg(
              verificationSent
                ? t('authUi.supaCreatedSent', { email: user.email || email.trim() })
                : t('authUi.supaCreated')
            );
          }
        }
      } else if (mode === 'login') {
        const user = await signInWithEmailPassword(email, password);
        if (user.emailVerified) {
          setPassword('');
          onClose();
        } else {
          setInfoMsg(t('authUi.fbUnverified'));
        }
      } else if (mode === 'register') {
        const { user, verificationSent } = await registerWithEmailPassword(email, password);
        setPassword('');
        if (user.emailVerified) {
          onClose();
        } else {
          setInfoMsg(
            verificationSent
              ? t('authUi.fbCreatedSent', { email: user.email || email.trim() })
              : t('authUi.fbCreated')
          );
        }
      } else {
        await requestPasswordReset(email);
        setInfoMsg(t('authUi.resetSentInfo', { email: email.trim() }));
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : t('auth.errAuthFailed'));
    } finally {
      setBusy(null);
    }
  };

  const handleGoogleClick = async () => {
    if (busy || nativePlatform || isSupabaseMode) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy('google');
    try {
      const ok = await onGoogleSignIn();
      if (ok) {
        onClose();
      }
    } finally {
      setBusy(null);
    }
  };

  const handleCheckVerification = async () => {
    if (busy) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy('verify');
    try {
      const verified = await onRefreshVerification();
      if (verified) {
        onClose();
      } else {
        setInfoMsg(t('authUi.stillUnverified'));
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : t('auth.errAuthFailed'));
    } finally {
      setBusy(null);
    }
  };

  const handleResendVerification = async () => {
    if (busy) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy('resend');
    try {
      await onResendVerification();
      setInfoMsg(t('auth.resentSuccess'));
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : t('auth.errAuthFailed'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#1E1F20] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-black/8 dark:border-white/8">
          <div className="flex items-center gap-2.5 min-w-0">
            <Cloud className="w-5 h-5 text-[var(--lumina-accent-text)] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] truncate">
                {pendingVerificationUser
                  ? t('authUi.titleVerify')
                  : isSupabaseMode
                  ? t('authUi.titleSupabase')
                  : t('authUi.titleCloud')}
              </h2>
              <p className="text-xs text-[#5F6368] dark:text-[#9AA0A6] truncate">
                {t('authUi.subtitle')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/6 dark:hover:bg-white/8 transition-colors shrink-0"
            aria-label={t('common.close')}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {pendingVerificationUser ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-3.5 text-xs leading-relaxed text-[#444746] dark:text-[#E3E3E3] space-y-1.5">
                <div className="flex items-center gap-2 font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                  <Mail className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>{t('authUi.almostDone')}</span>
                </div>
                <p>
                  {t('authUi.verifyIntro', { email: pendingVerificationUser.email || '' })}
                </p>
              </div>

              {infoMsg && (
                <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-700 dark:text-emerald-300 leading-relaxed">
                  {infoMsg}
                </div>
              )}

              {displayedError && (
                <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300 leading-relaxed">
                  {displayedError}
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void handleCheckVerification()}
                  className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] px-4 py-2 text-xs sm:text-sm font-medium hover:opacity-90 disabled:opacity-50 transition-opacity"
                >
                  <RefreshCw className={`w-4 h-4 ${busy === 'verify' ? 'animate-spin' : ''}`} />
                  <span>{t('authUi.checkBtn')}</span>
                </button>
                {!isSupabaseMode && (
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => void handleResendVerification()}
                    className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-black/12 dark:border-white/12 px-3.5 py-2 text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] hover:bg-black/4 dark:hover:bg-white/6 disabled:opacity-50 transition-colors"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>{t('auth.resendEmail')}</span>
                  </button>
                )}
              </div>

              <div className="pt-1 flex justify-end">
                <button
                  type="button"
                  onClick={() => void onSignOut()}
                  className="inline-flex items-center gap-1.5 text-xs text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3] py-1"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{t('authUi.switchAccount')}</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Mode Switcher */}
              {mode !== 'reset' && (
                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-black/5 dark:bg-white/6">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setErrorMsg(null);
                      setInfoMsg(null);
                    }}
                    className={`min-h-[40px] rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                      mode === 'login'
                        ? 'bg-white dark:bg-[#282A2C] text-[#1F1F1F] dark:text-[#E3E3E3] shadow-xs'
                        : 'text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3]'
                    }`}
                  >
                    {t('auth.loginTab')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('register');
                      setErrorMsg(null);
                      setInfoMsg(null);
                    }}
                    className={`min-h-[40px] rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                      mode === 'register'
                        ? 'bg-white dark:bg-[#282A2C] text-[#1F1F1F] dark:text-[#E3E3E3] shadow-xs'
                        : 'text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3]'
                    }`}
                  >
                    {t('auth.registerTab')}
                  </button>
                </div>
              )}

              <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
                {mode === 'reset' && (
                  <div className="space-y-1">
                    <div className="text-sm font-medium text-[#1F1F1F] dark:text-[#E3E3E3]">
                      {t('authUi.resetTitle')}
                    </div>
                    <p className="text-xs text-[#5F6368] dark:text-[#9AA0A6] leading-relaxed">
                      {t('authUi.resetDesc')}
                    </p>
                  </div>
                )}

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                    {t('auth.emailPlaceholder')}
                  </span>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    autoComplete="email"
                    className="w-full min-h-[44px] rounded-xl border border-black/12 dark:border-white/12 bg-[#F8F9FA] dark:bg-[#131314] px-3.5 py-2 text-sm text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
                  />
                </label>

                {mode !== 'reset' && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                        {t('authUi.passwordLabel')}
                      </span>
                      {!isSupabaseMode && mode === 'login' && (
                        <button
                          type="button"
                          onClick={() => {
                            setMode('reset');
                            setErrorMsg(null);
                            setInfoMsg(null);
                          }}
                          className="text-xs text-[var(--lumina-accent-text)] hover:underline underline-offset-2"
                        >
                          {t('auth.forgotPassword')}
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={mode === 'register' ? 6 : undefined}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={
                          mode === 'register' ? t('authUi.min6Chars') : t('authUi.yourPassword')
                        }
                        autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                        className="w-full min-h-[44px] rounded-xl border border-black/12 dark:border-white/12 bg-[#F8F9FA] dark:bg-[#131314] pl-3.5 pr-11 py-2 text-sm text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/6 dark:hover:bg-white/8"
                        title={showPassword ? t('authUi.hidePwd') : t('authUi.showPwd')}
                        aria-label={showPassword ? t('authUi.hidePwd') : t('authUi.showPwd')}
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                )}

                {infoMsg && (
                  <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-700 dark:text-emerald-300 leading-relaxed">
                    {infoMsg}
                  </div>
                )}

                {displayedError && (
                  <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300 leading-relaxed">
                    {displayedError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy !== null}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] px-4 py-2 text-sm font-medium hover:opacity-90 disabled:opacity-50 transition-opacity"
                >
                  {busy === 'submit' ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : mode === 'reset' ? (
                    <Mail className="w-4 h-4" />
                  ) : mode === 'register' ? (
                    <Check className="w-4 h-4" />
                  ) : (
                    <KeyRound className="w-4 h-4" />
                  )}
                  <span>
                    {mode === 'login'
                      ? t('auth.signInEmail')
                      : mode === 'register'
                      ? t('auth.createAccount')
                      : t('authUi.sendResetBtn')}
                  </span>
                </button>

                {mode === 'reset' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setErrorMsg(null);
                      setInfoMsg(null);
                    }}
                    className="w-full min-h-[40px] rounded-xl text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3]"
                  >
                    {t('authUi.backToLogin')}
                  </button>
                )}
              </form>

              {!isSupabaseMode &&
                (!nativePlatform ? (
                  <div className="space-y-3 pt-1">
                    <div className="flex items-center gap-3 text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
                      <div className="h-px flex-1 bg-black/10 dark:bg-white/10" />
                      <span>{t('authUi.orBrowser')}</span>
                      <div className="h-px flex-1 bg-black/10 dark:bg-white/10" />
                    </div>
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => void handleGoogleClick()}
                      className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#282A2C] px-4 py-2 text-sm font-medium text-[#1F1F1F] dark:text-[#E3E3E3] hover:bg-black/4 dark:hover:bg-white/8 disabled:opacity-50 transition-colors"
                    >
                      {busy === 'google' ? (
                        <RefreshCw className="w-4 h-4 animate-spin" />
                      ) : (
                        <Cloud className="w-4 h-4 text-[var(--lumina-accent-text)]" />
                      )}
                      <span>{t('auth.continueGoogle')}</span>
                    </button>
                  </div>
                ) : (
                  <p className="text-[11px] leading-relaxed text-[#5F6368] dark:text-[#9AA0A6] pt-1 border-t border-black/8 dark:border-white/8">
                    {t('authUi.androidHint')}
                  </p>
                ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
