import React, { useEffect, useState } from 'react';
import { AlertTriangle, Check, Eye, EyeOff, KeyRound, RefreshCw, ShieldCheck, UserCheck } from 'lucide-react';
import { SyncKeyRing } from '../../core/sync/SyncKeyRing';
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
  const [showPersonalKey, setShowPersonalKey] = useState(false);
  const [showHouseKey, setShowHouseKey] = useState(false);
  const [savedToast, setSavedToast] = useState<string | null>(null);
  const [personalKeyId, setPersonalKeyId] = useState('');
  const [houseKeyId, setHouseKeyId] = useState('');
  const [piSeals, setPiSeals] = useState<{
    ok: boolean;
    endpoint: string;
    personal: { ownerId: string; state: string; piKeyId: string; sampleCipher: string };
    family: { ownerId: string; state: string; piKeyId: string; sampleCipher: string };
  } | null>(null);
  const [personalPiEval, setPersonalPiEval] = useState<{ tone: 'ok' | 'err' | 'warn' | 'muted'; text: string }>({
    tone: 'muted',
    text: '🍓 Prüfe 1-TB-Pi…',
  });
  const [housePiEval, setHousePiEval] = useState<{ tone: 'ok' | 'err' | 'warn' | 'muted'; text: string }>({
    tone: 'muted',
    text: '🍓 Prüfe 1-TB-Pi…',
  });

  const loadPiSeals = async () => {
    try {
      const res = await fetch('/api/home-sync/v2/client-seals');
      if (res.ok) {
        setPiSeals(await res.json());
        return;
      }
    } catch {
      // Auf Android/APK direkt am 1-TB-Pi abfragen
    }
    try {
      const { MxBlockSyncV2Transport } = await import('../../services/syncProviders/MxBlockSyncV2Transport');
      const transport = new MxBlockSyncV2Transport();
      const seals = await transport.fetchRoomSeals(['room:matrixel-privat', 'room:waro-heimat']);
      if (seals) {
        setPiSeals({
          ok: true,
          reachable: true,
          seals: {
            personal: seals['room:matrixel-privat'],
            family: seals['room:waro-heimat'],
          },
        } as never);
        return;
      }
    } catch {
      // ignore
    }
    setPiSeals(null);
  };

  useEffect(() => {
    if (isOpen) void loadPiSeals();
    else {
      setShowPersonalKey(false);
      setShowHouseKey(false);
    }
  }, [isOpen]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const pId = await SyncKeyRing.computeKeyCheckId(personalKey);
      const hId = await SyncKeyRing.computeKeyCheckId(houseKey);
      if (cancelled) return;
      setPersonalKeyId(pId);
      setHouseKeyId(hId);

      const evaluateField = async (
        pass: string,
        localId: string,
        seal?: { state: string; piKeyId: string; sampleCipher: string }
      ): Promise<{ tone: 'ok' | 'err' | 'warn' | 'muted'; text: string }> => {
        if (!piSeals || !piSeals.ok || !seal || seal.state === 'offline') {
          return { tone: 'muted', text: '⚪ 🍓 1-TB-Pi momentan nicht erreichbar' };
        }
        if (seal.sampleCipher) {
          if (!pass.trim()) {
            return {
              tone: 'warn',
              text: `🔒 🍓 Pi enthält Daten ${seal.piKeyId || '(verschlüsselt)'} · Bitte Passwort eingeben`,
            };
          }
          const ok = await SyncKeyRing.canDecryptSample(seal.sampleCipher, pass);
          if (ok) {
            return {
              tone: 'ok',
              text: `✅ Passt zu 🍓 1-TB-Pi (${seal.piKeyId || localId})`,
            };
          }
          return {
            tone: 'err',
            text: `❌ Abweichung! Lokal ${localId} ≠ 🍓 1-TB-Pi ${seal.piKeyId || '(bestehende Daten)'}`,
          };
        }
        if (pass.trim()) {
          return { tone: 'ok', text: `🟢 🍓 Pi-Raum noch leer · Setzt Siegel ${localId}` };
        }
        return { tone: 'muted', text: '⚪ 🍓 Pi-Raum noch unversiegelt' };
      };

      const [pEv, hEv] = await Promise.all([
        evaluateField(personalKey, pId, piSeals?.personal),
        evaluateField(houseKey, hId, piSeals?.family),
      ]);
      if (!cancelled) {
        setPersonalPiEval(pEv);
        setHousePiEval(hEv);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [personalKey, houseKey, piSeals]);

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

  const hasMismatch = personalPiEval.tone === 'err';

  const handleSaveTwoKeys = async (forceOverwrite = false) => {
    defaultOsBenutzerDomain.speichereZweiSchluessel(personalKey, personalKey);
    try {
      await fetch('/api/home-sync/v2/local-keyring', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          personalKey,
          houseKey: personalKey,
          userId: activeOsUser.id,
          forceOverwriteSeals: forceOverwrite,
        }),
      });
    } catch {
      // Browser-Fallback bleibt aktiv
    }
    setSavedToast('2-Schlüssel-Tresor synchronisiert');
    void loadPiSeals();
    window.setTimeout(() => setSavedToast(null), 2400);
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
                Aktiver Raum: <strong>👤 Persönlicher E2EE-Tresor</strong>{' '}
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
              <span>🔑 Persönlicher E2EE-Tresor-Schlüssel (1-TB-Pi & Mobil-Sync)</span>
            </div>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-1">
              Dein Ende-zu-Ende-Passwort für <strong>room:matrixel-privat</strong> auf PC, 1-TB-Pi, AppImage und Android-APK. Anhand der 4-stelligen Prüf-ID (<strong>#XXXX</strong>) siehst du sofort, ob überall exakt dasselbe Passwort aktiv ist.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadPiSeals()}
            className="inline-flex items-center gap-1 rounded-lg border border-black/10 dark:border-white/15 px-2.5 py-1.5 text-xs text-[#475569] dark:text-[#CBD5E1] hover:border-[var(--lumina-accent)]"
            title="Raum-Siegel vom 1-TB-Pi neu prüfen"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>🍓 Pi-Siegel prüfen</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4">
          <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.05] p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                Persönlicher E2EE-Schlüssel ({activeOsUser.emoji} {activeOsUser.name})
              </div>
              <span className="font-mono text-xs font-bold text-emerald-600 dark:text-emerald-300">
                🔑 {personalKeyId || 'Nicht gesetzt'}
              </span>
            </div>
            <div className="relative">
              <input
                type={showPersonalKey ? 'text' : 'password'}
                value={personalKey}
                onChange={(e) => setPersonalKey(e.target.value)}
                placeholder="Nur für deinen eigenen Raum…"
                className="w-full rounded-xl pl-3 pr-9 py-2 text-xs font-mono bg-white/90 dark:bg-black/45 border border-black/12 dark:border-white/15 text-[#1F1F1F] dark:text-white"
              />
              <button
                type="button"
                onClick={() => setShowPersonalKey((v) => !v)}
                title={showPersonalKey ? 'Passwort verbergen' : 'Passwort im Klartext prüfen'}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-md text-[#64748B] hover:text-[#1F1F1F] dark:text-[#94A3B8] dark:hover:text-white"
              >
                {showPersonalKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
            <div
              className={`text-[11px] font-medium ${
                personalPiEval.tone === 'ok'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : personalPiEval.tone === 'err'
                  ? 'text-rose-600 dark:text-rose-400 font-semibold'
                  : personalPiEval.tone === 'warn'
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-[#64748B] dark:text-[#94A3B8]'
              }`}
            >
              {personalPiEval.text}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
            <ShieldCheck className="w-3.5 h-3.5 inline mr-1 text-emerald-500" />
            AES-256-GCM Ende-zu-Ende · Prüf-ID #XXXX ist auf Web, C++20 & 1-TB-Pi identisch.
          </span>
          <div className="flex items-center gap-2">
            {savedToast && (
              <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                ✓ {savedToast}
              </span>
            )}
            {hasMismatch ? (
              <button
                type="button"
                onClick={() => void handleSaveTwoKeys(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white px-4 py-2 text-xs font-semibold"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Trotz Pi-Abweichung neu versiegeln</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleSaveTwoKeys(false)}
                className="rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 text-xs font-semibold"
              >
                E2EE-Schlüssel speichern
              </button>
            )}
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
