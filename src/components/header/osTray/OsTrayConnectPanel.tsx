import React, { useEffect, useState } from 'react';
import { Wifi } from 'lucide-react';
import { defaultOsGamepadEngine } from '../../../core/os/OsGamepadEngine';
import {
  defaultOsHardwareClient,
  type OsBluetoothSnapshot,
  type OsNetzwerkSnapshot,
  type OsWlanNetz,
} from '../../../core/os/OsHardwareClient';
import { useTranslation } from '../../../i18n/LanguageContext';

interface Props {
  netzwerk: OsNetzwerkSnapshot;
  bluetooth: OsBluetoothSnapshot;
  istEn?: boolean;
  onMeldung: (msg: string) => void;
}

export const OsTrayConnectPanel: React.FC<Props> = ({
  netzwerk,
  bluetooth,
  onMeldung,
}) => {
  const { t } = useTranslation();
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
      <div className="mx-card rounded-xl p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-bold text-sm">
            <Wifi className="w-4 h-4 text-[var(--lumina-accent)]" />
            {netzwerk.aktiveVerbindung}
          </span>
          <span className="text-xs font-mono text-[var(--lumina-accent-text,var(--lumina-accent))]">
            {netzwerk.lanIp || t('os.tray.cockpit.offline')}
          </span>
        </div>

        {netzwerk.tailscale.installiert && (
          <div className="flex items-center justify-between text-[11px] text-emerald-800 dark:text-emerald-300 bg-emerald-500/12 rounded-lg px-2.5 py-1.5 border border-emerald-500/35">
            <span>
              🌍 Tailscale:{' '}
              {netzwerk.tailscale.aktiv
                ? netzwerk.tailscale.eigeneIp
                : t('os.tray.cockpit.tailscaleDisconnected')}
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
          className="mx-btn w-full rounded-lg py-1.5 text-xs font-bold cursor-pointer"
        >
          {wlanLaeuft ? t('os.tray.cockpit.wifiScanning') : t('os.tray.cockpit.wifiScanBtn')}
        </button>

        {wlanNetze && (
          <div className="max-h-28 overflow-y-auto space-y-1 pt-1">
            {wlanNetze.length === 0 ? (
              <div className="text-[11px] opacity-70">{t('os.tray.cockpit.wifiEmpty')}</div>
            ) : (
              wlanNetze.map((n) => (
                <div
                  key={n.ssid}
                  className="flex items-center justify-between text-[11px] rounded-lg bg-black/[0.04] dark:bg-white/[0.06] px-2.5 py-1"
                >
                  <span className="font-semibold truncate">
                    {n.aktiv ? '✓ ' : ''}
                    {n.ssid}
                  </span>
                  <span className="text-[var(--lumina-accent-text,var(--lumina-accent))] tabular-nums shrink-0 font-bold">
                    {n.signal}%
                  </span>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* 2. Bluetooth & Bluetooth LE */}
      <div className="mx-card rounded-xl p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-[var(--lumina-accent-text,var(--lumina-accent))] font-bold">
              🟦 {t('os.tray.cockpit.btHeader')}
            </div>
            <div className="text-xs font-bold">
              {bluetooth.verfuegbar
                ? bluetooth.adapterName +
                  ' · ' +
                  (bluetooth.eingeschaltet
                    ? t('os.tray.cockpit.btReady')
                    : t('os.tray.cockpit.btOffState'))
                : t('os.tray.cockpit.btNoAdapter')}
            </div>
          </div>
          {bluetooth.verfuegbar && (
            <button
              type="button"
              data-variant={bluetooth.eingeschaltet ? 'primary' : undefined}
              onClick={() =>
                void defaultOsHardwareClient.steuereBluetooth({
                  action: 'power',
                  power: !bluetooth.eingeschaltet,
                })
              }
              className="mx-btn rounded-lg px-2.5 py-1 text-xs font-extrabold cursor-pointer"
            >
              {bluetooth.eingeschaltet
                ? t('os.tray.cockpit.btOnBtn')
                : t('os.tray.cockpit.btOffBtn')}
            </button>
          )}
        </div>

        {bluetooth.verfuegbar && (
          <>
            <button
              type="button"
              onClick={() => void starteBtScan()}
              disabled={btScanLaeuft}
              className="mx-btn w-full rounded-xl py-1.5 text-xs font-bold cursor-pointer"
            >
              {btScanLaeuft ? t('os.tray.cockpit.btScanning') : t('os.tray.cockpit.btScanBtn')}
            </button>

            <div className="max-h-32 overflow-y-auto space-y-1.5">
              {bluetooth.geraete.map((g) => (
                <div
                  key={g.mac}
                  className="flex items-center justify-between gap-2 rounded-lg bg-black/[0.04] dark:bg-white/[0.06] px-2.5 py-1.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold truncate">
                      {g.typ === 'controller' ? '🎮 ' : g.typ === 'audio' ? '🎧 ' : '🟦 '}
                      {g.name}
                    </div>
                    <div className="text-[10px] opacity-65 font-mono">{g.mac}</div>
                  </div>
                  <button
                    type="button"
                    data-variant={g.verbunden ? 'primary' : undefined}
                    onClick={async () => {
                      const erg = await defaultOsHardwareClient.steuereBluetooth({
                        action: g.verbunden ? 'disconnect' : 'connect',
                        mac: g.mac,
                      });
                      if (erg.nachricht) onMeldung(erg.nachricht);
                    }}
                    className="mx-btn shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-extrabold cursor-pointer"
                  >
                    {g.verbunden
                      ? t('os.tray.cockpit.btConnected')
                      : t('os.tray.cockpit.btPair')}
                  </button>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* 3. Xbox / Gamecontroller & Wohnzimmer-Steuerung */}
      <div className="mx-card rounded-xl p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--lumina-accent-text,var(--lumina-accent))]">
            🎮 {t('os.tray.cockpit.gamepadHeader')}
          </span>
          <button
            type="button"
            data-active={padState.couchSteuerungAktiv ? 'true' : 'false'}
            onClick={() =>
              defaultOsGamepadEngine.setzeCouchSteuerung(!padState.couchSteuerungAktiv)
            }
            className="mx-choice rounded-lg px-2 py-0.5 text-[11px] font-extrabold cursor-pointer"
          >
            {padState.couchSteuerungAktiv
              ? t('os.tray.cockpit.couchPointerOn')
              : t('os.tray.cockpit.couchPointerOff')}
          </button>
        </div>

        {alleControllerNamen.length === 0 ? (
          <div className="text-[11px] opacity-80 leading-relaxed">
            {t('os.tray.cockpit.gamepadHintEmpty')}
          </div>
        ) : (
          <div className="space-y-1">
            {alleControllerNamen.map((name) => (
              <div
                key={name}
                className="text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center justify-between"
              >
                <span className="truncate">✓ {name}</span>
                {padState.letzterKnopf && (
                  <span className="rounded bg-[var(--lumina-accent-soft)] px-1.5 py-0.5 text-[10px] text-[var(--lumina-accent-soft-fg)] shrink-0">
                    {padState.letzterKnopf}
                  </span>
                )}
              </div>
            ))}
            <div className="text-[10px] opacity-65">{t('os.tray.cockpit.gamepadLegend')}</div>
          </div>
        )}
      </div>
    </div>
  );
};
