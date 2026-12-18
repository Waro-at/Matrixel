import React, { useCallback, useEffect, useState } from 'react';

export default function LinuxTaskmanagerApp({ sdk }: { sdk: any }) {
  const en = Boolean(sdk.i18n?.istEnglisch);
  const [daten, setDaten] = useState<any>(null);
  const [filter, setFilter] = useState('');
  const [meldung, setMeldung] = useState('');
  const [pausiert, setPausiert] = useState(false);

  const lade = useCallback(async () => { const s = await sdk.os.leseTasks(); if (s) setDaten(s); }, [sdk.os]);
  useEffect(() => { void lade(); if (pausiert) return; const id = window.setInterval(() => void lade(), 2500); return () => window.clearInterval(id); }, [lade, pausiert]);

  if (!daten) return <div className="mx-ui-shell h-full p-5 flex items-center justify-center">{en ? 'Loading telemetry…' : 'Lade Systemtelemetrie…'}</div>;
  const gefiltert = (daten.prozesse || []).filter((p: any) => !filter.trim() || p.name.toLowerCase().includes(filter.toLowerCase()) || String(p.pid).includes(filter));

  return (
    <div className="mx-ui-shell h-full flex flex-col gap-3 p-4 overflow-y-auto select-none text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--mx-divider-color)]">
        <div>
          <div className="text-sm font-extrabold">📊 {en ? 'Linux Task Manager' : 'Linux-Taskmanager'} · {daten.hostname}</div>
          <div className="text-[11px] mx-ui-muted">{daten.cpuModell} ({daten.cpuKerne} Threads)</div>
        </div>
        <button type="button" onClick={() => setPausiert((p) => !p)} className={`${pausiert ? 'mx-ui-btn-primary' : 'mx-ui-btn'} px-3 py-1.5 font-extrabold cursor-pointer`}>
          {pausiert ? (en ? '▶️ Resume' : '▶️ Fortsetzen') : '⏸️ Live (2,5s)'}
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        {[
          { titel: '⚡ CPU', wert: `${daten.cpuProzent}%${daten.cpuTempGrad ? ` · ${daten.cpuTempGrad}°C` : ''}`, pct: daten.cpuProzent, sub: `Load: ${daten.cpuLoad1m}` },
          { titel: '🧠 RAM', wert: `${daten.ramProzent}%`, pct: daten.ramProzent, sub: `${(daten.ramBelegtMb / 1024).toFixed(1)} / ${(daten.ramGesamtMb / 1024).toFixed(1)} GB` },
          { titel: '🎮 GPU / VRAM', wert: daten.gpu?.erkannt ? `${daten.gpu.auslastungProzent}%` : '—', pct: daten.gpu?.vramGesamtMb ? Math.round((daten.gpu.vramBelegtMb / daten.gpu.vramGesamtMb) * 100) : 0, sub: daten.gpu?.erkannt ? `VRAM: ${(daten.gpu.vramBelegtMb / 1024).toFixed(1)} / ${(daten.gpu.vramGesamtMb / 1024).toFixed(1)} GB` : daten.gpu?.modell },
        ].map((k) => (
          <div key={k.titel} className="mx-ui-card p-3 space-y-1.5">
            <div className="flex justify-between font-bold"><span>{k.titel}</span><span className="tabular-nums">{k.wert}</span></div>
            <div className="mx-ui-subcard h-2.5 overflow-hidden p-0"><div style={{ width: `${Math.min(100, k.pct)}%`, background: 'var(--lumina-accent)' }} className="h-full" /></div>
            <div className="text-[10px] mx-ui-muted truncate">{k.sub}</div>
          </div>
        ))}
      </div>

      {meldung && <div className="mx-ui-chip px-3 py-2 font-bold">{meldung}</div>}
      <input type="text" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={en ? '🔍 Filter process or PID…' : '🔍 Prozess oder PID filtern…'} className="mx-ui-input w-full px-3 py-2 text-xs" />

      <div className="mx-ui-card flex-1 overflow-y-auto p-1">
        <table className="w-full text-left border-collapse">
          <thead className="text-[10px] uppercase mx-ui-muted border-b border-[var(--mx-divider-color)]">
            <tr><th className="py-2 px-2">PID</th><th className="py-2 px-2">{en ? 'Process' : 'Prozess'}</th><th className="py-2 px-2 text-right">CPU</th><th className="py-2 px-2 text-right">RAM</th><th className="py-2 px-2 text-right">{en ? 'Action' : 'Aktion'}</th></tr>
          </thead>
          <tbody>
            {gefiltert.map((p: any) => (
              <tr key={p.pid} className="border-t border-[var(--mx-divider-color)]">
                <td className="py-1.5 px-2 font-mono mx-ui-muted">{p.pid}</td>
                <td className="py-1.5 px-2 font-bold">{p.name}</td>
                <td className="py-1.5 px-2 text-right font-mono">{p.cpuProzent}%</td>
                <td className="py-1.5 px-2 text-right font-mono">{p.ramMb} MB</td>
                <td className="py-1.5 px-2 text-right">
                  {p.schuetzenwert ? <span className="text-[10px] mx-ui-muted">🛡️</span> : (
                    <button type="button" onClick={async () => { const e = await sdk.os.beendeProzess(p.pid); setMeldung(e.nachricht); void lade(); }} className="mx-ui-btn px-2 py-0.5 text-[10px] font-extrabold cursor-pointer">
                      {en ? 'End' : 'Beenden'}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
