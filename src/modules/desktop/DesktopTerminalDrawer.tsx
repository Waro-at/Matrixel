import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Play, Send, Square } from 'lucide-react';
import { DesktopTerminalHeaderBar, type SystemInfoState } from './DesktopTerminalHeaderBar';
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
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(140, Math.max(22, el.scrollHeight))}px`;
  }, [commandInput]);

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

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      executeCommand();
    } else if (e.key === "c" && e.ctrlKey && isRunning) {
      e.preventDefault();
      void handleKillRunning();
    } else if (e.key === "ArrowUp" && cmdHistory.length > 0) {
      const pos = e.currentTarget.selectionStart ?? 0;
      const inErsterZeile = !commandInput.slice(0, pos).includes("\n");
      if (inErsterZeile) {
        e.preventDefault();
        const nextIdx = historyCursor === -1 ? cmdHistory.length - 1 : Math.max(0, historyCursor - 1);
        setHistoryCursor(nextIdx);
        setCommandInput(cmdHistory[nextIdx] || "");
      }
    } else if (e.key === "ArrowDown" && historyCursor !== -1) {
      const pos = e.currentTarget.selectionStart ?? commandInput.length;
      const inLetzterZeile = !commandInput.slice(pos).includes("\n");
      if (inLetzterZeile) {
        e.preventDefault();
        if (historyCursor >= cmdHistory.length - 1) {
          setHistoryCursor(-1);
          setCommandInput("");
        } else {
          const nextIdx = historyCursor + 1;
          setHistoryCursor(nextIdx);
          setCommandInput(cmdHistory[nextIdx] || "");
        }
      }
    }
  };

  if (!open) return null;

  const ziel = terminalBrueckeClient.ziel;
  const piSsh = terminalBrueckeClient.piSsh;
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
      <DesktopTerminalHeaderBar
        sysInfo={sysInfo}
        hasEntries={entries.length > 0}
        copied={copied}
        isRunning={isRunning}
        embeddedInDock={embeddedInDock}
        expanded={expanded}
        pendingConfirmCmd={pendingConfirmCmd}
        onSendLastToChat={() => {
          const letzter = entries[entries.length - 1];
          if (letzter) terminalBrueckeClient.haengeAnChatAn(baueEintragFuerChat(letzter), false);
        }}
        onCopyOutput={() => void handleCopyOutput()}
        onClearEntries={() => setEntries([])}
        onRefreshInfo={() => void fetchInfo()}
        onCollapseToStrip={onCollapseToStrip}
        onToggleExpanded={() => setExpanded((v) => !v)}
        onClose={onClose}
        onExecuteCommand={(cmd) => executeCommand(cmd)}
        onCancelConfirm={() => setPendingConfirmCmd(null)}
        onConfirmCommand={(cmd) => void runConfirmed(cmd)}
      />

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
        <textarea
          ref={inputRef}
          rows={1}
          data-mx-bare-input="true"
          value={commandInput}
          onChange={(e) => setCommandInput(e.target.value)}
          onKeyDown={handleKeyDown}
          autoComplete="off"
          spellCheck={false}
          placeholder={t("desktopTerminal.inputPlaceholder")}
          className="flex-1 min-w-0 max-h-36 resize-none overflow-y-auto bg-transparent text-xs leading-relaxed text-[var(--mx-code-fg)] placeholder:opacity-55 outline-none"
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
