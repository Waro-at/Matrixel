import React, { useState, useRef } from 'react';
import { AlertTriangle, Check, Download, Eye, EyeOff, Lock, Settings, Trash2, Upload } from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext';
import { localizePaletteName, localizePaletteSubtitle } from '../../i18n/translations';
import { exportFileCrossPlatform } from '../../utils/exportFile';
import { type AppSettings, type CloudUser, type ColorPaletteId, type ThemePreference } from '../../types/chat';
import { COLOR_PALETTES } from '../../constants/palettes';
import { decryptAndRestoreSettingsBackup, encryptSettingsBackup, SETTINGS_BACKUP_FILENAME } from '../../services/settingsBackupCrypto';

export interface SettingsDataVaultSectionProps {
  cloudUser: CloudUser | null;
  onExportAllChats: () => void;
  onImportChats: (file: File) => void;
  onRefreshCloudHealth?: () => void | Promise<void>;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  renderAppLockSection: () => React.ReactNode;
  setConfirmClear: React.Dispatch<React.SetStateAction<boolean>>;
  settings: AppSettings;
  totalChatsCount: number;
}

export const SettingsDataVaultSection: React.FC<SettingsDataVaultSectionProps> = ({
  cloudUser,
  onExportAllChats,
  onImportChats,
  onRefreshCloudHealth,
  onUpdateSettings,
  renderAppLockSection,
  setConfirmClear,
  settings,
  totalChatsCount,
}) => {
  const { t } = useTranslation();
  const importInputRef = useRef<HTMLInputElement>(null);
  const settingsBackupFileInputRef = useRef<HTMLInputElement>(null);
  const [settingsBackupPassword, setSettingsBackupPassword] = useState('');
  const [showSettingsBackupPassword, setShowSettingsBackupPassword] = useState(false);
  const [settingsBackupBusy, setSettingsBackupBusy] = useState<'save' | 'load' | null>(null);
  const [settingsBackupFeedback, setSettingsBackupFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const handleExportEncryptedSettings = async () => {
    const pw = settingsBackupPassword.trim();
    if (!pw) {
      setSettingsBackupFeedback({
        ok: false,
        message: t('settings.ui.pleaseEnterAPassword'),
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
            ? t('settings.ui.encryptedFileSharedVia', { v1: SETTINGS_BACKUP_FILENAME })
            : exportResult.method === 'clipboard'
              ? t('settings.ui.encryptedBackupWasCopied', { v1: SETTINGS_BACKUP_FILENAME })
              : t('settings.ui.encryptedFileWasCreated', { v1: SETTINGS_BACKUP_FILENAME }),
      });
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      setSettingsBackupFeedback({
        ok: false,
        message:
          code === 'WEB_CRYPTO_UNAVAILABLE'
            ? t('settings.ui.webCryptoApiIs')
            : t('settings.ui.failedToEncryptAnd'),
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
        message: t('settings.ui.pleaseEnterTheBackup'),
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
        extras.push(t('settings.ui.apiKeys', { v1: effectiveKeys }));
      }
      if (restoredGlobalMemory) {
        extras.push(t('settings.ui.level3GlobalMemory'));
      }
      const extraSuffix = extras.length > 0 ? `, ${extras.join(', ')}` : '';
      setSettingsBackupFeedback({
        ok: true,
        message: t('settings.ui.settingsRestoredEntriesReloading', { v1: restoredStorageCount, v2: extraSuffix }),
      });
      window.setTimeout(() => {
        window.location.reload();
      }, 900);
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      let msg: string;
      if (code === 'DECRYPT_FAILED') {
        msg = t('settings.ui.decryptionFailedWrongPassword');
      } else if (code === 'INVALID_FORMAT' || code === 'INVALID_PAYLOAD') {
        msg = t('settings.ui.invalidBackupFileExpected');
      } else if (code === 'WEB_CRYPTO_UNAVAILABLE') {
        msg = t('settings.ui.webCryptoApiIs');
      } else {
        msg = t('settings.ui.failedToLoadSettings');
      }
      setSettingsBackupFeedback({ ok: false, message: msg });
      setSettingsBackupBusy(null);
    }
  };

  return (
    <>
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
                      {t('settings.ui.backUpRestoreSettings')}
                    </div>
                    <p className="text-[11px] leading-relaxed text-[#5F6368] dark:text-[#9AA0A6] mt-0.5">
                      {t('settings.ui.clientSideAes256')}
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                    {t('settings.ui.backupPasswordAes256')}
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
                      placeholder={t('settings.ui.strongPasswordToEncrypt')}
                      className="w-full min-h-[42px] rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#131417] pl-3.5 pr-11 py-2 text-xs sm:text-sm text-[#1F1F1F] dark:text-[#E3E3E3] placeholder:text-[#80868B] focus:outline-none focus:border-[var(--lumina-accent)]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowSettingsBackupPassword((prev) => !prev)}
                      aria-label={
                        showSettingsBackupPassword
                          ? t('authUi.hidePwd')
                          : t('authUi.showPwd')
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
                        ? t('settings.ui.encrypting')
                        : t('settings.ui.saveEncryptedSettings')}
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
                          message: t('settings.ui.pleaseEnterTheBackup'),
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
                        ? t('settings.ui.decrypting')
                        : t('settings.ui.loadSettings')}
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
    </>
  );
};
