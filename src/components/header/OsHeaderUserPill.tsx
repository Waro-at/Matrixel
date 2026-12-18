import React, { useEffect, useRef, useState } from 'react';
import { Power, RotateCcw, ShieldAlert } from 'lucide-react';
import { defaultOsBenutzerDomain } from '../../core/os/OsBenutzerDomain';

export interface OsHeaderUserPillProps {
  onOpenUsersSettings: () => void;
}

export const OsHeaderUserPill: React.FC<OsHeaderUserPillProps> = ({ onOpenUsersSettings }) => {
  const [osState, setOsState] = useState(() => defaultOsBenutzerDomain.gibZustand());
  const [hatLokalenOsServer, setHatLokalenOsServer] = useState(false);
  const [powerMenuOffen, setPowerMenuOffen] = useState(false);
  const [hinweis, setHinweis] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    void defaultOsBenutzerDomain.ladeVomServer().then((st) => {
      setHatLokalenOsServer(Boolean(st.serverVerbunden));
    });
    return defaultOsBenutzerDomain.subscribe(() => {
      const aktuell = defaultOsBenutzerDomain.gibZustand();
      setOsState({ ...aktuell });
      if (aktuell.serverVerbunden) setHatLokalenOsServer(true);
    });
  }, []);

  useEffect(() => {
    if (!powerMenuOffen) return;
    const schliesse = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setPowerMenuOffen(false);
      }
    };
    document.addEventListener('mousedown', schliesse);
    return () => document.removeEventListener('mousedown', schliesse);
  }, [powerMenuOffen]);

  const user = defaultOsBenutzerDomain.gibAktivenBenutzer();
  const isShared = osState.aktiverRaumModus === 'gemeinsam';
  const darfPowerSteuern = hatLokalenOsServer && user.rolle === 'admin';

  const fuehrePowerAktionAus = async (
    aktion: 'restart-service' | 'reboot' | 'poweroff',
    sicherheitsFrage: string
  ) => {
    setPowerMenuOffen(false);
    if (!window.confirm(sicherheitsFrage)) return;
    try {
      const res = await fetch('/api/os/system/power', {
        method: 'POST',
        headers: defaultOsBenutzerDomain.gibAuthHeaders(true),
        body: JSON.stringify({ aktion }),
      });
      const data = (await res.json()) as { nachricht?: string; fehler?: string };
      setHinweis(data.nachricht || data.fehler || 'Wird ausgeführt…');
      window.setTimeout(() => setHinweis(null), 3500);
    } catch {
      setHinweis('Aktion fehlgeschlagen');
      window.setTimeout(() => setHinweis(null), 2500);
    }
  };

  return (
    <div ref={menuRef} className="relative hidden sm:inline-flex items-center">
      <div className="inline-flex items-center rounded-full border border-black/10 dark:border-white/15 bg-black/[0.03] dark:bg-white/[0.05] p-0.5 text-xs">
        <button
          type="button"
          onClick={() =>
            defaultOsBenutzerDomain.setzeRaumModus(isShared ? 'mein-raum' : 'gemeinsam')
          }
          className="px-2 py-1 rounded-full font-semibold hover:bg-[var(--lumina-accent-soft)]/50 transition-colors"
          title={
            isShared
              ? 'Aktuell: 🏠 Gemeinsamer Haus-Raum (Klicken für 👤 Nur mein Raum)'
              : 'Aktuell: 👤 Persönlicher Raum (Klicken für 🏠 Gemeinsam)'
          }
        >
          {isShared ? '🏠' : '👤'}
        </button>
        <button
          type="button"
          onClick={onOpenUsersSettings}
          className="pr-2 pl-1 py-1 rounded-full font-semibold text-[#1F1F1F] dark:text-[#E2E8F0] hover:text-[var(--lumina-accent)] transition-colors truncate max-w-[105px]"
          title="OS-Benutzer & Räume öffnen"
        >
          {user.emoji} {user.name}
        </button>

        {darfPowerSteuern && (
          <button
            type="button"
            onClick={() => setPowerMenuOffen((v) => !v)}
            className="p-1.5 rounded-full text-rose-500 hover:bg-rose-500/15 transition-colors"
            title="Maschine / Matrixel-OS neu starten oder sauber herunterfahren"
          >
            <Power className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {powerMenuOffen && (
        <div className="absolute right-0 top-full mt-2 w-56 rounded-2xl border border-black/12 dark:border-white/15 bg-white dark:bg-[#11161F] shadow-2xl p-1.5 z-50 text-xs space-y-1">
          <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
            ⏻ Matrixel-OS Maschine
          </div>
          <button
            type="button"
            onClick={() =>
              void fuehrePowerAktionAus(
                'restart-service',
                'Matrixel-Hintergrunddienst (matrixel.service) frisch neu starten?'
              )
            }
            className="w-full flex items-center gap-2 rounded-xl px-2.5 py-2 text-left font-medium text-[#1F1F1F] dark:text-white hover:bg-black/5 dark:hover:bg-white/8"
          >
            <RotateCcw className="w-3.5 h-3.5 text-[var(--lumina-accent)]" />
            <span>Matrixel-Dienst neu laden</span>
          </button>
          <button
            type="button"
            onClick={() =>
              void fuehrePowerAktionAus(
                'reboot',
                'Maschine (Raspberry Pi / Linux-PC) jetzt sauber neu starten?'
              )
            }
            className="w-full flex items-center gap-2 rounded-xl px-2.5 py-2 text-left font-medium text-amber-700 dark:text-amber-300 hover:bg-amber-500/10"
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>System neu starten</span>
          </button>
          <button
            type="button"
            onClick={() =>
              void fuehrePowerAktionAus(
                'poweroff',
                'Maschine jetzt sauber herunterfahren und ausschalten?'
              )
            }
            className="w-full flex items-center gap-2 rounded-xl px-2.5 py-2 text-left font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/12"
          >
            <Power className="w-3.5 h-3.5" />
            <span>Sauber herunterfahren</span>
          </button>
        </div>
      )}

      {hinweis && (
        <div className="absolute right-0 top-full mt-2 rounded-xl bg-[#11161F] text-white px-3 py-1.5 text-[11px] font-semibold shadow-lg z-50 whitespace-nowrap">
          {hinweis}
        </div>
      )}
    </div>
  );
};
