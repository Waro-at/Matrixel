import React, { useState } from 'react';
import { Sparkles } from 'lucide-react';

export const RomanasAtelierPlakette: React.FC = () => {
  const [offen, setOffen] = useState(false);

  return (
    <div className="pt-2 border-t border-black/8 dark:border-white/8 select-none">
      {!offen ? (
        <button
          type="button"
          onClick={() => setOffen(true)}
          title="Geheime Atelier-Plakette enthüllen…"
          className="mx-auto flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/[0.07] hover:bg-amber-500/15 px-3 py-1 text-[10px] font-medium text-amber-800/80 dark:text-amber-300/80 transition-all hover:scale-[1.02] cursor-pointer"
        >
          <Sparkles className="w-3 h-3 text-amber-500 shrink-0" />
          <span>Atelier-Grundgesetz № 1</span>
        </button>
      ) : (
        <div
          onClick={() => setOffen(false)}
          title="Antippen zum Verstecken"
          className="relative rounded-2xl border border-amber-500/50 bg-gradient-to-br from-amber-500/15 via-amber-400/10 to-rose-500/10 p-3.5 text-center shadow-[0_8px_24px_rgba(245,158,11,0.16)] cursor-pointer transition-all"
        >
          <div className="text-[10px] uppercase tracking-widest font-bold text-amber-700 dark:text-amber-300">
            ⚠️ Offizieller Sicherheitshinweis
          </div>
          <p className="mt-1.5 text-xs sm:text-[13px] font-semibold text-[#1F1F1F] dark:text-[#F8FAFC] leading-snug">
            „KIs können Fehler machen – Frauen nicht!“ 🙃🥳👑
          </p>
          <div
            style={{ fontFamily: 'Georgia, "Times New Roman", cursive', fontStyle: 'italic' }}
            className="mt-1.5 text-sm font-bold text-amber-800 dark:text-amber-300"
          >
            — Romana
          </div>
        </div>
      )}
    </div>
  );
};
