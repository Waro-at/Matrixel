import React, { useEffect, useState } from 'react';
import { Check, Eye, EyeOff, KeyRound, ShieldCheck, UserCheck } from 'lucide-react';
import {
  COSMOS_AVATARS,
  DEFAULT_USER_AVATAR,
  sanitizeUserName,
  type LocalUserProfile,
} from '../../constants/avatars';
import { defaultOsBenutzerDomain } from '../../core/os/OsBenutzerDomain';
import type { AppSettings, SyncProvider } from '../../types/chat';
import { SettingsE2EECard } from './SettingsE2EECard';

export interface MeinKontoUndSchluesselStageProps {
  isLivingRoom: boolean;
  isOpen: boolean;
  settings: AppSettings;
  syncProvider: SyncProvider;
  userProfile: LocalUserProfile;
  onUpdateUserProfile: (next: LocalUserProfile) => void;
  onJumpToUsers: () => void;
  renderAppLockSection: () => React.ReactNode;
}

export const MeinKontoUndSchluesselStage: React.FC<MeinKontoUndSchluesselStageProps> = ({
  isLivingRoom,
  isOpen,
  settings,
  syncProvider,
  userProfile,
  onUpdateUserProfile,
  onJumpToUsers,
  renderAppLockSection,
}) => {
  const [osState, setOsState] = useState(() => defaultOsBenutzerDomain.gibZustand());
  const activeOsUser = defaultOsBenutzerDomain.gibAktivenBenutzer();

  const [nameInput, setNameInput] = useState(userProfile.userName);
  const [avatarInput, setAvatarInput] = useState(userProfile.userAvatar);
  const [personalKey, setPersonalKey] = useState(() =>
    defaultOsBenutzerDomain.holePersoenlichenSchluessel()
  );
  const [houseKey, setHouseKey] = useState(() => defaultOsBenutzerDomain.holeHausSchluessel());
  const [showKeys, setShowKeys] = useState(false);
  const [savedToast, setSavedToast] = useState<string | null>(null);

  useEffect(() => {
    void defaultOsBenutzerDomain.ladeVomServer();
    return defaultOsBenutzerDomain.subscribe(() => {
      setOsState({ ...defaultOsBenutzerDomain.gibZustand() });
      setPersonalKey(defaultOsBenutzerDomain.holePersoenlichenSchluessel());
      setHouseKey(defaultOsBenutzerDomain.holeHausSchluessel());
    });
  }, []);

  useEffect(() => {
    setNameInput(userProfile.userName);
    setAvatarInput(userProfile.userAvatar);
  }, [userProfile]);

  const cardShell = isLivingRoom
    ? 'rounded-[28px] bg-white/65 dark:bg-white/[0.045] backdrop-blur-xl border border-white/70 dark:border-white/10 shadow-[0_12px_36px_rgba(15,23,42,0.06)] p-6 space-y-4'
    : 'rounded-2xl bg-white/75 dark:bg-black/35 backdrop-blur-xl border border-[var(--lumina-accent)]/30 shadow-xs p-5 space-y-4';

  const handleSaveProfile = () => {
    const clean = sanitizeUserName(nameInput);
    onUpdateUserProfile({
      ...userProfile,
      userName: clean,
      userAvatar: avatarInput || DEFAULT_USER_AVATAR,
    });
    setSavedToast('Profil gespeichert');
    window.setTimeout(() => setSavedToast(null), 2000);
  };

  const handleSaveTwoKeys = () => {
    defaultOsBenutzerDomain.speichereZweiSchluessel(personalKey, houseKey);
    setSavedToast('2-Schlüssel-Tresor aktiviert');
    window.setTimeout(() => setSavedToast(null), 2200);
  };

  return (
    <div className="space-y-6">
      {/* Karte 1: Aktive Identität & Schnell-Wechsel */}
      <div className={cardShell}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <img
              src={avatarInput || DEFAULT_USER_AVATAR}
              alt={nameInput}
              className="w-14 h-14 rounded-2xl object-cover border-2 border-[var(--lumina-accent)] shadow-sm bg-slate-900"
            />
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-bold text-[#1F1F1F] dark:text-white">
                  {activeOsUser.emoji} {activeOsUser.name}
                </span>
                <span className="rounded-full bg-[var(--lumina-accent)]/15 border border-[var(--lumina-accent)]/35 px-2.5 py-0.5 text-[11px] font-semibold text-[var(--lumina-accent)]">
                  {activeOsUser.rolle.toUpperCase()}
                </span>
              </div>
              <div className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                Aktiver Raum:{' '}
                <strong>
                  {osState.aktiverRaumModus === 'gemeinsam'
                    ? '🏠 Gemeinsam (Haus-Raum)'
                    : '👤 Nur mein persönlicher Raum'}
                </strong>{' '}
                · Sync-ID: <code className="font-mono">{defaultOsBenutzerDomain.gibEffektivenSyncRaum()}</code>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onJumpToUsers}
            className="inline-flex items-center gap-1.5 rounded-xl border border-black/10 dark:border-white/15 bg-black/[0.04] dark:bg-white/[0.06] px-3.5 py-2 text-xs font-semibold text-[#1F1F1F] dark:text-white hover:border-[var(--lumina-accent)]"
          >
            <UserCheck className="w-4 h-4 text-[var(--lumina-accent)]" />
            <span>Benutzer oder Raum wechseln</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
          <div>
            <label className="block text-xs font-semibold text-[#475569] dark:text-[#CBD5E1] mb-1">
              Mein Rufname im Chat & Konferenzraum
            </label>
            <input
              type="text"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              className="w-full rounded-xl px-3.5 py-2 text-sm bg-white/85 dark:bg-black/40 border border-black/12 dark:border-white/15 text-[#1F1F1F] dark:text-white outline-none focus:border-[var(--lumina-accent)]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#475569] dark:text-[#CBD5E1] mb-1">
              Schnell-Avatar wählen
            </label>
            <div className="flex items-center gap-1.5 overflow-x-auto py-0.5">
              {COSMOS_AVATARS.slice(0, 7).map((av) => (
                <button
                  key={av.id}
                  type="button"
                  onClick={() => setAvatarInput(av.path)}
                  className={`shrink-0 rounded-xl p-0.5 border-2 transition-all ${
                    avatarInput === av.path
                      ? 'border-[var(--lumina-accent)] scale-105'
                      : 'border-transparent opacity-70 hover:opacity-100'
                  }`}
                  title={av.label}
                >
                  <img src={av.path} alt={av.label} className="w-8 h-8 rounded-lg object-cover" />
                </button>
              ))}
              <button
                type="button"
                onClick={handleSaveProfile}
                className="ml-auto shrink-0 inline-flex items-center gap-1 rounded-xl bg-[var(--lumina-accent)] text-white px-3 py-2 text-xs font-semibold"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Speichern</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Karte 2: 2-Schlüssel-E2EE (Persönlicher Schlüssel vs. Gemeinsamer Haus-Schlüssel) */}
      <div className={cardShell}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-sm sm:text-base font-bold text-[#1F1F1F] dark:text-white">
              <KeyRound className="w-4 h-4 text-emerald-500" />
              <span>🔑 2-Schlüssel-E2EE (Mein Raum vs. 🏠 Gemeinsam)</span>
            </div>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-1">
              Matrixel trennt dein privates Tresor-Passwort sauber vom gemeinsamen Haus-Passwort.
              Beim Umschalten zwischen <strong>👤 Mein Raum</strong> und <strong>🏠 Gemeinsam</strong>{' '}
              wird automatisch der passende Schlüssel geladen.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowKeys((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg border border-black/10 dark:border-white/15 px-2.5 py-1.5 text-xs text-[#475569] dark:text-[#CBD5E1]"
          >
            {showKeys ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{showKeys ? 'Verbergen' : 'Zeigen'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.05] p-3.5 space-y-1.5">
            <div className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
              1. Persönlicher Schlüssel ({activeOsUser.emoji} {activeOsUser.name})
            </div>
            <input
              type={showKeys ? 'text' : 'password'}
              value={personalKey}
              onChange={(e) => setPersonalKey(e.target.value)}
              placeholder="Nur für deinen eigenen Raum…"
              className="w-full rounded-xl px-3 py-2 text-xs font-mono bg-white/90 dark:bg-black/45 border border-black/12 dark:border-white/15 text-[#1F1F1F] dark:text-white"
            />
          </div>

          <div className="rounded-2xl border border-sky-500/25 bg-sky-500/[0.05] p-3.5 space-y-1.5">
            <div className="text-xs font-bold text-sky-700 dark:text-sky-300">
              2. Gemeinsamer Haus-Schlüssel (🏠 Gemeinsam & P2P)
            </div>
            <input
              type={showKeys ? 'text' : 'password'}
              value={houseKey}
              onChange={(e) => setHouseKey(e.target.value)}
              placeholder="Gemeinsames Passwort (z. B. Walter & Romana)…"
              className="w-full rounded-xl px-3 py-2 text-xs font-mono bg-white/90 dark:bg-black/45 border border-black/12 dark:border-white/15 text-[#1F1F1F] dark:text-white"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
            <ShieldCheck className="w-3.5 h-3.5 inline mr-1 text-emerald-500" />
            AES-256-GCM Ende-zu-Ende · Server & Cloud sehen niemals Klartext.
          </span>
          <div className="flex items-center gap-2">
            {savedToast && (
              <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                ✓ {savedToast}
              </span>
            )}
            <button
              type="button"
              onClick={handleSaveTwoKeys}
              className="rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 text-xs font-semibold"
            >
              Schlüssel-Paar übernehmen
            </button>
          </div>
        </div>
      </div>

      {/* Karte 3: Aktiver E2EE-/P2P-Prüf-Fingerabdruck (bestehende Detailkarte) */}
      <div className={cardShell}>
        <SettingsE2EECard isOpen={isOpen} settings={settings} syncProvider={syncProvider} />
      </div>

      {/* Karte 4: Persönliche App-Sperre / PIN */}
      <div className={cardShell}>{renderAppLockSection()}</div>
    </div>
  );
};
