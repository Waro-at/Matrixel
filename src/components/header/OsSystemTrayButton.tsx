import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Gamepad2,
  HardDrive,
  Lock,
  Moon,
  RefreshCw,
  Sparkles,
  Usb,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { defaultOsBildschirmLupeEngine } from '../../core/os/OsBildschirmLupeEngine';
import { defaultOsGamepadEngine } from '../../core/os/OsGamepadEngine';
import { defaultOsDockAppRegistry } from '../../modules/osDock/OsDockAppRegistry';
import { defaultOsHardwareClient } from '../../core/os/OsHardwareClient';
import { useTranslation } from '../../i18n/LanguageContext';
import { OsLockscreenOverlay } from '../os/OsLockscreenOverlay';
import { defaultOsBildschirmTastaturEngine } from '../../core/os/OsBildschirmTastaturEngine';
import { OsAlarmUndTastaturHost } from '../os/OsAlarmUndTastaturHost';
import { OsSudoModalHost } from '../os/OsSudoModalHost';
import { OsTrayAudioPanel } from './osTray/OsTrayAudioPanel';
import { OsTrayConnectPanel } from './osTray/OsTrayConnectPanel';

type CockpitTab = 'audio' | 'connect' | 'system';

/**
 * Frei schwebendes Linux-System-Cockpit (Portal außerhalb der scrollbaren Kopfleiste!):
 * 100 % kontrastgeschützt (data-mx-tint="studio"), mit Stereo-Lautsprechertest, Mikro-Pegel,
 * Tonausgang-Wahl, WLAN/Tailscale, Bluetooth LE und Xbox-Gamecontroller-Steuerung.
 */
export const OsSystemTrayButton: React.FC = () => {
  const { t, language } = useTranslation();
  const istEn = (language || 'de').toLowerCase().startsWith('en');

  const [hw, setHw] = useState(() => defaultOsHardwareClient.gibZustand());
  const [padCount, setPadCount] = useState(() => defaultOsGamepadEngine.gibZustand().anzahl);
  const [lupe, setLupe] = useState(() => defaultOsBildschirmLupeEngine.gibZustand());
  const [offen, setOffen] = useState(false);
  const [tab, setTab] = useState<CockpitTab>('audio');
  const [meldung, setMeldung] = useState<string | null>(null);
  const [pos, setPos] = useState<{ top: number; right: number }>({ top: 52, right: 12 });

  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const popupRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const unsubHw = defaultOsHardwareClient.subscribe(() => {
      setHw({ ...defaultOsHardwareClient.gibZustand() });
    });
    const unsubLupe = defaultOsBildschirmLupeEngine.subscribe(() => setLupe({ ...defaultOsBildschirmLupeEngine.gibZustand() }));
    const unsubPad = defaultOsGamepadEngine.subscribe(() => {
      setPadCount(defaultOsGamepadEngine.gibZustand().anzahl);
    });
    return () => {
      unsubHw();
      unsubPad();
      unsubLupe();
    };
  }, []);

  const berechnePortalPosition = () => {
    if (!buttonRef.current || typeof window === 'undefined') return;
    const rect = buttonRef.current.getBoundingClientRect();
    const right = Math.max(10, Math.min(window.innerWidth - 360, window.innerWidth - rect.right));
    setPos({ top: Math.round(rect.bottom + 8), right: Math.round(right) });
  };

  useEffect(() => {
    if (!offen) return;
    berechnePortalPosition();
    void defaultOsHardwareClient.ladeUebersicht(true);

    const beiAussenKlick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        popupRef.current &&
        !popupRef.current.contains(target) &&
        buttonRef.current &&
        !buttonRef.current.contains(target)
      ) {
        setOffen(false);
      }
    };
    const beiEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOffen(false);
    };
    window.addEventListener('resize', berechnePortalPosition);
    document.addEventListener('mousedown', beiAussenKlick);
    window.addEventListener('keydown', beiEscape);
    return () => {
      window.removeEventListener('resize', berechnePortalPosition);
      document.removeEventListener('mousedown', beiAussenKlick);
      window.removeEventListener('keydown', beiEscape);
    };
  }, [offen]);

  const zeigeKurzMeldung = (text: string) => {
    setMeldung(text);
    window.setTimeout(() => setMeldung(null), 3500);
  };

  const wechselmedien = hw.laufwerke.filter((l) => l.istWechselmedium);
  const hauptSsd = hw.laufwerke.find((l) => l.mountpunkt === '/') || hw.laufwerke[0];
  const hatController = padCount > 0 || (hw.bluetooth?.linuxGamepads?.length || 0) > 0;

  return (
    <>
      <OsSudoModalHost />
      <OsAlarmUndTastaturHost />
      <OsLockscreenOverlay />
      <button
        ref={buttonRef}
        data-mx-hdr-btn="true"
        type="button"
        onClick={() => setOffen((v) => !v)}
        style={{ color: "var(--mx-card-fg)" }} className="min-h-[34px] px-2.5 mr-1 inline-flex items-center gap-1.5 rounded-full border border-[var(--mx-card-border)] bg-[var(--mx-btn-soft-bg,transparent)] text-xs font-bold hover:border-[var(--lumina-accent)] transition-colors cursor-pointer shrink-0"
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
        {hatController && <Gamepad2 className="w-3.5 h-3.5 text-emerald-500" />}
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

      {offen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popupRef}
            data-mx-tint="studio"
            style={{
              position: 'fixed',
              top: `${pos.top}px`,
              right: `${pos.right}px`,
              width: 'min(368px, calc(100vw - 20px))',
              maxHeight: 'calc(100vh - 70px)',
              backgroundColor: '#0b1120',
              color: '#f8fafc',
              borderColor: 'rgba(148, 163, 184, 0.32)',
              zIndex: 9990,
            }}
            className="rounded-2xl border shadow-[0_24px_60px_rgba(0,0,0,0.75)] p-3.5 text-xs flex flex-col gap-3 overflow-y-auto select-none"
          >
            {/* Kopfzeile */}
            <div className="flex items-center justify-between border-b border-slate-700/80 pb-2.5">
              <div className="font-extrabold uppercase tracking-wider text-[11px] text-amber-300 flex items-center gap-1.5">
                <span>🐧</span>
                <span>Matrixel Linux-Cockpit</span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => void defaultOsHardwareClient.ladeUebersicht(true)}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                  title={t('os.tray.refreshTooltip')}
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setOffen(false)}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                  title="Schließen"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* 3 klare Reiter */}
            <div className="grid grid-cols-2 gap-1.5 bg-slate-900 p-1 rounded-xl border border-slate-800">
              {[
                { id: 'audio' as const, label: istEn ? '🔊 Audio' : '🔊 Ton & Test' },
                { id: 'connect' as const, label: istEn ? '📡 Net & 🎮' : '📡 Netz & 🎮' },
                { id: 'system' as const, label: istEn ? '💾 System' : '💾 System' },
              ].map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setTab(r.id)}
                  className={`rounded-lg py-1.5 px-2 font-extrabold text-[11px] cursor-pointer transition ${
                    tab === r.id
                      ? 'bg-amber-400 text-slate-950 shadow'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>

            {/* Reiter-Inhalt */}
            {tab === 'audio' && <OsTrayAudioPanel audio={hw.audio} istEn={istEn} />}

            {tab === 'connect' && (
              <OsTrayConnectPanel
                netzwerk={hw.netzwerk}
                bluetooth={hw.bluetooth}
                istEn={istEn}
                onMeldung={zeigeKurzMeldung}
              />
            )}

            {tab === 'system' && (
              <div className="space-y-3">
                {/* 🔍 Bildschirmlupe & Wohnzimmer-Zoom */}
                <div className="rounded-xl border border-slate-700/80 bg-slate-900/90 p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                      🔍 {t('os.tools.magnifierTitle')}
                    </span>
                    <button
                      type="button"
                      onClick={() => defaultOsBildschirmLupeEngine.schalteFolgeLinse(!lupe.folgeLinseAktiv)}
                      className={`rounded-lg px-2 py-0.5 text-[10px] font-extrabold cursor-pointer ${
                        lupe.folgeLinseAktiv ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-300 border border-slate-600'
                      }`}
                    >
                      {t('os.tools.lensToggle')}
                    </button>
                  </div>
                  <div className="grid grid-cols-5 gap-1">
                    {[100, 115, 125, 140, 160].map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => defaultOsBildschirmLupeEngine.setzeZoom(pct)}
                        className={`rounded-lg py-1 text-[11px] font-extrabold cursor-pointer ${
                          lupe.zoomProzent === pct ? 'bg-sky-400 text-slate-950' : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                        }`}
                      >
                        {pct}%
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => { setOffen(false); defaultOsBildschirmTastaturEngine.schalteOffen(); }}
                  className="w-full rounded-xl border border-slate-600 bg-slate-800 hover:bg-slate-700 py-2 px-3 text-xs font-extrabold text-amber-200 cursor-pointer"
                >
                  ⌨️ {t('os.vkbd.title')}
                </button>

                {/* Schnellstarter für Kiosk-Systemprogramme */}
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { id: 'linux-taskmanager', icon: '📊', label: t('os.tools.taskMgrBtn') },
                    { id: 'laufwerke-treiber', icon: '💽', label: t('os.tools.disksShort') },
                    { id: 'taschenrechner', icon: '🧮', label: t('os.tools.calcBtn') },
                    { id: 'rechte-verwaltung', icon: '🛡️', label: t('os.tools.permsBtn') },
                    { id: 'wecker-klang', icon: '⏰', label: t('os.tools.alarmBtn') },
                  ].map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => {
                        setOffen(false);
                        window.dispatchEvent(new CustomEvent('matrixel:open-backdrop-stage', { detail: { stage: 'desktop', forceOpen: true } }));
                        defaultOsDockAppRegistry.openApp(`runtime-app:${b.id}`);
                      }}
                      className="rounded-xl border border-slate-600 bg-slate-800 hover:bg-slate-700 py-2 px-1.5 text-[11px] font-extrabold text-slate-100 cursor-pointer truncate"
                    >
                      {b.icon} {b.label}
                    </button>
                  ))}
                </div>
                <div className="rounded-xl border border-slate-700/80 bg-slate-900/90 p-3 space-y-2.5">
                  {hauptSsd && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 font-bold text-slate-100">
                          <HardDrive className="w-4 h-4 text-sky-400" />
                          {hauptSsd.label}
                        </span>
                        <span className="text-[11px] text-amber-300 font-bold tabular-nums">
                          {t('os.tray.freeGb', { gb: hauptSsd.freiGb })}
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
                        <div
                          style={{ width: `${Math.min(100, hauptSsd.belegtProzent)}%` }}
                          className="h-full rounded-full bg-sky-400"
                        />
                      </div>
                    </div>
                  )}

                  {wechselmedien.map((usb) => {
                    const istEingehaengt = usb.eingehaengt !== false && Boolean(usb.mountpunkt);
                    return (
                      <div
                        key={usb.geraetPfad}
                        className="flex items-center justify-between pt-2 border-t border-slate-800"
                      >
                        <span className="inline-flex items-center gap-1.5 truncate max-w-[190px] text-slate-100">
                          <Usb className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          <span className="truncate">{usb.label}</span>
                        </span>
                        {istEingehaengt ? (
                          <button
                            type="button"
                            onClick={async () => {
                              const erg = await defaultOsHardwareClient.wirfLaufwerkAus(usb.geraetPfad);
                              zeigeKurzMeldung(erg.nachricht);
                            }}
                            className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-amber-500/20 text-amber-300 border border-amber-400/40 cursor-pointer"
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
                            className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 cursor-pointer"
                          >
                            ⚡ {t('os.tray.mountUsb')}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="rounded-xl border border-slate-700/80 bg-slate-900/90 p-3 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300 font-semibold">{t('os.tray.autoLockLabel')}</span>
                    <select
                      value={hw.power.autoLockMinuten}
                      onChange={(e) =>
                        void defaultOsHardwareClient.setzePowerOptionen({
                          autoLockMinuten: Number(e.target.value),
                        })
                      }
                      style={{ backgroundColor: '#020617', color: '#f8fafc' }}
                      className="rounded-lg border border-slate-600 px-2 py-1 text-xs font-semibold"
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
                      className="flex items-center justify-center gap-1 rounded-xl border border-slate-600 bg-slate-800 hover:bg-slate-700 py-2 font-bold text-slate-100 cursor-pointer"
                    >
                      <Lock className="w-3.5 h-3.5 text-amber-300" />
                      <span>{t('os.tray.lockButton')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void defaultOsHardwareClient.setzePowerOptionen({ screenOn: false })}
                      className="flex items-center justify-center gap-1 rounded-xl border border-slate-600 bg-slate-800 hover:bg-slate-700 py-2 font-bold text-slate-100 cursor-pointer"
                    >
                      <Moon className="w-3.5 h-3.5 text-sky-300" />
                      <span>{t('os.tray.monitorButton')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const txt = await defaultOsHardwareClient.starteSofortWartung();
                        zeigeKurzMeldung(txt);
                      }}
                      className="flex items-center justify-center gap-1 rounded-xl border border-slate-600 bg-slate-800 hover:bg-slate-700 py-2 font-bold text-slate-100 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                      <span>{t('os.tray.maintenanceButton')}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {meldung && (
              <div className="rounded-xl bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 px-3 py-2 text-xs font-bold">
                {meldung}
              </div>
            )}
          </div>,
          document.body
        )}
    </>
  );
};
