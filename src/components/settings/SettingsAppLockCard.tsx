import React, { useState, useRef } from 'react';
import { Eye, EyeOff, Lock } from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext';
import { type AppSettings } from '../../types/chat';
import { getAppLockEnabled, getAppLockTimeout, hasAppLockHash, setAppLockEnabled, setAppLockSecret, setAppLockTimeout, subscribeAppLockConfigChange, type AppLockTimeout } from '../../services/appLockService';

export interface SettingsAppLockCardProps {
  isOpen: boolean;
  onClose: () => void;
  onLockAppNow?: () => void;
  settings: AppSettings;
}

export const SettingsAppLockCard: React.FC<SettingsAppLockCardProps> = ({
  isOpen,
  onClose,
  onLockAppNow,
  settings,
}) => {
  const { t } = useTranslation();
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
  React.useEffect(() => {
    if (isOpen) {
    setAppLockEnabledState(getAppLockEnabled());
    setAppLockHasHashState(hasAppLockHash());
    setAppLockTimeoutState(getAppLockTimeout());
    setAppLockSecretInput('');
    setShowAppLockSecret(false);
    setAppLockFeedback(null);
    }
  }, [isOpen]);
  React.useEffect(() => {
    return subscribeAppLockConfigChange(() => {
      setAppLockEnabledState(getAppLockEnabled());
      setAppLockHasHashState(hasAppLockHash());
      setAppLockTimeoutState(getAppLockTimeout());
    });
  }, []);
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
  const isActive = appLockEnabledState && appLockHasHashState;

  return (
      <div data-hebamme-spot="set-data-applock" className="rounded-2xl border border-black/10 dark:border-white/10 bg-[#F8F9FA] dark:bg-[#131314] p-4 space-y-3.5">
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
