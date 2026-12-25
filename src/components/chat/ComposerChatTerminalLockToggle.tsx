import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Lock, ShieldAlert, Terminal, Unlock } from 'lucide-react';
import { terminalBrueckeClient } from '../../modules/terminalBruecke/TerminalBrueckeClient';

export interface ComposerChatTerminalLockToggleProps {
  conversationId?: string | null;
  getSwitchClass: (active: boolean) => string;
}

export const ComposerChatTerminalLockToggle: React.FC<ComposerChatTerminalLockToggleProps> = ({
  conversationId,
  getSwitchClass,
}) => {
  const [, setRev] = useState(0);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [popPos, setPopPos] = useState<{ bottom: number; right: number }>({ bottom: 80, right: 24 });
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return terminalBrueckeClient.abonniere(() => setRev((r) => r + 1));
  }, []);

  useEffect(() => {
    setConfirmOpen(false);
  }, [conversationId]);

  useLayoutEffect(() => {
    if (!confirmOpen || !btnRef.current) return;
    const updatePos = () => {
      const r = btnRef.current?.getBoundingClientRect();
      if (!r) return;
      const right = Math.max(12, Math.min(window.innerWidth - 332, window.innerWidth - r.right));
      const bottom = Math.max(12, window.innerHeight - r.top + 10);
      setPopPos({ bottom, right });
    };
    updatePos();
    window.addEventListener('resize', updatePos);
    window.addEventListener('scroll', updatePos, true);
    return () => {
      window.removeEventListener('resize', updatePos);
      window.removeEventListener('scroll', updatePos, true);
    };
  }, [confirmOpen]);

  useEffect(() => {
    if (!confirmOpen) return;
    const onDocDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (btnRef.current?.contains(t) || popRef.current?.contains(t)) return;
      setConfirmOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setConfirmOpen(false);
    };
    document.addEventListener('mousedown', onDocDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [confirmOpen]);

  const hasChat = Boolean(conversationId);
  const chatUnlocked = terminalBrueckeClient.istChatAutopilotFreigegeben(conversationId);
  const onceUnlocked = terminalBrueckeClient.hatEinmalFreigabe;
  const anyUnlocked = chatUnlocked || onceUnlocked;

  const handleToggleClick = () => {
    if (!conversationId) return;
    if (anyUnlocked) {
      terminalBrueckeClient.sperreAlleFreigaben(conversationId);
      setConfirmOpen(false);
      return;
    }
    setConfirmOpen((prev) => !prev);
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        disabled={!hasChat}
        onClick={handleToggleClick}
        className={
          getSwitchClass(anyUnlocked) +
          ' justify-center min-w-[52px] gap-1 px-2.5 transition-all ' +
          (!hasChat ? 'opacity-45 cursor-not-allowed ' : '') +
          (anyUnlocked
            ? '!bg-amber-500 !text-white !border-amber-600 shadow-sm font-bold '
            : confirmOpen
            ? 'ring-2 ring-amber-500/70 '
            : '')
        }
        title={
          !hasChat
            ? '🔒 KI-Systemzugriff: Sende zuerst die erste Nachricht, um diesen Chat gezielt freizugeben'
            : chatUnlocked
            ? '⚠️ KI-System- & Dateizugriff für DIESEN Chat AKTIV – Klick sperrt sofort!'
            : onceUnlocked
            ? '⚠️ 1× Terminal-Freigabe AKTIV – Klick sperrt sofort!'
            : '🔒 KI-System- & Dateizugriff für diesen Chat: AUS (Klick öffnet Sicherheits-Warnung)'
        }
        aria-label="KI-System- und Terminal-Zugriff für diesen Chat umschalten"
        aria-pressed={anyUnlocked}
      >
        <Terminal className="w-3.5 h-3.5 shrink-0" />
        {anyUnlocked ? (
          <Unlock className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <Lock className="w-3.5 h-3.5 shrink-0 opacity-75" />
        )}
        {anyUnlocked && <span className="text-[11px] leading-none">EIN</span>}
      </button>

      {confirmOpen &&
        hasChat &&
        !anyUnlocked &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popRef}
            role="dialog"
            aria-label="Sicherheitswarnung KI-Systemzugriff"
            style={{ position: 'fixed', bottom: popPos.bottom, right: popPos.right, zIndex: 9999 }}
            className="mx-popover w-80 max-w-[92vw] rounded-2xl border-2 border-amber-500/70 p-3.5 shadow-2xl space-y-2.5 text-left"
          >
            <div className="flex items-start gap-2.5">
              <div className="rounded-xl bg-amber-500/20 p-2 text-amber-600 dark:text-amber-400 shrink-0">
                <ShieldAlert className="w-4 h-4" />
              </div>
              <div className="space-y-1">
                <div className="text-xs font-bold">
                  ⚠️ KI-Systemzugriff freigeben?
                </div>
                <p className="text-[11px] leading-relaxed opacity-90">
                  Die KI darf <strong>nur in diesem Chat</strong> selbstständig Terminal-Befehle ausführen sowie Dateien auf deinem PC lesen und ändern.
                </p>
                <p className="text-[10.5px] leading-snug text-amber-700 dark:text-amber-300 flex items-start gap-1 pt-0.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>
                    🔒-gesperrte Privatdateien &amp; zerstörerische Systembefehle bleiben geschützt. Mit 1 Klick auf <strong>EIN</strong> oder die Warn-Pille jederzeit sofort sperrbar.
                  </span>
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="mx-btn rounded-xl px-2.5 py-1.5 text-xs font-medium"
              >
                Abbrechen
              </button>
              <button
                type="button"
                onClick={() => {
                  if (conversationId) {
                    terminalBrueckeClient.schalteChatAutopilot(conversationId);
                  }
                  setConfirmOpen(false);
                }}
                className="rounded-xl bg-amber-500 hover:bg-amber-600 text-white px-3 py-1.5 text-xs font-bold transition-colors inline-flex items-center gap-1.5 shadow-sm"
              >
                <Unlock className="w-3.5 h-3.5" />
                <span>Für diesen Chat freigeben</span>
              </button>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
