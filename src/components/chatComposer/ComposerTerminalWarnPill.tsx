import React, { useEffect, useState } from 'react';
import { ShieldAlert, Unlock, X } from 'lucide-react';
import { terminalBrueckeClient } from '../../modules/terminalBruecke/TerminalBrueckeClient';

export interface ComposerTerminalWarnPillProps {
  conversationId?: string | null;
}

export const ComposerTerminalWarnPill: React.FC<ComposerTerminalWarnPillProps> = ({
  conversationId,
}) => {
  const [, setRev] = useState(0);

  useEffect(() => {
    return terminalBrueckeClient.abonniere(() => setRev((r) => r + 1));
  }, []);

  const chatUnlocked = terminalBrueckeClient.istChatAutopilotFreigegeben(conversationId);
  const onceUnlocked = terminalBrueckeClient.hatEinmalFreigabe;

  if (!chatUnlocked && !onceUnlocked) return null;

  const label = chatUnlocked
    ? 'KI-Systemzugriff aktiv (dieser Chat)'
    : '1× Terminal-Freigabe bereit';

  const tooltip = chatUnlocked
    ? '⚠️ Die KI darf in diesem Chat Terminal-Befehle & Dateizugriffe ausführen – Klicken zum sofortigen Sperren!'
    : '⚠️ Eine einmalige Terminal-Freigabe („1× frei“) ist scharfgeschaltet – Klicken zum sofortigen Sperren!';

  return (
    <button
      type="button"
      data-shape="pill"
      onClick={() => terminalBrueckeClient.sperreAlleFreigaben(conversationId)}
      title={tooltip}
      aria-label={tooltip}
      className="h-6 inline-flex items-center gap-1.5 rounded-full border border-amber-500/60 bg-amber-500/15 hover:bg-amber-500/25 text-amber-800 dark:text-amber-200 px-2.5 text-xs font-semibold transition-all hover:scale-[1.02] active:scale-95 shadow-xs"
    >
      <ShieldAlert className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
      <Unlock className="w-3 h-3 shrink-0 text-amber-600 dark:text-amber-400" />
      <span className="truncate max-w-[230px]">{label}</span>
      <X className="w-3.5 h-3.5 opacity-80 shrink-0" />
    </button>
  );
};
