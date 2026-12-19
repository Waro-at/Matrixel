import React, { useCallback, useEffect, useState } from 'react';
import { Accessibility, AlertTriangle, Check, Copy, Mail, Sparkles } from 'lucide-react';
import {
  dispatchOpenTigerentenMenu,
  dispatchToggleTigerenten,
} from '../os/OsTigerentenOverlay';
import { defaultOsBenutzerDomain } from '../../core/os/OsBenutzerDomain';
import { defaultOsLebensweltDomain } from '../../core/os/OsLebensweltDomain';
import { defaultOsZustandsClient } from '../../core/os/storage/OsZustandsClient';
import { useTranslation } from '../../i18n/LanguageContext';
import {
  STANDARD_ERWACHSENEN_SETTINGS,
  STANDARD_KINDER_NEST_SETTINGS,
  TIGERENTEN_START_REZEPTE,
  type TigerentenBuehnenModus,
  type TigerentenSettings,
  type TigerentenTremorStaerke,
} from '../../modules/tigerente/TigerentenTypen';

const TIGERENTEN_SSD_KEY = 'os.accessibility.tigerenten.v2';
const FEEDBACK_EMAIL = 'info@matrixel.org';

function leseInitialTigerentenSettings(): TigerentenSettings {
  const user = defaultOsBenutzerDomain.gibAktivenBenutzer();
  const basis =
    user.rolle === 'kind'
      ? STANDARD_KINDER_NEST_SETTINGS
      : STANDARD_ERWACHSENEN_SETTINGS;
  const geladen = defaultOsZustandsClient.leseSynchron<Partial<TigerentenSettings>>(
    'user',
    TIGERENTEN_SSD_KEY
  );
  return geladen?.data ? { ...basis, ...geladen.data } : basis;
}

export const BarrierefreiheitStage: React.FC = () => {
  const { t, language } = useTranslation();
  const istEn = language === 'en';

  const [cfg, setCfg] = useState<TigerentenSettings>(() => leseInitialTigerentenSettings());
  const [liveAktiv, setLiveAktiv] = useState<boolean>(() =>
    defaultOsLebensweltDomain.istTigerentenAktiv() || cfg.autoStartAktiv
  );
  const [mailKopiert, setMailKopiert] = useState(false);

  useEffect(() => {
    const sync = () => setCfg(leseInitialTigerentenSettings());
    const unsubStore = defaultOsZustandsClient.abonniereSchluessel(
      'user',
      TIGERENTEN_SSD_KEY,
      sync
    );
    const unsubLebenswelt = defaultOsLebensweltDomain.abonniere(() => {
      setLiveAktiv(defaultOsLebensweltDomain.istTigerentenAktiv());
    });
    const onState = (ev: Event) => {
      const detail = (ev as CustomEvent<{ active?: boolean }>).detail;
      if (typeof detail?.active === 'boolean') setLiveAktiv(detail.active);
    };
    window.addEventListener('matrixel:tigerenten-state', onState);
    return () => {
      unsubStore();
      unsubLebenswelt();
      window.removeEventListener('matrixel:tigerenten-state', onState);
    };
  }, []);

  const patcheCfg = useCallback((patch: Partial<TigerentenSettings>) => {
    setCfg((prev) => {
      const next = { ...prev, ...patch };
      defaultOsZustandsClient.schreibe('user', TIGERENTEN_SSD_KEY, next);
      return next;
    });
  }, []);

  const schalteAssistenz = (sollAktiv: boolean) => {
    setLiveAktiv(sollAktiv);
    dispatchToggleTigerenten(sollAktiv);
    if (sollAktiv) {
      defaultOsLebensweltDomain.setzeModus('barrierefrei');
    } else if (defaultOsLebensweltDomain.gibModus() === 'barrierefrei') {
      defaultOsLebensweltDomain.setzeModus('wohnzimmer');
    }
  };

  const kopiereEmail = async () => {
    try {
      await navigator.clipboard.writeText(FEEDBACK_EMAIL);
      setMailKopiert(true);
      window.setTimeout(() => setMailKopiert(false), 2000);
    } catch {
      // Zwischenablage optional
    }
  };

  const buehnenStufen: Array<{
    id: TigerentenBuehnenModus;
    icon: string;
    titel: string;
    kurz: string;
  }> = [
    {
      id: 'kinder-nest',
      icon: '🐣',
      titel: istEn ? '1. Kids Nest (4 Giant Tiles)' : '1. Kinder-Nest (4 Riesen-Kacheln)',
      kurz: istEn
        ? 'Calm safe island (My Voice, Stories, Paint, Play) without technical clutter'
        : 'Ruhige Wohlfühl-Bühne (Meine Stimme, Geschichten, Malen, Spiel) ohne Technik-Ballast',
    },
    {
      id: 'standard',
      icon: '🌱',
      titel: istEn ? '2. Grow-With-Me Full Matrixel OS' : '2. Mitwachs-Modus (Volles Matrixel-OS)',
      kurz: istEn
        ? 'Full Matrixel workspace while keeping snap magnet, dwell click & scanning active'
        : 'Komplette Matrixel-Oberfläche – Einrast-Magnet, Verweil-Klick & Wanderlicht bleiben aktiv',
    },
    {
      id: 'sprach-ruhe',
      icon: '🎙️',
      titel: istEn ? '3. Pure Voice Calm (Zero Buttons)' : '3. Reine Sprach-Ruhe (Gar keine Knöpfe)',
      kurz: istEn
        ? 'Calm reminder board showing clear spoken phrases without click stress'
        : 'Ruhige Gedächtnis-Tafel nur mit klaren Sprachbefehlen ganz ohne Klick-Stress',
    },
  ];

  const tremorOptionen: Array<{ id: TigerentenTremorStaerke; label: string }> = [
    { id: 'sanft', label: istEn ? 'Gentle' : 'Sanft' },
    { id: 'mittel', label: istEn ? 'Medium' : 'Mittel' },
    { id: 'stark', label: istEn ? 'Strong Cushion' : 'Starkes Ruhe-Polster' },
  ];

  return (
    <div className="space-y-5">
      <div
        className="mx-card rounded-2xl p-4 sm:p-5 space-y-3 border-2"
        style={{
          borderColor: 'color-mix(in srgb, #f59e0b 65%, var(--mx-card-border))',
          background: 'color-mix(in srgb, #f59e0b 10%, var(--mx-card-bg))',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-extrabold bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-500/40">
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>{t('settings.a11y.experimentalBadge')}</span>
          </span>
          <span className="text-xs font-mono opacity-75">{FEEDBACK_EMAIL}</span>
        </div>

        <div className="text-sm sm:text-base font-bold">
          {t('settings.a11y.experimentalNotice')}
        </div>
        <p className="text-xs leading-relaxed opacity-85">
          {t('settings.a11y.experimentalSub')}
        </p>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <a
            href={'mailto:' + FEEDBACK_EMAIL + '?subject=Matrixel%20Barrierefreiheit%20Feedback'}
            className="mx-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold"
            data-variant="primary"
          >
            <Mail className="w-3.5 h-3.5" />
            <span>{t('settings.a11y.contactBtn')}</span>
          </a>
          <button
            type="button"
            onClick={() => void kopiereEmail()}
            className="mx-btn inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold cursor-pointer"
          >
            {mailKopiert ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{mailKopiert ? t('settings.a11y.copiedMail') : t('settings.a11y.copyMailBtn')}</span>
          </button>
        </div>
      </div>

      <div className="mx-card rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5 max-w-xl">
            <div className="text-sm sm:text-base font-bold flex items-center gap-2">
              <Accessibility className="w-4 h-4 text-[var(--lumina-accent)]" />
              <span>{t('settings.a11y.mainToggleTitle')}</span>
            </div>
            <p className="text-xs opacity-75">{t('settings.a11y.mainToggleSub')}</p>
          </div>

          <button
            type="button"
            onClick={() => schalteAssistenz(!liveAktiv)}
            className="mx-btn rounded-xl px-4 py-2.5 text-xs font-extrabold cursor-pointer"
            data-variant={liveAktiv ? 'primary' : undefined}
            aria-pressed={liveAktiv}
          >
            {liveAktiv ? t('settings.a11y.activeBtn') : t('settings.a11y.inactiveBtn')}
          </button>
        </div>

        <label className="flex items-center gap-2.5 text-xs font-medium cursor-pointer pt-1">
          <input
            type="checkbox"
            checked={cfg.autoStartAktiv}
            onChange={(e) => patcheCfg({ autoStartAktiv: e.target.checked })}
            className="w-4 h-4 accent-[var(--lumina-accent)] rounded"
          />
          <span>{t('settings.a11y.autoStartLabel')}</span>
        </label>
      </div>

      <div className="mx-card rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="text-sm font-bold flex items-center gap-1.5">
          <Sparkles className="w-4 h-4 text-[var(--lumina-accent)]" />
          <span>{t('settings.a11y.recipesTitle')}</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {TIGERENTEN_START_REZEPTE.map((rez) => (
            <button
              key={rez.id}
              type="button"
              onClick={() => {
                patcheCfg(rez.patch);
                schalteAssistenz(true);
              }}
              className="mx-choice rounded-xl p-3 text-left transition-all cursor-pointer space-y-1"
            >
              <div className="text-xs font-bold flex items-center gap-1.5">
                <span>{rez.icon}</span>
                <span>{istEn ? rez.titelEn : rez.titelDe}</span>
              </div>
              <div className="text-[11px] opacity-75 leading-snug">
                {istEn ? rez.kurzEn : rez.kurzDe}
              </div>
            </button>
          ))}
        </div>
      </div>

      <div className="mx-card rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="text-sm font-bold">{t('settings.a11y.stageModeTitle')}</div>
        <div className="grid grid-cols-1 gap-2">
          {buehnenStufen.map((st) => {
            const aktiv = cfg.buehnenModus === st.id;
            return (
              <button
                key={st.id}
                type="button"
                data-active={aktiv ? 'true' : 'false'}
                aria-pressed={aktiv}
                onClick={() => patcheCfg({ buehnenModus: st.id })}
                className="mx-choice rounded-xl p-3 text-left flex items-start justify-between gap-3 cursor-pointer"
              >
                <div className="space-y-0.5">
                  <div className="text-xs font-bold">
                    {st.icon} {st.titel}
                  </div>
                  <div className="text-[11px] opacity-75">{st.kurz}</div>
                </div>
                {aktiv && <Check className="w-4 h-4 shrink-0 text-[var(--lumina-accent)] mt-0.5" />}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mx-card rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="text-sm font-bold">{t('settings.a11y.motorTitle')}</div>

        <label className="flex items-center justify-between gap-3 text-xs font-semibold cursor-pointer">
          <span>{t('settings.a11y.dwellToggle')}</span>
          <input
            type="checkbox"
            checked={cfg.dwellEnabled}
            onChange={(e) => patcheCfg({ dwellEnabled: e.target.checked })}
            className="w-4 h-4 accent-[var(--lumina-accent)]"
          />
        </label>

        <div className="space-y-1.5">
          <div className="text-xs opacity-80">{t('settings.a11y.dwellSpeed')}</div>
          <div className="grid grid-cols-3 gap-2">
            {[800, 1200, 1800].map((ms) => (
              <button
                key={ms}
                type="button"
                data-active={cfg.dwellMs === ms ? 'true' : 'false'}
                aria-pressed={cfg.dwellMs === ms}
                onClick={() => patcheCfg({ dwellMs: ms })}
                className="mx-choice rounded-xl py-2 px-3 text-xs font-bold cursor-pointer"
              >
                {(ms / 1000).toFixed(1)} s
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="text-xs opacity-80">{t('settings.a11y.tremorStrength')}</div>
          <div className="grid grid-cols-3 gap-2">
            {tremorOptionen.map((opt) => (
              <button
                key={opt.id}
                type="button"
                data-active={cfg.tremorStaerke === opt.id ? 'true' : 'false'}
                aria-pressed={cfg.tremorStaerke === opt.id}
                onClick={() => patcheCfg({ tremorStaerke: opt.id })}
                className="mx-choice rounded-xl py-2 px-2.5 text-xs font-bold cursor-pointer"
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <label className="flex items-center justify-between gap-3 text-xs font-semibold cursor-pointer pt-1">
          <span>{t('settings.a11y.scanToggle')}</span>
          <input
            type="checkbox"
            checked={cfg.scanEnabled}
            onChange={(e) => patcheCfg({ scanEnabled: e.target.checked })}
            className="w-4 h-4 accent-[var(--lumina-accent)]"
          />
        </label>

        <label className="flex items-center justify-between gap-3 text-xs font-semibold cursor-pointer">
          <span>{t('settings.a11y.clickSoundToggle')}</span>
          <input
            type="checkbox"
            checked={cfg.klickTonAktiv}
            onChange={(e) => patcheCfg({ klickTonAktiv: e.target.checked })}
            className="w-4 h-4 accent-[var(--lumina-accent)]"
          />
        </label>

        <div className="pt-2">
          <button
            type="button"
            onClick={() => {
              schalteAssistenz(true);
              dispatchOpenTigerentenMenu();
            }}
            className="mx-btn rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer"
          >
            {t('settings.a11y.openLiveMenuBtn')}
          </button>
        </div>
      </div>
    </div>
  );
};
