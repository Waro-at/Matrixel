import React, { useEffect, useState } from 'react';
import { ArrowUp, Lock, Terminal, Unlock } from 'lucide-react';
import { terminalBrueckeClient } from '../../modules/terminalBruecke/TerminalBrueckeClient';

export interface ComposerChatTerminalLockToggleProps {
  conversationId?: string | null;
  getSwitchClass: (active: boolean) => string;
  isGenerating?: boolean;
  onUnlockAndSend?: () => void;
}

export const ComposerChatTerminalLockToggle: React.FC<ComposerChatTerminalLockToggleProps> = ({
  conversationId,
  getSwitchClass,
  isGenerating = false,
  onUnlockAndSend,
}) => {
  const [, setRev] = useState(0);

  useEffect(() => {
    return terminalBrueckeClient.abonniere(() => setRev((r) => r + 1));
  }, []);

  const hasChat = Boolean(conversationId);
  const chatUnlocked = terminalBrueckeClient.istChatAutopilotFreigegeben(conversationId);
  const onceUnlocked = terminalBrueckeClient.hatEinmalFreigabe;
  const anyUnlocked = chatUnlocked || onceUnlocked;
  const isDisabled = !hasChat || (!anyUnlocked && isGenerating);

  const handleToggleClick = () => {
    if (!conversationId) return;
    if (anyUnlocked) {
      terminalBrueckeClient.sperreAlleFreigaben(conversationId);
      return;
    }
    if (isGenerating) return;
    terminalBrueckeClient.schalteChatAutopilot(conversationId);
    onUnlockAndSend?.();
  };

  return (
    <button
      type="button"
      disabled={isDisabled}
      onClick={handleToggleClick}
      className={
        getSwitchClass(anyUnlocked) +
        ' justify-center min-w-[56px] gap-1 px-2.5 transition-all ' +
        (isDisabled ? 'opacity-45 cursor-not-allowed ' : '') +
        (anyUnlocked ? '!bg-amber-500 !text-white !border-amber-600 shadow-sm font-bold ' : '')
      }
      title={
        !hasChat
          ? '🔒 KI-Systemzugriff: Sende zuerst die erste Nachricht, um diesen Chat gezielt freizugeben'
          : anyUnlocked
          ? '⚠️ KI-System- & Terminalzugriff AKTIV – Klick sperrt sofort!'
          : '🔓 Terminal-Schloss öffnen & sofort senden (1 Klick – schnappt nach der Antwort wieder zu)'
      }
      aria-label="Terminal-Schloss für diesen Zug öffnen und sofort senden"
      aria-pressed={anyUnlocked}
    >
      <Terminal className="w-3.5 h-3.5 shrink-0" />
      {anyUnlocked ? (
        <>
          <Unlock className="w-3.5 h-3.5 shrink-0" />
          <span className="text-[11px] leading-none">EIN</span>
        </>
      ) : (
        <>
          <Lock className="w-3.5 h-3.5 shrink-0 opacity-75" />
          <ArrowUp className="w-3 h-3 shrink-0 opacity-80" />
        </>
      )}
    </button>
  );
};
