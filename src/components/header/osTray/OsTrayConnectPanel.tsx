import React, { useEffect, useState } from 'react';
import { Wifi } from 'lucide-react';
import {
  defaultOsHardwareClient,
  type OsBluetoothSnapshot,
  type OsNetzwerkSnapshot,
  type OsWlanNetz,
} from '../../../core/os/OsHardwareClient';
import { defaultOsGamepadEngine } from '../../../core/os/OsGamepadEngine';

interface Props {
  netzwerk: OsNetzwerkSnapshot;
  bluetooth: OsBluetoothSnapshot;
  istEn: boolean;
  onMeldung: (msg: string) => void;
}

export const OsTrayConnectPanel: React.FC<Props> = ({
  netzwerk,
  bluetooth,
  istEn,
  onMeldung,
}) => {
  const [padState, setPadState] = useState(() => defaultOsGamepadEngine.gibZustand());
  const [btScanLaeuft, setBtScanLaeuft] = useState(false);
  const [wlanLaeuft, setWlanLaeuft] = useState(false);
  const [wlanNetze, setWlanNetze] = useState<OsWlanNetz[] | null>(null);

  useEffect(() => {
    defaultOsGamepadEngine.aktualisiereGeräte();
    return defaultOsGamepadEngine.subscribe(() => {
      setPadState({ ...defaultOsGamepadEngine.gibZustand() });
    });
  }, []);

  const starteBtScan = async () => {
    setBtScanLaeuft(true);
    const erg = await defaultOsHardwareClient.steuereBluetooth({ action: 'scan' });
    setBtScanLaeuft(false);
    if (!erg.ok && erg.nachricht) onMeldung(erg.nachricht);
  };

  const ladeWlanListe = async () => {
    setWlanLaeuft(true);
    const liste = await defaultOsHardwareClient.scanneWlan();
    setWlanNetze(liste);
    setWlanLaeuft(false);
  };

  const alleControllerNamen = Array.from(
    new Set([...padState.namen, ...(bluetooth.linuxGamepads || [])])
  );

  return (
    <div className="space-y-3">
      {/* 1. Netzwerk, WLAN & Tailscale */}
      <div className="rounded-xl border border-slate-700/80 bg-slate-900/90 p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-bold text-sm text-slate-100">
            <Wifi className="w-4 h-4 text-sky-400" />
            {netzwerk.aktiveVerbindung}
          </span>
          <span className="text-xs font-mono text-sky-300">{netzwerk.lanIp || 'Offline'}</span>
        </div>

        {netzwerk.tailscale.installiert && (
          <div className="flex items-center justify-between text-[11px] text-emerald-300 bg-emerald-500/10 rounded-lg px-2.5 py-1.5 border border-emerald-500/30">
            <span>
              🌍 Tailscale: {netzwerk.tailscale.aktiv ? netzwerk.tailscale.eigeneIp : 'Getrennt'}
            </span>
            <span className="font-bold">
              {netzwerk.tailscale.peers.filter((p) => p.online).length} Peers
            </span>
          </div>
        )}

        <button
          type="button"
          onClick={() => void ladeWlanListe()}
          disabled={wlanLaeuft}
          className="w-full rounded-lg border border-slate-600 bg-slate-800 hover:bg-slate-700 py-1.5 text-xs font-bold text-slate-100 cursor-pointer"
        >
          {wlanLaeuft
            ? (istEn ? 'Scanning Wi-Fi...' : 'Suche WLAN-Netze...')
            : (istEn ? '📶 Scan Wi-Fi Networks' : '📶 WLAN-Netze in Reichweite prüfen')}
        </button>

        {wlanNetze && (
          <div className="max-h-28 overflow-y-auto space-y-1 pt-1">
            {wlanNetze.length === 0 ? (
              <div className="text-[11px] text-slate-400">
                {istEn ? 'No Wi-Fi adapter or networks found (LAN active).' : 'Kein WLAN-Adapter oder Netz gefunden (LAN aktiv).'}
              </div>
            ) : (
              wlanNetze.map((n) => (
                <div
                  key={n.ssid}
                  className="flex items-center justify-between text-[11px] rounded-lg bg-slate-800/80 px-2.5 py-1"
                >
                  <span className="font-semibold text-slate-100 truncate">
                    {n.aktiv ? '✓ ' : ''}{n.ssid}
                  </span>
                  <span className="text-sky-300 tabular-nums shrink-0">{n.signal}%</span>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* 2. Bluetooth & Bluetooth LE */}
      <div className="rounded-xl border border-slate-700/80 bg-slate-900/90 p-3 space-y-2">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-indigo-300 font-bold">
              🟦 Bluetooth & BLE
            </div>
            <div className="text-xs font-bold text-slate-100">
              {bluetooth.verfuegbar
                ? `${bluetooth.adapterName} · ${bluetooth.eingeschaltet ? 'Bereit' : 'Aus'}`
                : (istEn ? 'No USB/PCI Bluetooth Adapter' : 'Kein Bluetooth-Adapter erkannt')}
            </div>
          </div>
          {bluetooth.verfuegbar && (
            <button
              type="button"
              onClick={() =>
                void defaultOsHardwareClient.steuereBluetooth({
                  action: 'power',
                  power: !bluetooth.eingeschaltet,
                })
              }
              className={`rounded-lg px-2.5 py-1 text-xs font-extrabold cursor-pointer ${
                bluetooth.eingeschaltet
                  ? 'bg-indigo-500 text-white'
                  : 'bg-slate-800 border border-slate-600 text-slate-300'
              }`}
            >
              {bluetooth.eingeschaltet ? 'EIN' : 'AUS'}
            </button>
          )}
        </div>

        {bluetooth.verfuegbar && (
          <>
            <button
              type="button"
              onClick={() => void starteBtScan()}
              disabled={btScanLaeuft}
              className="w-full rounded-xl border border-indigo-400/50 bg-indigo-500/15 hover:bg-indigo-500/25 py-1.5 text-xs font-bold text-indigo-200 cursor-pointer"
            >
              {btScanLaeuft
                ? '🔍 Suche Bluetooth & BLE-Geräte (4 Sek.)...'
                : '🔍 Geräte suchen (Xbox BLE, Kopfhörer, Maus)'}
            </button>

            <div className="max-h-32 overflow-y-auto space-y-1.5">
              {bluetooth.geraete.map((g) => (
                <div
                  key={g.mac}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-700 bg-slate-800/90 px-2.5 py-1.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-slate-100 truncate">
                      {g.typ === 'controller' ? '🎮 ' : g.typ === 'audio' ? '🎧 ' : '🟦 '}
                      {g.name}
                    </div>
                    <div className="text-[10px] text-slate-400">{g.mac}</div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      const erg = await defaultOsHardwareClient.steuereBluetooth({
                        action: g.verbunden ? 'disconnect' : 'connect',
                        mac: g.mac,
                      });
                      if (erg.nachricht) onMeldung(erg.nachricht);
                    }}
                    className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-extrabold cursor-pointer ${
                      g.verbunden
                        ? 'bg-emerald-500/25 border border-emerald-400 text-emerald-200'
                        : 'bg-slate-700 hover:bg-slate-600 text-white'
                    }`}
                  >
                    {g.verbunden ? 'Verbunden ✓' : 'Koppeln'}
                  </button>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* 3. Xbox / Gamecontroller & Wohnzimmer-Steuerung */}
      <div className="rounded-xl border border-emerald-500/40 bg-slate-900/95 p-3 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
            🎮 Xbox & Gamecontroller (USB / BLE)
          </span>
          <button
            type="button"
            onClick={() => defaultOsGamepadEngine.setzeCouchSteuerung(!padState.couchSteuerungAktiv)}
            className={`rounded-lg px-2 py-0.5 text-[11px] font-extrabold cursor-pointer ${
              padState.couchSteuerungAktiv
                ? 'bg-emerald-400 text-slate-950'
                : 'bg-slate-800 text-slate-300 border border-slate-600'
            }`}
          >
            {padState.couchSteuerungAktiv ? 'Couch-Zeiger AN' : 'Couch-Zeiger AUS'}
          </button>
        </div>

        {alleControllerNamen.length === 0 ? (
          <div className="text-[11px] text-slate-300 leading-relaxed">
            {istEn
              ? 'Plug in an Xbox/USB controller or pair via Bluetooth LE — press any button to activate couch navigation!'
              : 'Xbox- oder USB-Controller anstecken (oder per Bluetooth LE koppeln) und eine beliebige Taste drücken – steuert sofort den Wohnzimmer-Zeiger!'}
          </div>
        ) : (
          <div className="space-y-1">
            {alleControllerNamen.map((name) => (
              <div key={name} className="text-xs font-bold text-emerald-200 flex items-center justify-between">
                <span className="truncate">✓ {name}</span>
                {padState.letzterKnopf && (
                  <span className="rounded bg-amber-400/20 border border-amber-400/50 px-1.5 py-0.5 text-[10px] text-amber-200 shrink-0">
                    {padState.letzterKnopf}
                  </span>
                )}
              </div>
            ))}
            <div className="text-[10px] text-slate-400">
              Stick = Zeiger · A = Klick · B = Zurück · Y = Schnellstarter
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
