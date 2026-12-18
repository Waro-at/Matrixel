import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

const FILTER = [
  { id: 'normal', label: '✨ Original', css: 'none' },
  { id: 'gold', label: '🌅 Gold', css: 'sepia(0.28) saturate(1.45) contrast(1.08)' },
  { id: 'polaroid', label: '🎞️ 1984', css: 'contrast(1.15) brightness(1.06) sepia(0.22) saturate(0.88)' },
  { id: 'noir', label: '🎩 Noir', css: 'grayscale(1) contrast(1.35)' },
  { id: 'cyber', label: '🔮 Cyber', css: 'hue-rotate(28deg) saturate(1.85) contrast(1.18)' },
];

export default function FotoGalerieDeluxeApp({ sdk }: { sdk: any }) {
  const en = Boolean(sdk.i18n?.istEnglisch);
  const [bilder, setBilder] = useState<any[]>([]);
  const [ansicht, setAnsicht] = useState<'polaroid' | 'raster' | 'buehne'>('polaroid');
  const [ordner, setOrdner] = useState('ALLE');
  const [aktivIdx, setAktivIdx] = useState(0);
  const [filterId, setFilterId] = useState('normal');
  const [zoom, setZoom] = useState(1);
  const [rot, setRot] = useState(0);
  const [flip, setFlip] = useState(false);
  const [kino, setKino] = useState(false);
  const [klang, setKlang] = useState(false);
  const [seed, setSeed] = useState(1);
  const audioRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    void sdk.os.listeGalerieBilder().then((b: any[]) => setBilder(b));
    return () => { if (audioRef.current) void audioRef.current.close().catch(() => {}); };
  }, [sdk.os]);

  const ordnerListe = useMemo(() => ['ALLE', ...Array.from(new Set(bilder.map((b) => b.ordner)))], [bilder]);
  const sichtbar = useMemo(() => (ordner === 'ALLE' ? bilder : bilder.filter((b) => b.ordner === ordner)), [bilder, ordner]);
  const aktBild = sichtbar[aktivIdx] || sichtbar[0] || null;
  const aktFilter = FILTER.find((f) => f.id === filterId) || FILTER[0];

  const spieleAkkord = useCallback(() => {
    if (!klang) return;
    try {
      const Ctx = window.AudioContext || (window as any).webkitAudioContext;
      if (!audioRef.current) audioRef.current = new Ctx();
      const ctx = audioRef.current;
      if (ctx.state === 'suspended') void ctx.resume();
      const osc = ctx.createOscillator(); const g = ctx.createGain();
      osc.frequency.setValueAtTime([261.63, 329.63, 392.0, 493.88][Math.floor(Math.random() * 4)], ctx.currentTime);
      g.gain.setValueAtTime(0.001, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.04, ctx.currentTime + 0.35); g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 2.8);
      osc.connect(g); g.connect(ctx.destination); osc.start(); osc.stop(ctx.currentTime + 2.9);
    } catch {}
  }, [klang]);

  useEffect(() => {
    if (!kino || sichtbar.length < 2) return;
    spieleAkkord();
    const id = window.setInterval(() => { setAktivIdx((i) => (i + 1) % sichtbar.length); spieleAkkord(); }, 4200);
    return () => window.clearInterval(id);
  }, [kino, sichtbar.length, spieleAkkord]);

  return (
    <div className="mx-ui-shell h-full flex flex-col gap-2.5 p-4 select-none overflow-hidden text-xs">
      <style>{`@keyframes mxKenBurns { 0%{transform:scale(1) translate(0,0)} 50%{transform:scale(1.14) translate(-10px,-7px)} 100%{transform:scale(1.04) translate(8px,5px)} }`}</style>
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--mx-divider-color)] shrink-0">
        <div className="font-extrabold text-sm">📸✨ {en ? 'Photo Salon Deluxe' : 'Foto-Salon Deluxe'} ({sichtbar.length})</div>
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'polaroid' as const, l: en ? '🃏 Polaroids' : '🃏 Polaroid-Tisch' },
            { id: 'raster' as const, l: en ? '⊞ Grid' : '⊞ Leuchttisch' },
            { id: 'buehne' as const, l: en ? '🎬 Cinema' : '🎬 Dunkelkammer' },
          ].map((m) => (
            <button key={m.id} type="button" onClick={() => setAnsicht(m.id)} className={`${ansicht === m.id ? 'mx-ui-btn-primary' : 'mx-ui-btn'} px-2.5 py-1.5 font-extrabold cursor-pointer`}>{m.l}</button>
          ))}
          <select value={ordner} onChange={(e) => { setOrdner(e.target.value); setAktivIdx(0); }} className="mx-ui-input px-2 py-1 font-bold">
            {ordnerListe.map((o) => <option key={o} value={o}>📂 {o}</option>)}
          </select>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-1.5 shrink-0">
        <div className="flex flex-wrap gap-1">
          {FILTER.map((f) => (
            <button key={f.id} type="button" onClick={() => setFilterId(f.id)} className={`${filterId === f.id ? 'mx-ui-btn-primary' : 'mx-ui-btn'} px-2 py-1 text-[11px] font-bold cursor-pointer`}>{f.label}</button>
          ))}
        </div>
        {ansicht === 'polaroid' && <button type="button" onClick={() => setSeed((s) => s + 1)} className="mx-ui-btn px-2.5 py-1 font-extrabold cursor-pointer">🎲 {en ? 'Shuffle' : 'Neu mischen'}</button>}
      </div>

      {sichtbar.length === 0 ? (
        <div className="flex-1 flex items-center justify-center mx-ui-muted">{en ? 'No images found yet.' : 'Noch keine Bilder im Heimatordner gefunden.'}</div>
      ) : ansicht === 'polaroid' ? (
        <div className="mx-ui-subcard flex-1 overflow-y-auto p-5 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-5 items-start">
          {sichtbar.map((b, idx) => (
            <button key={b.relPath} type="button" onClick={() => { setAktivIdx(idx); setAnsicht('buehne'); }} style={{ transform: `rotate(${((idx * 37 + seed * 19) % 15) - 7}deg)` }} className="mx-ui-card p-2 pb-3.5 shadow-lg hover:scale-105 hover:z-10 transition cursor-pointer text-left">
              <img src={sdk.os.baueDateiStreamUrl(b.relPath)} alt={b.name} loading="lazy" style={{ filter: aktFilter.css }} className="w-full h-28 object-cover rounded" />
              <div className="mt-1.5 font-serif italic text-xs font-bold truncate">{b.name}</div>
            </button>
          ))}
        </div>
      ) : ansicht === 'raster' ? (
        <div className="flex-1 overflow-y-auto grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {sichtbar.map((b, idx) => (
            <button key={b.relPath} type="button" onClick={() => { setAktivIdx(idx); setAnsicht('buehne'); }} className="mx-ui-card overflow-hidden h-32 cursor-pointer p-1">
              <img src={sdk.os.baueDateiStreamUrl(b.relPath)} alt={b.name} loading="lazy" style={{ filter: aktFilter.css }} className="w-full h-full object-cover rounded" />
            </button>
          ))}
        </div>
      ) : (
        <div className="flex-1 flex flex-col gap-2 min-h-0">
          <div className="mx-ui-subcard flex-1 relative overflow-hidden flex items-center justify-center min-h-[200px]">
            {aktBild && (
              <img key={`${aktBild.relPath}-${kino}`} src={sdk.os.baueDateiStreamUrl(aktBild.relPath)} alt={aktBild.name} style={{ filter: aktFilter.css, transform: kino ? undefined : `scale(${zoom}) rotate(${rot}deg) scaleX(${flip ? -1 : 1})`, animation: kino ? 'mxKenBurns 4.4s ease-in-out infinite alternate' : undefined }} className="max-h-full max-w-full object-contain transition-transform" />
            )}
            <button type="button" onClick={() => setAktivIdx((i) => (i - 1 + sichtbar.length) % sichtbar.length)} className="mx-ui-btn absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 font-extrabold cursor-pointer">◀</button>
            <button type="button" onClick={() => setAktivIdx((i) => (i + 1) % sichtbar.length)} className="mx-ui-btn absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 font-extrabold cursor-pointer">▶</button>
          </div>
          <div className="mx-ui-card flex flex-wrap items-center justify-between gap-1.5 p-2 shrink-0">
            <div className="flex gap-1.5">
              <button type="button" onClick={() => setKino((k) => !k)} className={`${kino ? 'mx-ui-btn-primary' : 'mx-ui-btn'} px-2.5 py-1 font-extrabold cursor-pointer`}>{kino ? '⏹️ Stop' : '🎬 Ken-Burns'}</button>
              <button type="button" onClick={() => setKlang((k) => !k)} className={`${klang ? 'mx-ui-btn-primary' : 'mx-ui-btn'} px-2.5 py-1 font-bold cursor-pointer`}>🎶 {klang ? 'ON' : 'OFF'}</button>
            </div>
            <div className="flex gap-1">
              <button type="button" onClick={() => setZoom((z) => Math.min(4, +(z + 0.35).toFixed(2)))} className="mx-ui-btn px-2 py-1 font-bold cursor-pointer">🔍+</button>
              <button type="button" onClick={() => { setZoom(1); setRot(0); setFlip(false); }} className="mx-ui-btn px-2 py-1 font-bold cursor-pointer">100%</button>
              <button type="button" onClick={() => setRot((r) => (r + 90) % 360)} className="mx-ui-btn px-2 py-1 font-bold cursor-pointer">↻</button>
              <button type="button" onClick={() => setFlip((f) => !f)} className="mx-ui-btn px-2 py-1 font-bold cursor-pointer">⇆</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
