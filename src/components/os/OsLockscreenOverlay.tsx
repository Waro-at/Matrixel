import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Lock, Moon, Unlock } from 'lucide-react';
import { defaultOsBenutzerDomain, type OsClientBenutzer } from '../../core/os/OsBenutzerDomain';
import { defaultOsHardwareClient } from '../../core/os/OsHardwareClient';

/**
 * Vollbild-Kiosk-Sperrbildschirm & schneller Wohnzimmer-Benutzerwechsel fuer Matrixel-OS.
 * Nutzt zu 100 % die aktiven Matrixel-Design-Variablen.
 */
export const OsLockscreenOverlay: React.FC = () => {
  const [gesperrt, setGesperrt] = useState(() => defaultOsHardwareClient.istBildschirmGesperrt());
  const [osState, setOsState] = useState(() => defaultOsBenutzerDomain.gibZustand());
  const [gewaehlterUser, setGewaehlterUser] = useState<OsClientBenutzer>(() =>
    defaultOsBenutzerDomain.gibAktivenBenutzer()
  );
  const [pinEingabe, setPinEingabe] = useState('');
  const [fehler, setFehler] = useState<string | null>(null);
  const [uhrzeit, setUhrzeit] = useState(() => new Date());

  useEffect(() => {
    const unsubHw = defaultOsHardwareClient.subscribe(() => {
      const neuGesperrt = defaultOsHardwareClient.istBildschirmGesperrt();
      setGesperrt(neuGesperrt);
      if (neuGesperrt) {
        setGewaehlterUser(defaultOsBenutzerDomain.gibAktivenBenutzer());
        setPinEingabe('');
        setFehler(null);
      }
    });
    const unsubUser = defaultOsBenutzerDomain.subscribe(() => {
      setOsState({ ...defaultOsBenutzerDomain.gibZustand() });
    });
    return () => {
      unsubHw();
      unsubUser();
    };
  }, []);

  useEffect(() => {
    if (!gesperrt) return;
    const t = window.setInterval(() => setUhrzeit(new Date()), 10_000);
    return () => window.clearInterval(t);
  }, [gesperrt]);

  if (!gesperrt || typeof document === 'undefined') return null;

  const versucheEntsperren = async (ziel: OsClientBenutzer, pin?: string) => {
    setFehler(null);
    const erg = await defaultOsHardwareClient.entsperreMitBenutzer(ziel.id, pin);
    if (!erg.ok) {
      setFehler(erg.fehler || 'PIN nicht korrekt.');
      setPinEingabe('');
    }
  };

  const waehleBenutzerKarte = (b: OsClientBenutzer) => {
    setGewaehlterUser(b);
    setPinEingabe('');
    setFehler(null);
    if (!b.pinGesetzt) {
      void versucheEntsperren(b);
    }
  };

  return createPortal(
    <div
      style={{
        background: 'var(--mx-app-bg, #0b1120)',
        color: 'var(--mx-text, #f8fafc)',
      }}
      className="fixed inset-0 z-[9999] flex flex-col items-center justify-center p-6 select-none backdrop-blur-xl"
    >
      <div className="max-w-xl w-full flex flex-col items-center text-center space-y-6">
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold border border-[var(--mx-card-border,rgba(255,255,255,0.14))] bg-[var(--mx-surface,rgba(15,23,42,0.75))]">
          <Lock className="w-3.5 h-3.5 text-[var(--lumina-accent)]" />
          <span>Matrixel-OS gesperrt</span>
        </div>

        <div>
          <div className="text-6xl sm:text-7xl font-bold tracking-tight tabular-nums">
            {uhrzeit.toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit' })}
          </div>
          <div className="mt-1 text-sm opacity-75">
            {uhrzeit.toLocaleDateString('de-AT', {
              weekday: 'long',
              day: '2-digit',
              month: 'long',
              year: 'numeric',
            })}
          </div>
        </div>

        <div className="w-full grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2">
          {osState.benutzer.map((b) => {
            const istAktiv = gewaehlterUser.id === b.id;
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => waehleBenutzerKarte(b)}
                style={{
                  background: 'var(--mx-surface, rgba(30,41,59,0.75))',
                  borderColor: istAktiv
                    ? 'var(--lumina-accent)'
                    : 'var(--mx-card-border, rgba(255,255,255,0.12))',
                }}
                className="flex flex-col items-center gap-1.5 rounded-2xl border-2 p-4 transition-all hover:scale-[1.02]"
              >
                <span className="text-3xl">{b.emoji}</span>
                <span className="font-semibold text-sm truncate max-w-full">{b.name}</span>
                <span className="text-[11px] opacity-65">
                  {b.pinGesetzt ? '🔒 PIN geschützt' : 'Antippen zum Öffnen'}
                </span>
              </button>
            );
          })}
        </div>

        {gewaehlterUser.pinGesetzt && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void versucheEntsperren(gewaehlterUser, pinEingabe);
            }}
            style={{
              background: 'var(--mx-surface, rgba(30,41,59,0.85))',
              borderColor: 'var(--mx-card-border, rgba(255,255,255,0.14))',
            }}
            className="w-full max-w-xs rounded-2xl border p-4 space-y-3"
          >
            <div className="text-xs font-semibold">
              PIN für {gewaehlterUser.emoji} {gewaehlterUser.name} eingeben
            </div>
            <input
              type="password"
              inputMode="numeric"
              autoFocus
              value={pinEingabe}
              onChange={(e) => setPinEingabe(e.target.value)}
              placeholder="••••"
              style={{
                background: 'var(--mx-input-bg, rgba(15,23,42,0.6))',
                borderColor: 'var(--mx-card-border, rgba(255,255,255,0.15))',
                color: 'var(--mx-text, #fff)',
              }}
              className="w-full text-center text-xl tracking-[0.35em] rounded-xl border px-3 py-2 focus:outline-none focus:border-[var(--lumina-accent)]"
            />
            {fehler && <div className="text-xs text-rose-400 font-medium">{fehler}</div>}
            <button
              type="submit"
              style={{ background: 'var(--lumina-accent)', color: '#fff' }}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold shadow-md"
            >
              <Unlock className="w-3.5 h-3.5" />
              <span>Entsperren</span>
            </button>
          </form>
        )}

        <button
          type="button"
          onClick={() => void defaultOsHardwareClient.setzePowerOptionen({ screenOn: false })}
          className="inline-flex items-center gap-1.5 text-xs opacity-70 hover:opacity-100 px-3 py-1.5 rounded-full transition-opacity"
        >
          <Moon className="w-3.5 h-3.5" />
          <span>Monitor in Standby schalten</span>
        </button>
      </div>
    </div>,
    document.body
  );
};
