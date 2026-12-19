import { MxSelect } from '../../core/ui/MxSelect';
import React, { useEffect, useState } from 'react';
import { FolderLock, Home, Plus, Shield, Trash2, UserCheck, Users } from 'lucide-react';
import {
  defaultOsBenutzerDomain,
  type OsBenutzerRolle,
  type OsRaumModus,
} from '../../core/os/OsBenutzerDomain';
import type { LocalUserProfile } from '../../constants/avatars';

export interface BenutzerUndRaeumeStageProps {
  isLivingRoom: boolean;
  userProfile: LocalUserProfile;
  onUpdateUserProfile: (next: LocalUserProfile) => void;
  onManualSync?: () => void;
}

const ROLLEN_BESCHREIBUNG: Record<OsBenutzerRolle, { titel: string; hinweis: string; badge: string }> = {
  admin: {
    titel: '👑 Admin',
    hinweis: 'Voller Zugriff auf eigenes Konto, 🏠 Gemeinsam, Netzwerk & Maschine',
    badge: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35',
  },
  mitglied: {
    titel: '🏠 Mitglied',
    hinweis: 'Eigener chmod-700-Raum + 🏠 Gemeinsam (keine System-Abschaltung)',
    badge: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35',
  },
  kind: {
    titel: '🌱 Kind / Junior',
    hinweis: 'Geschützter Raum: Kinder-Atelier & Vorlese-KI, kein Terminal/System',
    badge: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/35',
  },
  gast: {
    titel: '👋 Gast',
    hinweis: 'Besucher-Modus ohne Zugriff auf private Räume oder Schlüssel',
    badge: 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/35',
  },
};

export const BenutzerUndRaeumeStage: React.FC<BenutzerUndRaeumeStageProps> = ({
  isLivingRoom,
  userProfile,
  onUpdateUserProfile,
  onManualSync,
}) => {
  const [zustand, setZustand] = useState(() => defaultOsBenutzerDomain.gibZustand());
  const [neuerName, setNeuerName] = useState('');
  const [neuesEmoji, setNeuesEmoji] = useState('🧑‍🚀');
  const [neueRolle, setNeueRolle] = useState<OsBenutzerRolle>('mitglied');
  const [neuePin, setNeuePin] = useState('');
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    void defaultOsBenutzerDomain.ladeVomServer();
    return defaultOsBenutzerDomain.subscribe(() => {
      setZustand({ ...defaultOsBenutzerDomain.gibZustand() });
    });
  }, []);

  const cardShell = isLivingRoom
    ? 'rounded-[28px] bg-white/65 dark:bg-white/[0.045] backdrop-blur-xl border border-white/70 dark:border-white/10 shadow-[0_12px_36px_rgba(15,23,42,0.06)] p-6 space-y-4'
    : 'rounded-2xl bg-white/75 dark:bg-black/35 backdrop-blur-xl border border-[var(--lumina-accent)]/30 shadow-xs p-5 space-y-4';

  const handleRaumWechsel = (modus: OsRaumModus) => {
    defaultOsBenutzerDomain.setzeRaumModus(modus);
    setMeldung({
      ok: true,
      text:
        modus === 'gemeinsam'
          ? '🏠 Gemeinsamer Haus-Raum aktiv (geteilt im Haushalt).'
          : '👤 Persönlicher Raum aktiv – nur deine eigenen Chats & Dateien.',
    });
    onManualSync?.();
  };

  const handleWechsleBenutzer = async (id: string, pinGesetzt: boolean) => {
    let pin: string | undefined;
    if (pinGesetzt) {
      const eingabe = window.prompt('Bitte Benutzer-PIN eingeben:');
      if (eingabe === null) return;
      pin = eingabe;
    }
    const erg = await defaultOsBenutzerDomain.wechsleBenutzer(id, pin, (neuerAnzeigename) => {
      onUpdateUserProfile({ ...userProfile, userName: neuerAnzeigename });
    });
    if (!erg.ok) {
      setMeldung({ ok: false, text: erg.fehler || 'Wechsel fehlgeschlagen.' });
      return;
    }
    setMeldung({ ok: true, text: `Aktiver OS-Benutzer ist jetzt ${defaultOsBenutzerDomain.gibAktivenBenutzer().name}.` });
    onManualSync?.();
  };

  const handleNeuenBenutzerAnlegen = async (e: React.FormEvent) => {
    e.preventDefault();
    const erg = await defaultOsBenutzerDomain.speichereBenutzer({
      name: neuerName,
      emoji: neuesEmoji,
      rolle: neueRolle,
      neuePin: neuePin.trim() ? neuePin.trim() : undefined,
    });
    if (!erg.ok) {
      setMeldung({ ok: false, text: erg.fehler || 'Konnte Benutzer nicht anlegen.' });
      return;
    }
    setNeuerName('');
    setNeuePin('');
    setMeldung({ ok: true, text: 'Benutzer inklusive isoliertem Linux-Ordner (chmod 700) angelegt!' });
  };

  return (
    <div className="space-y-6">
      {/* Karte 1: Raum-Umschalter (Nur das Meine vs. Gemeinsam) */}
      <div className={cardShell}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-base font-bold text-[#1F1F1F] dark:text-white flex items-center gap-2">
              <Home className="w-4 h-4 text-[var(--lumina-accent)]" />
              <span>Aktiver Arbeits- & Sync-Raum</span>
            </div>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">
              Privatsphäre voreinander (nicht nur vor der KI): Bestimme, ob du gerade in deinem
              persönlichen Raum oder im gemeinsamen Familien-/Wohnzimmer-Raum arbeitest.
            </p>
          </div>
          <span className="rounded-lg bg-black/[0.05] dark:bg-white/[0.07] px-2.5 py-1 font-mono text-[11px] text-[#1F1F1F] dark:text-white">
            Sync-Raum: {defaultOsBenutzerDomain.gibEffektivenSyncRaum()}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => handleRaumWechsel('mein-raum')}
            className={`rounded-2xl border p-4 text-left transition-all ${
              zustand.aktiverRaumModus === 'mein-raum'
                ? 'border-emerald-500 bg-emerald-500/12 shadow-sm'
                : 'border-black/10 dark:border-white/12 hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
            }`}
          >
            <div className="text-sm font-bold text-[#1F1F1F] dark:text-white">
              👤 Nur mein Raum ({defaultOsBenutzerDomain.gibAktivenBenutzer().name})
            </div>
            <div className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-1">
              Eigene Chats, eigenes KI-Gedächtnis & eigener Linux-Ordner (chmod 700).
            </div>
          </button>

          <button
            type="button"
            onClick={() => handleRaumWechsel('gemeinsam')}
            className={`rounded-2xl border p-4 text-left transition-all ${
              zustand.aktiverRaumModus === 'gemeinsam'
                ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)]/40 shadow-sm'
                : 'border-black/10 dark:border-white/12 hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
            }`}
          >
            <div className="text-sm font-bold text-[#1F1F1F] dark:text-white">
              🏠 Gemeinsam (Wohnzimmer & Haus)
            </div>
            <div className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-1">
              Geteilter Raum für gemeinsame Projekte, Pinwand & Familien-Gespräche.
            </div>
          </button>
        </div>

        {meldung && (
          <div
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold ${
              meldung.ok
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
            }`}
          >
            {meldung.text}
          </div>
        )}
      </div>

      {/* Karte 2: OS-Benutzerkonten & physische Linux-Ordner */}
      <div className={cardShell}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-base font-bold text-[#1F1F1F] dark:text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-[var(--lumina-accent)]" />
              <span>Matrixel-OS Benutzer & Linux-Trennung</span>
            </div>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">
              {zustand.serverVerbunden
                ? `Live verbunden mit Linux-SSD (${zustand.basisHeimatPfad}/users/<id> · chmod 700)`
                : 'Autarker App-/Demo-Modus aktiv (verbindet sich am PC/Raspberry automatisch mit chmod-700-Ordnern)'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {zustand.benutzer.map((b) => {
            const aktiv = b.id === zustand.aktiverBenutzerId;
            const meta = ROLLEN_BESCHREIBUNG[b.rolle];
            return (
              <div
                key={b.id}
                className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 ${
                  aktiv
                    ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)]/30'
                    : 'border-black/10 dark:border-white/12 bg-white/45 dark:bg-white/[0.02]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-sm font-bold text-[#1F1F1F] dark:text-white flex items-center gap-2">
                      <span className="text-lg">{b.emoji}</span>
                      <span>{b.name}</span>
                      {b.pinGesetzt && <Shield className="w-3.5 h-3.5 text-amber-500" />}
                    </div>
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${meta.badge}`}>
                      {meta.titel}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] mt-1">{meta.hinweis}</p>
                  <div className="mt-2 flex items-center gap-1.5 text-[10px] font-mono text-[#475569] dark:text-[#94A3B8] truncate">
                    <FolderLock className="w-3.5 h-3.5 shrink-0 text-emerald-500" />
                    <span className="truncate">{b.linuxPfad || `~/Matrixel-Heimat/users/${b.id}`}</span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  {aktiv ? (
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                      <UserCheck className="w-4 h-4" /> Aktiv angemeldet
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleWechsleBenutzer(b.id, b.pinGesetzt)}
                      className="rounded-xl bg-[var(--lumina-accent)] text-white px-3 py-1.5 text-xs font-semibold"
                    >
                      Zu {b.name} wechseln
                    </button>
                  )}

                  {b.id !== 'walter' && !aktiv && (
                    <button
                      type="button"
                      onClick={() => void defaultOsBenutzerDomain.loescheBenutzer(b.id)}
                      className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10"
                      title="Benutzerkonto entfernen"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Karte 3: Neuen Haus-Benutzer anlegen */}
      <form onSubmit={handleNeuenBenutzerAnlegen} className={cardShell}>
        <div className="text-sm font-bold text-[#1F1F1F] dark:text-white flex items-center gap-2">
          <Plus className="w-4 h-4 text-[var(--lumina-accent)]" />
          <span>Neuen Benutzer & isolierten Linux-Raum anlegen</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
          <input
            type="text"
            value={neuesEmoji}
            onChange={(e) => setNeuesEmoji(e.target.value)}
            maxLength={4}
            className="rounded-xl px-3 py-2 text-center text-base bg-white/85 dark:bg-black/40 border border-black/12 dark:border-white/15"
            title="Symbol / Emoji"
          />
          <input
            type="text"
            value={neuerName}
            onChange={(e) => setNeuerName(e.target.value)}
            placeholder="Name (z. B. Merlin)"
            required
            className="rounded-xl px-3 py-2 text-xs bg-white/85 dark:bg-black/40 border border-black/12 dark:border-white/15 text-[#1F1F1F] dark:text-white"
          />
          <MxSelect
            value={neueRolle}
            onChange={(val) => setNeueRolle(val as OsBenutzerRolle)}
            width="anchor"
            options={[
              { value: 'admin', label: '👑 Admin' },
              { value: 'mitglied', label: '🏠 Mitglied' },
              { value: 'kind', label: '🌱 Kind / Junior' },
              { value: 'gast', label: '👋 Gast' },
            ]}
          />
          <input
            type="password"
            value={neuePin}
            onChange={(e) => setNeuePin(e.target.value)}
            placeholder="Optionale PIN"
            className="rounded-xl px-3 py-2 text-xs bg-white/85 dark:bg-black/40 border border-black/12 dark:border-white/15 text-[#1F1F1F] dark:text-white"
          />
        </div>
        <button
          type="submit"
          style={{ borderRadius: "var(--mx-radius-btn, 12px)" }} className="mx-btn-primary bg-[var(--lumina-accent)] text-[var(--mx-btn-primary-fg,var(--lumina-accent-fg,#ffffff))] px-4 py-2 text-xs font-semibold cursor-pointer"
        >
          Benutzer + chmod-700-Raum erstellen
        </button>
      </form>
    </div>
  );
};
