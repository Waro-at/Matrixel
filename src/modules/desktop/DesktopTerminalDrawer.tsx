import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Maximize2,
  Minimize2,
  Minus,
  Play,
  RefreshCw,
  Square,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext';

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
  running?: boolean;
}

const TERMINAL_HEADERS = {
  'Content-Type': 'application/json',
  'X-Requested-With': 'matrixel',
};

const SESSION_STORAGE_KEY = 'matrixel_os_terminal_session_id';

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
  const [expanded, setExpanded] = useState<boolean>(false);
  const [entries, setEntries] = useState<TerminalLogEntry[]>([]);
  const [commandInput, setCommandInput] = useState<string>('');
  const [cmdHistory, setCmdHistory] = useState<string[]>([]);
  const [historyCursor, setHistoryCursor] = useState<number>(-1);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);

  const outputRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const fetchInfo = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/os-terminal/info?sessionId=${encodeURIComponent(sessionId)}`,
        { headers: TERMINAL_HEADERS }
      );
      const data = await res.json();
      if (res.ok && data?.ok) {
        setSysInfo(data as SystemInfoState);
        if (typeof data.cwd === 'string' && data.cwd) {
          setCwd(data.cwd);
        }
      }
    } catch {
      // ignore offline/transient errors
    }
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
    } else if (sysInfo?.cpuTempC !== null && sysInfo?.cpuTempC !== undefined) {
      onBadgeChange(`${sysInfo.cpuTempC.toFixed(0)}°C`);
    } else if (sysInfo?.hostname) {
      onBadgeChange(sysInfo.hostname);
    } else {
      onBadgeChange(undefined);
    }
  }, [isRunning, onBadgeChange, sysInfo, t]);

  const executeCommand = async (rawCmd?: string) => {
    const cmd = (typeof rawCmd === 'string' ? rawCmd : commandInput).trim();
    if (!cmd || isRunning) return;

    if (cmd === 'clear' || cmd === 'cls') {
      setEntries([]);
      setCommandInput('');
      return;
    }

    const entryId = `cmd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const activeCwd = cwd;
    setEntries((prev) => [
      ...prev,
      {
        id: entryId,
        cwd: activeCwd,
        command: cmd,
        stdout: '',
        stderr: '',
        exitCode: null,
        running: true,
      },
    ]);
    if (typeof rawCmd !== 'string') {
      setCommandInput('');
    }
    setCmdHistory((prev) => (prev[prev.length - 1] === cmd ? prev : [...prev.slice(-49), cmd]));
    setHistoryCursor(-1);
    setIsRunning(true);

    try {
      const res = await fetch('/api/os-terminal/exec', {
        method: 'POST',
        headers: TERMINAL_HEADERS,
        body: JSON.stringify({ sessionId, command: cmd, cwd: activeCwd }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        const errText = data?.error || t('desktopTerminal.errorExec');
        setEntries((prev) =>
          prev.map((item) =>
            item.id === entryId
              ? { ...item, stderr: errText, exitCode: res.status || 1, running: false }
              : item
          )
        );
      } else {
        if (typeof data.cwd === 'string' && data.cwd) {
          setCwd(data.cwd);
        }
        setEntries((prev) =>
          prev.map((item) =>
            item.id === entryId
              ? {
                  ...item,
                  stdout: data.stdout || '',
                  stderr: data.stderr || '',
                  exitCode: typeof data.exitCode === 'number' ? data.exitCode : 0,
                  durationMs: data.durationMs,
                  running: false,
                }
              : item
          )
        );
        void fetchInfo();
      }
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

  const handleKillRunning = async () => {
    try {
      await fetch('/api/os-terminal/kill', {
        method: 'POST',
        headers: TERMINAL_HEADERS,
        body: JSON.stringify({ sessionId }),
      });
    } catch {
      // ignore
    }
  };

  const handleCopyOutput = async () => {
    if (entries.length === 0) return;
    const formatted = entries
      .map((e) => {
        const parts = [`${e.cwd} $ ${e.command}`];
        if (e.stdout) parts.push(e.stdout);
        if (e.stderr) parts.push(e.stderr);
        return parts.join('\n');
      })
      .join('\n\n');
    try {
      await navigator.clipboard.writeText(formatted);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      void executeCommand();
      return;
    }
    if (e.key === 'c' && e.ctrlKey && isRunning) {
      e.preventDefault();
      void handleKillRunning();
      return;
    }
    if (e.key === 'ArrowUp') {
      if (cmdHistory.length === 0) return;
      e.preventDefault();
      const nextIdx = historyCursor === -1 ? cmdHistory.length - 1 : Math.max(0, historyCursor - 1);
      setHistoryCursor(nextIdx);
      setCommandInput(cmdHistory[nextIdx] || '');
      return;
    }
    if (e.key === 'ArrowDown') {
      if (historyCursor === -1) return;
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

  const quickCommands = [
    { label: t('desktopTerminal.quickSystem'), cmd: 'uname -a && free -h && uptime' },
    {
      label: t('desktopTerminal.quickSensor'),
      cmd: 'cat /sys/class/thermal/thermal_zone0/temp 2>/dev/null | awk \'{printf "CPU: %.1f °C\\n", $1/1000}\' || sensors || echo "Kein Temperatursensor gefunden"',
    },
    { label: t('desktopTerminal.quickStorage'), cmd: 'df -h / && lsblk -o NAME,SIZE,TYPE,MOUNTPOINT' },
    {
      label: t('desktopTerminal.quickDocker'),
      cmd: 'docker ps --format "table {{.Names}}\\t{{.Status}}\\t{{.Ports}}" 2>/dev/null || echo "Docker noch nicht installiert"',
    },
    {
      label: t('desktopTerminal.quickNetwork'),
      cmd: 'hostname -I && (tailscale ip -4 2>/dev/null || true)',
    },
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
              expanded ? 'h-[66vh]' : 'h-72 sm:h-80'
            }`
      }
    >
      {/* Status & Tool Strip */}
      <div
        style={{
          background: 'var(--mx-code-header-bg, var(--lumina-surface))',
          borderBottom: 'var(--mx-border-width, 1px) solid var(--mx-divider, var(--mx-card-border))',
        }}
        className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 shrink-0"
      >
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          {!embeddedInDock && (
            <span className="flex items-center gap-1.5 font-bold text-[var(--lumina-accent-text,var(--lumina-accent))]">
              <Terminal className="w-4 h-4 shrink-0" />
              <span>{t('desktopTerminal.title')}</span>
            </span>
          )}
          {sysInfo && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span
                style={{
                  borderRadius: 'var(--mx-radius-btn)',
                  background: 'var(--lumina-accent-soft)',
                  color: 'var(--lumina-accent-soft-fg, var(--lumina-accent-text))',
                }}
                className="px-2 py-0.5 font-semibold"
              >
                {sysInfo.user}@{sysInfo.hostname}
              </span>
              <span className="mx-btn px-1.5 py-0.5 opacity-85">
                {sysInfo.arch}
              </span>
              <span className="mx-btn px-1.5 py-0.5 opacity-85">
                RAM {sysInfo.memUsedGb}/{sysInfo.memTotalGb} GB
              </span>
              {sysInfo.cpuTempC !== null && (
                <span
                  style={{ borderRadius: 'var(--mx-radius-btn)' }}
                  className={`px-1.5 py-0.5 font-semibold ${
                    sysInfo.cpuTempC >= 70
                      ? 'bg-amber-500/20 text-amber-600 dark:text-amber-300 border border-amber-500/40'
                      : 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-soft-fg,var(--lumina-accent-text))]'
                  }`}
                >
                  🌡️ {sysInfo.cpuTempC.toFixed(1)}°C
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => void handleCopyOutput()}
            disabled={entries.length === 0}
            title={t('desktopTerminal.copyOutput')}
            className="mx-btn p-1 disabled:opacity-35 transition-colors cursor-pointer"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-[var(--lumina-accent-text,var(--lumina-accent))]" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setEntries([])}
            title={t('desktopTerminal.clearHistory')}
            className="mx-btn p-1 transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void fetchInfo()}
            title={t('desktopTerminal.refreshStatus')}
            className="mx-btn p-1 transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
          {onCollapseToStrip && !embeddedInDock && (
            <button
              type="button"
              onClick={onCollapseToStrip}
              title={t('osDock.collapseToStripHint')}
              className="mx-btn p-1 transition-colors cursor-pointer"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
          )}
          {!embeddedInDock && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              title={expanded ? t('desktopTerminal.sizeCompact') : t('desktopTerminal.sizeLarge')}
              className="mx-btn p-1 transition-colors cursor-pointer"
            >
              {expanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
          )}
          {!embeddedInDock && onClose && (
            <button
              type="button"
              onClick={onClose}
              title={t('desktopTerminal.close')}
              className="mx-btn p-1 hover:bg-rose-500/20 hover:text-rose-500 transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Quick Raspberry Pi / Linux Buttons */}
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
            onClick={() => void executeCommand(qc.cmd)}
            className="mx-btn shrink-0 px-2.5 py-1 text-[11px] font-medium hover:border-[var(--lumina-accent)] disabled:opacity-40 transition-colors cursor-pointer"
          >
            {qc.label}
          </button>
        ))}
      </div>

      {/* Scrollable Output Stream */}
      <div
        ref={outputRef}
        className="flex-1 overflow-y-auto px-3.5 py-2.5 space-y-2.5 select-text"
      >
        {entries.length === 0 ? (
          <div className="text-[11px] opacity-70 leading-relaxed">
            {t('desktopTerminal.welcomeHint')}
          </div>
        ) : (
          entries.map((entry) => (
            <div key={entry.id} className="space-y-1">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="text-[var(--lumina-accent-text,var(--lumina-accent))] font-semibold">
                  {entry.cwd}
                </span>
                <span className="opacity-60">$</span>
                <span className="font-semibold break-all">{entry.command}</span>
                {entry.running && (
                  <span className="text-amber-500 animate-pulse text-[10px]">
                    ({t('desktopTerminal.runningBadge')})
                  </span>
                )}
                {!entry.running && entry.exitCode !== null && entry.exitCode !== 0 && (
                  <span className="text-rose-500 text-[10px]">[exit {entry.exitCode}]</span>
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

      {/* Command Input Row */}
      <div
        style={{
          background: 'var(--mx-code-header-bg, var(--lumina-surface))',
          borderTop: 'var(--mx-border-width, 1px) solid var(--mx-divider, var(--mx-card-border))',
        }}
        className="relative z-20 flex items-center gap-2 pl-3 pr-3 py-2 shrink-0"
      >
        <span
          className="text-[11px] text-[var(--lumina-accent-text,var(--lumina-accent))] font-semibold max-w-[34%] truncate"
          title={cwd}
        >
          {cwd} $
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
            className="mx-btn shrink-0 inline-flex items-center gap-1 bg-rose-600 hover:bg-rose-500 text-white border-rose-600 px-3 py-1 text-[11px] font-semibold transition-colors cursor-pointer"
          >
            <Square className="w-3 h-3 fill-current" />
            <span>{t('desktopTerminal.stopBtn')}</span>
          </button>
        ) : (
          <button
            type="button"
            data-variant="primary"
            disabled={!commandInput.trim()}
            onClick={() => void executeCommand()}
            className="mx-btn shrink-0 inline-flex items-center gap-1 disabled:opacity-40 px-3 py-1 text-[11px] font-semibold transition-colors cursor-pointer"
          >
            <Play className="w-3 h-3 fill-current" />
            <span>{t('desktopTerminal.runBtn')}</span>
          </button>
        )}
      </div>
    </div>
  );
};