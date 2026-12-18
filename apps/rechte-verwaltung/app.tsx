import React, { useCallback, useEffect, useState } from 'react';

export default function RechteVerwaltungApp({ sdk }: { sdk: any }) {
  const en = Boolean(sdk.i18n?.istEnglisch);
  const [sudoSt, setSudoSt] = useState({ istAdmin: false, rolle: 'mitglied', entsperrt: false, restSekunden: 0 });
  const [benutzer, setBenutzer] = useState<any[]>([]);
  const [aktivId, setAktivId] = useState('');
  const [meldung, setMeldung] = useState('');
  const [pinId, setPinId] = useState<string | null>(null);
  const [pinText, setPinText] = useState('');

  const ladeAlles = useCallback(async () => {
    const [st, u] = await Promise.all([sdk.os.sudo.gibStatus(), sdk.os.ladeBenutzerUebersicht()]);
    setSudoSt(st);
    if (u?.benutzer) { setBenutzer(u.benutzer); setAktivId(u.aktiverBenutzerId || ''); }
  }, [sdk.os]);

  useEffect(() => {
    void ladeAlles();
    const id = window.setInterval(() => void ladeAlles(), 4000);
    return () => window.clearInterval(id);
  }, [ladeAlles]);

  const aendereRolle = async (u: any, neueRolle: string) => {
    const erg = await sdk.os.speichereBenutzerRechte({ id: u.id, name: u.name, emoji: u.emoji, rolle: neueRolle, standardRaum: u.standardRaum });
    setMeldung(erg.fehler || (en ? '✓ Role saved' : '✓ Rolle gespeichert'));
    await ladeAlles();
  };

  const speicherePin = async (u: any) => {
    const erg = await sdk.os.speichereBenutzerRechte({ id: u.id, name: u.name, emoji: u.emoji, rolle: u.rolle, standardRaum: u.standardRaum, neuePin: pinText.trim() || null });
    setMeldung(erg.fehler || (en ? '✓ PIN updated' : '✓ PIN aktualisiert'));
    setPinId(null);
    setPinText('');
    await ladeAlles();
  };

  return (
    <div className="mx-ui-shell h-full flex flex-col gap-3 p-4 overflow-y-auto select-none text-xs">
      <div className="mx-ui-card p-3.5 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-sm font-extrabold">🔐 {en ? 'Linux Root / Sudo Vault' : 'Linux-Root & Sudo-Tresor'}</div>
          <div className="text-[11px] mx-ui-muted">
            {sudoSt.entsperrt
              ? (en ? `Unlocked in RAM (${sudoSt.restSekunden}s left)` : `Im RAM freigegeben (noch ${sudoSt.restSekunden} Sek.)`)
              : (en ? 'Locked · Password is never stored on disk' : 'Verriegelt · Passwort berührt niemals die Festplatte')}
          </div>
        </div>
        {sudoSt.istAdmin ? (
          sudoSt.entsperrt ? (
            <button type="button" onClick={async () => { await sdk.os.sudo.sperre(); await ladeAlles(); }} className="mx-ui-btn px-3 py-1.5 font-extrabold cursor-pointer">
              🔒 {en ? 'Lock Now' : 'Sofort verriegeln'}
            </button>
          ) : (
            <button type="button" onClick={async () => { await sdk.os.sudo.oeffnePasswortDialog(en ? 'Unlock administrative Linux actions' : 'Linux-Systemeingriffe freischalten'); await ladeAlles(); }} className="mx-ui-btn-primary px-3.5 py-1.5 font-extrabold cursor-pointer">
              🔑 {en ? 'Unlock Sudo…' : 'Sudo freigeben…'}
            </button>
          )
        ) : (
          <span className="mx-ui-chip px-2.5 py-1 font-bold">{sudoSt.rolle}</span>
        )}
      </div>

      {meldung && <div className="mx-ui-chip px-3 py-2 font-bold">{meldung}</div>}

      <div className="mx-ui-card p-3.5 space-y-2.5">
        <div className="font-extrabold text-sm">👥 {en ? 'Household Users & Permissions' : 'Haus-Benutzer & Rechte-Stufen'}</div>
        {benutzer.map((u) => (
          <div key={u.id} className="mx-ui-subcard p-2.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-lg">{u.emoji}</span>
                <div>
                  <span className="font-extrabold">{u.name}</span>
                  {u.id === aktivId && <span className="mx-ui-chip ml-2 px-2 py-0.5 text-[10px] font-bold">{en ? 'Active' : 'Aktiv'}</span>}
                  <div className="text-[10px] mx-ui-muted">~/Matrixel-Heimat/users/{u.id} (chmod 700) {u.hatPin ? '· 🔢 PIN' : ''}</div>
                </div>
              </div>
              {sudoSt.istAdmin ? (
                <div className="flex items-center gap-1.5">
                  <select value={u.rolle} onChange={(e) => void aendereRolle(u, e.target.value)} className="mx-ui-input px-2 py-1 text-xs font-bold">
                    <option value="admin">👑 Admin (Root/System)</option>
                    <option value="mitglied">🏠 {en ? 'Member' : 'Mitglied'}</option>
                    <option value="kind">🌱 {en ? 'Child' : 'Kind'}</option>
                    <option value="gast">👋 {en ? 'Guest' : 'Gast'}</option>
                  </select>
                  <button type="button" onClick={() => { setPinId(pinId === u.id ? null : u.id); setPinText(''); }} className="mx-ui-btn px-2.5 py-1 font-bold cursor-pointer">
                    🔢 PIN
                  </button>
                </div>
              ) : (
                <span className="mx-ui-chip px-2 py-0.5 font-bold">{u.rolle}</span>
              )}
            </div>
            {pinId === u.id && (
              <div className="flex gap-1.5 pt-1">
                <input type="password" value={pinText} onChange={(e) => setPinText(e.target.value)} placeholder={en ? 'New PIN (empty = remove)' : 'Neue PIN (leer = löschen)'} className="mx-ui-input flex-1 px-2.5 py-1" />
                <button type="button" onClick={() => void speicherePin(u)} className="mx-ui-btn-primary px-3 py-1 font-bold cursor-pointer">OK</button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
