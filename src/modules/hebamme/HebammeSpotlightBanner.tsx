import React, { useEffect, useRef, useState } from 'react';
import type { HebammeDoorId } from './hebammeService';

export interface SpotlightTriggerDetail {
  door: HebammeDoorId;
  bannerText?: string;
  showBackToChatButton?: boolean;
}

const DOOR_SELECTORS: Record<HebammeDoorId, string[]> = {
  vorlesen: ['[data-hebamme="vorlesen"]', '[data-hebamme="composer-speaker"]'],
  'audio-begruessung': ['[data-hebamme="vorlesen"]'],
  zoom: ['[data-hebamme="zoom"]'],
  ansicht: ['[data-hebamme="ansicht"]'],
  'lokale-ki': ['#local-endpoint-url'],
  modelle: ['[data-hebamme="api-keys"]', '#local-endpoint-url'],
  verhalten: ['[data-hebamme="vorlesen"]', '[data-hebamme="ansicht"]'],
  tresor: ['[data-hebamme="tresor"]'],
  sync: ['[data-hebamme="sync"]'],
  daten: ['[data-hebamme="tresor"]', '[data-hebamme="sync"]'],
  konferenz: ['[data-hebamme="konferenz"]'],
  werkbank: [],
  gedächtnis: [],
  profil: [],
};

export const HebammeSpotlightBanner: React.FC<{
  isSettingsOpen: boolean;
  onCloseSettingsAndReturnToChat: () => void;
}> = ({ isSettingsOpen, onCloseSettingsAndReturnToChat }) => {
  const [banner, setBanner] = useState<{
    text: string;
    showBack: boolean;
  } | null>(null);

  const activeRef = useRef(false);
  const cleanupRef = useRef<() => void>(() => {});

  useEffect(() => {
    let pollTimer: number | null = null;
    const scrollTimers: number[] = [];
    const highlighted = new Set<HTMLElement>();

    const cleanup = () => {
      activeRef.current = false;
      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
        pollTimer = null;
      }
      while (scrollTimers.length > 0) {
        const t = scrollTimers.pop();
        if (t !== undefined) window.clearTimeout(t);
      }
      highlighted.forEach((el) => el.classList.remove('matrixel-hebamme-spotlight'));
      highlighted.clear();
    };
    cleanupRef.current = cleanup;

    const onTrigger = (ev: Event) => {
      const detail = (ev as CustomEvent<SpotlightTriggerDetail>).detail;
      if (!detail) return;
      cleanup();
      activeRef.current = true;

      if (detail.bannerText || detail.showBackToChatButton) {
        setBanner({
          text:
            detail.bannerText ||
            'Hier kannst du die Stimme und die Audio-Begrüßung jederzeit ein- oder ausschalten.',
          showBack: Boolean(detail.showBackToChatButton),
        });
      } else {
        setBanner(null);
      }

      const selectors = DOOR_SELECTORS[detail.door] ?? [];
      if (selectors.length > 0) {
        let tries = 0;
        let scrolledOnce = false;
        pollTimer = window.setInterval(() => {
          tries++;
          let primaryTarget: HTMLElement | null = null;
          for (const sel of selectors) {
            const nodes = document.querySelectorAll(sel);
            nodes.forEach((n) => {
              if (n instanceof HTMLElement) {
                n.classList.add('matrixel-hebamme-spotlight');
                highlighted.add(n);
                // Bevorzuge das Element innerhalb des Modals (nicht den kleinen Composer-Button unten) als Scroll-Ziel:
                if (!primaryTarget && sel !== '[data-hebamme="composer-speaker"]') {
                  primaryTarget = n;
                }
              }
            });
          }

          if (primaryTarget && !scrolledOnce) {
            scrolledOnce = true;
            const targetEl = primaryTarget as HTMLElement;
            // Gestaffeltes Nachscrollen, damit auch beim allerersten React.lazy-Laden sicher bis nach unten gerollt wird:
            for (const delay of [20, 180, 420, 750]) {
              scrollTimers.push(
                window.setTimeout(() => {
                  if (activeRef.current && document.body.contains(targetEl)) {
                    const tall = targetEl.getBoundingClientRect().height > window.innerHeight * 0.42;
                    targetEl.scrollIntoView({ behavior: 'smooth', block: tall ? 'start' : 'center' });
                  }
                }, delay)
              );
            }
          }

          if ((primaryTarget && tries >= 10) || tries >= 35) {
            if (pollTimer !== null) {
              window.clearInterval(pollTimer);
              pollTimer = null;
            }
          }
        }, 90);
      }
    };

    window.addEventListener('matrixel:hebamme-spotlight', onTrigger);
    return () => {
      cleanup();
      window.removeEventListener('matrixel:hebamme-spotlight', onTrigger);
    };
  }, []);

  // Sobald das Einstellungs-Fenster wieder geschlossen wird, endet das Leuchten & das Banner sauber von selbst:
  const wasOpenRef = useRef(isSettingsOpen);
  useEffect(() => {
    if (wasOpenRef.current && !isSettingsOpen) {
      cleanupRef.current();
      setBanner(null);
    }
    wasOpenRef.current = isSettingsOpen;
  }, [isSettingsOpen]);

  if (!banner) return null;

  return (
    <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[9999] max-w-[92vw] w-auto">
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border-2 border-[var(--lumina-accent)] bg-white dark:bg-[#1E1F20] text-[#1F1F1F] dark:text-[#F1F3F4] px-4 py-2.5 shadow-2xl">
        <span className="text-xs sm:text-sm font-medium">{banner.text}</span>
        {banner.showBack && (
          <button
            type="button"
            onClick={() => {
              cleanupRef.current();
              setBanner(null);
              onCloseSettingsAndReturnToChat();
            }}
            className="rounded-xl bg-[var(--lumina-accent)] text-white px-3 py-1.5 text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer shrink-0"
          >
            ✓ Verstanden – weiter im Chat
          </button>
        )}
      </div>
    </div>
  );
};
