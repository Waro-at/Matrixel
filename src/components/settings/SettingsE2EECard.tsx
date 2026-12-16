import React, { useState, useRef } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext';
import { type AppSettings, type SyncProvider } from '../../types/chat';
import { computeE2EEKeyCheckId, getE2EEEnabled, getE2EEPassphrase, setE2EEEnabled, setE2EEPassphrase, subscribeE2EEConfigChange } from '../../services/cryptoService';

export interface SettingsE2EECardProps {
  isOpen: boolean;
  settings: AppSettings;
  syncProvider: SyncProvider;
}

export const SettingsE2EECard: React.FC<SettingsE2EECardProps> = ({
  isOpen,
  settings,
  syncProvider,
}) => {
  const { t } = useTranslation();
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
  React.useEffect(() => {
    if (isOpen) {
    setE2eeEnabledState(getE2EEEnabled());
    setE2eePassphraseInput(getE2EEPassphrase());
    setShowE2eePassphrase(false);
    }
  }, [isOpen]);
  React.useEffect(() => {
    return subscribeE2EEConfigChange(() => {
      setE2eeEnabledState(getE2EEEnabled());
    });
  }, []);
  React.useEffect(() => {
    return () => {
      if (e2eeSaveTimerRef.current !== null) {
        window.clearTimeout(e2eeSaveTimerRef.current);
      }
    };
  }, []);

  return (
    <div data-hebamme-spot="set-data-e2ee" data-hebamme="tresor" className="rounded-xl border border-black/10 dark:border-white/10 bg-white/80 dark:bg-black/28 p-3.5 space-y-3">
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
                        className="w-full min-h-[40px] rounded-xl border border-black/12 dark:border-white/12 bg-white/60 dark:bg-white/[0.04] pl-3 pr-10 py-1.5 text-xs text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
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
                      t('settings.ui.inP2pModeChat')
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
  );
};
