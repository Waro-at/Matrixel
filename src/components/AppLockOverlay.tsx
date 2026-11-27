import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Eye, EyeOff, Lock, RotateCcw, ShieldCheck } from 'lucide-react';
import {
  resetLocalDeviceDataForForgottenLock,
  verifyAppLockSecret,
} from '../services/appLockService';
import { useTranslation } from '../i18n/LanguageContext';

interface AppLockOverlayProps {
  isOpen: boolean;
  onUnlock: () => void;
}

export const AppLockOverlay: React.FC<AppLockOverlayProps> = ({ isOpen, onUnlock }) => {
  const { t } = useTranslation();
  const [secretInput, setSecretInput] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [shakeCount, setShakeCount] = useState(0);
  const [logoFailed, setLogoFailed] = useState(false);
  const [showEmergencyConfirm, setShowEmergencyConfirm] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) {
      setSecretInput('');
      setShowSecret(false);
      setErrorMessage(null);
      setIsVerifying(false);
      setShowEmergencyConfirm(false);
      return;
    }

    const focusTimer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 40);
    return () => window.clearTimeout(focusTimer);
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isVerifying) return;

    if (!secretInput) {
      setErrorMessage(t('appLock.emptyError'));
      setShakeCount((c) => c + 1);
      inputRef.current?.focus();
      return;
    }

    setIsVerifying(true);
    setErrorMessage(null);
    try {
      const ok = await verifyAppLockSecret(secretInput);
      if (ok) {
        setSecretInput('');
        setErrorMessage(null);
        onUnlock();
      } else {
        setErrorMessage(t('appLock.wrongError'));
        setShakeCount((c) => c + 1);
        window.setTimeout(() => {
          inputRef.current?.focus();
          inputRef.current?.select();
        }, 10);
      }
    } finally {
      setIsVerifying(false);
    }
  };

  const handleConfirmEmergencyReset = () => {
    resetLocalDeviceDataForForgottenLock();
    if (typeof window !== 'undefined') {
      window.location.reload();
    } else {
      onUnlock();
    }
  };

  return (
    <div
      className="fixed inset-0 z-[9999] flex flex-col items-center justify-center p-4 sm:p-6 bg-[var(--lumina-bg)] text-[#1F1F1F] dark:text-[#E3E3E3] select-none overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={t('lock.title')}
    >
      {/* Dezenter Hintergrund-Akzent passend zur aktiven Farbwelt */}
      <div
        className="pointer-events-none fixed inset-x-0 top-12 mx-auto h-72 max-w-xl blur-3xl opacity-55"
        style={{
          background:
            'radial-gradient(closest-side, var(--lumina-hero-glow-a), var(--lumina-hero-glow-b), transparent)',
        }}
      />

      <div
        key={shakeCount}
        className={`relative w-full max-w-md rounded-3xl border border-black/10 dark:border-white/10 bg-[var(--lumina-surface-elevated)] shadow-2xl p-6 sm:p-8 space-y-6 ${
          shakeCount > 0 ? 'animate-matrixel-shake' : ''
        }`}
      >
        <div className="flex flex-col items-center text-center space-y-3">
          {!logoFailed ? (
            <div className="w-16 h-16 rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--lumina-surface)] shadow-sm flex items-center justify-center overflow-hidden p-2">
              <img
                src="/matrixel.png"
                alt="Matrixel"
                onError={() => setLogoFailed(true)}
                className="w-full h-full object-contain"
              />
            </div>
          ) : (
            <div className="w-16 h-16 rounded-2xl border border-[var(--lumina-accent)]/30 bg-[var(--lumina-accent-soft)]/60 text-[var(--lumina-accent-soft-fg)] shadow-sm flex items-center justify-center">
              <Lock className="w-7 h-7" />
            </div>
          )}

          <div className="space-y-1">
            <h1 className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-[#1F1F1F] dark:text-[#E3E3E3]">
              {t('lock.title')}
            </h1>
            <p className="text-xs sm:text-sm text-[#5F6368] dark:text-[#9AA0A6]">
              {t('lock.subtitle')}
            </p>
          </div>
        </div>

        {!showEmergencyConfirm ? (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="matrixel-applock-input"
                className="block text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6]"
              >
                {t('lock.label')}
              </label>
              <div className="relative">
                <input
                  id="matrixel-applock-input"
                  ref={inputRef}
                  type={showSecret ? 'text' : 'password'}
                  value={secretInput}
                  onChange={(e) => {
                    setSecretInput(e.target.value);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  autoFocus
                  autoComplete="current-password"
                  placeholder={t('appLock.placeholder')}
                  className={`w-full min-h-[48px] rounded-2xl border bg-[var(--lumina-surface)] pl-4 pr-12 py-2.5 text-sm text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none transition-colors ${
                    errorMessage
                      ? 'border-rose-500 dark:border-rose-400 focus:border-rose-500'
                      : 'border-black/12 dark:border-white/12 focus:border-[var(--lumina-accent)]'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowSecret((prev) => !prev)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/6 dark:hover:bg-white/8 transition-colors"
                  title={showSecret ? t('appLock.hideInput') : t('appLock.showInput')}
                  aria-label={showSecret ? t('appLock.hideInput') : t('appLock.showInput')}
                >
                  {showSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {errorMessage && (
              <div
                role="alert"
                className="rounded-xl border border-rose-500/25 bg-rose-500/12 px-3.5 py-2 text-xs font-medium text-rose-700 dark:text-rose-300 text-center"
              >
                {errorMessage}
              </div>
            )}

            <button
              type="submit"
              disabled={isVerifying}
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-2xl bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] px-4 py-2.5 text-sm font-semibold shadow-sm hover:opacity-92 active:scale-[0.99] transition-all disabled:opacity-60"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{isVerifying ? t('appLock.unlocking') : t('appLock.unlockButton')}</span>
            </button>
          </form>
        ) : (
          <div className="rounded-2xl border border-rose-500/30 bg-rose-500/[0.06] p-4 space-y-3.5">
            <div className="flex items-start gap-2.5 text-rose-700 dark:text-rose-300">
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
              <div className="space-y-1.5 text-xs leading-relaxed">
                <div className="font-semibold text-sm">{t('lock.resetTitle')}</div>
                <p className="text-[#444746] dark:text-[#C4C7C5]">
                  {t('lock.resetBody1')}
                </p>
                <p className="text-[#444746] dark:text-[#C4C7C5]">
                  {t('lock.resetBody2')}
                </p>
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowEmergencyConfirm(false)}
                className="min-h-[42px] rounded-xl border border-black/12 dark:border-white/12 px-3.5 py-2 text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] hover:bg-black/5 dark:hover:bg-white/6 transition-colors"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                onClick={handleConfirmEmergencyReset}
                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-3.5 py-2 text-xs font-semibold transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t('lock.resetConfirmBtn')}</span>
              </button>
            </div>
          </div>
        )}

        {!showEmergencyConfirm && (
          <div className="pt-2 border-t border-black/8 dark:border-white/8 text-center">
            <button
              type="button"
              onClick={() => setShowEmergencyConfirm(true)}
              className="text-xs text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3] underline underline-offset-4 transition-colors"
            >
              {t('lock.forgotBtn')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
