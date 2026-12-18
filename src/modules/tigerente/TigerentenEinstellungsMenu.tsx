import React from 'react';
import { Check, Volume2, VolumeX, X } from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext';
import {
  TIGERENTEN_START_REZEPTE,
  type TigerentenBuehnenModus,
  type TigerentenSettings,
  type TigerentenTremorStaerke,
} from './TigerentenTypen';

export interface TigerentenEinstellungsMenuProps {
  offen: boolean;
  benutzerName: string;
  benutzerEmoji: string;
  settings: TigerentenSettings;
  onPatch: (patch: Partial<TigerentenSettings>) => void;
  onClose: () => void;
  onDeaktiviereKomplett: () => void;
}

export const TigerentenEinstellungsMenu: React.FC<TigerentenEinstellungsMenuProps> = ({
  offen,
  benutzerName,
  benutzerEmoji,
  settings,
  onPatch,
  onClose,
  onDeaktiviereKomplett,
}) => {
  const { language } = useTranslation();
  const istEn = language === 'en';

  if (!offen) return null;

  const buehnenOptionen: Array<{
    id: TigerentenBuehnenModus;
    icon: string;
    titel: string;
    untertitel: string;
  }> = [
    {
      id: 'kinder-nest',
      icon: '🐣',
      titel: istEn ? '1. Giant Tiles (Kids Nest)' : '1. Große Herzens-Kacheln (Kinder-Nest)',
      untertitel: istEn
        ? '4 huge calm buttons (My Voice, Stories, Paint, Play) – zero clutter'
        : '4 riesige, ruhige Wohlfühl-Flächen (Stimme, Geschichten, Malen, Spiel) ohne Technik-Ballast',
    },
    {
      id: 'standard',
      icon: '🌱',
      titel: istEn ? '2. Grow-With-Me Matrixel OS' : '2. Mitwachs-Modus (Volles Matrixel-OS)',
      untertitel: istEn
        ? 'Full youth & adult workspace while keeping your chosen motor/voice aids'
        : 'Normale Oberfläche für Jugendliche & Erwachsene – alle gewählten Hilfen bleiben aktiv!',
    },
    {
      id: 'sprach-ruhe',
      icon: '🎙️',
      titel: istEn ? '3. Zero Buttons (Voice Reminders Only)' : '3. Gar keine Knöpfe (Nur Sprach-Erinnerungen)',
      untertitel: istEn
        ? 'Calm board showing only clear spoken phrases to say out loud'
        : 'Ruhige Tafel ganz ohne Klick-Stress: zeigt nur große Gedächtnisstützen für Sprachbefehle',
    },
  ];

  const tremorStufen: Array<{ id: TigerentenTremorStaerke; label: string }> = [
    { id: 'sanft', label: istEn ? 'Gentle' : 'Sanft' },
    { id: 'mittel', label: istEn ? 'Medium' : 'Mittel' },
    { id: 'stark', label: istEn ? 'Strong Cushion' : 'Starkes Ruhe-Polster' },
  ];

  return (
    <div
      data-tigerenten-modal="true"
      className="pointer-events-auto fixed inset-0 z-[9995] flex items-center justify-center bg-zinc-950/80 backdrop-blur-md p-4 overflow-y-auto"
    >
      <div className="w-full max-w-3xl rounded-3xl border-2 border-amber-400/70 bg-zinc-900 text-amber-50 shadow-2xl p-5 sm:p-7 space-y-6 my-auto">
        {/* Kopfbereich */}
        <div className="flex items-start justify-between gap-4 border-b border-amber-400/25 pb-4">
          <div>
            <div className="flex items-center gap-2.5 text-xl sm:text-2xl font-extrabold text-amber-300">
              <span>🐯🦆</span>
              <span>
                {istEn ? 'Tigerenten Own Menu' : 'Eigenes Tigerenten-Menü'}
              </span>
            </div>
            <p className="text-sm text-amber-100/80 mt-1">
              {istEn
                ? `Saved automatically for ${benutzerEmoji} ${benutzerName} – starts right away on boot!`
                : `Wird für ${benutzerEmoji} ${benutzerName} gespeichert und startet beim Einschalten sofort genau so!`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-2xl bg-amber-400 text-zinc-950 font-bold px-4 py-2.5 text-sm hover:bg-amber-300 cursor-pointer inline-flex items-center gap-1.5 shrink-0"
          >
            <Check className="w-4 h-4" />
            <span>{istEn ? 'Done' : 'Fertig'}</span>
          </button>
        </div>

        {/* 1) Schnelle Start-Rezepte */}
        <div className="space-y-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-amber-300/90">
            {istEn ? 'Quick Presets (1 Click – freely adjustable below)' : 'Schnell-Wahl (1 Klick – unten frei kombinierbar)'}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {TIGERENTEN_START_REZEPTE.map((rez) => (
              <button
                key={rez.id}
                type="button"
                onClick={() => onPatch(rez.patch)}
                className="text-left rounded-2xl border border-amber-400/35 bg-white/5 hover:bg-amber-400/15 p-3.5 transition cursor-pointer"
              >
                <div className="font-bold text-base text-amber-200 flex items-center gap-2">
                  <span className="text-xl">{rez.icon}</span>
                  <span>{istEn ? rez.titelEn : rez.titelDe}</span>
                </div>
                <div className="text-xs text-amber-100/75 mt-1">
                  {istEn ? rez.kurzEn : rez.kurzDe}
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* 2) Bühnen-Form: Riesen-Knöpfe <-> Mitwachs-OS <-> Gar keine Knöpfe */}
        <div className="space-y-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-amber-300/90">
            {istEn ? 'Stage Appearance (From Giant Buttons to Zero Buttons)' : 'Oberfläche & Mitwachs-Stufe (Große Knöpfe bis Gar keine Knöpfe)'}
          </h3>
          <div className="grid grid-cols-1 gap-2.5">
            {buehnenOptionen.map((opt) => {
              const aktiv = settings.buehnenModus === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onPatch({ buehnenModus: opt.id })}
                  className={`text-left rounded-2xl border-2 p-3.5 transition cursor-pointer flex items-center justify-between gap-3 ${
                    aktiv
                      ? 'border-amber-400 bg-amber-400/20 text-amber-100'
                      : 'border-white/10 bg-white/5 hover:bg-white/10 text-amber-100/80'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="text-2xl">{opt.icon}</span>
                    <div>
                      <div className="font-bold text-sm sm:text-base">{opt.titel}</div>
                      <div className="text-xs opacity-80">{opt.untertitel}</div>
                    </div>
                  </div>
                  {aktiv && (
                    <span className="rounded-xl bg-amber-400 text-zinc-950 px-2.5 py-1 text-xs font-extrabold shrink-0">
                      {istEn ? 'ACTIVE' : 'AKTIV'}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* 3) Frei kombinierbare Bedien-Hilfen */}
        <div className="space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-amber-300/90">
            {istEn ? 'Freely Combinable Motor & Voice Aids' : 'Frei kombinierbare Hilfen (Baukasten)'}
          </h3>

          {/* Magnet-Verweilklick */}
          <div className="rounded-2xl border border-white/15 bg-white/5 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onPatch({ dwellEnabled: !settings.dwellEnabled })}
                className={`rounded-xl px-4 py-2 font-bold text-sm cursor-pointer transition ${
                  settings.dwellEnabled
                    ? 'bg-amber-400 text-zinc-950'
                    : 'bg-white/10 text-amber-100'
                }`}
              >
                🧲 {istEn ? 'Snap & Dwell Click' : 'Magnet-Verweilklick'}:{' '}
                {settings.dwellEnabled ? (istEn ? 'ON' : 'EIN') : istEn ? 'OFF' : 'AUS'}
              </button>

              <button
                type="button"
                onClick={() => onPatch({ klickTonAktiv: !settings.klickTonAktiv })}
                className="rounded-xl px-3 py-2 bg-white/10 hover:bg-white/20 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {settings.klickTonAktiv ? <Volume2 className="w-4 h-4 text-amber-300" /> : <VolumeX className="w-4 h-4 opacity-60" />}
                <span>{istEn ? 'Click Tone' : 'Sanfter Klick-Ton'}: {settings.klickTonAktiv ? 'EIN' : 'AUS'}</span>
              </button>
            </div>

            {settings.dwellEnabled && (
              <div className="flex flex-wrap items-center gap-3 text-xs pt-1">
                <div className="flex items-center gap-1.5">
                  <span className="opacity-75">{istEn ? 'Hold time:' : 'Ruhezeit:'}</span>
                  {[
                    { label: '0,8s', ms: 800 },
                    { label: '1,2s', ms: 1200 },
                    { label: '1,8s', ms: 1800 },
                    { label: '2,5s', ms: 2500 },
                  ].map((z) => (
                    <button
                      key={z.ms}
                      type="button"
                      onClick={() => onPatch({ dwellMs: z.ms })}
                      className={`rounded-lg px-2.5 py-1.5 font-bold cursor-pointer ${
                        settings.dwellMs === z.ms ? 'bg-amber-400 text-zinc-950' : 'bg-white/10'
                      }`}
                    >
                      {z.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="opacity-75">{istEn ? 'Tremor cushion:' : 'Zitter-Polster:'}</span>
                  {tremorStufen.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => onPatch({ tremorStaerke: st.id })}
                      className={`rounded-lg px-2.5 py-1.5 font-bold cursor-pointer ${
                        settings.tremorStaerke === st.id ? 'bg-amber-400 text-zinc-950' : 'bg-white/10'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* 1-Taster-Wanderlicht */}
          <div className="rounded-2xl border border-white/15 bg-white/5 p-3.5 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => onPatch({ scanEnabled: !settings.scanEnabled })}
              className={`rounded-xl px-4 py-2 font-bold text-sm cursor-pointer transition ${
                settings.scanEnabled
                  ? 'bg-emerald-400 text-zinc-950'
                  : 'bg-white/10 text-amber-100'
              }`}
            >
              🔆 {istEn ? '1-Switch Light (Space / Enter)' : '1-Taster-Wanderlicht (Leertaste / Enter)'}:{' '}
              {settings.scanEnabled ? (istEn ? 'ON' : 'EIN') : istEn ? 'OFF' : 'AUS'}
            </button>

            {settings.scanEnabled && (
              <div className="flex items-center gap-1.5 text-xs">
                <span className="opacity-75">{istEn ? 'Speed:' : 'Tempo:'}</span>
                {[
                  { label: istEn ? 'Fast (1.5s)' : 'Flott (1,5s)', ms: 1500 },
                  { label: istEn ? 'Calm (2.2s)' : 'Ruhig (2,2s)', ms: 2200 },
                  { label: istEn ? 'Very calm (3.2s)' : 'Sehr ruhig (3,2s)', ms: 3200 },
                ].map((s) => (
                  <button
                    key={s.ms}
                    type="button"
                    onClick={() => onPatch({ scanStepMs: s.ms })}
                    className={`rounded-lg px-2.5 py-1.5 font-bold cursor-pointer ${
                      settings.scanStepMs === s.ms ? 'bg-emerald-400 text-zinc-950' : 'bg-white/10'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Autostart beim Einschalten & Komplett-Aus */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
            <button
              type="button"
              onClick={() => onPatch({ autoStartAktiv: !settings.autoStartAktiv })}
              className={`rounded-xl px-4 py-2.5 text-xs sm:text-sm font-bold cursor-pointer ${
                settings.autoStartAktiv
                  ? 'bg-emerald-500/25 border border-emerald-400 text-emerald-200'
                  : 'bg-white/10 text-amber-100/80'
              }`}
            >
              🚀 {istEn ? 'Start automatically on login' : 'Beim Start automatisch so starten'}:{' '}
              {settings.autoStartAktiv ? (istEn ? 'YES' : 'JA') : istEn ? 'NO' : 'NEIN'}
            </button>

            <button
              type="button"
              data-tigerenten-long-dwell="true"
              onClick={onDeaktiviereKomplett}
              className="rounded-xl px-3.5 py-2.5 bg-rose-500/20 border border-rose-400/40 hover:bg-rose-500/35 text-rose-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <X className="w-4 h-4" />
              <span>{istEn ? 'Turn off Tigerenten now' : 'Tigerenten-Hilfe jetzt beenden'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
