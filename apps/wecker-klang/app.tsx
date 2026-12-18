import React, { useEffect, useState } from 'react';

const KLAENGE = [
  { id: 'harfe', de: '🏔️ Tiroler Harfe', en: '🏔️ Alpine Harp' },
  { id: 'klangschale', de: '🥣 Klangschale', en: '🥣 Singing Bowl' },
  { id: 'klassisch', de: '🔔 Klassisch', en: '🔔 Classic Bell' },
  { id: 'natur', de: '🐦 Vogelruf', en: '🐦 Morning Birds' },
  { id: 'piepser', de: '🚨 Küchen-Piepser', en: '🚨 Kitchen Beep' },
];

export default function WeckerUndKlangApp({ sdk }: { sdk: any }) {
  const en = Boolean(sdk.i18n?.istEnglisch);
  const wEngine = sdk.os.wecker;
  const [st, setSt] = useState(() => wEngine.gibZustand());
  const [zeit, setZeit] = useState('07:00');
  const [titel, setTitel] = useState('');
  const [klang, setKlang] = useState('harfe');
  const [eigeneMin, setEigeneMin] = useState('10');
  const [stoppLaeuft, setStoppLaeuft] = useState(false);
  const [stoppMs, setStoppMs] = useState(0);

  useEffect(() => wEngine.subscribe(() => setSt({ ...wEngine.gibZustand() })), [wEngine]);

  useEffect(() => {
    if (!stoppLaeuft) return;
    const id = window.setInterval(() => setStoppMs((m) => m + 100), 100);
    return () => window.clearInterval(id);
  }, [stoppLaeuft]);

  const formatRest = (zielMs: number) => {
    const rest = Math.max(0, Math.ceil((zielMs - Date.now()) / 1000));
    return `${String(Math.floor(rest / 60)).padStart(2, '0')}:${String(rest % 60).padStart(2, '0')}`;
  };

  return (
    <div className="mx-ui-shell h-full flex flex-col gap-3 p-4 overflow-y-auto select-none text-xs">
      {/* 1. Klangwelten zum Probehören */}
      <div className="mx-ui-card p-3 space-y-2">
        <div className="font-extrabold text-sm">🔔 {en ? 'Soundscapes (Click to test)' : 'Matrixel-Klangwelten (Anklicken zum Probehören)'}</div>
        <div className="flex flex-wrap gap-1.5">
          {KLAENGE.map((k) => (
            <button
              key={k.id}
              type="button"
              onClick={() => { setKlang(k.id); wEngine.spieleKlangProbe(k.id); }}
              className={`${klang === k.id ? 'mx-ui-btn-primary' : 'mx-ui-btn'} px-2.5 py-1.5 font-bold cursor-pointer`}
            >
              {en ? k.en : k.de}
            </button>
          ))}
        </div>
      </div>

      {/* 2. Schnell-Timer (läuft im Hintergrund weiter!) */}
      <div className="mx-ui-card p-3 space-y-2.5">
        <div className="font-extrabold text-sm">⏳ {en ? 'Quick Timers (Background)' : 'Schnell-Timer (laufen im Hintergrund weiter!)'}</div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {[
            { sek: 180, l: en ? '🍵 3m Tea' : '🍵 3 Min. Tee' },
            { sek: 480, l: en ? '🍝 8m Pasta' : '🍝 8 Min. Pasta' },
            { sek: 900, l: en ? '🍕 15m Oven' : '🍕 15 Min. Ofen' },
            { sek: 1500, l: en ? '🎯 25m Focus' : '🎯 25 Min. Fokus' },
          ].map((p) => (
            <button key={p.sek} type="button" onClick={() => wEngine.starteTimer(p.l, p.sek, klang)} className="mx-ui-btn py-2 font-extrabold cursor-pointer">
              {p.l}
            </button>
          ))}
        </div>

        <div className="flex gap-1.5">
          <input type="number" min={1} max={480} value={eigeneMin} onChange={(e) => setEigeneMin(e.target.value)} className="mx-ui-input w-20 px-2.5 py-1.5 font-mono font-bold" />
          <button type="button" onClick={() => wEngine.starteTimer(`${eigeneMin} Min.`, (Number(eigeneMin) || 5) * 60, klang)} className="mx-ui-btn-primary px-3.5 py-1.5 font-extrabold cursor-pointer">
            + {en ? 'Start Min. Timer' : 'Minuten-Timer starten'}
          </button>
        </div>

        {(st.timer || []).map((tm: any) => (
          <div key={tm.id} className="mx-ui-subcard flex items-center justify-between px-3 py-2">
            <span className="font-bold">{tm.titel}</span>
            <div className="flex items-center gap-2">
              <span className="font-mono text-base font-extrabold text-[var(--lumina-accent-text)]">{formatRest(tm.zielMs)}</span>
              <button type="button" onClick={() => wEngine.loescheTimer(tm.id)} className="mx-ui-btn px-2 py-0.5 text-[10px] font-bold cursor-pointer">✕</button>
            </div>
          </div>
        ))}
      </div>

      {/* 3. Echte Tages-Wecker */}
      <div className="mx-ui-card p-3 space-y-2.5">
        <div className="font-extrabold text-sm">⏰ {en ? 'Alarm Clocks' : 'Wecker'}</div>
        <div className="flex flex-wrap gap-1.5">
          <input type="time" value={zeit} onChange={(e) => setZeit(e.target.value)} className="mx-ui-input px-2.5 py-1.5 font-mono font-extrabold text-sm" />
          <input type="text" value={titel} onChange={(e) => setTitel(e.target.value)} placeholder={en ? 'Label (e.g. Wake up, Medicine)…' : 'Name (z. B. Aufstehen, Aro Gassi)…'} className="mx-ui-input flex-1 min-w-[140px] px-2.5 py-1.5" />
          <button type="button" onClick={() => { wEngine.fuegeWeckerHinzu(zeit, titel, klang); setTitel(''); }} className="mx-ui-btn-primary px-3.5 py-1.5 font-extrabold cursor-pointer">
            + {en ? 'Add Alarm' : 'Wecker stellen'}
          </button>
        </div>

        {(st.wecker || []).map((w: any) => (
          <div key={w.id} className="mx-ui-subcard flex items-center justify-between px-3 py-2">
            <div>
              <span className="font-mono text-base font-extrabold mr-2">{w.zeit}</span>
              <span className="font-bold">{w.titel}</span>
              <span className="ml-2 text-[10px] mx-ui-muted">({w.klang})</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button type="button" onClick={() => wEngine.schalteWecker(w.id)} className={`${w.aktiv ? 'mx-ui-btn-primary' : 'mx-ui-btn'} px-2.5 py-1 font-extrabold cursor-pointer`}>
                {w.aktiv ? 'EIN' : 'AUS'}
              </button>
              <button type="button" onClick={() => wEngine.loescheWecker(w.id)} className="mx-ui-btn px-2 py-1 font-bold cursor-pointer">🗑️</button>
            </div>
          </div>
        ))}
      </div>

      {/* 4. Stoppuhr */}
      <div className="mx-ui-card p-3 flex items-center justify-between">
        <div>
          <div className="text-[10px] uppercase font-bold mx-ui-muted">⏱️ {en ? 'Stopwatch' : 'Stoppuhr'}</div>
          <div className="font-mono text-xl font-extrabold">{(stoppMs / 1000).toFixed(1)} s</div>
        </div>
        <div className="flex gap-1.5">
          <button type="button" onClick={() => setStoppLaeuft((s) => !s)} className="mx-ui-btn-primary px-3 py-1.5 font-extrabold cursor-pointer">
            {stoppLaeuft ? '⏸️ Stop' : '▶️ Start'}
          </button>
          <button type="button" onClick={() => { setStoppLaeuft(false); setStoppMs(0); }} className="mx-ui-btn px-3 py-1.5 font-bold cursor-pointer">↺ 0,0</button>
        </div>
      </div>
    </div>
  );
}
