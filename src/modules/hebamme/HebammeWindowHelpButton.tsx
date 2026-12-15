import React, { useEffect, useRef, useState } from 'react';
import { Headphones, Search, X } from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext';
import { getHebammeUiStrings } from './hebammeI18n';
import {
  dispatchHebammeGuideCommand,
  type HebammeTabId,
  type HebammeWindowId,
} from './hebammeTourCatalog';

export const HebammeWindowHelpButton: React.FC<{
  windowId: HebammeWindowId;
  currentTab?: HebammeTabId;
}> = ({ windowId, currentTab }) => {
  const { language } = useTranslation();
  const ui = getHebammeUiStrings(language);
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeMode, setActiveMode] = useState<'idle' | 'tour' | 'inspect'>('idle');
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onState = (ev: Event) => {
      const d = (ev as CustomEvent<{ windowId: HebammeWindowId | null; mode: 'idle' | 'tour' | 'inspect' }>).detail;
      if (!d) return;
      if (d.windowId === windowId) {
        setActiveMode(d.mode);
      } else {
        setActiveMode('idle');
      }
    };
    window.addEventListener('matrixel:hebamme-guide-state', onState);
    return () => window.removeEventListener('matrixel:hebamme-guide-state', onState);
  }, [windowId]);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const isRunning = activeMode !== 'idle';

  return (
    <div ref={wrapRef} data-hebamme-help-ui="1" className="relative">
      <button
        data-hebamme-help-btn="true"
        data-mx-hdr-btn={windowId === 'main' ? 'true' : undefined}
        data-active={isRunning || menuOpen ? 'true' : undefined}
        type="button"
        onClick={() => { if (isRunning) { setMenuOpen(false); dispatchHebammeGuideCommand({ windowId, mode: 'stop' }); } else { setMenuOpen((prev) => !prev); } }}
        title={ui.helpAndTour}
        aria-label={ui.helpAndTour}
        aria-expanded={menuOpen}
        className={`min-h-[38px] min-w-[38px] sm:min-h-[44px] sm:min-w-[44px] flex items-center justify-center rounded-full hover:bg-black/6 dark:hover:bg-white/8 transition-colors cursor-pointer select-none ${
          isRunning
            ? 'text-[var(--lumina-accent-text)] font-bold'
            : 'text-[#444746] dark:text-[#C4C7C5] font-semibold'
        }`}
      >
        <span className="text-[18px] leading-none">?</span>
      </button>

      {menuOpen && (
        <div
          role="menu"
          className="absolute right-0 top-full mt-1 w-52 rounded-2xl bg-white/98 dark:bg-[#222426]/98 backdrop-blur-md border border-black/18 dark:border-white/18 shadow-[0_8px_24px_rgba(15,23,42,0.14)] p-1.5 z-[80] space-y-0.5"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMenuOpen(false);
              dispatchHebammeGuideCommand({ windowId, mode: 'tour', startTab: currentTab });
            }}
            className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] hover:bg-black/5 dark:hover:bg-white/8 transition-colors cursor-pointer"
          >
            <Headphones className="w-3.5 h-3.5 text-[var(--lumina-accent-text)] shrink-0" />
            <span>{ui.startTour}</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMenuOpen(false);
              dispatchHebammeGuideCommand({ windowId, mode: 'inspect', startTab: currentTab });
            }}
            className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#374151] dark:text-[#C4C7C5] hover:bg-black/5 dark:hover:bg-white/8 transition-colors cursor-pointer"
          >
            <Search className="w-3.5 h-3.5 text-[#5F6368] dark:text-[#9AA0A6] shrink-0" />
            <span>{ui.fieldInfo}</span>
          </button>

          {isRunning && (
            <>
              <div className="my-1 border-t border-black/8 dark:border-white/10" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  dispatchHebammeGuideCommand({ windowId, mode: 'stop' });
                }}
                className="w-full flex items-center gap-2.5 rounded-xl px-3 py-1.5 text-left text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/8 transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5 shrink-0" />
                <span>Hilfe beenden</span>
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
};
