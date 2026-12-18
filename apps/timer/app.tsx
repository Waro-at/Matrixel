import React, { useEffect, useState } from 'react';

export default function TimerApp({ sdk }: { sdk: any }) {
  const [sekunden, setSekunden] = useState<number>(() => sdk.data.lade('sekunden', 300));
  const [laeuft, setLaeuft] = useState(false);

  useEffect(() => {
    if (!laeuft) return;
    const id = setInterval(() => {
      setSekunden((s) => {
        if (s <= 1) {
          setLaeuft(false);
          sdk.ai.liesVor('Dein Matrixel Timer ist abgelaufen!');
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [laeuft, sdk]);

  const setzeZeit = (s: number) => {
    setLaeuft(false);
    setSekunden(s);
    sdk.data.speichere('sekunden', s);
  };

  const min = String(Math.floor(sekunden / 60)).padStart(2, '0');
  const sek = String(sekunden % 60).padStart(2, '0');

  return (
    <div className="h-full flex flex-col items-center justify-center gap-5 p-6">
      <div className="text-6xl font-mono font-bold tracking-wider">
        {min}:{sek}
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        {[
          { label: '1 Min', s: 60 },
          { label: '5 Min', s: 300 },
          { label: '10 Min', s: 600 },
          { label: '25 Min', s: 1500 },
        ].map((p) => (
          <button
            key={p.s}
            type="button"
            onClick={() => setzeZeit(p.s)}
            className="mx-btn px-3 py-1.5 text-xs cursor-pointer"
          >
            {p.label}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          data-variant="primary"
          onClick={() => setLaeuft((v) => !v)}
          disabled={sekunden === 0}
          className="mx-btn px-5 py-2 text-sm font-semibold cursor-pointer disabled:opacity-40"
        >
          {laeuft ? '⏸️ Pause' : '▶️ Start'}
        </button>
        <button
          type="button"
          onClick={() => setzeZeit(300)}
          className="mx-btn px-4 py-2 text-sm cursor-pointer"
        >
          ↺ Reset
        </button>
      </div>
    </div>
  );
}
