import React, { useState } from 'react';

function rechneSicher(roh: string): number {
  const s = roh.replace(/,/g, '.').replace(/×/g, '*').replace(/÷/g, '/').replace(/\s+/g, '');
  if (!s) return 0;
  let pos = 0;
  const add = (): number => { let v = mul(); while (pos < s.length && (s[pos] === '+' || s[pos] === '-')) { const op = s[pos++]; v = op === '+' ? v + mul() : v - mul(); } return v; };
  const mul = (): number => { let v = una(); while (pos < s.length && (s[pos] === '*' || s[pos] === '/')) { const op = s[pos++]; v = op === '*' ? v * una() : v / una(); } return v; };
  const una = (): number => {
    if (s[pos] === '+') { pos++; return una(); }
    if (s[pos] === '-') { pos++; return -una(); }
    if (s[pos] === '(') { pos++; const v = add(); if (s[pos] === ')') pos++; return v; }
    const st = pos; while (pos < s.length && /[0-9.]/.test(s[pos])) pos++;
    const n = Number(s.slice(st, pos)); if (!Number.isFinite(n) || st === pos) throw new Error('Err');
    if (s[pos] === '%') { pos++; return n / 100; }
    return n;
  };
  const e = add(); if (pos < s.length || !Number.isFinite(e)) throw new Error('Err');
  return Math.round(e * 1e10) / 1e10;
}

export default function TaschenrechnerApp({ sdk }: { sdk: any }) {
  const en = Boolean(sdk.i18n?.istEnglisch);
  const [eingabe, setEingabe] = useState('0');
  const [bon, setBon] = useState<Array<{ formel: string; ergebnis: string }>>(() => sdk.data.lade('rechenBon', []));
  const speichere = (neu: Array<{ formel: string; ergebnis: string }>) => { const k = neu.slice(0, 30); setBon(k); sdk.data.speichere('rechenBon', k); };
  const ausrechnen = () => { try { const w = String(rechneSicher(eingabe)).replace('.', ','); speichere([{ formel: eingabe, ergebnis: w }, ...bon]); setEingabe(w); } catch { setEingabe('Err'); setTimeout(() => setEingabe('0'), 700); } };
  const faktor = (f: number, l: string) => { try { const w = String(Math.round(rechneSicher(eingabe) * f * 100) / 100).replace('.', ','); speichere([{ formel: `${eingabe} (${l})`, ergebnis: w }, ...bon]); setEingabe(w); } catch {} };
  const tasten = ['C', '(', ')', '÷', '7', '8', '9', '×', '4', '5', '6', '-', '1', '2', '3', '+', '0', ',', '%', '='];

  return (
    <div className="mx-ui-shell h-full grid grid-cols-1 md:grid-cols-5 gap-3 p-3.5 select-none overflow-y-auto">
      <div className="md:col-span-3 flex flex-col gap-2">
        <div className="mx-ui-card p-3 flex flex-col items-end justify-between min-h-[72px]">
          <div className="w-full flex justify-between text-[10px] mx-ui-muted">
            <span>🧮 {en ? 'Calculator' : 'Taschenrechner'}</span>
            <button type="button" onClick={() => navigator.clipboard?.writeText(eingabe)} className="text-[var(--lumina-accent-text)] font-bold cursor-pointer">📋 {en ? 'Copy' : 'Kopieren'}</button>
          </div>
          <input type="text" value={eingabe} onChange={(e) => setEingabe(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); ausrechnen(); } }} className="w-full bg-transparent text-right text-2xl font-extrabold font-mono outline-none" />
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          <button type="button" onClick={() => faktor(1.2, '+20%')} className="mx-ui-btn py-1.5 text-[11px] font-extrabold cursor-pointer">+20% MwSt</button>
          <button type="button" onClick={() => faktor(1 / 1.2, 'Netto')} className="mx-ui-btn py-1.5 text-[11px] font-extrabold cursor-pointer">÷1,2 Netto</button>
          <button type="button" onClick={() => setEingabe((a) => (a.length > 1 ? a.slice(0, -1) : '0'))} className="mx-ui-btn py-1.5 text-[11px] font-extrabold cursor-pointer">⌫</button>
        </div>
        <div className="grid grid-cols-4 gap-1.5 flex-1">
          {tasten.map((t) => (
            <button key={t} type="button" onClick={() => { if (t === 'C') setEingabe('0'); else if (t === '=') ausrechnen(); else setEingabe((a) => (a === '0' && ![',', '+', '-', '×', '÷'].includes(t) ? t : a + t)); }} className={`${t === '=' ? 'mx-ui-btn-primary' : t === 'C' ? 'mx-ui-chip' : 'mx-ui-btn'} py-2.5 text-base font-extrabold cursor-pointer`}>
              {t}
            </button>
          ))}
        </div>
      </div>
      <div className="mx-ui-card md:col-span-2 p-3 flex flex-col gap-2 max-h-72 md:max-h-full">
        <div className="flex justify-between pb-1.5 border-b border-[var(--mx-divider-color)]">
          <span className="text-[11px] font-extrabold uppercase">🧾 {en ? 'Tape' : 'Rechenstreifen'}</span>
          {bon.length > 0 && <button type="button" onClick={() => speichere([])} className="text-[10px] mx-ui-muted hover:underline cursor-pointer">{en ? 'Clear' : 'Leeren'}</button>}
        </div>
        <div className="flex-1 overflow-y-auto space-y-1.5">
          {bon.map((z, i) => (
            <button key={i} type="button" onClick={() => setEingabe(z.ergebnis)} className="mx-ui-subcard w-full text-right px-2.5 py-1.5 cursor-pointer block">
              <div className="text-[10px] mx-ui-muted font-mono truncate">{z.formel} =</div>
              <div className="text-sm font-extrabold font-mono text-[var(--lumina-accent-text)]">{z.ergebnis}</div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
