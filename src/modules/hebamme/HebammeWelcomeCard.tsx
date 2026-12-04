import React from 'react';
import { ArrowRight, Headphones, KeyRound, Search, Sparkles } from 'lucide-react';
import { HEBAMME_WELCOMED_KEY, triggerHebammeDoor } from './hebammeService';
import { dispatchHebammeGuideCommand } from './hebammeTourCatalog';
import { stopAllActiveSpeech } from '../../services/ttsService';
import { useTranslation } from '../../i18n/LanguageContext';
import { getHebammeUiStrings } from './hebammeI18n';

const HEBAMME_ATELIER_BANNER_SRC = '/hebamme-welcome.jpg';

export interface HebammeWelcomeCardProps {
  onBeforeAction?: () => void;
}

export const HebammeWelcomeCard: React.FC<HebammeWelcomeCardProps> = ({ onBeforeAction }) => {
  const { language } = useTranslation();
  const ui = getHebammeUiStrings(language);
  const startWorkspaceGuide = (mode: 'tour' | 'inspect') => {
    onBeforeAction?.();
    stopAllActiveSpeech();
    try {
      window.localStorage.setItem(HEBAMME_WELCOMED_KEY, '1');
    } catch {
      // ignore storage errors
    }
    dispatchHebammeGuideCommand({ windowId: 'main', mode });
  };

  const openEngineSetup = () => {
    onBeforeAction?.();
    stopAllActiveSpeech();
    triggerHebammeDoor({ door: 'modelle' });
  };

  return (
    <div
      data-hebamme-welcome-card="1"
      className="relative overflow-hidden rounded-2xl border-2 border-amber-400/60 dark:border-emerald-400/50 bg-gradient-to-br from-[#0f172a] via-[#132238] to-[#0d2824] text-white shadow-xl mb-6"
    >
      <div className="relative h-44 sm:h-52 w-full overflow-hidden">
        <img
          src={HEBAMME_ATELIER_BANNER_SRC}
          alt="Matrixel Eulen-Sternwarte"
          className="w-full h-full object-cover object-center select-none"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0f172a] via-[#0f172a]/35 to-transparent" />
        <div className="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-amber-400 text-[#0f172a] px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider shadow-md">
          <Sparkles className="w-3.5 h-3.5 shrink-0" />
          <span>{ui.welcomeBadge}</span>
        </div>
      </div>

      <div className="px-4 sm:px-5 pb-4 sm:pb-5 -mt-4 relative z-10 space-y-3.5">
        <div>
          <h2 className="text-base sm:text-lg font-extrabold tracking-tight text-white leading-snug">
            {ui.welcomeHeadline}
          </h2>
          <p className="mt-1 text-xs sm:text-[13px] text-slate-200/90 leading-relaxed">
            {ui.welcomeSubtext}
          </p>
        </div>

        <button
          type="button"
          onClick={() => startWorkspaceGuide('tour')}
          className="matrixel-hero-cta-btn w-full min-h-[60px] rounded-2xl bg-gradient-to-r from-emerald-500 via-teal-500 to-amber-500 px-4 sm:px-5 py-3 flex items-center justify-between gap-3 transition-all active:scale-[0.98] cursor-pointer border-2 border-amber-200/90"
        >
          <span className="flex items-center gap-3 min-w-0 text-left">
            <span className="w-10 h-10 rounded-xl bg-[#0f172a]/90 text-amber-300 flex items-center justify-center shrink-0 shadow-inner">
              <Headphones className="w-5 h-5" />
            </span>
            <span className="leading-tight">
              <span className="block text-[15px] sm:text-[17px] font-black text-white drop-shadow-sm">
                {ui.welcomeCtaTitle}
              </span>
              <span className="block text-[11px] font-bold text-[#071915]">
                {ui.welcomeCtaSub}
              </span>
            </span>
          </span>
          <span className="shrink-0 inline-flex items-center gap-1 rounded-xl bg-[#0f172a]/95 text-amber-300 px-3 py-1.5 text-xs font-black tracking-wide shadow-md">
            <span>{ui.welcomeStartBtn}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </span>
        </button>

        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          <button
            type="button"
            onClick={openEngineSetup}
            className="flex-1 min-w-[190px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/20 bg-white/10 hover:bg-white/18 text-white px-3 py-2 text-xs font-semibold transition-all cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span>{ui.welcomeConnectAi}</span>
          </button>
          <button
            type="button"
            onClick={() => startWorkspaceGuide('inspect')}
            className="flex-1 min-w-[190px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-100 px-3 py-2 text-xs font-semibold transition-all cursor-pointer"
          >
            <Search className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
            <span>{ui.welcomeInspectBtn}</span>
          </button>
        </div>
      </div>
    </div>
  );
};