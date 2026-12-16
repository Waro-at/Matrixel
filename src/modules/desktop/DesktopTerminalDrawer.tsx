import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Lock,
  Maximize2,
  Minimize2,
  Minus,
  Play,
  RefreshCw,
  Send,
  Square,
  Terminal,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext';
import {
  terminalBrueckeClient,
  type TerminalLaufErgebnis,
} from '../terminalBruecke/TerminalBrueckeClient';

export interface DesktopTerminalDrawerProps {
  open?: boolean;
  onClose?: () => void;
  embeddedInDock?: boolean;
  onCollapseToStrip?: () => void;
  onBadgeChange?: (badge: string | undefined) => void;
}

interface SystemInfoState {
  hostname: string;
  user: string;
  platform: string;
  arch: string;
  cwd: string;
  cpuTempC: number | null;
  memUsedGb: number;
  memTotalGb: number;
  uptimeMin: number;
}

interface TerminalLogEntry {
  id: string;
  cwd: string;
  command: string;
  stdout: string;
  stderr: string;
  exitCode: number | null;
  durationMs?: number;
  target: 'local' | 'pi-ssh';
  running?: boolean;
}

const TERMINAL_HEADERS = {
  'Content-Type': 'application/json',
  'X-Requested-With': 'matrixel',
};

const SESSION_STORAGE_KEY = 'matrixel_os_terminal_session_id';
const LOG_STORAGE_KEY = 'matrixel_os_terminal_entries_v2';

function getTerminalSessionId(): string {
  if (typeof window === 'undefined') return 'default';
  try {
    const existing = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (existing) return existing;
    const created = `term-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    window.sessionStorage.setItem(SESSION_STORAGE_KEY, created);
    return created;
  } catch {
    return 'default';
  }
}

export const DesktopTerminalDrawer: React.FC<DesktopTerminalDrawerProps> = ({
  open = true,
  onClose,
  embeddedInDock = false,
  onCollapseToStrip,
  onBadgeChange,
}) => {
  const { t } = useTranslation();
  const [sessionId] = useState<string>(() => getTerminalSessionId());
  const [sysInfo, setSysInfo] = useState<SystemInfoState | null>(null);
  const [cwd, setCwd] = useState<string>('~');
  const [commandInput, setCommandInput] = useState<string>('');
  const [entries, setEntries] = useState<TerminalLogEntry[]>(() => {
    try {
      const raw = sessionStorage.getItem(LOG_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as TerminalLogEntry[]) : [];
    } catch {
      return [];
    }
  });
  const [cmdHistory, setCmdHistory] = useState<string[]>([]);
  const [historyCursor, setHistoryCursor] = useState<number>(-1);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [expanded, setExpanded] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);
  const [pendingConfirmCmd, setPendingConfirmCmd] = useState<string | null>(null);
  const [, setBridgeTick] = useState(0);

  const outputRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return terminalBrueckeClient.abonniere(() => setBridgeTick((n) => n + 1));
  }, []);

  useEffect(() => {
    try {
      sessionStorage.setItem(LOG_STORAGE_KEY, JSON.stringify(entries.slice(-30)));
    } catch {}
  }, [entries]);

  const fetchInfo = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/os-terminal/info?sessionId=${encodeURIComponent(sessionId)}`,
        { headers: TERMINAL_HEADERS }
      );
      const data = await res.json();
      if (res.ok && data?.ok) {
        setSysInfo(data as SystemInfoState);
        if (typeof data.cwd === 'string' && data.cwd) setCwd(data.cwd);
      }
    } catch {}
  }, [sessionId]);

  useEffect(() => {
    if (!open) return;
    void fetchInfo();
    const timer = window.setTimeout(() => inputRef.current?.focus(), 80);
    return () => window.clearTimeout(timer);
  }, [open, fetchInfo]);

  useEffect(() => {
    if (!open || !outputRef.current) return;
    outputRef.current.scrollTop = outputRef.current.scrollHeight;
  }, [entries, open]);

  useEffect(() => {
    if (!onBadgeChange) return;
    if (isRunning) {
      onBadgeChange(t('desktopTerminal.runningBadge'));
    } else if (terminalBrueckeClient.ziel === 'pi-ssh') {
      onBadgeChange('🍓 Pi');
    } else if (sysInfo?.cpuTempC !== null && sysInfo?.cpuTempC !== undefined) {
      onBadgeChange(`${sysInfo.cpuTempC.toFixed(0)}°C`);
    } else if (sysInfo?.hostname) {
      onBadgeChange(sysInfo.hostname);
    } else {
      onBadgeChange(undefined);
    }
  }, [isRunning, onBadgeChange, sysInfo, t]);

  const runConfirmed = async (cmd: string) => {
    setPendingConfirmCmd(null);
    if (cmd === 'clear' || cmd === 'cls') {
      setEntries([]);
      setCommandInput('');
      return;
    }

    const aktivesZiel = terminalBrueckeClient.ziel;
    const entryId = `cmd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const activeCwd = aktivesZiel === 'pi-ssh' ? terminalBrueckeClient.piSsh : cwd;

    setEntries((prev) => [
      ...prev,
      {
        id: entryId,
        cwd: activeCwd,
        command: cmd,
        stdout: '',
        stderr: '',
        exitCode: null,
        target: aktivesZiel,
        running: true,
      },
    ]);
    setCommandInput('');
    setCmdHistory((prev) => (prev[prev.length - 1] === cmd ? prev : [...prev.slice(-49), cmd]));
    setHistoryCursor(-1);
    setIsRunning(true);

    try {
      const erg: TerminalLaufErgebnis = await terminalBrueckeClient.fuehreAus(cmd, {
        cwd,
        sessionId: aktivesZiel === 'local' ? sessionId : undefined,
      });
      if (aktivesZiel === 'local' && erg.cwd) setCwd(erg.cwd);
      setEntries((prev) =>
        prev.map((item) =>
          item.id === entryId
            ? {
                ...item,
                cwd: erg.cwd || activeCwd,
                stdout: erg.stdout,
                stderr: erg.stderr,
                exitCode: erg.exitCode,
                durationMs: erg.durationMs,
                running: false,
              }
            : item
        )
      );
      if (aktivesZiel === 'local') void fetchInfo();
    } catch (err) {
      setEntries((prev) =>
        prev.map((item) =>
          item.id === entryId
            ? {
                ...item,
                stderr: err instanceof Error ? err.message : t('desktopTerminal.errorExec'),
                exitCode: 1,
                running: false,
              }
            : item
        )
      );
    } finally {
      setIsRunning(false);
      window.setTimeout(() => inputRef.current?.focus(), 40);
    }
  };

  const executeCommand = (rawCmd?: string) => {
    const cmd = (typeof rawCmd === 'string' ? rawCmd : commandInput).trim();
    if (!cmd || isRunning) return;
    if (!terminalBrueckeClient.schlossOffen || terminalBrueckeClient.istKritisch(cmd)) {
      setPendingConfirmCmd(cmd);
      return;
    }
    void runConfirmed(cmd);
  };

  const handleKillRunning = async () => {
    try {
      await fetch('/api/os-terminal/kill', {
        method: 'POST',
        headers: TERMINAL_HEADERS,
        body: JSON.stringify({ sessionId }),
      });
    } catch {}
  };

  const baueEintragFuerChat = (e: TerminalLogEntry): string =>
    terminalBrueckeClient.formatiereFuerChat(
      {
        ok: (e.exitCode ?? 0) === 0,
        exitCode: e.exitCode,
        stdout: e.stdout,
        stderr: e.stderr,
        durationMs: e.durationMs ?? 0,
        cwd: e.cwd,
        target: e.target,
      },
      e.command
    );

  const handleCopyOutput = async () => {
    if (entries.length === 0) return;
    const formatted = entries.map((e) => baueEintragFuerChat(e)).join('\n\n');
    try {
      await navigator.clipboard.writeText(formatted);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {}
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      executeCommand();
    } else if (e.key === 'c' && e.ctrlKey && isRunning) {
      e.preventDefault();
      void handleKillRunning();
    } else if (e.key === 'ArrowUp' && cmdHistory.length > 0) {
      e.preventDefault();
      const nextIdx = historyCursor === -1 ? cmdHistory.length - 1 : Math.max(0, historyCursor - 1);
      setHistoryCursor(nextIdx);
      setCommandInput(cmdHistory[nextIdx] || '');
    } else if (e.key === 'ArrowDown' && historyCursor !== -1) {
      e.preventDefault();
      if (historyCursor >= cmdHistory.length - 1) {
        setHistoryCursor(-1);
        setCommandInput('');
      } else {
        const nextIdx = historyCursor + 1;
        setHistoryCursor(nextIdx);
        setCommandInput(cmdHistory[nextIdx] || '');
      }
    }
  };

  if (!open) return null;

  const ziel = terminalBrueckeClient.ziel;
  const piSsh = terminalBrueckeClient.piSsh;
  const schlossOffen = terminalBrueckeClient.schlossOffen;

  const quickCommands = [
    { label: t('desktopTerminal.quickSystem'), cmd: 'uname -a && free -h && uptime' },
    {
      label: t('desktopTerminal.quickSensor'),
      cmd: 'cat /sys/class/thermal/thermal_zone0/temp 2>/dev/null | awk \'{printf "CPU: %.1f °C\\n", $1/1000}\' || sensors || echo "Kein Sensor"',
    },
    { label: t('desktopTerminal.quickStorage'), cmd: 'df -h / && lsblk -o NAME,SIZE,TYPE,MOUNTPOINT' },
    { label: t('desktopTerminal.quickNetwork'), cmd: 'hostname -I && (tailscale ip -4 2>/dev/null || true)' },
  ];

  return (
    <div
      data-mx-desktop-terminal="true"
      onContextMenu={(e) => e.stopPropagation()}
      style={
        embeddedInDock
          ? { border: 0, borderRadius: 0 }
          : { borderRadius: 'var(--mx-radius-modal, var(--mx-radius-card))' }
      }
      className={
        embeddedInDock
          ? 'mx-code-surface w-full h-full flex flex-col overflow-hidden text-xs'
          : `mx-code-surface w-full max-w-5xl mx-auto shadow-2xl flex flex-col overflow-hidden text-xs transition-all ${
              expanded ? 'h-[66vh]' : 'h-80 sm:h-88'
            }`
      }
    >
      {/* Gemeinsame Kopfzeile: PC <-> Raspberry Pi + Sicherheits-Schloss + Chat-Uebergabe */}
      <div
        style={{
          background: 'var(--mx-code-header-bg, var(--lumina-surface))',
          borderBottom: 'var(--mx-border-width, 1px) solid var(--mx-divider, var(--mx-card-border))',
        }}
        className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 shrink-0"
      >
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <Terminal className="w-4 h-4 shrink-0 text-[var(--lumina-accent-text,var(--lumina-accent))]" />
          <button
            type="button"
            onClick={() => {
              terminalBrueckeClient.ziel = 'local';
            }}
            className={`rounded-lg px-2 py-0.5 text-[11px] font-semibold ${
              ziel === 'local' ? 'bg-[var(--lumina-accent)] text-white' : 'mx-btn'
            }`}
          >
            💻 PC
          </button>
          <button
            type="button"
            onClick={() => {
              terminalBrueckeClient.ziel = 'pi-ssh';
            }}
            className={`rounded-lg px-2 py-0.5 text-[11px] font-semibold ${
              ziel === 'pi-ssh' ? 'bg-rose-600 text-white' : 'mx-btn'
            }`}
          >
            🍓 Raspberry Pi
          </button>
          {ziel === 'pi-ssh' ? (
            <input
              type="text"
              value={piSsh}
              onChange={(e) => {
                terminalBrueckeClient.piSsh = e.target.value;
              }}
              placeholder="pi@192.168.0.145"
              className="rounded-lg border border-black/15 dark:border-white/15 bg-black/10 px-2 py-0.5 font-mono text-[11px] w-36"
            />
          ) : (
            sysInfo && (
              <span className="text-[11px] opacity-80 truncate">
                {sysInfo.user}@{sysInfo.hostname} · RAM {sysInfo.memUsedGb}/{sysInfo.memTotalGb}G
                {sysInfo.cpuTempC !== null ? ` · 🌡️${sysInfo.cpuTempC.toFixed(0)}°C` : ''}
              </span>
            )
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              terminalBrueckeClient.schlossOffen = !schlossOffen;
            }}
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-semibold border ${
              schlossOffen
                ? 'border-amber-500/40 bg-amber-500/15 text-amber-400'
                : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
            }`}
          >
            {schlossOffen ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
            <span>{schlossOffen ? '🔓 1-Klick' : '🔒 Schloss'}</span>
          </button>
          {entries.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const letzter = entries[entries.length - 1];
                if (letzter) terminalBrueckeClient.haengeAnChatAn(baueEintragFuerChat(letzter), false);
              }}
              title="Letzte Ausgabe unten an bestehenden Chat-Text anhängen"
              className="mx-btn px-2 py-0.5 text-[11px] font-semibold cursor-pointer"
            >
              📥 An Chat
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleCopyOutput()}
            disabled={entries.length === 0}
            className="mx-btn p-1 disabled:opacity-35 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          </button>
          <button type="button" onClick={() => setEntries([])} className="mx-btn p-1 cursor-pointer">
            <Trash2 className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={() => void fetchInfo()} className="mx-btn p-1 cursor-pointer">
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
          {onCollapseToStrip && !embeddedInDock && (
            <button type="button" onClick={onCollapseToStrip} className="mx-btn p-1 cursor-pointer">
              <Minus className="w-3.5 h-3.5" />
            </button>
          )}
          {!embeddedInDock && (
            <button type="button" onClick={() => setExpanded((v) => !v)} className="mx-btn p-1 cursor-pointer">
              {expanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
          )}
          {!embeddedInDock && onClose && (
            <button type="button" onClick={onClose} className="mx-btn p-1 hover:text-rose-500 cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Schnell-Befehle fuer Handy & Raspberry Pi */}
      <div
        style={{
          background: 'var(--mx-code-header-bg, var(--lumina-surface))',
          borderBottom: 'var(--mx-border-width, 1px) solid var(--mx-divider, var(--mx-card-border))',
        }}
        className="flex items-center gap-1.5 px-3 py-1.5 overflow-x-auto shrink-0"
      >
        {quickCommands.map((qc) => (
          <button
            key={qc.label}
            type="button"
            disabled={isRunning}
            onClick={() => executeCommand(qc.cmd)}
            className="mx-btn shrink-0 px-2.5 py-1 text-[11px] font-medium disabled:opacity-40 cursor-pointer"
          >
            {qc.label}
          </button>
        ))}
      </div>

      {pendingConfirmCmd && (
        <div className="px-3 py-2 bg-amber-500/15 border-b border-amber-500/35 flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-[11px]">
            🔒 Ausführen auf {ziel === 'pi-ssh' ? `🍓 ${piSsh}` : '💻 PC'}: <b>{pendingConfirmCmd}</b> ?
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPendingConfirmCmd(null)}
              className="rounded-lg px-2 py-0.5 bg-white/10"
            >
              Abbrechen
            </button>
            <button
              type="button"
              onClick={() => void runConfirmed(pendingConfirmCmd)}
              className="rounded-lg px-2.5 py-0.5 bg-emerald-600 text-white font-semibold"
            >
              ✅ Starten
            </button>
          </div>
        </div>
      )}

      {/* Ausgabe-Verlauf mit 1-Klick Anhaengen pro Eintrag */}
      <div ref={outputRef} className="flex-1 overflow-y-auto px-3.5 py-2.5 space-y-3 select-text">
        {entries.length === 0 ? (
          <div className="text-[11px] opacity-70">{t('desktopTerminal.welcomeHint')}</div>
        ) : (
          entries.map((entry) => (
            <div key={entry.id} className="space-y-1 border-b border-white/5 pb-2">
              <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-[var(--lumina-accent-text,var(--lumina-accent))]">
                    {entry.target === 'pi-ssh' ? '🍓' : '💻'} {entry.cwd}
                  </span>
                  <span className="opacity-60">$</span>
                  <span className="font-semibold break-all">{entry.command}</span>
                  {entry.running && <span className="text-amber-400 animate-pulse">(läuft…)</span>}
                  {!entry.running && entry.exitCode !== null && entry.exitCode !== 0 && (
                    <span className="text-rose-500">[exit {entry.exitCode}]</span>
                  )}
                </div>
                {!entry.running && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => terminalBrueckeClient.haengeAnChatAn(baueEintragFuerChat(entry), false)}
                      className="rounded bg-white/10 hover:bg-white/20 px-1.5 py-0.5 text-[10px]"
                      title="Unten an bestehenden Chat-Text anhängen"
                    >
                      📥 Anhängen
                    </button>
                    <button
                      type="button"
                      onClick={() => terminalBrueckeClient.haengeAnChatAn(baueEintragFuerChat(entry), true)}
                      className="inline-flex items-center gap-1 rounded bg-[var(--lumina-accent)] px-1.5 py-0.5 text-[10px] text-white font-semibold"
                    >
                      <Send className="w-2.5 h-2.5" />
                      <span>An KI</span>
                    </button>
                  </div>
                )}
              </div>
              {entry.stdout && (
                <pre className="whitespace-pre-wrap break-words text-[11px] leading-relaxed">
                  {entry.stdout}
                </pre>
              )}
              {entry.stderr && (
                <pre className="whitespace-pre-wrap break-words text-[11px] text-rose-500 leading-relaxed">
                  {entry.stderr}
                </pre>
              )}
            </div>
          ))
        )}
      </div>

      {/* Freie Tipp-Eingabezeile (ideal fuer Handy, Tablet & Raspberry-Notfall) */}
      <div
        style={{
          background: 'var(--mx-code-header-bg, var(--lumina-surface))',
          borderTop: 'var(--mx-border-width, 1px) solid var(--mx-divider, var(--mx-card-border))',
        }}
        className="relative z-20 flex items-center gap-2 px-3 py-2 shrink-0"
      >
        <span className="text-[11px] text-[var(--lumina-accent-text,var(--lumina-accent))] font-semibold max-w-[34%] truncate">
          {ziel === 'pi-ssh' ? `🍓 ${piSsh}` : cwd} $
        </span>
        <input
          ref={inputRef}
          type="text"
          data-mx-bare-input="true"
          value={commandInput}
          onChange={(e) => setCommandInput(e.target.value)}
          onKeyDown={handleKeyDown}
          autoComplete="off"
          spellCheck={false}
          placeholder={t('desktopTerminal.inputPlaceholder')}
          className="flex-1 min-w-0 bg-transparent text-xs text-[var(--mx-code-fg)] placeholder:opacity-55 outline-none"
        />
        {isRunning ? (
          <button
            type="button"
            onClick={() => void handleKillRunning()}
            className="mx-btn shrink-0 inline-flex items-center gap-1 bg-rose-600 text-white px-3 py-1 text-[11px] font-semibold cursor-pointer"
          >
            <Square className="w-3 h-3 fill-current" />
            <span>{t('desktopTerminal.stopBtn')}</span>
          </button>
        ) : (
          <button
            type="button"
            data-variant="primary"
            disabled={!commandInput.trim()}
            onClick={() => executeCommand()}
            className="mx-btn shrink-0 inline-flex items-center gap-1 disabled:opacity-40 px-3 py-1 text-[11px] font-semibold cursor-pointer"
          >
            <Play className="w-3 h-3 fill-current" />
            <span>{t('desktopTerminal.runBtn')}</span>
          </button>
        )}
      </div>
    </div>
  );
};
