import React, { useEffect, useState } from 'react';

interface Sprache {
  id: 'de' | 'en' | 'tr' | 'uk' | 'hr' | 'ar';
  label: string;
  flag: string;
  bcp47: string;
}

const SPRACHEN: Sprache[] = [
  { id: 'de', label: 'Deutsch', flag: '🇦🇹', bcp47: 'de-DE' },
  { id: 'tr', label: 'Türkçe', flag: '🇹🇷', bcp47: 'tr-TR' },
  { id: 'uk', label: 'Українська', flag: '🇺🇦', bcp47: 'uk-UA' },
  { id: 'hr', label: 'Hrvatski / BKS', flag: '🇭🇷', bcp47: 'hr-HR' },
  { id: 'ar', label: 'العربية', flag: '🇸🇦', bcp47: 'ar-SA' },
  { id: 'en', label: 'English', flag: '🇬🇧', bcp47: 'en-US' },
];

interface SprechKachel {
  id: string;
  emoji: string;
  farbe: string;
  texte: Record<Sprache['id'], string>;
}

const STANDARD_KACHELN: SprechKachel[] = [
  {
    id: 'durst',
    emoji: '💧',
    farbe: 'border-sky-400/50 bg-sky-500/15',
    texte: {
      de: 'Ich habe Durst, bitte etwas trinken.',
      en: 'I am thirsty, may I have a drink please?',
      tr: 'Susadım, lütfen biraz su verir misin?',
      uk: 'Я хочу пити, дайте водички, будь ласка.',
      hr: 'Žedan sam, molim te malo vode.',
      ar: 'أنا عطشان، أريد أن أشرب من فضلك.',
    },
  },
  {
    id: 'hunger',
    emoji: '🍎',
    farbe: 'border-emerald-400/50 bg-emerald-500/15',
    texte: {
      de: 'Ich habe Hunger.',
      en: 'I am hungry.',
      tr: 'Karnım acıktı.',
      uk: 'Я голодний, хочу їсти.',
      hr: 'Gladan sam.',
      ar: 'أنا جائع.',
    },
  },
  {
    id: 'umarmen',
    emoji: '🤗',
    farbe: 'border-pink-400/50 bg-pink-500/15',
    texte: {
      de: 'Bitte nimm mich lieb in den Arm!',
      en: 'Please give me a warm hug!',
      tr: 'Lütfen bana sevgiyle sarıl!',
      uk: 'Обійми мене міцно, будь ласка!',
      hr: 'Molim te, zagrli me toplo!',
      ar: 'أرجوك احضني بحنان!',
    },
  },
  {
    id: 'schmerz',
    emoji: '❤️‍🩹',
    farbe: 'border-rose-400/60 bg-rose-500/20',
    texte: {
      de: 'Mir tut etwas weh, bitte schau nach mir.',
      en: 'Something hurts, please check on me.',
      tr: 'Bir yerim ağrıyor, lütfen bana bak.',
      uk: 'Мені щось болить, допоможіть мені.',
      hr: 'Nešto me boli, molim te pomozi mi.',
      ar: 'هناك شيء يؤلمني، ساعدني من فضلك.',
    },
  },
  {
    id: 'klo',
    emoji: '🚻',
    farbe: 'border-indigo-400/50 bg-indigo-500/15',
    texte: {
      de: 'Ich muss bitte auf die Toilette.',
      en: 'I need to use the bathroom please.',
      tr: 'Tuvalete gitmem gerekiyor lütfen.',
      uk: 'Мені потрібно в туалет, будь ласка.',
      hr: 'Moram na WC, molim te.',
      ar: 'أحتاج الذهاب إلى الحمام من فضلك.',
    },
  },
  {
    id: 'kaltwarm',
    emoji: '🧣',
    farbe: 'border-amber-400/50 bg-amber-500/15',
    texte: {
      de: 'Bitte deck mich zu, mir ist kühl.',
      en: 'I feel cold, a blanket please.',
      tr: 'Üşüdüm, lütfen üstümü ört.',
      uk: 'Мені холодно, вкрийте мене, будь ласка.',
      hr: 'Hladno mi je, molim te pokrij me.',
      ar: 'أشعر بالبرد، غطّني من فضلك.',
    },
  },
  {
    id: 'ja',
    emoji: '✅',
    farbe: 'border-lime-400/60 bg-lime-500/20',
    texte: {
      de: 'Ja, sehr gerne!',
      en: 'Yes, please!',
      tr: 'Evet, çok isterim!',
      uk: 'Так, дуже хочу!',
      hr: 'Da, može rado!',
      ar: 'نعم، بكل سرور!',
    },
  },
  {
    id: 'nein',
    emoji: '🛑',
    farbe: 'border-orange-400/60 bg-orange-500/20',
    texte: {
      de: 'Nein danke, jetzt bitte Pause.',
      en: 'No thank you, I need a break now.',
      tr: 'Hayır teşekkürler, şimdi dinlenmek istiyorum.',
      uk: 'Ні, дякую, я хочу перепочити.',
      hr: 'Ne hvala, trebam malu pauzu.',
      ar: 'لا شكراً، أريد استراحة الآن.',
    },
  },
  {
    id: 'geschichte',
    emoji: '🧚',
    farbe: 'border-purple-400/50 bg-purple-500/15',
    texte: {
      de: 'Bitte erzähl mir eine schöne Geschichte!',
      en: 'Please tell me a lovely story!',
      tr: 'Lütfen bana güzel bir masal anlat!',
      uk: 'Розкажи мені гарну казку, будь ласка!',
      hr: 'Molim te, ispričaj mi lijepu priču!',
      ar: 'احكِ لي قصة جميلة من فضلك!',
    },
  },
];

function sprichInMuttersprache(text: string, bcp47: string, fallbackFn: (t: string) => void) {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = bcp47;
      u.rate = 0.94;
      const voices = window.speechSynthesis.getVoices();
      const passend = voices.find((v) => v.lang.toLowerCase().startsWith(bcp47.slice(0, 2).toLowerCase()));
      if (passend) u.voice = passend;
      window.speechSynthesis.speak(u);
      return;
    } catch {}
  }
  fallbackFn(text);
}

export default function TigerentenStimmeApp({ sdk }: { sdk: any }) {
  const [spracheId, setSpracheId] = useState<Sprache['id']>(() =>
    sdk.data.lade('sprache', 'de')
  );
  const [zuletztGesagt, setZuletztGesagt] = useState<{ mutter: string; deutsch: string; emoji: string } | null>(null);
  const [eigeneSaetze, setEigeneSaetze] = useState<{ id: string; emoji: string; text: string }[]>([]);
  const [neuerText, setNeuerText] = useState('');

  useEffect(() => {
    const lade = () => {
      const list = sdk.data.ladeGemeinsam('eigeneSaetze', []);
      if (Array.isArray(list)) setEigeneSaetze(list);
    };
    lade();
    return sdk.data.abonniere('eigeneSaetze', lade, true);
  }, [sdk]);

  const aktiveSprache = SPRACHEN.find((s) => s.id === spracheId) || SPRACHEN[0];

  const waehleSprache = (id: Sprache['id']) => {
    setSpracheId(id);
    sdk.data.speichere('sprache', id);
  };

  const sprecheKachel = (k: SprechKachel) => {
    const mutter = k.texte[spracheId] || k.texte.de;
    setZuletztGesagt({ mutter, deutsch: k.texte.de, emoji: k.emoji });
    sprichInMuttersprache(mutter, aktiveSprache.bcp47, sdk.ai.liesVor);
  };

  const speichereEigenenSatz = async () => {
    const clean = neuerText.trim();
    if (!clean) return;
    const neu = [...eigeneSaetze, { id: `own-${Date.now()}`, emoji: '💛', text: clean }];
    setEigeneSaetze(neu);
    setNeuerText('');
    sdk.data.speichereGemeinsam('eigeneSaetze', neu);
  };

  return (
    <div className="h-full flex flex-col gap-3 p-4 overflow-y-auto select-none">
      {/* Muttersprache-Leiste */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="font-bold text-sm flex items-center gap-2">
          <span className="text-xl">🐯🗣️</span>
          <span>Meine Stimme · 0 € Offline in deiner Muttersprache</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {SPRACHEN.map((sp) => (
            <button
              key={sp.id}
              type="button"
              onClick={() => waehleSprache(sp.id)}
              className={`rounded-xl px-2.5 py-1.5 text-xs font-bold cursor-pointer transition border ${
                spracheId === sp.id
                  ? 'bg-amber-400 text-zinc-950 border-amber-300 shadow'
                  : 'mx-btn opacity-80 hover:opacity-100'
              }`}
            >
              {sp.flag} {sp.label}
            </button>
          ))}
        </div>
      </div>

      {/* Grosse Sprechblase oben (zweisprachig fuer Kind + Lebenshilfe-Betreuerin!) */}
      {zuletztGesagt && (
        <div className="mx-card rounded-2xl p-3.5 border-2 border-amber-400/60 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="text-4xl">{zuletztGesagt.emoji}</span>
            <div>
              <div className="text-base sm:text-lg font-extrabold">{zuletztGesagt.mutter}</div>
              {spracheId !== 'de' && (
                <div className="text-xs opacity-75 mt-0.5">
                  🇦🇹 Für Betreuer/in: <b>{zuletztGesagt.deutsch}</b>
                </div>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              sprichInMuttersprache(zuletztGesagt.mutter, aktiveSprache.bcp47, sdk.ai.liesVor)
            }
            className="mx-btn px-3 py-2 rounded-xl font-bold text-xs cursor-pointer shrink-0"
          >
            🔊 Nochmal
          </button>
        </div>
      )}

      {/* Extragrosse Wohlfuehl-Kacheln (perfekt fuer Einrast-Maus & Touch!) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {STANDARD_KACHELN.map((k) => (
          <button
            key={k.id}
            type="button"
            data-mx-kachel="true"
            onClick={() => sprecheKachel(k)}
            className={`rounded-2xl border-2 p-4 text-left transition-transform active:scale-95 hover:scale-[1.01] cursor-pointer flex items-center gap-3.5 min-h-[86px] ${k.farbe}`}
          >
            <span className="text-4xl shrink-0">{k.emoji}</span>
            <div className="min-w-0">
              <div className="font-bold text-sm sm:text-base leading-snug">
                {k.texte[spracheId]}
              </div>
              {spracheId !== 'de' && (
                <div className="text-[11px] opacity-70 mt-0.5 truncate">{k.texte.de}</div>
              )}
            </div>
          </button>
        ))}

        {eigeneSaetze.map((eig) => (
          <button
            key={eig.id}
            type="button"
            data-mx-kachel="true"
            onClick={() => {
              setZuletztGesagt({ mutter: eig.text, deutsch: eig.text, emoji: eig.emoji });
              sprichInMuttersprache(eig.text, aktiveSprache.bcp47, sdk.ai.liesVor);
            }}
            className="rounded-2xl border-2 border-amber-400/50 bg-amber-500/10 p-4 text-left cursor-pointer flex items-center gap-3 min-h-[86px]"
          >
            <span className="text-3xl shrink-0">{eig.emoji}</span>
            <span className="font-bold text-sm sm:text-base">{eig.text}</span>
          </button>
        ))}
      </div>

      {/* Eigenen Lieblingssatz ergaenzen */}
      <div className="mt-auto pt-2 flex items-center gap-2">
        <input
          type="text"
          value={neuerText}
          onChange={(e) => setNeuerText(e.target.value)}
          placeholder="Eigenen wichtigen Satz hinzufügen (z. B. Bitte Musik anmachen)…"
          className="mx-input flex-1 rounded-xl px-3 py-2 text-xs"
        />
        <button
          type="button"
          onClick={() => void speichereEigenenSatz()}
          className="mx-btn rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer"
        >
          ➕ Speichern
        </button>
      </div>
    </div>
  );
}
