import React from 'react';
import {
  Check,
  Copy,
  Lock,
  Maximize2,
  Minimize2,
  Minus,
  RefreshCw,
  Terminal,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext';
import { terminalBrueckeClient } from '../terminalBruecke/TerminalBrueckeClient';

export interface SystemInfoState {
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

export interface DesktopTerminalHeaderBarProps {
  sysInfo: SystemInfoState | null;
  hasEntries: boolean;
  copied: boolean;
  isRunning: boolean;
  embeddedInDock: boolean;
  expanded: boolean;
  pendingConfirmCmd: string | null;
  onSendLastToChat: () => void;
  onCopyOutput: () => void;
  onClearEntries: () => void;
  onRefreshInfo: () => void;
  onCollapseToStrip?: () => void;
  onToggleExpanded: () => void;
  onClose?: () => void;
  onExecuteCommand: (cmd: string) => void;
  onCancelConfirm: () => void;
  onConfirmCommand: (cmd: string) => void;
}

export const DesktopTerminalHeaderBar: React.FC<DesktopTerminalHeaderBarProps> = ({
  sysInfo,
  hasEntries,
  copied,
  isRunning,
  embeddedInDock,
  expanded,
  pendingConfirmCmd,
  onSendLastToChat,
  onCopyOutput,
  onClearEntries,
  onRefreshInfo,
  onCollapseToStrip,
  onToggleExpanded,
  onClose,
  onExecuteCommand,
  onCancelConfirm,
  onConfirmCommand,
}) => {
  const { t } = useTranslation();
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
    <>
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
          {hasEntries && (
            <button
              type="button"
              onClick={onSendLastToChat}
              title="Letzte Ausgabe unten an bestehenden Chat-Text anhängen"
              className="mx-btn px-2 py-0.5 text-[11px] font-semibold cursor-pointer"
            >
              📥 An Chat
            </button>
          )}
          <button
            type="button"
            onClick={onCopyOutput}
            disabled={!hasEntries}
            className="mx-btn p-1 disabled:opacity-35 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          </button>
          <button type="button" onClick={onClearEntries} className="mx-btn p-1 cursor-pointer">
            <Trash2 className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={onRefreshInfo} className="mx-btn p-1 cursor-pointer">
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
          {onCollapseToStrip && !embeddedInDock && (
            <button type="button" onClick={onCollapseToStrip} className="mx-btn p-1 cursor-pointer">
              <Minus className="w-3.5 h-3.5" />
            </button>
          )}
          {!embeddedInDock && (
            <button type="button" onClick={onToggleExpanded} className="mx-btn p-1 cursor-pointer">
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
            onClick={() => onExecuteCommand(qc.cmd)}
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
              onClick={onCancelConfirm}
              className="rounded-lg px-2 py-0.5 bg-white/10"
            >
              Abbrechen
            </button>
            <button
              type="button"
              onClick={() => onConfirmCommand(pendingConfirmCmd)}
              className="rounded-lg px-2.5 py-0.5 bg-emerald-600 text-white font-semibold"
            >
              ✅ Starten
            </button>
          </div>
        </div>
      )}
    </>
  );
};
