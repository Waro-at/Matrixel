import React, { useEffect, useState } from 'react';
import {
  Activity,
  Check,
  Cloud,
  Copy,
  Cpu,
  Globe,
  HardDrive,
  RefreshCw,
  Server,
  Share2,
  Terminal,
  Wifi,
} from 'lucide-react';
import {
  defaultVerbindungenNetzwerkDomain,
  type MatrixelNetzwerkZustand,
  type MatrixelSyncModus,
  type SyncProvider,
  type VerbindungsPruefErgebnis,
} from '../../core/settings/VerbindungenNetzwerkDomain';
import type { CloudUser } from '../../types/chat';
import {
  registerWithSupabaseEmailPassword,
  signInWithSupabaseEmailPassword,
  testSupabaseConnection,
} from '../../supabase';

export interface VerbindungenNetzwerkStageProps {
  isLivingRoom: boolean;
  cloudUser: CloudUser | null;
  cloudSyncStatus: string;
  cloudSyncError: string | null;
  firebaseAvailable: boolean;
  onChangeSyncProvider: (provider: SyncProvider) => void;
  onManualSync?: () => void;
  onSignInGoogle: () => void;
  onSignOutGoogle: () => void;
  onApplyOllamaUrl?: (ollamaUrl: string) => void;
}

const MODUS_KARTEN: ReadonlyArray<{
  id: MatrixelSyncModus;
  emoji: string;
  titel: string;
  untertitel: string;
}> = [
  {
    id: 'heim-server',
    emoji: '🍓',
    titel: 'Matrixel Heim-Server',
    untertitel: 'Eigener Raspberry Pi / Linux-Server im WLAN',
  },
  {
    id: 'tailscale',
    emoji: '🌍',
    titel: 'Tailscale (Unterwegs)',
    untertitel: 'Privat verschlüsselt zum Heim-Server von überall',
  },
  {
    id: 'supabase-cloud',
    emoji: '⚡',
    titel: 'Supabase Cloud',
    untertitel: 'Externes Supabase-Projekt (getrennt gespeichert)',
  },
  {
    id: 'firebase-cloud',
    emoji: '☁️',
    titel: 'Google / Firebase',
    untertitel: 'Externer Cloud-Account',
  },
  {
    id: 'lokal',
    emoji: '📴',
    titel: 'Nur lokal',
    untertitel: 'Kein Netzwerk-Sync · 100 % auf diesem Gerät',
  },
];

export const VerbindungenNetzwerkStage: React.FC<VerbindungenNetzwerkStageProps> = ({
  isLivingRoom,
  cloudUser,
  cloudSyncStatus,
  cloudSyncError,
  firebaseAvailable,
  onChangeSyncProvider,
  onManualSync,
  onSignInGoogle,
  onSignOutGoogle,
  onApplyOllamaUrl,
}) => {
  const [zustand, setZustand] = useState<MatrixelNetzwerkZustand>(() =>
    defaultVerbindungenNetzwerkDomain.ladeZustand()
  );
  const [pruefStatus, setPruefStatus] = useState<VerbindungsPruefErgebnis | null>(null);
  const [prueftGerade, setPrueftGerade] = useState(false);
  const [kopiertHinweis, setKopiertHinweis] = useState<string | null>(null);
  const [kopplungsEingabe, setKopplungsEingabe] = useState('');
  const [kopplungsFeedback, setKopplungsFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  // Getrennte Supabase-Cloud-Login-Felder (nur für echte externe Supabase-Cloud!)
  const [supaEmail, setSupaEmail] = useState('');
  const [supaPasswort, setSupaPasswort] = useState('');
  const [supaFeedback, setSupaFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    return defaultVerbindungenNetzwerkDomain.subscribe(() => {
      setZustand(defaultVerbindungenNetzwerkDomain.ladeZustand());
    });
  }, []);

  const kartenStil = isLivingRoom
    ? 'rounded-[28px] bg-white/70 dark:bg-white/[0.05] backdrop-blur-xl border border-white/75 dark:border-white/10 shadow-[0_12px_36px_rgba(15,23,42,0.06)] p-5 sm:p-6 space-y-4'
    : 'rounded-2xl bg-white/75 dark:bg-black/35 backdrop-blur-xl border border-[var(--lumina-accent)]/30 shadow-xs p-5 space-y-4 font-mono';

  const inputStil =
    'w-full rounded-xl px-3.5 py-2.5 text-sm bg-white/90 dark:bg-black/40 border border-black/12 dark:border-white/15 text-[#1F1F1F] dark:text-white outline-none focus:border-[var(--lumina-accent)]';

  const aktiviereModus = (modus: MatrixelSyncModus) => {
    const neu = defaultVerbindungenNetzwerkDomain.speichereUndAktiviere(
      { aktiverModus: modus },
      onChangeSyncProvider
    );
    setZustand(neu);
    setPruefStatus(null);
    if (modus === 'heim-server') {
      void testeEndpunkt(neu.heimServerUrl);
    } else if (modus === 'tailscale' && neu.tailscaleUrl) {
      void testeEndpunkt(neu.tailscaleUrl);
    }
  };

  const speichereUndTeste = async (zielUrl?: string) => {
    const neu = defaultVerbindungenNetzwerkDomain.speichereUndAktiviere(
      zustand,
      onChangeSyncProvider
    );
    setZustand(neu);
    if (neu.aktiverModus === 'heim-server' && neu.tailscaleUrl) {
      setPrueftGerade(true);
      const best = await defaultVerbindungenNetzwerkDomain.waehleBesteHeimOderUnterwegsRoute(neu);
      setPrueftGerade(false);
      if (best.kanal === 'heim') {
        setPruefStatus({
          ok: true,
          latenzMs: best.latenzMs,
          nachricht: `🏠 Heim-WLAN aktiv (${best.aktiveUrl} · ${best.latenzMs} ms) + 🌍 Unterwegs-Fallback bereit`,
        });
      } else if (best.kanal === 'unterwegs') {
        setPruefStatus({
          ok: true,
          latenzMs: best.latenzMs,
          nachricht: `🌍 Unterwegs-Fallback via Tailscale aktiv (${best.aktiveUrl} · ${best.latenzMs} ms)`,
        });
      } else if (zielUrl) {
        await testeEndpunkt(zielUrl);
      }
    } else if (zielUrl) {
      await testeEndpunkt(zielUrl);
    }
    onManualSync?.();
  };

  const testeEndpunkt = async (url: string) => {
    setPrueftGerade(true);
    const res = await defaultVerbindungenNetzwerkDomain.pruefeHttpEndpunkt(url);
    setPruefStatus(res);
    setPrueftGerade(false);
  };

  const kopiereHausPaket = async () => {
    defaultVerbindungenNetzwerkDomain.speichereUndAktiviere(zustand, onChangeSyncProvider);
    const code = defaultVerbindungenNetzwerkDomain.erzeugeKopplungsPaket();
    try {
      await navigator.clipboard.writeText(code);
      setKopiertHinweis('Kopplungs-Code in Zwischenablage kopiert!');
      window.setTimeout(() => setKopiertHinweis(null), 3000);
    } catch {
      setKopplungsEingabe(code);
      setKopiertHinweis('Code unten im Feld bereit zum Kopieren!');
    }
  };

  const uebernehmeHausPaket = () => {
    const erg = defaultVerbindungenNetzwerkDomain.importiereKopplungsPaket(
      kopplungsEingabe,
      onChangeSyncProvider
    );
    setKopplungsFeedback({ ok: erg.ok, text: erg.nachricht });
    if (erg.ok) {
      const frisch = defaultVerbindungenNetzwerkDomain.ladeZustand();
      setZustand(frisch);
      setKopplungsEingabe('');
      void testeEndpunkt(
        frisch.aktiverModus === 'tailscale' && frisch.tailscaleUrl
          ? frisch.tailscaleUrl
          : frisch.heimServerUrl
      );
      onManualSync?.();
    }
  };

  return (
    <div data-hebamme-spot="set-network-overview" className="space-y-6">
      {/* 1. Haupt-Umschalter: 5 strikt getrennte Sync-Wege */}
      <div className={kartenStil}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base sm:text-lg font-semibold text-[#1F1F1F] dark:text-white flex items-center gap-2">
              <Globe className="w-5 h-5 text-[var(--lumina-accent)]" />
              <span>Verbindungen & Netzwerk (Single Source of Truth)</span>
            </h3>
            <p className="text-xs sm:text-sm text-[#5F6368] dark:text-[#94A3B8] mt-0.5">
              Jeder Verbindungsweg merkt sich seine eigene Adresse getrennt – kein Überschreiben beim Umschalten.
            </p>
          </div>

          {onManualSync && zustand.aktiverModus !== 'lokal' && (
            <button
              type="button"
              onClick={onManualSync}
              disabled={cloudSyncStatus === 'syncing'}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--lumina-accent)] text-white px-3.5 py-2 text-xs font-semibold hover:opacity-95 disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${cloudSyncStatus === 'syncing' ? 'animate-spin' : ''}`}
              />
              <span>Jetzt synchronisieren</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3 pt-1">
          {MODUS_KARTEN.map((karte) => {
            const aktiv = zustand.aktiverModus === karte.id;
            return (
              <button
                key={karte.id}
                type="button"
                onClick={() => aktiviereModus(karte.id)}
                className={`rounded-2xl border p-3.5 text-left transition-all ${
                  aktiv
                    ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)]/50 shadow-sm ring-1 ring-[var(--lumina-accent)]/40'
                    : 'border-black/10 dark:border-white/12 bg-white/45 dark:bg-white/[0.03] hover:bg-white/75 dark:hover:bg-white/[0.07]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-lg">{karte.emoji}</span>
                  {aktiv && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-500/40 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                      AKTIV
                    </span>
                  )}
                </div>
                <div className="text-xs sm:text-sm font-semibold text-[#1F1F1F] dark:text-white mt-2">
                  {karte.titel}
                </div>
                <div className="text-[11px] text-[#5F6368] dark:text-[#94A3B8] mt-0.5 leading-snug">
                  {karte.untertitel}
                </div>
              </button>
            );
          })}
        </div>

        {cloudSyncError && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
            Sync-Hinweis: {cloudSyncError}
          </div>
        )}
      </div>

      {/* 2A. 🍓 MATRIXEL HEIM-SERVER (Raspberry Pi / Linux im WLAN) */}
      {zustand.aktiverModus === 'heim-server' && (
        <div className={kartenStil}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm sm:text-base font-semibold text-[#1F1F1F] dark:text-white flex items-center gap-2">
                <Server className="w-4 h-4 text-emerald-500" />
                <span>🍓 Matrixel Heim-Server im WLAN (ohne Fremd-Cloud!)</span>
              </h4>
              <p className="text-xs text-[#5F6368] dark:text-[#94A3B8] mt-0.5">
                Verbindet PC, Raspberry Pi & Tablet direkt über euer eigenes Heimnetz. Gleicher Haus-Raum = gemeinsamer Live-Sync!
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setZustand((prev) => ({
                  ...prev,
                  heimServerUrl: 'http://192.168.0.145:3000',
                  tailscaleUrl: 'http://100.122.208.56:3000',
                  autoRoamingTailscale: true,
                  raspberrySshZiel: 'matrixel@192.168.0.145',
                  heimRaumName: prev.heimRaumName || 'waro-heimat',
                }))
              }
              className="rounded-xl border border-emerald-500/35 bg-emerald-500/12 px-3 py-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-500/20"
            >
              🍓+🌍 1-TB-Pi Heim & Unterwegs-Fallback setzen
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="space-y-1.5 block">
              <span className="text-xs font-semibold text-[#334155] dark:text-[#CBD5E1]">
                🏠 1. Heim-Adresse (Primär / schnelles Heim-WLAN)
              </span>
              <input
                type="url"
                value={zustand.heimServerUrl}
                onChange={(e) => setZustand({ ...zustand, heimServerUrl: e.target.value })}
                placeholder="http://192.168.0.145:3000"
                className={inputStil}
              />
            </label>

            <label className="space-y-1.5 block">
              <span className="text-xs font-semibold text-[#334155] dark:text-[#CBD5E1]">
                🌍 2. Unterwegs-Adresse (Automatischer Fallback / Tailscale)
              </span>
              <input
                type="url"
                value={zustand.tailscaleUrl}
                onChange={(e) =>
                  setZustand({ ...zustand, tailscaleUrl: e.target.value, autoRoamingTailscale: true })
                }
                placeholder="http://100.122.208.56:3000"
                className={inputStil}
              />
            </label>

            <label className="space-y-1.5 block">
              <span className="text-xs font-semibold text-[#334155] dark:text-[#CBD5E1]">
                Gemeinsamer Haus-Raum (mind. 4 Zeichen, auf PC & Tablet gleich!)
              </span>
              <input
                type="text"
                value={zustand.heimRaumName}
                onChange={(e) => setZustand({ ...zustand, heimRaumName: e.target.value })}
                placeholder="waro-heimat"
                className={inputStil}
              />
            </label>

            <label className="space-y-1.5 block">
              <span className="text-xs font-semibold text-[#334155] dark:text-[#CBD5E1]">
                Mein Benutzername am Heim-Server (optional, z. B. walter / romana)
              </span>
              <input
                type="text"
                value={zustand.heimBenutzerName}
                onChange={(e) => setZustand({ ...zustand, heimBenutzerName: e.target.value })}
                placeholder="walter oder romana"
                className={inputStil}
              />
            </label>

            <label className="space-y-1.5 block">
              <span className="text-xs font-semibold text-[#334155] dark:text-[#CBD5E1]">
                Heim-Tresor-Schlüssel / Server-Passwort
              </span>
              <input
                type="password"
                value={zustand.heimServerSchluessel}
                onChange={(e) =>
                  setZustand({ ...zustand, heimServerSchluessel: e.target.value })
                }
                placeholder="matrixel-home-raspberry-pi-vault-key"
                className={inputStil}
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => void speichereUndTeste(zustand.heimServerUrl)}
              disabled={prueftGerade}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 text-white px-4 py-2.5 text-xs sm:text-sm font-semibold hover:bg-emerald-500 disabled:opacity-50"
            >
              <Activity className="w-4 h-4" />
              <span>
                {prueftGerade
                  ? 'Prüfe Matrixel-Server…'
                  : 'Speichern, Verbinden & Live-Test starten'}
              </span>
            </button>

            {pruefStatus && (
              <div
                className={`rounded-xl px-3.5 py-2 text-xs font-semibold border ${
                  pruefStatus.ok
                    ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-800 dark:text-emerald-300'
                    : 'bg-rose-500/15 border-rose-500/35 text-rose-800 dark:text-rose-300'
                }`}
              >
                {pruefStatus.ok ? '🟢 ' : '🔴 '}
                {pruefStatus.nachricht}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2B. 🌍 TAILSCALE (Unterwegs-IP getrennt gespeichert!) */}
      {zustand.aktiverModus === 'tailscale' && (
        <div className={kartenStil}>
          <div>
            <h4 className="text-sm sm:text-base font-semibold text-[#1F1F1F] dark:text-white flex items-center gap-2">
              <Wifi className="w-4 h-4 text-sky-500" />
              <span>🌍 Tailscale-Verbindung (Dein Heim-Server von unterwegs)</span>
            </h4>
            <p className="text-xs text-[#5F6368] dark:text-[#94A3B8] mt-0.5">
              Speichert deine `100.x.y.z`-Tailscale-IP komplett getrennt von der WLAN-IP `192.168.0.145`.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="space-y-1.5 block">
              <span className="text-xs font-semibold text-[#334155] dark:text-[#CBD5E1]">
                Tailscale-Adresse deines Raspberry Pi (inkl. :3000)
              </span>
              <input
                type="url"
                value={zustand.tailscaleUrl}
                onChange={(e) => setZustand({ ...zustand, tailscaleUrl: e.target.value })}
                placeholder="http://100.x.y.z:3000"
                className={inputStil}
              />
            </label>

            <label className="space-y-1.5 block">
              <span className="text-xs font-semibold text-[#334155] dark:text-[#CBD5E1]">
                Gemeinsamer Haus-Raum
              </span>
              <input
                type="text"
                value={zustand.heimRaumName}
                onChange={(e) => setZustand({ ...zustand, heimRaumName: e.target.value })}
                placeholder="waro-heimat"
                className={inputStil}
              />
            </label>
          </div>

          <label className="flex items-center gap-2.5 text-xs sm:text-sm text-[#1F1F1F] dark:text-[#E2E8F0] cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={zustand.autoRoamingTailscale}
              onChange={(e) =>
                setZustand({ ...zustand, autoRoamingTailscale: e.target.checked })
              }
              className="rounded border-black/20"
            />
            <span>
              🚗 <strong>Auto-Roaming:</strong> Daheim automatisch schnelles WLAN (`{zustand.heimServerUrl}`) nutzen und unterwegs auf Tailscale wechseln
            </span>
          </label>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => void speichereUndTeste(zustand.tailscaleUrl)}
              disabled={prueftGerade}
              className="inline-flex items-center gap-2 rounded-xl bg-sky-600 text-white px-4 py-2.5 text-xs sm:text-sm font-semibold hover:bg-sky-500 disabled:opacity-50"
            >
              <Activity className="w-4 h-4" />
              <span>Tailscale speichern & Verbindung testen</span>
            </button>

            {pruefStatus && (
              <div
                className={`rounded-xl px-3.5 py-2 text-xs font-semibold border ${
                  pruefStatus.ok
                    ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-800 dark:text-emerald-300'
                    : 'bg-rose-500/15 border-rose-500/35 text-rose-800 dark:text-rose-300'
                }`}
              >
                {pruefStatus.ok ? '🟢 ' : '🔴 '}
                {pruefStatus.nachricht}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2C. ⚡ SUPABASE CLOUD (100 % getrennt vom Raspberry Pi!) */}
      {zustand.aktiverModus === 'supabase-cloud' && (
        <div className={kartenStil}>
          <div>
            <h4 className="text-sm sm:text-base font-semibold text-[#1F1F1F] dark:text-white">
              ⚡ Externe Supabase-Cloud (getrennt vom Heim-Server)
            </h4>
            <p className="text-xs text-[#5F6368] dark:text-[#94A3B8] mt-0.5">
              Nur für externe `https://xyz.supabase.co`-Projekte. Deine Raspberry-Pi-IP bleibt unberührt gespeichert!
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="space-y-1.5 block">
              <span className="text-xs font-semibold">Supabase Projekt-URL</span>
              <input
                type="url"
                value={zustand.supabaseCloudUrl}
                onChange={(e) => setZustand({ ...zustand, supabaseCloudUrl: e.target.value })}
                placeholder="https://xyzcompany.supabase.co"
                className={inputStil}
              />
            </label>
            <label className="space-y-1.5 block">
              <span className="text-xs font-semibold">Supabase Public Anon Key</span>
              <input
                type="password"
                value={zustand.supabaseCloudAnonKey}
                onChange={(e) =>
                  setZustand({ ...zustand, supabaseCloudAnonKey: e.target.value })
                }
                placeholder="eyJhbGciOi..."
                className={inputStil}
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={async () => {
                defaultVerbindungenNetzwerkDomain.speichereUndAktiviere(
                  zustand,
                  onChangeSyncProvider
                );
                const res = await testSupabaseConnection();
                setSupaFeedback({ ok: res.ok, text: res.message });
              }}
              className="rounded-xl bg-[var(--lumina-accent)] text-white px-4 py-2 text-xs font-semibold"
            >
              Supabase-Projekt speichern & testen
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-black/10 dark:border-white/10">
            <input
              type="email"
              value={supaEmail}
              onChange={(e) => setSupaEmail(e.target.value)}
              placeholder="Supabase E-Mail-Adresse"
              className={inputStil}
            />
            <input
              type="password"
              value={supaPasswort}
              onChange={(e) => setSupaPasswort(e.target.value)}
              placeholder="Supabase Passwort"
              className={inputStil}
            />
            <div className="flex flex-wrap gap-2 md:col-span-2">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await signInWithSupabaseEmailPassword(supaEmail, supaPasswort);
                    setSupaFeedback({ ok: true, text: 'Anmeldung erfolgreich!' });
                  } catch (err: unknown) {
                    setSupaFeedback({
                      ok: false,
                      text: err instanceof Error ? err.message : 'Anmeldung fehlgeschlagen.',
                    });
                  }
                }}
                className="rounded-xl border border-black/15 dark:border-white/15 px-3.5 py-2 text-xs font-semibold"
              >
                Anmelden
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await registerWithSupabaseEmailPassword(supaEmail, supaPasswort);
                    setSupaFeedback({ ok: true, text: 'Konto registriert!' });
                  } catch (err: unknown) {
                    setSupaFeedback({
                      ok: false,
                      text: err instanceof Error ? err.message : 'Registrierung fehlgeschlagen.',
                    });
                  }
                }}
                className="rounded-xl border border-black/15 dark:border-white/15 px-3.5 py-2 text-xs font-semibold"
              >
                Neu registrieren
              </button>
            </div>
          </div>

          {supaFeedback && (
            <div
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold ${
                supaFeedback.ok
                  ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
                  : 'bg-rose-500/15 text-rose-800 dark:text-rose-300'
              }`}
            >
              {supaFeedback.text}
            </div>
          )}
        </div>
      )}

      {/* 2D. ☁️ GOOGLE / FIREBASE CLOUD */}
      {zustand.aktiverModus === 'firebase-cloud' && (
        <div className={kartenStil}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="text-sm sm:text-base font-semibold text-[#1F1F1F] dark:text-white flex items-center gap-2">
                <Cloud className="w-4 h-4 text-sky-500" />
                <span>☁️ Google / Firebase Cloud-Konto</span>
              </h4>
              <p className="text-xs text-[#5F6368] dark:text-[#94A3B8] mt-0.5">
                {cloudUser?.email
                  ? `Angemeldet als ${cloudUser.email}`
                  : firebaseAvailable
                  ? 'Nicht angemeldet'
                  : 'Firebase ist in dieser Instanz nicht hinterlegt.'}
              </p>
            </div>
            {cloudUser ? (
              <button
                type="button"
                onClick={onSignOutGoogle}
                className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300"
              >
                Abmelden
              </button>
            ) : (
              <button
                type="button"
                onClick={onSignInGoogle}
                className="rounded-xl bg-[var(--lumina-accent)] text-white px-4 py-2 text-xs font-semibold"
              >
                Mit Konto anmelden
              </button>
            )}
          </div>
        </div>
      )}

      {/* 3. 📲 1-KLICK GERÄTE-KOPPLUNG (Für Romanas Tablet / Handy ohne IP-Tippen!) */}
      <div className={kartenStil}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="text-sm sm:text-base font-semibold text-[#1F1F1F] dark:text-white flex items-center gap-2">
              <Share2 className="w-4 h-4 text-[var(--lumina-accent)]" />
              <span>📲 Weiteres Gerät in 1 Sekunde ins Haus holen</span>
            </h4>
            <p className="text-xs text-[#5F6368] dark:text-[#94A3B8] mt-0.5">
              Kopiert WLAN-IP, Tailscale-IP, Haus-Raum & Haus-KI als kompakten Code – auf Tablet/Handy einfügen, fertig!
            </p>
          </div>
          <button
            type="button"
            onClick={() => void kopiereHausPaket()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--lumina-accent)]/45 bg-[var(--lumina-accent-soft)]/40 px-3.5 py-2 text-xs font-semibold text-[#1F1F1F] dark:text-white hover:opacity-90"
          >
            {kopiertHinweis ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{kopiertHinweis || 'Haus-Kopplungscode kopieren'}</span>
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={kopplungsEingabe}
            onChange={(e) => setKopplungsEingabe(e.target.value)}
            placeholder="MX-HAUS-1:… hier auf Tablet/PC einfügen"
            className={inputStil}
          />
          <button
            type="button"
            onClick={uebernehmeHausPaket}
            disabled={!kopplungsEingabe.trim()}
            className="shrink-0 rounded-xl bg-[var(--lumina-accent)] text-white px-4 py-2.5 text-xs font-semibold disabled:opacity-40"
          >
            Code übernehmen
          </button>
        </div>

        {kopplungsFeedback && (
          <div
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold ${
              kopplungsFeedback.ok
                ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
                : 'bg-rose-500/15 text-rose-800 dark:text-rose-300'
            }`}
          >
            {kopplungsFeedback.text}
          </div>
        )}
      </div>

      {/* 4. 🔌 HAUS-HARDWARE-BRÜCKEN (Raspberry-SSH & Haus-Ollama-KI im WLAN) */}
      <div className={kartenStil}>
        <div>
          <h4 className="text-sm sm:text-base font-semibold text-[#1F1F1F] dark:text-white flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-amber-500" />
            <span>🔌 Haus-Hardware-Brücken (SSH & gemeinsame Haus-Grafikkarte)</span>
          </h4>
          <p className="text-xs text-[#5F6368] dark:text-[#94A3B8] mt-0.5">
            Zentrale Adressen für Terminal-Brücke und lokale Ollama-KIs im Heimnetz.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="space-y-1.5 block">
            <span className="text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] flex items-center gap-1.5">
              <Terminal className="w-3.5 h-3.5 text-emerald-500" />
              <span>Raspberry-Pi SSH-Ziel (für Terminal-Brücke)</span>
            </span>
            <input
              type="text"
              value={zustand.raspberrySshZiel}
              onChange={(e) => setZustand({ ...zustand, raspberrySshZiel: e.target.value })}
              placeholder="matrixel@192.168.0.145"
              className={inputStil}
            />
          </label>

          <label className="space-y-1.5 block">
            <span className="text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 text-purple-500" />
              <span>Haus-KI-Server (Ollama-IP im WLAN, z. B. PC mit GPU)</span>
            </span>
            <div className="flex gap-2">
              <input
                type="url"
                value={zustand.hausOllamaUrl}
                onChange={(e) => setZustand({ ...zustand, hausOllamaUrl: e.target.value })}
                placeholder="http://127.0.0.1:11434"
                className={inputStil}
              />
              {onApplyOllamaUrl && (
                <button
                  type="button"
                  onClick={() => {
                    defaultVerbindungenNetzwerkDomain.speichereUndAktiviere(
                      zustand,
                      onChangeSyncProvider
                    );
                    onApplyOllamaUrl(zustand.hausOllamaUrl);
                  }}
                  className="shrink-0 rounded-xl border border-black/15 dark:border-white/15 px-3 py-2 text-xs font-semibold hover:bg-black/5 dark:hover:bg-white/10"
                >
                  Übernehmen
                </button>
              )}
            </div>
          </label>
        </div>
      </div>
    </div>
  );
};
