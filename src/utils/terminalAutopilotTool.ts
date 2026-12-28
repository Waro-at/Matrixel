import { defaultDatenschutzZoellner } from '../core/orchester/DatenschutzZoellnerEngine';
import { defaultKiStimmbuchClient } from '../core/orchester/KiStimmbuchClient';
import { terminalBrueckeClient } from '../modules/terminalBruecke/TerminalBrueckeClient';
import type { InspectorStepCallback } from './projectInspectorTool';

export const RUN_TERMINAL_TOOL_NAME = 'run_terminal';

export const TERMINAL_AUTOPILOT_SYSTEM_HINT =
  '[🔓 KI-TERMINAL-AUTOPILOT FÜR DIESEN CHAT AKTIV]: Der Nutzer hat das Terminal-Schloss gezielt für DIESEN Chat geöffnet. Du hast direkten Zugriff auf das Tool "run_terminal". Führe Diagnose-Befehle (ls/grep/sed/find), Trockendock-Prüfungen und Builds (cmake/ninja/tsc) direkt selbstständig per "run_terminal" aus, anstatt dem Nutzer Bash-Blöcke zum manuellen Klicken vorzulegen, solange keine kritischen Systemeingriffe nötig sind.';

export function isTerminalAutopilotToolName(name: string | undefined): boolean {
  return name === RUN_TERMINAL_TOOL_NAME;
}

export function isTerminalAutopilotUnlocked(conversationId?: string | null): boolean {
  try {
    return (
      terminalBrueckeClient.istChatAutopilotFreigegeben(conversationId) ||
      terminalBrueckeClient.hatEinmalFreigabe
    );
  } catch {
    return false;
  }
}

const TOOL_DESC =
  'Führt einen Linux-Shell-Befehl direkt über die Matrixel-Terminal-Brücke im Autopilot aus (nur aktiv, solange der Nutzer das 🔓 Terminal-Schloss für diesen Chat geöffnet hat). Nutze dies für Datei-Prüfungen (grep/sed/ls), Trockendock-Prüfungen (/tmp/mx-drydock, /tmp/mx-cpp-build) und CMake/Ninja/TSC-Builds ohne manuelles Klicken durch den Nutzer. WICHTIG: Niemals "pkill -f" verwenden (nutze "killall -q") und niemals kritische Lösch-/Formatierbefehle ausführen.';

export const RUN_TERMINAL_OPENAI_TOOL: Record<string, unknown> = {
  type: 'function',
  function: {
    name: RUN_TERMINAL_TOOL_NAME,
    description: TOOL_DESC,
    parameters: {
      type: 'object',
      properties: {
        command: {
          type: 'string',
          description: 'Auszuführender Bash-Befehl oder kurzes Skript (niemals pkill -f nutzen!).',
        },
        cwd: {
          type: 'string',
          description: 'Optionales Arbeitsverzeichnis (Standard: /home/matrixel/Matrixel).',
        },
        reason: {
          type: 'string',
          description: 'Kurze 1-Zeilen-Beschreibung für die Live-Timeline im Chat.',
        },
      },
      required: ['command'],
    },
  },
};

export const RUN_TERMINAL_GEMINI_DECLARATION: Record<string, unknown> = {
  name: RUN_TERMINAL_TOOL_NAME,
  description: TOOL_DESC,
  parameters: {
    type: 'OBJECT',
    properties: {
      command: {
        type: 'STRING',
        description: 'Auszuführender Bash-Befehl oder kurzes Skript (niemals pkill -f nutzen!).',
      },
      cwd: {
        type: 'STRING',
        description: 'Optionales Arbeitsverzeichnis (Standard: /home/matrixel/Matrixel).',
      },
      reason: {
        type: 'STRING',
        description: 'Kurze 1-Zeilen-Beschreibung für die Live-Timeline im Chat.',
      },
    },
    required: ['command'],
  },
};

const SELBSTSCHUTZ_MUSTER =
  /\bpkill\s+-f\b|\bsystemctl\s+(stop|restart)\s+matrixel\b|\bkillall\s+(-9\s+)?node\b|\b(cp|mv|rm|shred|truncate)\b[^\n]*matrixel-chats\.sqlite|>\s*[^\n]*matrixel-chats\.sqlite|(\.ssh\/|\.gnupg\/|native-settings\.json|\/etc\/shadow)|\bcurl\b[^\n]*(\s-d\b|--data\b|\s-F\b|--form\b|--upload-file\b)|\bwget\b[^\n]*--post|\b(nc|ncat)\s+/i;

function kuerzeAusgabe(rohText: string, maxChars = 14000): string {
  const text = defaultDatenschutzZoellner.pruefeUndAnonymisiere(rohText).anonymisierterText;
  if (text.length <= maxChars) return text;
  const halb = Math.floor(maxChars / 2);
  return (
    text.slice(0, halb) +
    `\n\n... [${text.length - maxChars} Zeichen gekürzt (Token-Schutz)] ...\n\n` +
    text.slice(-halb)
  );
}

export async function executeTerminalAutopilotTool(
  args: Record<string, unknown>,
  callbacks?: InspectorStepCallback,
  conversationId?: string | null
): Promise<string> {
  const chatFrei = terminalBrueckeClient.istChatAutopilotFreigegeben(conversationId);
  if (!chatFrei && !terminalBrueckeClient.verbraucheEinmalFreigabe()) {
    return '🔒 Terminal-Autopilot ist für diesen Chat gesperrt. Bitte unten in der Eingabeleiste das Terminal-Schloss (🔓) für diesen Chat öffnen oder „Nur 1×“ am Codeblock wählen.';
  }

  const command = String(args.command || '').trim();
  const cwd = typeof args.cwd === 'string' && args.cwd.trim() ? args.cwd.trim() : '/home/matrixel/Matrixel';
  const reason = typeof args.reason === 'string' && args.reason.trim() ? args.reason.trim() : '';

  if (!command) {
    return 'Fehler: Kein Befehl (command) übergeben.';
  }

  if (SELBSTSCHUTZ_MUSTER.test(command)) {
    return '⛔ Autopilot-Selbstschutz: Befehle mit "pkill -f", "killall node" oder "systemctl stop/restart matrixel" sind im KI-Autopilot gesperrt, da sie die eigene Brücke abbrechen würden. Nutze "killall -q <binary>" für Einzelprozesse.';
  }

  const pruefung = terminalBrueckeClient.pruefeBefehl(command);
  if (pruefung.kritisch) {
    return `⛔ Sicherheits-Airbag: Kritischer Befehl erkannt (${pruefung.trefferWort || 'Systemeingriff'}). Solche Befehle führt die KI niemals automatisch aus – bitte dem Nutzer als normalen Codeblock zum eigenen Prüfen vorlegen.`;
  }

  const stepId = 'term-auto-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
  const vorschau = reason || pruefung.kurzBefehl;

  callbacks?.onStatus?.(`💻 Autopilot-Terminal: ${vorschau}`);
  callbacks?.onStep?.({
    id: stepId,
    label: `💻 Autopilot · ${vorschau}`,
    detail: cwd,
    status: 'active',
  });

  try {
    const res = await terminalBrueckeClient.fuehreAus(command, {
      cwd,
      jobKey: stepId,
    });
    const dauer = `${res.durationMs}ms`;
    const exitInfo = `EXIT=${res.exitCode ?? '?'}`;
    callbacks?.onStep?.({
      id: stepId,
      label: `💻 Autopilot · ${vorschau}`,
      detail: `${exitInfo} · ${dauer}`,
      status: res.ok ? 'done' : 'error',
    });

    const out = kuerzeAusgabe((res.stdout || '').trim());
    const err = kuerzeAusgabe((res.stderr || '').trim());
    return [
      `[Terminal Autopilot | target=${res.target} | cwd=${res.cwd} | ${exitInfo} | ${dauer}]`,
      out ? `STDOUT:\n${out}` : 'STDOUT: (leer)',
      err ? `STDERR:\n${err}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    callbacks?.onStep?.({
      id: stepId,
      label: `💻 Autopilot Fehler · ${vorschau}`,
      detail: msg,
      status: 'error',
    });
    return `Terminal-Autopilot-Fehler: ${msg}`;
  }
}


export function getConfiguredMaxToolRounds(autopilotEnabled: boolean): number {
  const wa = defaultKiStimmbuchClient.gibDaten().werkzeugAgent;
  if (!autopilotEnabled) {
    return wa.ohneAutopilotMaxRunden;
  }
  return Math.min(wa.maxErlaubteRunden, Math.max(3, terminalBrueckeClient.maxToolRunden));
}

export function getToolLimitSynthesisPrompt(): string {
  return defaultKiStimmbuchClient.gibDaten().werkzeugAgent.syntheseSystemHinweis;
}

export function getToolLimitFallbackNotice(): string {
  return defaultKiStimmbuchClient.gibDaten().werkzeugAgent.notfallAbschlussText;
}
