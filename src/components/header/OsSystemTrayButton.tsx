import React, { useEffect, useRef, useState } from 'react';
import {
  HardDrive,
  Lock,
  Mic,
  MicOff,
  Moon,
  RefreshCw,
  Sparkles,
  Usb,
  Volume2,
  VolumeX,
  Wifi,
} from 'lucide-react';
import { defaultOsHardwareClient } from '../../core/os/OsHardwareClient';
import { useTranslation } from '../../i18n/LanguageContext';
import { OsLockscreenOverlay } from '../os/OsLockscreenOverlay';

/**
 * Kompaktes Linux-System-Tray in der oberen Matrixel-Kopfleiste (100 % DE/EN modularisiert):
 * Regelt Lautstaerke, Mikrofon, Tailscale/Netzwerk, USB-Einhängen/Auswurf, SSD-Wartung & Sperrbildschirm.
 */
export const OsSystemTrayButton: React.FC = () => {
  const { t } = useTranslation();
  const [hw, setHw] = useState(() => defaultOsHardwareClient.gibZustand());
  const [offen, setOffen] = useState(false);
  const [meldung, setMeldung] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return defaultOsHardwareClient.subscribe(() => {
      setHw({ ...defaultOsHardwareClient.gibZustand() });
    });
  }, []);

  useEffect(() => {
    if (!offen) return;
    void defaultOsHardwareClient.ladeUebersicht(true);
    const schliesseBeiAussenKlick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOffen(false);
      }
    };
    document.addEventListener('mousedown', schliesseBeiAussenKlick);
    return () => document.removeEventListener('mousedown', schliesseBeiAussenKlick);
  }, [offen]);

  if (!hw.verbunden) {
    return <OsLockscreenOverlay />;
  }

  const zeigeKurzMeldung = (text: string) => {
    setMeldung(text);
    window.setTimeout(() => setMeldung(null), 3200);
  };

  const wechselmedien = hw.laufwerke.filter((l) => l.istWechselmedium);
  const hauptSsd = hw.laufwerke.find((l) => l.mountpunkt === '/') || hw.laufwerke[0];

  return (
    <>
      <OsLockscreenOverlay />
      <div ref={containerRef} className="relative hidden sm:inline-flex items-center">
        <button
          data-mx-hdr-btn="true"
          type="button"
          onClick={() => setOffen((v) => !v)}
          className="min-h-[36px] px-2.5 inline-flex items-center gap-1.5 rounded-full border border-black/10 dark:border-white/15 bg-black/[0.03] dark:bg-white/[0.05] text-xs font-semibold text-[var(--lumina-accent-text)] hover:bg-[var(--lumina-accent-soft)]/45 transition-colors"
          title={t('os.tray.buttonTooltip')}
        >
          {hw.audio.stumm ? (
            <VolumeX className="w-3.5 h-3.5 text-rose-500" />
          ) : (
            <Volume2 className="w-3.5 h-3.5" />
          )}
          {hw.audio.verfuegbar && (
            <span className="tabular-nums text-[11px]">{hw.audio.lautstaerkeProzent}%</span>
          )}
          <span
            className={`w-2 h-2 rounded-full ${
              hw.netzwerk.tailscale.aktiv
                ? 'bg-emerald-500'
                : hw.netzwerk.online
                  ? 'bg-sky-500'
                  : 'bg-amber-500'
            }`}
          />
        </button>

        {offen && (
          <div
            style={{
              background: 'var(--mx-surface, #11161F)',
              borderColor: 'var(--mx-card-border, rgba(255,255,255,0.14))',
              color: 'var(--mx-text, #f8fafc)',
            }}
            className="absolute right-0 top-full mt-2 w-80 rounded-2xl border shadow-2xl p-3.5 z-50 text-xs space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <span className="font-bold uppercase tracking-wider text-[10px] opacity-70">
                🐧 {t('os.tray.title')}
              </span>
              <button
                type="button"
                onClick={() => void defaultOsHardwareClient.ladeUebersicht(true)}
                className="p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
                title={t('os.tray.refreshTooltip')}
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold truncate max-w-[190px]">
                  🔊 {hw.audio.ausgabeGeraet}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void defaultOsHardwareClient.setzeAudio({ mute: 'toggle' })}
                    className="p-1.5 rounded-lg border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/10"
                    title={hw.audio.stumm ? t('os.tray.unmuteAudio') : t('os.tray.muteAudio')}
                  >
                    {hw.audio.stumm ? (
                      <VolumeX className="w-3.5 h-3.5 text-rose-500" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => void defaultOsHardwareClient.setzeAudio({ micMute: 'toggle' })}
                    className="p-1.5 rounded-lg border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/10"
                    title={hw.audio.mikroStumm ? t('os.tray.unmuteMic') : t('os.tray.muteMic')}
                  >
                    {hw.audio.mikroStumm ? (
                      <MicOff className="w-3.5 h-3.5 text-rose-500" />
                    ) : (
                      <Mic className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>
              {hw.audio.verfuegbar && (
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={hw.audio.lautstaerkeProzent}
                  onChange={(e) =>
                    void defaultOsHardwareClient.setzeAudio({ volume: Number(e.target.value) })
                  }
                  className="w-full accent-[var(--lumina-accent)] cursor-pointer"
                />
              )}
            </div>

            <div className="rounded-xl border border-black/10 dark:border-white/10 p-2.5 space-y-1">
              <div className="flex items-center justify-between font-semibold">
                <span className="inline-flex items-center gap-1.5">
                  <Wifi className="w-3.5 h-3.5 text-[var(--lumina-accent)]" />
                  {hw.netzwerk.aktiveVerbindung}
                </span>
                <span className="text-[11px] opacity-75 tabular-nums">
                  {hw.netzwerk.lanIp || t('os.tray.offline')}
                </span>
              </div>
              {hw.netzwerk.tailscale.installiert && (
                <div className="text-[11px] opacity-80 flex items-center justify-between">
                  <span>
                    🌍 Tailscale:{' '}
                    {hw.netzwerk.tailscale.aktiv
                      ? hw.netzwerk.tailscale.eigeneIp
                      : t('os.tray.tailscaleDisconnected')}
                  </span>
                  <span>
                    {t('os.tray.peersOnline', {
                      count: hw.netzwerk.tailscale.peers.filter((p) => p.online).length,
                    })}
                  </span>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-black/10 dark:border-white/10 p-2.5 space-y-2">
              {hauptSsd && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <HardDrive className="w-3.5 h-3.5 text-[var(--lumina-accent)]" />
                      {hauptSsd.label}
                    </span>
                    <span className="text-[11px] opacity-75 tabular-nums">
                      {t('os.tray.freeGb', { gb: hauptSsd.freiGb })}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                    <div
                      style={{
                        width: `${Math.min(100, hauptSsd.belegtProzent)}%`,
                        background: 'var(--lumina-accent)',
                      }}
                      className="h-full rounded-full"
                    />
                  </div>
                </div>
              )}

              {wechselmedien.map((usb) => {
                const istEingehaengt = usb.eingehaengt !== false && Boolean(usb.mountpunkt);
                return (
                  <div
                    key={usb.geraetPfad}
                    className="flex items-center justify-between pt-1 border-t border-black/10 dark:border-white/10"
                  >
                    <span className="inline-flex items-center gap-1.5 truncate max-w-[170px]">
                      <Usb className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      <span className="truncate">{usb.label}</span>
                    </span>
                    {istEingehaengt ? (
                      <button
                        type="button"
                        onClick={async () => {
                          const erg = await defaultOsHardwareClient.wirfLaufwerkAus(usb.geraetPfad);
                          zeigeKurzMeldung(erg.nachricht);
                        }}
                        className="px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-amber-500/15 text-amber-600 dark:text-amber-300 hover:bg-amber-500/25"
                      >
                        ⏏ {t('os.tray.ejectUsb')}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={async () => {
                          const erg = await defaultOsHardwareClient.haengeLaufwerkEin(usb.geraetPfad);
                          zeigeKurzMeldung(erg.nachricht);
                        }}
                        className="px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 hover:bg-emerald-500/25"
                      >
                        ⚡ {t('os.tray.mountUsb')}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="space-y-2 pt-0.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="opacity-75">{t('os.tray.autoLockLabel')}</span>
                <select
                  value={hw.power.autoLockMinuten}
                  onChange={(e) =>
                    void defaultOsHardwareClient.setzePowerOptionen({
                      autoLockMinuten: Number(e.target.value),
                    })
                  }
                  style={{
                    background: 'var(--mx-input-bg, rgba(15,23,42,0.35))',
                    borderColor: 'var(--mx-card-border, rgba(255,255,255,0.14))',
                  }}
                  className="rounded-lg border px-2 py-1 text-[11px]"
                >
                  <option value={0}>{t('os.tray.autoLockOff')}</option>
                  <option value={15}>{t('os.tray.autoLockMinutes', { min: 15 })}</option>
                  <option value={30}>{t('os.tray.autoLockMinutes', { min: 30 })}</option>
                  <option value={60}>{t('os.tray.autoLockMinutes', { min: 60 })}</option>
                </select>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setOffen(false);
                    defaultOsHardwareClient.sperreBildschirm();
                  }}
                  className="flex items-center justify-center gap-1 rounded-xl border border-black/10 dark:border-white/12 py-2 font-semibold hover:bg-black/5 dark:hover:bg-white/10"
                  title={t('os.tray.lockTooltip')}
                >
                  <Lock className="w-3.5 h-3.5 text-[var(--lumina-accent)]" />
                  <span>{t('os.tray.lockButton')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void defaultOsHardwareClient.setzePowerOptionen({ screenOn: false })}
                  className="flex items-center justify-center gap-1 rounded-xl border border-black/10 dark:border-white/12 py-2 font-semibold hover:bg-black/5 dark:hover:bg-white/10"
                  title={t('os.tray.monitorTooltip')}
                >
                  <Moon className="w-3.5 h-3.5" />
                  <span>{t('os.tray.monitorButton')}</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const txt = await defaultOsHardwareClient.starteSofortWartung();
                    zeigeKurzMeldung(txt);
                  }}
                  className="flex items-center justify-center gap-1 rounded-xl border border-black/10 dark:border-white/12 py-2 font-semibold hover:bg-black/5 dark:hover:bg-white/10"
                  title={t('os.tray.maintenanceTooltip')}
                >
                  <Sparkles className="w-3.5 h-3.5 text-emerald-500" />
                  <span>{t('os.tray.maintenanceButton')}</span>
                </button>
              </div>
            </div>

            {meldung && (
              <div className="rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 px-2.5 py-1.5 text-[11px] font-medium">
                {meldung}
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );
};
