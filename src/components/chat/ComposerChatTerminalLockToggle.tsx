import React, { useEffect, useState } from 'react';
import { Lock, Terminal, Unlock } from 'lucide-react';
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

  useEffect(() => {
    return terminalBrueckeClient.abonniere(() => setRev((r) => r + 1));
  }, []);

  const hasChat = Boolean(conversationId);
  const unlocked = terminalBrueckeClient.istChatAutopilotFreigegeben(conversationId);

  return (
    <button
      type="button"
      disabled={!hasChat}
      onClick={() => {
        if (!conversationId) return;
        terminalBrueckeClient.schalteChatAutopilot(conversationId);
      }}
      className={
        getSwitchClass(unlocked) +
        ' justify-center min-w-[46px] gap-1 px-2 ' +
        (!hasChat ? 'opacity-45 cursor-not-allowed ' : '') +
        (unlocked ? 'ring-1 ring-emerald-500/45 ' : '')
      }
      title={
        !hasChat
          ? '🔒 KI-Terminal-Schloss: Sende zuerst die erste Nachricht, um diesen Chat gezielt freizugeben'
          : unlocked
          ? '🔓 KI-Terminal-Autopilot NUR für diesen Chat: EIN (RAM-gebunden · Klick sperrt sofort)'
          : '🔒 KI-Terminal-Autopilot für diesen Chat: AUS (Klick erlaubt selbstständiges KI-Terminal nur in diesem Chat)'
      }
      aria-label="KI-Terminal-Autopilot nur für diesen Chat umschalten"
      aria-pressed={unlocked}
    >
      <Terminal className="w-3.5 h-3.5 shrink-0" />
      {unlocked ? (
        <Unlock className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
      ) : (
        <Lock className="w-3.5 h-3.5 shrink-0 opacity-75" />
      )}
    </button>
  );
};
