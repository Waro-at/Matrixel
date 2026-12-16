import { SettingsZoomCard } from './SettingsZoomCard';
import React from 'react';
import { Cpu, Lock, RotateCcw, Wrench } from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext';
import { localizePaletteName } from '../../i18n/translations';
import { COLOR_PALETTES } from '../../constants/palettes';
import type {
  AppSettings,
  CloudUser,
  ColorPaletteId,
  EngineProfile,
  ThemePreference,
} from '../../types/chat';

export interface SettingsSimpleModeViewProps {
  settings: AppSettings;
  profiles?: EngineProfile[];
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  onOpenMachineRoom?: () => void;
  renderAppLockSection: () => React.ReactNode;
  cloudSyncAvailable: boolean;
  cloudUser: CloudUser | null;
  pendingVerificationUser: CloudUser | null;
  cloudSyncError: string | null;
  onSignInGoogle: () => void;
  onSignOutGoogle: () => void;
}

export const SettingsSimpleModeView: React.FC<SettingsSimpleModeViewProps> = ({
  settings,
  profiles = [],
  onUpdateSettings,
  onOpenMachineRoom,
  renderAppLockSection,
  cloudSyncAvailable,
  cloudUser,
  pendingVerificationUser,
  cloudSyncError,
  onSignInGoogle,
  onSignOutGoogle,
}) => {
  const { t } = useTranslation();

  return (
    <div className="space-y-5">
      {/* Ruhige Vertrauens-Erklärung fürs Wohnzimmer */}
      <div className="rounded-2xl border border-[var(--lumina-accent)]/30 bg-[var(--lumina-accent-soft)]/25 p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
            🛋️ Ruhige Alltags-Ansicht (Wohnzimmer)
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 border border-emerald-500/30 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-800 dark:text-emerald-300">
            <RotateCcw className="w-3 h-3" />
            Alle Alltags-Schalter mit 1-Klick-Rückgängig
          </span>
        </div>
        <div className="text-xs text-[#5F6368] dark:text-[#9AA0A6] leading-relaxed">
          Hier liegen nur die wichtigsten Alltags-Regler. Sicherheits-Schalter mit{' '}
          <strong className="font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
            🔒 Nur Menschenhand
          </strong>{' '}
          sind für jede KI gesperrt. Alle Profi-Optionen findest du jederzeit oben unter{' '}
          <strong className="font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
            Maschinenraum
          </strong>
          .
        </div>
      </div>

      {/* Aktive KI-Quelle auf einen Blick (Lokal vs. Cloud) */}
      {profiles.length > 0 && (
        <div className="rounded-2xl border border-black/10 dark:border-white/10 p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
              <Cpu className="w-4 h-4 text-[var(--lumina-accent)]" />
              <span>Meine aktive KI-Quelle</span>
            </div>
            {onOpenMachineRoom && (
              <button
                type="button"
                onClick={onOpenMachineRoom}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--lumina-accent-text,var(--lumina-accent))] hover:underline"
              >
                <Wrench className="w-3 h-3" />
                <span>Modelle & Schlüssel</span>
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {profiles.map((prof) => {
              const active = prof.id === settings.activeProfileId;
              const isLocal = prof.provider !== 'gemini';
              return (
                <button
                  key={prof.id}
                  type="button"
                  onClick={() => onUpdateSettings({ activeProfileId: prof.id })}
                  className={`min-h-[48px] rounded-xl border px-3 py-2 text-left transition-colors ${
                    active
                      ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)]/45 text-[#1F1F1F] dark:text-[#E3E3E3]'
                      : 'border-black/10 dark:border-white/10 hover:bg-black/4 dark:hover:bg-white/5 text-[#5F6368] dark:text-[#9AA0A6]'
                  }`}
                >
                  <div className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                    {isLocal ? '🏠 ' : '☁️ '}
                    {prof.name}
                  </div>
                  <div className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] truncate">
                    {isLocal ? 'Lokal auf deiner Hardware' : 'Verbundene Cloud-KIs'}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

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
                className={`min-h-[60px] flex flex-col items-start justify-between rounded-xl border p-2.5 text-left transition-colors ${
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

      {/* Schriftgröße & Zoom */}
      <div data-hebamme="zoom">
        <SettingsZoomCard settings={settings} onUpdateSettings={onUpdateSettings} />
      </div>

      {/* Stimme & Vorlesen */}
      <label className="flex items-center justify-between gap-4 rounded-2xl border border-black/10 dark:border-white/10 p-4 cursor-pointer">
        <div>
          <div className="text-sm font-medium text-[#1F1F1F] dark:text-[#E3E3E3]">
            🔊 {t('settings.simple.autoSpeakTitle')}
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

      <div
        data-hebamme="vorlesen"
        className="rounded-2xl border border-black/10 dark:border-white/10 bg-white/60 dark:bg-white/[0.04] p-4 flex flex-wrap items-center justify-between gap-3"
      >
        <div className="min-w-0">
          <div className="text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
            🎧 Gesprochene Matrixel-Einführung
          </div>
          <div className="text-xs text-[#5F6368] dark:text-[#9AA0A6]">
            Stimme & interaktive Vorstellung starten oder umschalten
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('matrixel:start-hebamme-intro'))}
            className="min-h-[38px] rounded-xl bg-[var(--lumina-accent-soft)]/50 px-3 py-1.5 text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]"
          >
            🎧 Starten
          </button>
          <input
            type="checkbox"
            checked={settings.audioGreetingEnabled !== false}
            onChange={(e) => onUpdateSettings({ audioGreetingEnabled: e.target.checked })}
            className="h-5 w-5 rounded accent-[var(--lumina-accent)]"
          />
        </div>
      </div>

      {/* Sperrzone: Nur Menschenhand */}
      <div className="space-y-2 pt-1">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/12 border border-amber-500/30 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
          <Lock className="w-3 h-3" />
          <span>Sicherheits-Bereich · Nur durch Menschenhand änderbar</span>
        </div>

        {renderAppLockSection()}

        {cloudSyncAvailable && (
          <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white/60 dark:bg-white/[0.04] p-4 space-y-2.5">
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
    </div>
  );
};
