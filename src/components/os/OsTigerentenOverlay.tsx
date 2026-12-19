import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Accessibility, Home, Settings, Sparkles, X } from 'lucide-react';
import { SprachEingabeKnopf } from '../shared/SprachEingabeKnopf';
import { defaultOsBenutzerDomain } from '../../core/os/OsBenutzerDomain';
import { defaultOsCommandBus } from '../../core/os/commandBus/OsCommandBus';
import { defaultOsZustandsClient } from '../../core/os/storage/OsZustandsClient';
import { useTranslation } from '../../i18n/LanguageContext';
import { defaultTigerentenAppStarter } from '../../modules/tigerente/TigerentenAppStarter';
import { TigerentenBuehnenAnsicht } from '../../modules/tigerente/TigerentenBuehnenAnsicht';
import { TigerentenEinstellungsMenu } from '../../modules/tigerente/TigerentenEinstellungsMenu';
import { TigerentenMotorikEngine } from '../../modules/tigerente/TigerentenMotorikEngine';
import {
  STANDARD_ERWACHSENEN_SETTINGS,
  STANDARD_KINDER_NEST_SETTINGS,
  type TigerentenSettings,
} from '../../modules/tigerente/TigerentenTypen';

export const TIGERENTEN_TOGGLE_EVENT = 'matrixel:toggle-tigerenten';
export const TIGERENTEN_MENU_EVENT = 'matrixel:open-tigerenten-menu';
const TIGERENTEN_SSD_KEY = 'os.accessibility.tigerenten.v2';

export function dispatchToggleTigerenten(forceState?: boolean): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent(TIGERENTEN_TOGGLE_EVENT, { detail: { forceState } })
  );
}

export function dispatchOpenTigerentenMenu(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(TIGERENTEN_MENU_EVENT));
}

function basisSettingsFuerAktivenBenutzer(): TigerentenSettings {
  const user = defaultOsBenutzerDomain.gibAktivenBenutzer();
  return user.rolle === 'kind'
    ? STANDARD_KINDER_NEST_SETTINGS
    : STANDARD_ERWACHSENEN_SETTINGS;
}

export const OsTigerentenHeaderButton: React.FC = () => {
  const { t } = useTranslation();
  const [aktiv, setAktiv] = useState(false);

  useEffect(() => {
    const onState = (ev: Event) => {
      const detail = (ev as CustomEvent<{ active?: boolean }>).detail;
      if (typeof detail?.active === 'boolean') setAktiv(detail.active);
    };
    window.addEventListener('matrixel:tigerenten-state', onState);
    return () => window.removeEventListener('matrixel:tigerenten-state', onState);
  }, []);

  return (
    <button
      type="button"
      onClick={() => {
        if (!aktiv) {
          dispatchToggleTigerenten(true);
        } else {
          dispatchOpenTigerentenMenu();
        }
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        dispatchToggleTigerenten(true);
        dispatchOpenTigerentenMenu();
      }}
      title={t('os.tigerenten.toggleTooltip')}
      className={`mx-cmp-icon inline-flex items-center justify-center w-7 h-7 sm:w-8 sm:h-8 rounded-lg transition-all cursor-pointer ${
        aktiv
          ? 'bg-amber-400/25 text-amber-400 ring-1 ring-amber-400/70 shadow-sm'
          : 'opacity-75 hover:opacity-100 hover:bg-[var(--lumina-accent)]/12'
      }`}
    >
      <span className="text-sm leading-none" aria-hidden="true">🐯</span>
    </button>
  );
};

export const OsTigerentenOverlay: React.FC = () => {
  const { language } = useTranslation();
  const istEn = language === 'en';
  const engine = useMemo(() => new TigerentenMotorikEngine(), []);

  const [benutzer, setBenutzer] = useState(() =>
    defaultOsBenutzerDomain.gibAktivenBenutzer()
  );
  const [settings, setSettings] = useState<TigerentenSettings>(() => {
    const basis = basisSettingsFuerAktivenBenutzer();
    const geladen = defaultOsZustandsClient.leseSynchron<Partial<TigerentenSettings>>(
      'user',
      TIGERENTEN_SSD_KEY
    );
    return geladen?.data ? { ...basis, ...geladen.data } : basis;
  });

  const [active, setActive] = useState<boolean>(() => settings.autoStartAktiv);
  const [menuOffen, setMenuOffen] = useState<boolean>(false);
  const [buehneOffen, setBuehneOffen] = useState<boolean>(true);

  const [dwellTargetRect, setDwellTargetRect] = useState<DOMRect | null>(null);
  const [dwellProgress, setDwellProgress] = useState(0);
  const [clickPulseRect, setClickPulseRect] = useState<DOMRect | null>(null);
  const [scanRect, setScanRect] = useState<DOMRect | null>(null);

  const hoveredElRef = useRef<HTMLElement | null>(null);
  const dwellAccumMsRef = useRef<number>(0);
  const lastTickRef = useRef<number>(performance.now());
  const dwellFactorRef = useRef<number>(1);
  const scanIndexRef = useRef<number>(0);
  const scanElRef = useRef<HTMLElement | null>(null);

  const meldeAktivStatus = useCallback((next: boolean) => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('matrixel:tigerenten-state', { detail: { active: next } })
      );
    }
  }, []);

  // Hydrierung beim Start & bei Benutzerwechsel (Rolle 'kind' startet sofort im Kinder-Nest!)
  const ladeFuerAktuellenBenutzer = useCallback(async () => {
    const aktUser = defaultOsBenutzerDomain.gibAktivenBenutzer();
    setBenutzer(aktUser);
    const basis =
      aktUser.rolle === 'kind'
        ? STANDARD_KINDER_NEST_SETTINGS
        : STANDARD_ERWACHSENEN_SETTINGS;

    await defaultOsZustandsClient.hydriereSchluessel('user', TIGERENTEN_SSD_KEY);
    const frisch = defaultOsZustandsClient.leseSynchron<Partial<TigerentenSettings>>(
      'user',
      TIGERENTEN_SSD_KEY
    );
    const kombiniert: TigerentenSettings = frisch?.data
      ? { ...basis, ...frisch.data }
      : basis;

    setSettings(kombiniert);
    setActive(kombiniert.autoStartAktiv);
    setBuehneOffen(true);
    meldeAktivStatus(kombiniert.autoStartAktiv);
  }, [meldeAktivStatus]);

  useEffect(() => {
    void ladeFuerAktuellenBenutzer();
    const unsubUser = defaultOsBenutzerDomain.subscribe(() => {
      void ladeFuerAktuellenBenutzer();
    });
    const unsubStore = defaultOsZustandsClient.abonniereSchluessel(
      'user',
      TIGERENTEN_SSD_KEY,
      () => {
        const basis = basisSettingsFuerAktivenBenutzer();
        const frisch = defaultOsZustandsClient.leseSynchron<Partial<TigerentenSettings>>(
          'user',
          TIGERENTEN_SSD_KEY
        );
        if (frisch?.data) {
          setSettings({ ...basis, ...frisch.data });
        }
      }
    );
    return () => {
      unsubUser();
      unsubStore();
    };
  }, [ladeFuerAktuellenBenutzer]);

  const speichereSettings = useCallback((patch: Partial<TigerentenSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      defaultOsZustandsClient.schreibe('user', TIGERENTEN_SSD_KEY, next);
      if (patch.buehnenModus && patch.buehnenModus !== 'standard') {
        setBuehneOffen(true);
      }
      return next;
    });
  }, []);

  // Sprachbefehle für Nest / Ruhetafel / Tigerenten-Menü registrieren
  useEffect(() => {
    const abmelden = defaultOsCommandBus.registriere({
      id: 'os.tigerenten.buehne',
      kategorie: 'navigation',
      icon: '🐯',
      sicherheit: 'gruen',
      titelKey: 'os.tigerenten.cmdStageTitle',
      statischerTitel: 'Tigerenten-Nest / Sprach-Ruhetafel zeigen',
      sprachMusterDe: ['kinder nest', 'ruhetafel', 'tigerenten menü', 'tigerenten start'],
      sprachMusterEn: ['kids nest', 'voice board', 'tigerenten menu'],
      fuehreAus: (p) => {
        const roh = (p.roherText || '').toLowerCase();
        setActive(true);
        meldeAktivStatus(true);
        if (roh.includes('menü') || roh.includes('menu')) {
          setMenuOffen(true);
        } else {
          setBuehneOffen(true);
        }
        return { ok: true, nachricht: 'Tigerenten-Ansicht geöffnet.' };
      },
    });
    return abmelden;
  }, [meldeAktivStatus]);

  useEffect(() => {
    const onToggle = (ev: Event) => {
      const force = (ev as CustomEvent<{ forceState?: boolean }>).detail?.forceState;
      setActive((prev) => {
        const next = typeof force === 'boolean' ? force : !prev;
        meldeAktivStatus(next);
        if (next) setBuehneOffen(true);
        if (!next) setMenuOffen(false);
        return next;
      });
    };
    const onOpenMenu = () => {
      setActive(true);
      meldeAktivStatus(true);
      setMenuOffen(true);
    };
    window.addEventListener(TIGERENTEN_TOGGLE_EVENT, onToggle);
    window.addEventListener(TIGERENTEN_MENU_EVENT, onOpenMenu);
    return () => {
      window.removeEventListener(TIGERENTEN_TOGGLE_EVENT, onToggle);
      window.removeEventListener(TIGERENTEN_MENU_EVENT, onOpenMenu);
    };
  }, [meldeAktivStatus]);

  // 1) Zitterfester Magnet & Verweil-Klick mit Nachsicht-Puffer
  useEffect(() => {
    if (!active || !settings.dwellEnabled) {
      setDwellTargetRect(null);
      setDwellProgress(0);
      hoveredElRef.current = null;
      dwellAccumMsRef.current = 0;
      return;
    }

    const onPointerMove = (e: PointerEvent) => {
      const hit = engine.findeMagnetZielMitHysterese(
        e.clientX,
        e.clientY,
        hoveredElRef.current,
        settings.tremorStaerke
      );
      if (!hit) {
        hoveredElRef.current = null;
        engine.gebeKlickSperreFrei();
        return;
      }
      if (hoveredElRef.current !== hit.el) {
        hoveredElRef.current = hit.el;
        dwellAccumMsRef.current = 0;
        dwellFactorRef.current = hit.dwellFaktor;
        engine.gebeKlickSperreFrei();
        setDwellProgress(0);
      }
      setDwellTargetRect(hit.rect);
    };

    lastTickRef.current = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const dt = Math.min(80, now - lastTickRef.current);
      lastTickRef.current = now;

      const el = hoveredElRef.current;
      if (!el || !document.body.contains(el)) {
        // Sanftes Abschmelzen statt hartem Sofort-Reset bei kurzem Zittern!
        if (dwellAccumMsRef.current > 0) {
          dwellAccumMsRef.current = Math.max(0, dwellAccumMsRef.current - dt * 0.65);
          const zielMs = settings.dwellMs * dwellFactorRef.current;
          setDwellProgress(dwellAccumMsRef.current / zielMs);
          if (dwellAccumMsRef.current === 0) {
            setDwellTargetRect(null);
          }
        } else {
          setDwellTargetRect(null);
          setDwellProgress(0);
        }
        return;
      }

      if (engine.istNochInKlickSperre(el)) {
        setDwellTargetRect(el.getBoundingClientRect());
        setDwellProgress(0);
        return;
      }

      const zielMs = settings.dwellMs * dwellFactorRef.current;
      dwellAccumMsRef.current = Math.min(zielMs, dwellAccumMsRef.current + dt);
      const ratio = dwellAccumMsRef.current / zielMs;
      setDwellProgress(ratio);
      setDwellTargetRect(el.getBoundingClientRect());

      if (ratio >= 1) {
        dwellAccumMsRef.current = 0;
        setDwellProgress(0);
        const r = engine.loeseEchtenKlickAus(el, settings.klickTonAktiv);
        setClickPulseRect(r);
        window.setTimeout(() => setClickPulseRect(null), 420);
      }
    }, 35);

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.clearInterval(timer);
    };
  }, [active, engine, settings.dwellEnabled, settings.dwellMs, settings.tremorStaerke, settings.klickTonAktiv]);

  // 2) Sichtbares 1-Taster-Wanderlicht (nimmt Tigerenten-Leiste mit, ignoriert Verdecktes hinter Roller!)
  useEffect(() => {
    if (!active || !settings.scanEnabled) {
      setScanRect(null);
      scanElRef.current = null;
      return;
    }

    const stepScan = () => {
      const ziele = engine.sammleWanderlichtZiele();
      if (ziele.length === 0) {
        scanElRef.current = null;
        setScanRect(null);
        return;
      }
      scanIndexRef.current = (scanIndexRef.current + 1) % ziele.length;
      const chosen = ziele[scanIndexRef.current];
      scanElRef.current = chosen;
      chosen.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      setScanRect(chosen.getBoundingClientRect());
    };

    stepScan();
    const id = window.setInterval(stepScan, settings.scanStepMs);

    const onKeyDown = (e: KeyboardEvent) => {
      if (engine.istTippenAktiv()) return;
      if ((e.code === 'Space' || e.code === 'Enter') && scanElRef.current) {
        e.preventDefault();
        const r = engine.loeseEchtenKlickAus(scanElRef.current, settings.klickTonAktiv);
        setClickPulseRect(r);
        window.setTimeout(() => setClickPulseRect(null), 420);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [active, engine, settings.scanEnabled, settings.scanStepMs, settings.klickTonAktiv]);

  if (!active) return null;

  const ringRadius = 22;
  const circumference = 2 * Math.PI * ringRadius;
  const dashOffset = circumference * (1 - dwellProgress);

  return (
    <>
      <TigerentenBuehnenAnsicht
        modus={settings.buehnenModus}
        buehneOffen={buehneOffen}
        benutzerName={benutzer.name}
        sprachHilfeAktiv={settings.sprachHilfeAktiv}
        onVerlasseBuehneZuApp={() => setBuehneOffen(false)}
        onOeffneTigerentenMenu={() => setMenuOffen(true)}
      />

      <div className="fixed inset-0 z-[9990] pointer-events-none select-none overflow-hidden">
        {/* Bedienbare Tigerenten-Steuerpille oben mittig (OHNE data-tigerenten-ignore!) */}
        <div className="pointer-events-auto fixed top-11 left-1/2 -translate-x-1/2 flex flex-wrap items-center justify-center gap-2 rounded-2xl border-2 border-amber-400/75 bg-zinc-950/92 text-amber-100 px-3.5 py-1.5 shadow-2xl backdrop-blur-md text-xs max-w-[96vw]">
          <button
            type="button"
            onClick={() => setMenuOffen(true)}
            className="rounded-xl bg-amber-400 text-zinc-950 px-3 py-1.5 font-extrabold cursor-pointer inline-flex items-center gap-1.5 hover:bg-amber-300 transition"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>🐯 {istEn ? 'Modes & Menu' : 'Modus & Menü'}</span>
          </button>

          {settings.buehnenModus !== 'standard' && !buehneOffen && (
            <button
              type="button"
              onClick={() => setBuehneOffen(true)}
              className="rounded-xl bg-emerald-400 text-zinc-950 px-3 py-1.5 font-extrabold cursor-pointer inline-flex items-center gap-1.5 hover:bg-emerald-300 transition"
            >
              <Home className="w-3.5 h-3.5" />
              <span>
                {settings.buehnenModus === 'kinder-nest'
                  ? istEn ? 'Back to Nest' : 'Kinder-Nest'
                  : istEn ? 'Voice Board' : 'Ruhetafel'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setBuehneOffen(false);
              void defaultTigerentenAppStarter.oeffneMeineStimme();
            }}
            className="rounded-xl bg-amber-500/25 border border-amber-400/60 px-2.5 py-1.5 font-bold text-amber-200 hover:bg-amber-500/40 cursor-pointer inline-flex items-center gap-1"
          >
            <Accessibility className="w-3.5 h-3.5" />
            <span>🗣️ {istEn ? 'My Voice' : 'Meine Stimme'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setBuehneOffen(false);
              void defaultTigerentenAppStarter.oeffneGeschichtenApo();
            }}
            className="rounded-xl bg-pink-500/25 border border-pink-400/60 px-2.5 py-1.5 font-bold text-pink-200 hover:bg-pink-500/40 cursor-pointer inline-flex items-center gap-1"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>🧚 {istEn ? 'Stories' : 'Geschichten'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setBuehneOffen(false);
              void defaultTigerentenAppStarter.oeffneAugenLied();
            }}
            className="rounded-xl bg-violet-500/25 border border-violet-400/60 px-2.5 py-1.5 font-bold text-violet-200 hover:bg-violet-500/40 cursor-pointer inline-flex items-center gap-1"
          >
            <span>👁️🎶 {istEn ? 'Eye Song' : 'Augen-Lied'}</span>
          </button>

          <button
            type="button"
            onClick={() => speichereSettings({ dwellEnabled: !settings.dwellEnabled })}
            className={`rounded-xl px-2.5 py-1.5 font-semibold cursor-pointer transition ${
              settings.dwellEnabled
                ? 'bg-amber-400/90 text-zinc-950'
                : 'bg-white/10 text-amber-100'
            }`}
          >
            🧲 {settings.dwellEnabled ? 'AN' : 'AUS'}
          </button>

          <button
            type="button"
            onClick={() => speichereSettings({ scanEnabled: !settings.scanEnabled })}
            className={`rounded-xl px-2.5 py-1.5 font-semibold cursor-pointer transition ${
              settings.scanEnabled
                ? 'bg-emerald-400 text-zinc-950'
                : 'bg-white/10 text-amber-100'
            }`}
          >
            🔆 1-Taster {settings.scanEnabled ? 'AN' : 'AUS'}
          </button>

          {settings.sprachHilfeAktiv && (
            <div className="inline-flex items-center">
              <SprachEingabeKnopf
                kompakt
                sprache={istEn ? 'en-US' : 'de-DE'}
                titelStart={istEn ? 'Speak command' : 'Sprachbefehl sagen'}
                onTextErkannt={(txt) => {
                  void defaultOsCommandBus.verarbeiteSprachOderTextBefehl(
                    txt,
                    istEn ? 'en' : 'de'
                  );
                }}
              />
            </div>
          )}

          <button
            type="button"
            data-tigerenten-long-dwell="true"
            onClick={() => dispatchToggleTigerenten(false)}
            className="rounded-xl p-1.5 bg-white/10 hover:bg-rose-500/40 cursor-pointer"
            title={istEn ? 'Hold longer to close Tigerenten' : 'Länger halten zum Beenden der Tigerenten-Hilfe'}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Magnet-Rahmen & goldener Verweil-Sonnenring */}
        {dwellTargetRect && settings.dwellEnabled && (
          <>
            <div
              style={{
                left: dwellTargetRect.left - 4,
                top: dwellTargetRect.top - 4,
                width: dwellTargetRect.width + 8,
                height: dwellTargetRect.height + 8,
              }}
              className="fixed rounded-xl border-2 border-amber-400 shadow-[0_0_20px_rgba(251,191,36,0.45)] transition-all duration-75"
            />
            {dwellProgress > 0.04 && (
              <svg
                width={56}
                height={56}
                style={{
                  left: dwellTargetRect.left + dwellTargetRect.width / 2 - 28,
                  top: dwellTargetRect.top + dwellTargetRect.height / 2 - 28,
                }}
                className="fixed drop-shadow-[0_0_10px_rgba(251,191,36,0.9)]"
              >
                <circle
                  cx={28}
                  cy={28}
                  r={ringRadius}
                  fill="rgba(24,24,27,0.65)"
                  stroke="rgba(251,191,36,0.28)"
                  strokeWidth={5}
                />
                <circle
                  cx={28}
                  cy={28}
                  r={ringRadius}
                  fill="none"
                  stroke="#fbbf24"
                  strokeWidth={5}
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                  transform="rotate(-90 28 28)"
                />
              </svg>
            )}
          </>
        )}

        {/* 1-Taster-Wanderlicht-Rahmen */}
        {scanRect && settings.scanEnabled && (
          <div
            style={{
              left: scanRect.left - 6,
              top: scanRect.top - 6,
              width: scanRect.width + 12,
              height: scanRect.height + 12,
            }}
            className="fixed rounded-2xl border-4 border-emerald-400 shadow-[0_0_28px_rgba(52,211,153,0.75)] transition-all duration-150"
          />
        )}

        {/* Sanfter goldener Klick-Impuls */}
        {clickPulseRect && (
          <div
            style={{
              left: clickPulseRect.left - 8,
              top: clickPulseRect.top - 8,
              width: clickPulseRect.width + 16,
              height: clickPulseRect.height + 16,
            }}
            className="fixed rounded-2xl border-4 border-amber-300 bg-amber-300/25 animate-ping"
          />
        )}
      </div>

      <TigerentenEinstellungsMenu
        offen={menuOffen}
        benutzerName={benutzer.name}
        benutzerEmoji={benutzer.emoji}
        settings={settings}
        onPatch={speichereSettings}
        onClose={() => setMenuOffen(false)}
        onDeaktiviereKomplett={() => {
          setMenuOffen(false);
          speichereSettings({ autoStartAktiv: false });
          dispatchToggleTigerenten(false);
        }}
      />
    </>
  );
};
