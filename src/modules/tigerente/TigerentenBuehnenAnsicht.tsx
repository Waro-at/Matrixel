import React, { useEffect, useState } from 'react';
import { Settings } from 'lucide-react';
import { SprachEingabeKnopf } from '../../components/shared/SprachEingabeKnopf';
import { defaultOsCommandBus } from '../../core/os/commandBus/OsCommandBus';
import { useTranslation } from '../../i18n/LanguageContext';
import { defaultTigerentenAppStarter } from './TigerentenAppStarter';
import type { TigerentenBuehnenModus } from './TigerentenTypen';

export interface TigerentenBuehnenAnsichtProps {
  modus: TigerentenBuehnenModus;
  buehneOffen: boolean;
  benutzerName: string;
  sprachHilfeAktiv: boolean;
  onVerlasseBuehneZuApp: () => void;
  onOeffneTigerentenMenu: () => void;
}

export const TigerentenBuehnenAnsicht: React.FC<TigerentenBuehnenAnsichtProps> = ({
  modus,
  buehneOffen,
  benutzerName,
  sprachHilfeAktiv,
  onVerlasseBuehneZuApp,
  onOeffneTigerentenMenu,
}) => {
  const { language } = useTranslation();
  const istEn = language === 'en';
  const [letzterSpruch, setLetzterSpruch] = useState<string>('');
  const [antwortText, setAntwortText] = useState<string>('');
  const [, setBusTick] = useState(0);

  useEffect(() => {
    return defaultOsCommandBus.subscribe(() => setBusTick((v) => v + 1));
  }, []);

  if (!buehneOffen || modus === 'standard') return null;

  const verarbeiteSprachSatz = async (text: string) => {
    const sauber = text.trim();
    if (!sauber) return;
    setLetzterSpruch(sauber);
    const norm = sauber.toLowerCase();

    if (norm.includes('stimme') || norm.includes('sprechen') || norm.includes('voice')) {
      setAntwortText(istEn ? 'Opening My Voice...' : 'Öffne Meine Stimme...');
      onVerlasseBuehneZuApp();
      await defaultTigerentenAppStarter.oeffneMeineStimme();
      return;
    }
    if (norm.includes('geschichte') || norm.includes('märchen') || norm.includes('maerchen') || norm.includes('story')) {
      setAntwortText(istEn ? 'Opening Stories...' : 'Öffne Geschichten-Apo...');
      onVerlasseBuehneZuApp();
      await defaultTigerentenAppStarter.oeffneGeschichtenApo();
      return;
    }
    if (norm.includes('malen') || norm.includes('atelier') || norm.includes('skizze') || norm.includes('draw')) {
      setAntwortText(istEn ? 'Opening Kids Studio...' : 'Öffne Kinder-Malatelier...');
      onVerlasseBuehneZuApp();
      defaultTigerentenAppStarter.oeffneKinderAtelier();
      return;
    }
    if (norm.includes('auge') || norm.includes('lied') || norm.includes('iris')) {
      setAntwortText(istEn ? 'Opening Eye Song...' : 'Öffne Dein Augen-Lied...');
      onVerlasseBuehneZuApp();
      await defaultTigerentenAppStarter.oeffneAugenLied();
      return;
    }
    if (norm.includes('spiel') || norm.includes('snake') || norm.includes('play')) {
      setAntwortText(istEn ? 'Starting calm game...' : 'Starte ruhiges Spiel...');
      onVerlasseBuehneZuApp();
      await defaultTigerentenAppStarter.oeffneRuhigesSpiel();
      return;
    }
    if (norm.includes('menü') || norm.includes('menu') || norm.includes('einstellung')) {
      onOeffneTigerentenMenu();
      return;
    }

    const res = await defaultOsCommandBus.verarbeiteSprachOderTextBefehl(
      sauber,
      istEn ? 'en' : 'de'
    );
    setAntwortText(res.ergebnis.nachricht);
    if (res.erkannt && res.ergebnis.ok) {
      onVerlasseBuehneZuApp();
    }
  };

  // MODUS A: KINDER-NEST (4 Riesen-Herzens-Kacheln auf warmem, ruhigem Honig-Grund)
  if (modus === 'kinder-nest') {
    const riesenKacheln = [
      {
        id: 'stimme',
        icon: '🗣️',
        titel: istEn ? 'My Voice' : 'Meine Stimme',
        untertitel: istEn ? 'Tap to speak wishes out loud' : 'Sagt laut, was ich mir wünsche',
        farben: 'from-amber-400/30 to-orange-500/25 border-amber-300/80 hover:border-amber-200',
        aktion: async () => {
          onVerlasseBuehneZuApp();
          await defaultTigerentenAppStarter.oeffneMeineStimme();
        },
      },
      {
        id: 'geschichten',
        icon: '🧚',
        titel: istEn ? 'Story Pharmacy' : 'Geschichten-Apo',
        untertitel: istEn ? 'Warm fairy tales read to me' : 'Mutmach-Märchen zum Anhören',
        farben: 'from-pink-400/30 to-rose-500/25 border-pink-300/80 hover:border-pink-200',
        aktion: async () => {
          onVerlasseBuehneZuApp();
          await defaultTigerentenAppStarter.oeffneGeschichtenApo();
        },
      },
      {
        id: 'atelier',
        icon: '🖍️',
        titel: istEn ? 'Magic Painting' : 'Malen & Zauberstempel',
        untertitel: istEn ? 'Big colors & fairy story studio' : 'Große bunte Stifte & Stempel',
        farben: 'from-sky-400/30 to-indigo-500/25 border-sky-300/80 hover:border-sky-200',
        aktion: () => {
          onVerlasseBuehneZuApp();
          defaultTigerentenAppStarter.oeffneKinderAtelier();
        },
      },
      {
        id: 'augen-lied',
        icon: '👁️🎶',
        titel: istEn ? 'My Eye Song & Gaze' : 'Mein Augen-Lied',
        untertitel: istEn ? 'Play your iris melody & 1-eye voice' : 'Iris-Spieluhr & Ein-Augen-Ruf',
        farben: 'from-violet-400/30 to-purple-500/25 border-violet-300/80 hover:border-violet-200',
        aktion: async () => {
          onVerlasseBuehneZuApp();
          await defaultTigerentenAppStarter.oeffneAugenLied();
        },
      },
      {
        id: 'spiel',
        icon: '🕹️',
        titel: istEn ? 'Calm Game' : 'Ruhiges Spiel',
        untertitel: istEn ? 'Play Glass Snake together' : 'Gemütlich Glas-Snake spielen',
        farben: 'from-emerald-400/30 to-teal-500/25 border-emerald-300/80 hover:border-emerald-200',
        aktion: async () => {
          onVerlasseBuehneZuApp();
          await defaultTigerentenAppStarter.oeffneRuhigesSpiel();
        },
      },
    ];

    return (
      <div className="pointer-events-auto fixed inset-0 z-[9980] bg-gradient-to-br from-amber-950 via-stone-900 to-zinc-950 text-amber-50 flex flex-col justify-between p-6 pt-24 sm:p-10 sm:pt-24 overflow-y-auto">
        <div className="max-w-5xl w-full mx-auto my-auto space-y-6">
          <div className="text-center space-y-1">
            <h1 className="text-2xl sm:text-4xl font-extrabold text-amber-200 tracking-tight">
              🐯🦆 {istEn ? `Hello, ${benutzerName}!` : `Hallo, ${benutzerName}!`}
            </h1>
            <p className="text-sm sm:text-lg text-amber-100/80">
              {istEn ? 'What would you like to do?' : 'Was möchtest du jetzt gerne machen?'}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 sm:gap-7">
            {riesenKacheln.map((k) => (
              <button
                key={k.id}
                type="button"
                data-mx-kachel="true"
                onClick={() => void k.aktion()}
                className={`rounded-3xl border-3 bg-gradient-to-br ${k.farben} p-7 sm:p-9 text-left shadow-2xl transition-transform hover:scale-[1.015] active:scale-[0.99] cursor-pointer flex items-center gap-5 min-h-[148px]`}
              >
                <span className="text-5xl sm:text-6xl shrink-0 drop-shadow">{k.icon}</span>
                <div>
                  <div className="text-2xl sm:text-3xl font-extrabold text-white">
                    {k.titel}
                  </div>
                  <div className="text-sm sm:text-base text-amber-100/90 mt-1 font-medium">
                    {k.untertitel}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="max-w-5xl w-full mx-auto pt-4 flex items-center justify-between text-xs text-amber-200/70">
          <span>🌱 {istEn ? 'Grow-With-Me Protected Space' : 'Geschütztes Tigerenten-Kinder-Nest'}</span>
          <button
            type="button"
            data-tigerenten-long-dwell="true"
            onClick={onOeffneTigerentenMenu}
            className="rounded-xl border border-amber-400/30 bg-white/5 hover:bg-white/15 px-3.5 py-2 font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Settings className="w-4 h-4" />
            <span>{istEn ? 'Caregiver / Grow-Switch' : 'Betreuer & 🌱 Mitwachs-Schalter'}</span>
          </button>
        </div>
      </div>
    );
  }

  // MODUS C: REINE SPRACH-RUHEBÜHNE (Gar keine Funktions-Knöpfe, nur ruhige Sprachbefehl-Erinnerungen!)
  const dynamischeBusBeispiele = defaultOsCommandBus
    .gibAlle()
    .filter((b) => b.sicherheit === 'gruen' && b.kategorie !== 'apps')
    .slice(0, 2)
    .map((b) => ({
      icon: b.icon || '✨',
      satz: istEn ? (b.sprachMusterEn[0] || b.statischerTitel || '') : (b.sprachMusterDe[0] || b.statischerTitel || ''),
      beschreibung: defaultOsCommandBus.gibBefehlsTitel(b),
    }))
    .filter((e) => e.satz.length > 0);

  const erinnerungsKarten = [
    {
      icon: '🗣️',
      satz: istEn ? '“Open My Voice”' : '„Öffne Meine Stimme“',
      beschreibung: istEn ? 'Large speaking tiles with caregiver translation' : 'Große Sprech-Tafeln mit Betreuer-Übersetzung',
    },
    {
      icon: '🧚',
      satz: istEn ? '“Open Stories”' : '„Öffne Geschichten“',
      beschreibung: istEn ? 'Warm fairy tales read aloud' : 'Mutmach-Märchen zum Vorlesen öffnen',
    },
    {
      icon: '🖍️',
      satz: istEn ? '“Open Kids Studio”' : '„Öffne Kinder-Atelier“',
      beschreibung: istEn ? 'Paint with big colors & stamps' : 'Malen mit großen Farben & Zauberstempeln',
    },
    {
      icon: '🕹️',
      satz: istEn ? '“Play Snake”' : '„Spiele Snake“',
      beschreibung: istEn ? 'Start calm Glass Snake game' : 'Ruhiges Glas-Snake-Spiel starten',
    },
    ...dynamischeBusBeispiele.map((d) => ({
      icon: d.icon,
      satz: `„${d.satz}“`,
      beschreibung: d.beschreibung,
    })),
  ];

  return (
    <div className="pointer-events-auto fixed inset-0 z-[9980] bg-gradient-to-b from-zinc-950 via-stone-950 to-zinc-900 text-amber-50 flex flex-col justify-between p-6 pt-24 sm:p-12 sm:pt-28 overflow-y-auto">
      <div className="max-w-4xl w-full mx-auto my-auto space-y-8">
        <div className="text-center space-y-2">
          <div className="text-amber-300/90 text-sm font-bold uppercase tracking-widest">
            🐯 {istEn ? 'Pure Voice Calm Stage' : 'Ruhige Sprach-Erinnerungs-Tafel'}
          </div>
          <h1 className="text-2xl sm:text-4xl font-extrabold text-amber-100">
            {istEn ? 'No buttons needed – just say calmly:' : 'Keine Knöpfe nötig – sag einfach in Ruhe:'}
          </h1>
        </div>

        {/* Reine Lese-Erinnerungs-Tafeln (absichtlich KEINE Buttons, 0 Fehlklick-Stress!) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
          {erinnerungsKarten.map((karte, idx) => (
            <div
              key={idx}
              data-tigerenten-ignore="true"
              className="rounded-3xl border border-amber-300/30 bg-white/[0.04] px-6 py-5 flex items-center gap-4"
            >
              <span className="text-4xl shrink-0">{karte.icon}</span>
              <div>
                <div className="text-xl sm:text-2xl font-extrabold text-amber-300">
                  {karte.satz}
                </div>
                <div className="text-xs sm:text-sm text-amber-100/75 mt-0.5">
                  {karte.beschreibung}
                </div>
              </div>
            </div>
          ))}
        </div>

        {sprachHilfeAktiv && (
          <div className="flex flex-col items-center gap-3 pt-2">
            <div className="flex items-center gap-3 rounded-2xl border border-amber-400/45 bg-amber-400/10 px-5 py-3">
              <SprachEingabeKnopf
                onTextErkannt={(txt) => void verarbeiteSprachSatz(txt)}
                sprache={istEn ? 'en-US' : 'de-DE'}
                titelStart={istEn ? 'Tap or press Space to speak' : 'Sprechen starten'}
              />
              <span className="text-sm sm:text-base font-semibold text-amber-100">
                {istEn ? 'Microphone ready for your voice' : 'Mikrofon bereit für deine Stimme'}
              </span>
            </div>
            {(letzterSpruch || antwortText) && (
              <div className="text-center text-sm text-emerald-300 font-medium">
                {letzterSpruch && <span>„{letzterSpruch}“ </span>}
                {antwortText && <span>→ {antwortText}</span>}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="max-w-4xl w-full mx-auto pt-4 flex justify-end">
        <button
          type="button"
          data-tigerenten-long-dwell="true"
          onClick={onOeffneTigerentenMenu}
          className="rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-amber-200/60 hover:text-amber-100 cursor-pointer"
        >
          ⚙️ {istEn ? 'Tigerenten Menu' : 'Tigerenten-Menü'}
        </button>
      </div>
    </div>
  );
};
