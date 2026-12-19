import { MxSelect } from '../../core/ui/MxSelect';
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
import { defaultOsBildschirmTastaturEngine } from '../../core/os/OsBildschirmTastaturEngine';
import { defaultOsGamepadEngine } from '../../core/os/OsGamepadEngine';
import { defaultOsHardwareClient } from '../../core/os/OsHardwareClient';
import { useTranslation } from '../../i18n/LanguageContext';
import { defaultOsDockAppRegistry } from '../../modules/osDock/OsDockAppRegistry';
import { OsAlarmUndTastaturHost } from '../os/OsAlarmUndTastaturHost';
import { OsLockscreenOverlay } from '../os/OsLockscreenOverlay';
import { OsSudoModalHost } from '../os/OsSudoModalHost';
import { OsTrayAudioPanel } from './osTray/OsTrayAudioPanel';
import { OsTrayConnectPanel } from './osTray/OsTrayConnectPanel';

type CockpitTab = 'audio' | 'connect' | 'system';

/**
 * Matrixel System-Cockpit (Portal außerhalb der scrollbaren Kopfleiste):
 * Passt sich über .mx-menu / .mx-card / .mx-btn / .mx-choice automatisch allen 12
 * Matrixel-Designs (Hell & Dunkel) sowie den Sprachdateien (de.json / en.json) an.
 */
export const OsSystemTrayButton: React.FC = () => {
  const { t } = useTranslation();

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
    const unsubLupe = defaultOsBildschirmLupeEngine.subscribe(() =>
      setLupe({ ...defaultOsBildschirmLupeEngine.gibZustand() })
    );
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
        style={{ color: 'var(--mx-card-fg)' }}
        className="min-h-[34px] px-2.5 mr-1 inline-flex items-center gap-1.5 rounded-full border border-[var(--mx-card-border)] bg-[var(--mx-btn-soft-bg,transparent)] text-xs font-bold hover:border-[var(--lumina-accent)] transition-colors cursor-pointer shrink-0"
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
          className={
            'w-2 h-2 rounded-full ' +
            (hw.netzwerk.tailscale.aktiv
              ? 'bg-emerald-500'
              : hw.netzwerk.online
              ? 'bg-sky-500'
              : 'bg-amber-500')
          }
        />
      </button>

      {offen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popupRef}
            style={{
              position: 'fixed',
              top: pos.top + 'px',
              right: pos.right + 'px',
              width: 'min(376px, calc(100vw - 20px))',
              maxHeight: 'calc(100vh - 70px)',
              zIndex: 9990,
            }}
            className="mx-menu text-xs overflow-y-auto select-none"
          >
            <div className="p-2 flex flex-col gap-3">
              {/* Kopfzeile im aktiven Design */}
              <div
                className="flex items-center justify-between pb-2.5 border-b"
                style={{ borderColor: 'var(--mx-divider-color, rgba(148,163,184,0.22))' }}
              >
                <div className="font-extrabold uppercase tracking-wider text-[11px] text-[var(--lumina-accent-text,var(--lumina-accent))] flex items-center gap-1.5">
                  <span>🐧</span>
                  <span>{t('os.tray.cockpit.title')}</span>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void defaultOsHardwareClient.ladeUebersicht(true)}
                    className="mx-btn p-1.5 rounded-lg cursor-pointer"
                    title={t('os.tray.refreshTooltip')}
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setOffen(false)}
                    className="mx-btn p-1.5 rounded-lg cursor-pointer"
                    title={t('os.tray.cockpit.closeTooltip')}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* 3 Reiter sauber nebeneinander im mx-segment */}
              <div className="mx-segment grid grid-cols-3 gap-1 p-1 rounded-xl">
                {(
                  [
                    { id: 'audio' as const, label: t('os.tray.cockpit.tabAudio') },
                    { id: 'connect' as const, label: t('os.tray.cockpit.tabConnect') },
                    { id: 'system' as const, label: t('os.tray.cockpit.tabSystem') },
                  ]
                ).map((r) => {
                  const aktiv = tab === r.id;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setTab(r.id)}
                      className={
                        'rounded-lg py-1.5 px-1.5 font-extrabold text-[11px] cursor-pointer transition truncate ' +
                        (aktiv
                          ? 'bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg,#ffffff)] shadow-xs'
                          : 'opacity-75 hover:opacity-100')
                      }
                    >
                      {r.label}
                    </button>
                  );
                })}
              </div>

              {/* Reiter-Inhalt */}
              {tab === 'audio' && <OsTrayAudioPanel audio={hw.audio} />}

              {tab === 'connect' && (
                <OsTrayConnectPanel
                  netzwerk={hw.netzwerk}
                  bluetooth={hw.bluetooth}
                  onMeldung={zeigeKurzMeldung}
                />
              )}

              {tab === 'system' && (
                <div className="space-y-3">
                  {/* 🔍 Bildschirmlupe & Wohnzimmer-Zoom */}
                  <div className="mx-card rounded-xl p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--lumina-accent-text,var(--lumina-accent))]">
                        🔍 {t('os.tools.magnifierTitle')}
                      </span>
                      <button
                        type="button"
                        data-active={lupe.folgeLinseAktiv ? 'true' : 'false'}
                        onClick={() =>
                          defaultOsBildschirmLupeEngine.schalteFolgeLinse(!lupe.folgeLinseAktiv)
                        }
                        className="mx-choice rounded-lg px-2.5 py-0.5 text-[10px] font-extrabold cursor-pointer"
                      >
                        {t('os.tools.lensToggle')}
                      </button>
                    </div>
                    <div className="grid grid-cols-5 gap-1">
                      {[100, 115, 125, 140, 160].map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          data-active={lupe.zoomProzent === pct ? 'true' : 'false'}
                          onClick={() => defaultOsBildschirmLupeEngine.setzeZoom(pct)}
                          className="mx-choice rounded-lg py-1 text-[11px] font-extrabold cursor-pointer"
                        >
                          {pct}%
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setOffen(false);
                      defaultOsBildschirmTastaturEngine.schalteOffen();
                    }}
                    className="mx-btn w-full rounded-xl py-2 px-3 text-xs font-extrabold cursor-pointer"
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
                          window.dispatchEvent(
                            new CustomEvent('matrixel:open-backdrop-stage', {
                              detail: { stage: 'desktop', forceOpen: true },
                            })
                          );
                          defaultOsDockAppRegistry.openApp('runtime-app:' + b.id);
                        }}
                        className="mx-btn rounded-xl py-2 px-1.5 text-[11px] font-extrabold cursor-pointer truncate"
                      >
                        {b.icon} {b.label}
                      </button>
                    ))}
                  </div>

                  {/* Laufwerke & USB */}
                  <div className="mx-card rounded-xl p-3 space-y-2.5">
                    {hauptSsd && (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="inline-flex items-center gap-1.5 font-bold">
                            <HardDrive className="w-4 h-4 text-[var(--lumina-accent)]" />
                            {hauptSsd.label}
                          </span>
                          <span className="text-[11px] text-[var(--lumina-accent-text,var(--lumina-accent))] font-bold tabular-nums">
                            {t('os.tray.freeGb', { gb: hauptSsd.freiGb })}
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                          <div
                            style={{ width: Math.min(100, hauptSsd.belegtProzent) + '%' }}
                            className="h-full rounded-full bg-[var(--lumina-accent)]"
                          />
                        </div>
                      </div>
                    )}

                    {wechselmedien.map((usb) => {
                      const istEingehaengt = usb.eingehaengt !== false && Boolean(usb.mountpunkt);
                      return (
                        <div
                          key={usb.geraetPfad}
                          className="flex items-center justify-between pt-2 border-t"
                          style={{ borderColor: 'var(--mx-divider-color, rgba(148,163,184,0.22))' }}
                        >
                          <span className="inline-flex items-center gap-1.5 truncate max-w-[190px]">
                            <Usb className="w-3.5 h-3.5 text-[var(--lumina-accent)] shrink-0" />
                            <span className="truncate">{usb.label}</span>
                          </span>
                          {istEingehaengt ? (
                            <button
                              type="button"
                              onClick={async () => {
                                const erg = await defaultOsHardwareClient.wirfLaufwerkAus(
                                  usb.geraetPfad
                                );
                                zeigeKurzMeldung(erg.nachricht);
                              }}
                              className="mx-btn px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer"
                            >
                              ⏏ {t('os.tray.ejectUsb')}
                            </button>
                          ) : (
                            <button
                              type="button"
                              data-variant="primary"
                              onClick={async () => {
                                const erg = await defaultOsHardwareClient.haengeLaufwerkEin(
                                  usb.geraetPfad
                                );
                                zeigeKurzMeldung(erg.nachricht);
                              }}
                              className="mx-btn px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer"
                            >
                              ⚡ {t('os.tray.mountUsb')}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Sperre, Monitor & Wartung */}
                  <div className="mx-card rounded-xl p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold opacity-85">{t('os.tray.autoLockLabel')}</span>
                      <MxSelect
                        value={String(hw.power.autoLockMinuten)}
                        onChange={(val) =>
                          void defaultOsHardwareClient.setzePowerOptionen({
                            autoLockMinuten: Number(val),
                          })
                        }
                        align="right"
                        options={[
                          { value: '0', label: t('os.tray.autoLockOff') },
                          { value: '15', label: t('os.tray.autoLockMinutes', { min: 15 }) },
                          { value: '30', label: t('os.tray.autoLockMinutes', { min: 30 }) },
                          { value: '60', label: t('os.tray.autoLockMinutes', { min: 60 }) },
                        ]}
                      />
                    </div>

                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setOffen(false);
                          defaultOsHardwareClient.sperreBildschirm();
                        }}
                        className="mx-btn flex items-center justify-center gap-1 rounded-xl py-2 font-bold cursor-pointer"
                      >
                        <Lock className="w-3.5 h-3.5 text-[var(--lumina-accent)]" />
                        <span>{t('os.tray.lockButton')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void defaultOsHardwareClient.setzePowerOptionen({ screenOn: false })
                        }
                        className="mx-btn flex items-center justify-center gap-1 rounded-xl py-2 font-bold cursor-pointer"
                      >
                        <Moon className="w-3.5 h-3.5 text-[var(--lumina-accent)]" />
                        <span>{t('os.tray.monitorButton')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const txt = await defaultOsHardwareClient.starteSofortWartung();
                          zeigeKurzMeldung(txt);
                        }}
                        className="mx-btn flex items-center justify-center gap-1 rounded-xl py-2 font-bold cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-[var(--lumina-accent)]" />
                        <span>{t('os.tray.maintenanceButton')}</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {meldung && (
                <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-800 dark:text-emerald-200 px-3 py-2 text-xs font-bold">
                  {meldung}
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
