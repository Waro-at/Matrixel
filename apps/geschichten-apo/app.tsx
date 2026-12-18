import React, { useEffect, useState } from 'react';

interface Geschichte {
  id: string;
  titel: string;
  emoji: string;
  spender: string;
  sprache: string;
  inhalt: string;
  eingebaut?: boolean;
}

const START_SCHATZTRUHE: Geschichte[] = [
  {
    id: 'aro-leuchtgeschirr',
    titel: 'Aro und das goldene Leuchtgeschirr',
    emoji: '🐕✨',
    spender: 'Gespendet von Romana & Walter aus Tirol',
    sprache: 'Deutsch',
    eingebaut: true,
    inhalt:
      'Als es über den Tiroler Bergen dunkel wurde, bekam der treue Hund Aro ein wunderbares Leuchtgeschirr. Jeden Abend lief Aro zu den Kindern, denen das Gehen schwerfiel, stupste sanft ihre Hand an und leuchtete ihnen wie ein kleiner warmer Stern den Weg. Und immer wenn ein Kind lächelte, funkelte Aros Geschirr noch doppelt so hell!',
  },
  {
    id: 'tigerente-turbo-rollen',
    titel: 'Die kleine Tigerente mit den Sonnen-Rollen',
    emoji: '🐯🦆',
    spender: 'Lebenshilfe-Edition · Frei für alle Kinder',
    sprache: 'Deutsch',
    eingebaut: true,
    inhalt:
      'Die kleine gelb-schwarze Tigerente konnte nicht so schnell flattern wie die Wildgänse. Aber sie hatte vier goldene Räder, die im Sonnenschein glitzerten! Als ein kleiner Igel müde am Wegesrand saß, nahm die Tigerente ihn huckepack mit. Da merkten alle Tiere im Wald: Wer Rollen hat, kann sogar Freunde tragen!',
  },
  {
    id: 'stern-eigenes-tempo',
    titel: 'Der kleine Stern, der im eigenen Takt funkelte',
    emoji: '🌟💛',
    spender: 'KI-Benefiz Schatztruhe',
    sprache: 'Deutsch',
    eingebaut: true,
    inhalt:
      'Hoch am Nachthimmel gab es einen kleinen Stern, der viel langsamer blinkte als alle anderen. Erst war er traurig. Doch unten am Fenster saß ein Kind, das den schnellen Sternen gar nicht folgen konnte – aber unseren ruhigen kleinen Stern sah es ganz genau und schlief glücklich unter seinem warmen Licht ein.',
  },
];

const WUNSCH_SPRACHEN = [
  'Deutsch',
  'Tiroler Mundart',
  'Türkisch (Türkçe)',
  'Ukrainisch (Українська)',
  'Kroatisch / Bosnisch / Serbisch',
  'Arabisch (العربية)',
  'Polnisch (Polski)',
  'Englisch (English)',
];

export default function GeschichtenApoApp({ sdk }: { sdk: any }) {
  const [tab, setTab] = useState<'lesen' | 'wuenschen' | 'spenden'>('lesen');
  const [gespendete, setGespendete] = useState<Geschichte[]>([]);
  const [aktiv, setAktiv] = useState<Geschichte>(START_SCHATZTRUHE[0]);

  // Wunsch-Generator
  const [kindName, setKindName] = useState('');
  const [lieblingsTier, setLieblingsTier] = useState('kleiner Drache');
  const [wunschSprache, setWunschSprache] = useState('Deutsch');

  // Spenden-Formular
  const [spendeTitel, setSpendeTitel] = useState('');
  const [spendeVon, setSpendeVon] = useState('');
  const [spendeText, setSpendeText] = useState('');

  useEffect(() => {
    const lade = () => {
      const list = sdk.data.ladeGemeinsam('gespendeteGeschichten', []);
      if (Array.isArray(list)) setGespendete(list);
    };
    lade();
    return sdk.data.abonniere('gespendeteGeschichten', lade, true);
  }, [sdk]);

  const alleGeschichten = [...START_SCHATZTRUHE, ...gespendete];

  const liesVor = (g: Geschichte) => {
    setAktiv(g);
    sdk.ai.liesVor(`${g.titel}. ${g.inhalt}`);
  };

  const stoppeVorlesen = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  };

  const zaubereWunschMaerchen = () => {
    const nameTeil = kindName.trim() ? `für das Kind „${kindName.trim()}“` : 'für ein wunderbares Kind';
    const prompt = [
      `🧚🐯 GESCHICHTEN-APO (Mutmach-Märchen in Muttersprache: ${wunschSprache}):`,
      `Bitte erzähle eine herzerwärmende, tröstliche und mutmachende Vorlese-Geschichte (ca. 150–220 Wörter) ${nameTeil}.`,
      `Hauptfigur / Lieblingstier: ${lieblingsTier || 'Tigerente'}.`,
      `Sprache: Bitte komplett und natürlich in **${wunschSprache}** schreiben (zum direkten lauten Vorlesen!).`,
      `Tonfall: Liebevoll, geborgen, stärkend, ohne Belehrung – so warm wie eine Umarmung vor dem Einschlafen.`,
    ].join('\n');
    sdk.ai.sendeAnChat(prompt);
    sdk.ui.benachrichtige('✨ Wunsch-Märchen wurde an die Vorlese-Fee im Chat übergeben!', 'erfolg');
  };

  const spendeEigeneGeschichte = async () => {
    if (!spendeTitel.trim() || !spendeText.trim()) return;
    const neu: Geschichte = {
      id: `spende-${Date.now()}`,
      titel: spendeTitel.trim(),
      emoji: '💛📖',
      spender: spendeVon.trim() ? `Gespendet von ${spendeVon.trim()}` : 'Anonyme Herzens-Spende',
      sprache: 'Schatztruhe',
      inhalt: spendeText.trim(),
    };
    const liste = [neu, ...gespendete];
    setGespendete(liste);
    setAktiv(neu);
    setSpendeTitel('');
    setSpendeText('');
    setTab('lesen');
    sdk.data.speichereGemeinsam('gespendeteGeschichten', liste);
    sdk.ui.benachrichtige('💛 Danke! Deine Geschichte liegt jetzt in der gemeinsamen Schatztruhe!', 'erfolg');
  };

  const loescheSpende = async (g: Geschichte) => {
    await sdk.trash.legeInPapierkorb(g.id, g.titel, g);
    const rest = gespendete.filter((x) => x.id !== g.id);
    setGespendete(rest);
    if (aktiv.id === g.id) setAktiv(START_SCHATZTRUHE[0]);
    sdk.data.speichereGemeinsam('gespendeteGeschichten', rest);
  };

  return (
    <div className="h-full flex flex-col gap-3 p-4 overflow-y-auto">
      {/* Kopfbereich & Paten-Idee Banner */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="font-extrabold text-sm sm:text-base flex items-center gap-2">
            <span>🧚📖</span>
            <span>Geschichten-Apo · Spende eine Geschichte!</span>
          </div>
          <div className="text-[11px] opacity-75">
            0 € Offline-Schatztruhe + Paten-Prinzip: Mit 1 € KI-Guthaben entstehen 50 persönliche Märchen in jeder Muttersprache!
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {[
            { id: 'lesen', label: '📖 Schatztruhe' },
            { id: 'wuenschen', label: '✨ Wunsch-Märchen' },
            { id: 'spenden', label: '💛 Geschichte spenden' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as any)}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold cursor-pointer transition ${
                tab === t.id ? 'bg-amber-400 text-zinc-950 shadow' : 'mx-btn'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'lesen' && (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 flex-1 min-h-0">
          <div className="md:col-span-5 flex flex-col gap-2">
            {alleGeschichten.map((g) => (
              <button
                key={g.id}
                type="button"
                data-mx-kachel="true"
                onClick={() => setAktiv(g)}
                className={`rounded-2xl border p-3 text-left cursor-pointer transition flex items-center gap-3 ${
                  aktiv.id === g.id
                    ? 'border-amber-400 bg-amber-400/15 shadow'
                    : 'mx-card opacity-85 hover:opacity-100'
                }`}
              >
                <span className="text-3xl shrink-0">{g.emoji}</span>
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-xs sm:text-sm truncate">{g.titel}</div>
                  <div className="text-[11px] opacity-70 truncate">{g.spender}</div>
                </div>
              </button>
            ))}
          </div>

          <div className="md:col-span-7 mx-card rounded-2xl p-4 flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-3xl">{aktiv.emoji}</span>
                <span className="text-[11px] opacity-75">{aktiv.spender}</span>
              </div>
              <h3 className="text-lg font-extrabold">{aktiv.titel}</h3>
              <p className="text-sm leading-relaxed whitespace-pre-wrap">{aktiv.inhalt}</p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-mx-kachel="true"
                  onClick={() => liesVor(aktiv)}
                  className="rounded-xl bg-amber-400 text-zinc-950 px-4 py-2.5 text-xs sm:text-sm font-extrabold cursor-pointer shadow"
                >
                  🔊 Jetzt laut vorlesen
                </button>
                <button
                  type="button"
                  onClick={stoppeVorlesen}
                  className="mx-btn rounded-xl px-3 py-2.5 text-xs font-bold cursor-pointer"
                >
                  ⏹️ Stopp
                </button>
              </div>
              {!aktiv.eingebaut && (
                <button
                  type="button"
                  onClick={() => void loescheSpende(aktiv)}
                  className="mx-btn rounded-xl px-2.5 py-1.5 text-[11px] opacity-75 hover:opacity-100 cursor-pointer"
                >
                  🗑️ In Papierkorb
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'wuenschen' && (
        <div className="mx-card rounded-2xl p-4 space-y-3 max-w-xl">
          <div className="font-bold text-sm">
            ✨ Persönliches Mutmach-Märchen in deiner Muttersprache zaubern
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] opacity-75 mb-1">Vorname des Kindes (optional)</label>
              <input
                type="text"
                value={kindName}
                onChange={(e) => setKindName(e.target.value)}
                placeholder="z. B. Mia, Emir, Bohdan…"
                className="mx-input w-full rounded-xl px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] opacity-75 mb-1">Lieblingstier oder Held</label>
              <input
                type="text"
                value={lieblingsTier}
                onChange={(e) => setLieblingsTier(e.target.value)}
                placeholder="z. B. Hund Aro, Tigerente, Delfin…"
                className="mx-input w-full rounded-xl px-3 py-2 text-xs"
              />
            </div>
          </div>
          <div>
            <label className="block text-[11px] opacity-75 mb-1">Muttersprache des Kindes</label>
            <div className="flex flex-wrap gap-1.5">
              {WUNSCH_SPRACHEN.map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => setWunschSprache(sp)}
                  className={`rounded-xl px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${
                    wunschSprache === sp ? 'bg-amber-400 text-zinc-950' : 'mx-btn'
                  }`}
                >
                  {sp}
                </button>
              ))}
            </div>
          </div>
          <button
            type="button"
            data-mx-kachel="true"
            onClick={zaubereWunschMaerchen}
            className="rounded-2xl bg-amber-400 text-zinc-950 px-5 py-3 text-sm font-extrabold cursor-pointer shadow"
          >
            🧚✨ Jetzt Geschichte in {wunschSprache} erzählen!
          </button>
        </div>
      )}

      {tab === 'spenden' && (
        <div className="mx-card rounded-2xl p-4 space-y-3 max-w-xl">
          <div className="font-bold text-sm">
            💛 Spende eine eigene Vorlese-Geschichte für die Lebenshilfe-Schatztruhe
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={spendeTitel}
              onChange={(e) => setSpendeTitel(e.target.value)}
              placeholder="Titel deiner Geschichte…"
              className="mx-input rounded-xl px-3 py-2 text-xs"
            />
            <input
              type="text"
              value={spendeVon}
              onChange={(e) => setSpendeVon(e.target.value)}
              placeholder="Dein Name / Widmung (z. B. Oma Helga)…"
              className="mx-input rounded-xl px-3 py-2 text-xs"
            />
          </div>
          <textarea
            rows={5}
            value={spendeText}
            onChange={(e) => setSpendeText(e.target.value)}
            placeholder="Schreibe hier deine liebevolle Geschichte hinein…"
            className="mx-input w-full rounded-xl p-3 text-xs leading-relaxed"
          />
          <button
            type="button"
            onClick={() => void spendeEigeneGeschichte()}
            className="rounded-2xl bg-amber-400 text-zinc-950 px-5 py-2.5 text-xs sm:text-sm font-extrabold cursor-pointer shadow"
          >
            💛 In die Schatztruhe legen
          </button>
        </div>
      )}
    </div>
  );
}
