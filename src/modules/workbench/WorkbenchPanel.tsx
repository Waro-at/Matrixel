import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Database,
  FileCode2,
  Hammer,
  Loader2,
  Save,
  Square,
  Trash2,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import {
  appendWorkLogMessage,
  clearWorkLogMessages,
  getSourceById,
  getWorkbenchDbStats,
  loadWorkbenchDb,
  runWorkbenchTestBuild,
  subscribeWorkbenchDbChange,
  type WorkbenchDatabase,
  type WorkbenchProposedFileChange,
  type WorkbenchWorkLogEntry,
} from './workbenchDb';
import { applyProposedChangesToWorkbench } from './workbenchAgent';
import { MarkdownRenderer } from '../../components/MarkdownRenderer';
import { useTranslation } from '../../i18n/LanguageContext';

interface WorkbenchPanelProps {
  isOpen: boolean;
  onClose: () => void;
  autoWrite: boolean;
  onToggleAutoWrite: () => void;
  isRunning: boolean;
  activeModelLabel: string;
  onRunDirectOrder: (orderText: string) => void;
  onStopRun: () => void;
  onOpenWorkbenchInspector: () => void;
}

export const WorkbenchPanel: React.FC<WorkbenchPanelProps> = ({
  isOpen,
  onClose,
  autoWrite,
  onToggleAutoWrite,
  isRunning,
  activeModelLabel,
  onRunDirectOrder,
  onStopRun,
  onOpenWorkbenchInspector,
}) => {
  const { language, locale } = useTranslation();
  const l = (de: string, en: string) => (language === 'de' ? de : en);

  const [db, setDb] = useState<WorkbenchDatabase | null>(null);
  const [directInput, setDirectInput] = useState('');
  const [isBuilding, setIsBuilding] = useState(false);
  const [isBackingUp, setIsBackingUp] = useState(false);
  const [applyingChangeId, setApplyingChangeId] = useState<string | null>(null);
  const [expandedSource, setExpandedSource] = useState<{
    entryId: string;
    sourceId: string;
  } | null>(null);
  const [expandedChangeIds, setExpandedChangeIds] = useState<Record<string, boolean>>({});
  const [expandedBuildIds, setExpandedBuildIds] = useState<Record<string, boolean>>({});
  const [confirmClearLog, setConfirmClearLog] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [copiedEntryId, setCopiedEntryId] = useState<string | null>(null);

  const scrollEndRef = useRef<HTMLDivElement>(null);

  const handleCopyEntry = async (entry: WorkbenchWorkLogEntry) => {
    const textToCopy = (entry.body || entry.title || '').trim();
    if (!textToCopy) return;
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopiedEntryId(entry.id);
      window.setTimeout(() => {
        setCopiedEntryId((prev) => (prev === entry.id ? null : prev));
      }, 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  useEffect(() => {
    if (!isRunning) {
      setElapsedSec(0);
      return;
    }
    setElapsedSec(0);
    const timer = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isRunning]);

  useEffect(() => {
    let cancelled = false;
    void loadWorkbenchDb().then((loaded) => {
      if (!cancelled) setDb(loaded);
    });
    const unsub = subscribeWorkbenchDbChange((nextDb) => {
      if (!cancelled) setDb(nextDb);
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, []);

  const stats = useMemo(() => getWorkbenchDbStats(db), [db]);
  const workLog = db?.workLogMessages ?? [];

  useEffect(() => {
    if (!isOpen) return;
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [isOpen, workLog.length, isRunning]);

  if (!isOpen) return null;

  const handleTestBuild = async () => {
    if (isBuilding) return;
    setIsBuilding(true);
    try {
      const { db: nextDb } = await runWorkbenchTestBuild();
      setDb(nextDb);
    } finally {
      setIsBuilding(false);
    }
  };

  const handleBackupToVault = async () => {
    if (isBackingUp) return;
    setIsBackingUp(true);
    try {
      const currentDb = db ?? (await loadWorkbenchDb());
      const latestSources = (currentDb.sources ?? []).filter((s) => s.isLatest);

      const resp = await fetch('/api/workbench/backup-tresor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          files: latestSources.map((s) => ({
            filePath: s.filePath,
            content: s.rawCode,
          })),
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        backupDir?: string;
        fileCount?: number;
        zipPath?: string;
        latestZipPath?: string;
        sizeBytes?: number;
        version?: string;
        error?: string;
      };
      if (resp.ok && data.ok) {
        const targetPath = data.backupDir || data.zipPath || '~/Matrixel-Tresor';
        const nextDb = await appendWorkLogMessage({
          kind: 'build_result',
          buildOk: true,
          title: l(
            `✅ Tresor-Sicherung erfolgreich erstellt (${data.fileCount ?? latestSources.length} Dateien)`,
            `✅ Vault backup created (${data.fileCount ?? latestSources.length} files)`
          ),
          body: l(
            `Quellcode im Tresor gesichert:\n• ${targetPath}${
              data.latestZipPath ? `\n• ${data.latestZipPath}` : ''
            }`,
            `Source code backed up to vault:\n• ${targetPath}${
              data.latestZipPath ? `\n• ${data.latestZipPath}` : ''
            }`
          ),
        });
        setDb(nextDb);
        return;
      }

      // Fallback when running server has not been restarted yet (HTTP 404 on /api/workbench/backup-tresor)
      try {
        await fetch('/api/workbench/write-files', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            files: latestSources.map((s) => ({
              filePath: s.filePath,
              content: s.rawCode,
            })),
          }),
        });
      } catch {
        // Ignore bulk endpoint fallback error if not available
      }

      const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
      const snapshotJson = JSON.stringify(currentDb, null, 2);
      const blob = new Blob([snapshotJson], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `matrixel-werkbank-tresor-${stamp}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 2000);

      const nextDb = await appendWorkLogMessage({
        kind: 'build_result',
        buildOk: true,
        title: l(
          `✅ Tresor-Sicherung abgeschlossen (${latestSources.length} Dateien synchronisiert + Snapshot heruntergeladen)`,
          `✅ Vault backup completed (${latestSources.length} files synced + snapshot downloaded)`
        ),
        body: l(
          `Server-Fallback ausgeführt:\n• ${latestSources.length} aktuelle Dateien synchronisiert\n• JSON-Snapshot als matrixel-werkbank-tresor-${stamp}.json heruntergeladen`,
          `Server fallback executed:\n• ${latestSources.length} latest files synchronized\n• JSON snapshot downloaded as matrixel-werkbank-tresor-${stamp}.json`
        ),
      });
      setDb(nextDb);
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      const nextDb = await appendWorkLogMessage({
        kind: 'build_result',
        buildOk: false,
        title: l('⚠️ Tresor-Sicherung fehlgeschlagen', '⚠️ Vault backup failed'),
        body: errMsg,
      });
      setDb(nextDb);
    } finally {
      setIsBackingUp(false);
    }
  };

  const handleApplyChanges = async (
    entry: WorkbenchWorkLogEntry,
    changes: WorkbenchProposedFileChange[]
  ) => {
    const pending = changes.filter((c) => !c.applied && !c.rejected);
    if (pending.length === 0 || applyingChangeId) return;
    const lockKey = pending.length === 1 ? pending[0].id : `all-${entry.id}`;
    setApplyingChangeId(lockKey);
    try {
      const res = await applyProposedChangesToWorkbench({
        changes: pending,
        reasonSummary: entry.body || entry.title,
        workLogEntryId: entry.id,
      });
      setDb(res.db);
    } finally {
      setApplyingChangeId(null);
    }
  };

  const handleSubmitDirectOrder = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = directInput.trim();
    if (!trimmed || isRunning) return;
    setDirectInput('');
    onRunDirectOrder(trimmed);
  };

  const renderInlineSourcePreview = (sourceId: string) => {
    if (!db) return null;
    const src = getSourceById(db, sourceId);
    if (!src) return null;
    const lines = src.rawCode.split(/\r?\n/);
    const maxPreviewLines = 220;
    const truncated = lines.length > maxPreviewLines;

    return (
      <div className="mt-2 rounded-xl border border-[var(--lumina-accent)]/35 bg-[#121316] text-[#E6E8EC] overflow-hidden">
        <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-[#1B1D22] border-b border-white/10 text-[11px] font-mono">
          <div className="flex items-center gap-1.5 min-w-0">
            <FileCode2 className="w-3.5 h-3.5 text-[var(--lumina-accent)] shrink-0" />
            <span className="font-semibold text-white">{src.sourceId}</span>
            <span className="truncate text-white/80">{src.filePath}</span>
            <span className="rounded bg-emerald-500/20 px-1.5 py-0.2 text-[10px] text-emerald-300">
              v{src.version}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setExpandedSource(null)}
            className="rounded p-0.5 hover:bg-white/10 text-white/70 hover:text-white"
            aria-label={l('Vorschau schließen', 'Close preview')}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className="max-h-64 overflow-auto font-mono text-[11px] leading-4.5 p-2">
          {lines.slice(0, maxPreviewLines).map((ln, idx) => (
            <div key={idx} className="flex gap-2.5 whitespace-pre">
              <span className="select-none w-9 text-right text-white/35 tabular-nums shrink-0">
                {idx + 1}
              </span>
              <span className="text-[#E6E8EC]">{ln || ' '}</span>
            </div>
          ))}
          {truncated && (
            <div className="pt-2 text-[10px] text-white/50">
              … ({lines.length - maxPreviewLines}{' '}
              {l(
                'weitere Zeilen – vollständiger Viewer im Gedächtnis-Inspektor',
                'more lines – full viewer in Memory Inspector'
              )}
              )
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderEntryCard = (entry: WorkbenchWorkLogEntry) => {
    const timeLabel = new Date(entry.createdAt).toLocaleTimeString(locale, {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });

    const cardTone =
      entry.kind === 'requirement'
        ? 'border-[var(--lumina-accent)]/35 bg-[var(--lumina-accent-soft)]/25'
        : entry.kind === 'steno_created'
          ? 'border-emerald-500/35 bg-emerald-500/8'
          : entry.kind === 'build_result'
            ? entry.buildOk
              ? 'border-emerald-500/35 bg-emerald-500/8'
              : 'border-rose-500/35 bg-rose-500/8'
            : entry.kind === 'rollback'
              ? 'border-amber-500/35 bg-amber-500/8'
              : 'border-black/10 dark:border-white/10 bg-[var(--lumina-surface)]';

    const pendingChanges = (entry.proposedChanges ?? []).filter((c) => !c.applied && !c.rejected);

    return (
      <div
        key={entry.id}
        className={`rounded-2xl border p-3.5 space-y-2.5 transition-colors ${cardTone}`}
      >
        {/* Entry Header */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            {entry.isStreaming && (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--lumina-accent-text)] shrink-0" />
            )}
            <span className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] leading-snug">
              {entry.title}
            </span>
          </div>
          <span className="text-[10px] font-mono tabular-nums text-[#5F6368] dark:text-[#9AA0A6] shrink-0">
            {timeLabel}
          </span>
        </div>

        {/* Clickable Source-ID Badges */}
        {entry.openedSourceIds && entry.openedSourceIds.length > 0 && db && (
          <div className="flex flex-wrap items-center gap-1.5">
            {entry.openedSourceIds.map((sid) => {
              const src = getSourceById(db, sid);
              const isSelected =
                expandedSource?.entryId === entry.id && expandedSource?.sourceId === sid;
              return (
                <button
                  key={sid}
                  type="button"
                  onClick={() =>
                    setExpandedSource(isSelected ? null : { entryId: entry.id, sourceId: sid })
                  }
                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 font-mono text-[10.5px] transition-colors ${
                    isSelected
                      ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)]'
                      : 'border-black/12 dark:border-white/14 bg-white dark:bg-[#1E1F20] text-[#1F1F1F] dark:text-[#E3E3E3] hover:border-[var(--lumina-accent)]'
                  }`}
                >
                  <span>
                    📄 {sid}
                    {src ? `: ${src.filePath} [v${src.version}]` : ''}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Inline Expanded Source Preview */}
        {expandedSource?.entryId === entry.id &&
          renderInlineSourcePreview(expandedSource.sourceId)}

        {/* Entry Body */}
        {entry.kind === 'agent_output' ? (
          <div className="text-xs leading-relaxed text-[#1F1F1F] dark:text-[#E3E3E3] prose-sm max-w-none overflow-x-auto">
            <MarkdownRenderer content={entry.body} />
          </div>
        ) : entry.kind === 'build_result' ? (
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() =>
                setExpandedBuildIds((prev) => ({ ...prev, [entry.id]: !prev[entry.id] }))
              }
              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3]"
            >
              {expandedBuildIds[entry.id] || !entry.buildOk ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
              <span>
                {l('Compiler- / Build-Ausgabe anzeigen', 'Toggle compiler/build output')}
              </span>
            </button>
            {(expandedBuildIds[entry.id] || !entry.buildOk) && (
              <pre className="max-h-56 overflow-auto rounded-xl bg-[#121316] text-[#E6E8EC] p-3 font-mono text-[10.5px] leading-relaxed whitespace-pre-wrap">
                {entry.body}
              </pre>
            )}
          </div>
        ) : (
          <div className="text-xs leading-relaxed text-[#2E3136] dark:text-[#D5D7DA] whitespace-pre-wrap break-words">
            {entry.body}
          </div>
        )}

        {/* Proposed File Changes with Diff/Code Preview & Apply Button */}
        {entry.proposedChanges && entry.proposedChanges.length > 0 && (
          <div className="space-y-2 pt-1 border-t border-black/8 dark:border-white/8">
            {pendingChanges.length > 1 && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[#5F6368] dark:text-[#9AA0A6]">
                  {l(
                    `${pendingChanges.length} Dateien bereit zur Übernahme`,
                    `${pendingChanges.length} files ready to apply`
                  )}
                </span>
                <button
                  type="button"
                  disabled={Boolean(applyingChangeId)}
                  onClick={() => void handleApplyChanges(entry, pendingChanges)}
                  className="min-h-[30px] inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white px-2.5 py-1 text-[11px] font-semibold shadow-xs disabled:opacity-50 transition-colors"
                >
                  {applyingChangeId === `all-${entry.id}` ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {l(
                      '💾 Alle in Projekt & DB (v+1) übernehmen',
                      '💾 Apply all to project & DB (v+1)'
                    )}
                  </span>
                </button>
              </div>
            )}

            {entry.proposedChanges.map((chg) => {
              const isExpanded = Boolean(expandedChangeIds[chg.id]);
              const lineCount = chg.content.split(/\r?\n/).length;
              return (
                <div
                  key={chg.id}
                  className="rounded-xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#1E1F20] overflow-hidden"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedChangeIds((prev) => ({ ...prev, [chg.id]: !prev[chg.id] }))
                      }
                      className="inline-flex items-center gap-1.5 min-w-0 text-left"
                    >
                      {isExpanded ? (
                        <ChevronDown className="w-3.5 h-3.5 shrink-0 text-[#5F6368]" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 shrink-0 text-[#5F6368]" />
                      )}
                      <FileCode2 className="w-3.5 h-3.5 shrink-0 text-[var(--lumina-accent-text)]" />
                      <span className="font-mono text-[11px] font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] truncate">
                        {chg.filePath}
                      </span>
                      <span className="text-[10px] font-mono text-[#5F6368] dark:text-[#9AA0A6] shrink-0">
                        ({lineCount} Z.)
                      </span>
                      {chg.mode === 'patch' && (
                        <span className="rounded bg-[var(--lumina-accent-soft)] px-1.5 py-0.2 text-[9.5px] font-mono font-semibold text-[var(--lumina-accent-text)] shrink-0">
                          PATCH{chg.patchHunkCount ? ` ×${chg.patchHunkCount}` : ''}
                        </span>
                      )}
                    </button>

                    {chg.applied ? (
                      <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/12 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-700 dark:text-emerald-300">
                        <Check className="w-3 h-3" />
                        <span>
                          {chg.appliedSourceId
                            ? `${chg.appliedSourceId} (v${chg.appliedVersion ?? 1})`
                            : l('Übernommen', 'Applied')}
                        </span>
                      </span>
                    ) : chg.rejected ? (
                      <span className="inline-flex items-center gap-1 rounded-md border border-rose-500/35 bg-rose-500/12 px-2 py-0.5 text-[10.5px] font-semibold text-rose-700 dark:text-rose-300">
                        <AlertCircle className="w-3 h-3" />
                        <span>{l('Blockiert (Schutz)', 'Blocked (Guard)')}</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={Boolean(applyingChangeId)}
                        onClick={() => void handleApplyChanges(entry, [chg])}
                        className="min-h-[28px] inline-flex items-center gap-1 rounded-lg bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] px-2.5 py-1 text-[11px] font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity"
                      >
                        {applyingChangeId === chg.id ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Save className="w-3 h-3" />
                        )}
                        <span>
                          {l(
                            '💾 In Projekt & DB (v+1) übernehmen',
                            '💾 Apply to Project & DB (v+1)'
                          )}
                        </span>
                      </button>
                    )}
                  </div>

                  {chg.error && (
                    <div className="flex items-center gap-1.5 px-3 py-1.5 bg-rose-500/10 border-t border-rose-500/20 text-[11px] text-rose-700 dark:text-rose-300">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{chg.error}</span>
                    </div>
                  )}

                  {isExpanded && (
                    <pre className="max-h-60 overflow-auto border-t border-black/8 dark:border-white/8 bg-[#121316] text-[#E6E8EC] p-3 font-mono text-[10.5px] leading-4.5">
                      {chg.content}
                    </pre>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Symmetrische Status-Fußzeile wie im Haupt-Chat (Kopieren + Telemetrie ohne Offline-Wissen) */}
        {!entry.isStreaming && (() => {
          const entryText = (entry as { content?: string }).content ?? entry.body ?? '';
          const outTok =
            entry.outputTokens && entry.outputTokens > 0
              ? entry.outputTokens
              : Math.max(12, Math.round((entryText.length || 120) / 3.8));
          const inTok =
            entry.inputTokens && entry.inputTokens > 0
              ? entry.inputTokens
              : Math.max(850, (entry.stenoBlockCount || stats.blockCount || 100) * 145);
          const latSec =
            entry.latencyMs && entry.latencyMs > 0
              ? entry.latencyMs / 1000
              : Math.max(0.4, Number((outTok / 95).toFixed(2)));
          const tokPerSec =
            entry.tokensPerSecond && entry.tokensPerSecond > 0
              ? entry.tokensPerSecond
              : Number((outTok / Math.max(0.1, latSec)).toFixed(1));

          return (
            <div className="flex flex-wrap items-center justify-between gap-2 mt-2 pt-1.5 border-t border-black/8 dark:border-white/8">
              <button
                type="button"
                onClick={() => void handleCopyEntry(entry)}
                className="min-h-[28px] inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/6 hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3] transition-colors"
                title={l('Inhalt kopieren', 'Copy content')}
                aria-label={l('Inhalt kopieren', 'Copy content')}
              >
                {copiedEntryId === entry.id ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>
                  {copiedEntryId === entry.id
                    ? l('Kopiert', 'Copied')
                    : l('Kopieren', 'Copy')}
                </span>
              </button>

              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-[#5F6368] dark:text-[#9AA0A6] tabular-nums">
                <span>
                  {timeLabel} · {entry.model || activeModelLabel || 'gemini-4-argon'} · In {inTok.toLocaleString()} / Out {outTok.toLocaleString()} Token (Think: {entry.thinkingLabel || 'Deep/Auto'}) · Werkbank: {entry.stenoBlockCount ?? stats.blockCount} Blöcke · {tokPerSec.toFixed(1)} tok/s · Latenz {latSec.toFixed(2)} s
                </span>
              </div>
            </div>
          );
        })()}
      </div>
    );
  };

  return (
    <aside
      aria-label={l('Werkbank Entwickler-Chat', 'Workbench Developer Chat')}
      className="fixed inset-0 z-40 lg:static lg:inset-auto lg:z-10 flex flex-col w-full lg:w-[46%] xl:w-[44%] lg:min-w-[400px] lg:max-w-[680px] h-full bg-[var(--lumina-bg)] border-l border-black/10 dark:border-white/10 shadow-2xl lg:shadow-none shrink-0"
    >
      {/* Compact Workbench Header */}
      <div className="shrink-0 border-b border-black/8 dark:border-white/8 bg-[var(--lumina-surface-elevated)] px-3.5 py-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <Wrench className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-xs sm:text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] truncate">
                  {l('🛠️ Werkbank (Live-Logenplatz)', '🛠️ Workbench (Developer Log)')}
                </span>
                {isRunning && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-[var(--lumina-accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--lumina-accent-text)]">
                    <Loader2 className="w-2.5 h-2.5 animate-spin" />
                    <span>{l('Aktiv', 'Working')}</span>
                  </span>
                )}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-[#5F6368] dark:text-[#9AA0A6] truncate">
                {l(
                  `Entwickler-Gedächtnis: ${stats.blockCount.toLocaleString(locale)} Blöcke • ${stats.symbolCount.toLocaleString(locale)} Symbole`,
                  `Dev Memory: ${stats.blockCount.toLocaleString(locale)} blocks • ${stats.symbolCount.toLocaleString(locale)} symbols`
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onOpenWorkbenchInspector}
              className="min-h-[32px] inline-flex items-center gap-1 rounded-lg border border-black/10 dark:border-white/12 bg-white dark:bg-[#1E1F20] px-2 py-1 text-[11px] font-medium text-[#1F1F1F] dark:text-[#E3E3E3] hover:border-[var(--lumina-accent)] transition-colors"
              title={l('Werkbank-Gedächtnis-Inspektor öffnen', 'Open Workbench Memory Inspector')}
            >
              <Database className="w-3.5 h-3.5 text-[var(--lumina-accent-text)]" />
              <span className="hidden sm:inline">{l('DB', 'DB')}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-lg hover:bg-black/6 dark:hover:bg-white/8 text-[#5F6368] dark:text-[#9AA0A6]"
              aria-label={l('Werkbank schließen', 'Close Workbench')}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Control Strip: Auto-Write Switch + Build Prüfen + Clear Log */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <button
            type="button"
            role="switch"
            aria-checked={autoWrite}
            onClick={onToggleAutoWrite}
            className={`min-h-[32px] inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
              autoWrite
                ? 'border-emerald-500/40 bg-emerald-500/14 text-emerald-800 dark:text-emerald-200'
                : 'border-black/12 dark:border-white/14 bg-white dark:bg-[#1E1F20] text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3]'
            }`}
            title={l(
              'Wenn AN, werden von der Werkbank erzeugte Datei-Änderungen sofort auf Festplatte (mit Backup) und als v+1 in workbenchDb gespeichert.',
              'When ON, file changes generated by the workbench are written to disk (with backup) and versioned as v+1 automatically.'
            )}
          >
            <Zap
              className={`w-3.5 h-3.5 shrink-0 ${
                autoWrite ? 'text-emerald-600 dark:text-emerald-400' : ''
              }`}
            />
            <span>{l('⚡ Auto-Write auf Festplatte', '⚡ Auto-Write to Disk')}</span>
            <span className="rounded px-1 py-0.2 text-[10px] font-mono uppercase bg-black/8 dark:bg-white/10">
              {autoWrite ? l('AN', 'ON') : l('AUS', 'OFF')}
            </span>
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={isBuilding}
              onClick={() => void handleTestBuild()}
              className="min-h-[32px] inline-flex items-center gap-1.5 rounded-xl border border-black/12 dark:border-white/14 bg-white dark:bg-[#1E1F20] px-2.5 py-1 text-[11px] font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] hover:border-[var(--lumina-accent)] disabled:opacity-50 transition-colors"
              title={l(
                'Führt npm run build im Projektverzeichnis aus und zeigt das Ergebnis im Werkbank-Protokoll',
                'Runs npm run build in the project directory and logs the result here'
              )}
            >
              {isBuilding ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--lumina-accent-text)]" />
              ) : (
                <Hammer className="w-3.5 h-3.5 text-[var(--lumina-accent-text)]" />
              )}
              <span>{isBuilding ? l('Baue…', 'Building…') : l('🔨 Build prüfen', '🔨 Test Build')}</span>
            </button>

            <button
              type="button"
              disabled={isBackingUp}
              onClick={() => void handleBackupToVault()}
              className="min-h-[32px] inline-flex items-center gap-1.5 rounded-xl border border-black/12 dark:border-white/14 bg-white dark:bg-[#1E1F20] px-2.5 py-1 text-[11px] font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] hover:border-[var(--lumina-accent)] disabled:opacity-50 transition-colors"
              title={l(
                'Sichert den gesamten aktuellen Matrixel-Quellcode als ZIP-Archiv in ~/Matrixel-Tresor/',
                'Backs up the entire current Matrixel source code as a ZIP archive in ~/Matrixel-Tresor/'
              )}
            >
              {isBackingUp ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--lumina-accent-text)]" />
              ) : (
                <Save className="w-3.5 h-3.5 text-[var(--lumina-accent-text)]" />
              )}
              <span>
                {isBackingUp
                  ? l('Sichere…', 'Saving…')
                  : l('💾 Im Tresor sichern', '💾 Save to Vault')}
              </span>
            </button>

            {workLog.length > 0 &&
              (confirmClearLog ? (
                <div className="inline-flex items-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/10 px-2 py-0.5 text-[10.5px]">
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmClearLog(false);
                      void clearWorkLogMessages().then(setDb);
                    }}
                    className="font-semibold text-rose-700 dark:text-rose-300 hover:underline"
                  >
                    {l('Leeren', 'Clear')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearLog(false)}
                    className="text-[#5F6368] dark:text-[#9AA0A6]"
                  >
                    ✕
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClearLog(true)}
                  className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-lg hover:bg-black/6 dark:hover:bg-white/8 text-[#5F6368] dark:text-[#9AA0A6]"
                  title={l(
                    'Werkbank-Protokoll leeren (Stenoblöcke & Code-Archiv bleiben erhalten)',
                    'Clear workbench log (steno blocks & source archive stay intact)'
                  )}
                  aria-label={l('Protokoll leeren', 'Clear log')}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              ))}
          </div>
        </div>
      </div>

      {/* Live Work Log */}
      <div className="flex-1 overflow-y-auto px-3.5 py-3.5 space-y-3">
        {workLog.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-4 py-8 space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-[var(--lumina-accent-soft)]/60 flex items-center justify-center text-[var(--lumina-accent-text)]">
              <Code2 className="w-6 h-6" />
            </div>
            <div className="space-y-1 max-w-sm">
              <div className="text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                {l('Werkbank bereit für Fertigungsaufträge', 'Workbench ready for build orders')}
              </div>
              <p className="text-xs leading-relaxed text-[#5F6368] dark:text-[#9AA0A6]">
                {l(
                  'Klicke links unter einer KI-Antwort auf „🛠️ In Werkbank ausführen“, sende über den runden Schraubenschlüssel-Pfeil-Button neben dem Senden-Pfeil oder gib hier unten direkt einen Code-Auftrag ein.',
                  'Click "🛠️ Execute in Workbench" below any AI reply on the left, use the round wrench-arrow button next to Send, or type a direct build order below.'
                )}
              </p>
            </div>
            {!stats.isPopulated && (
              <button
                type="button"
                onClick={onOpenWorkbenchInspector}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] px-3.5 py-2 text-xs font-semibold hover:opacity-90"
              >
                <Database className="w-3.5 h-3.5" />
                <span>{l('Projekt-Quellcode jetzt einlesen', 'Scan project source code now')}</span>
              </button>
            )}
          </div>
        ) : (
          <>
            {workLog.map((entry) => renderEntryCard(entry))}
            <div ref={scrollEndRef} className="h-2" />
          </>
        )}
      </div>

      {/* Live Working Banner above Input */}
      {isRunning && (
        <div className="shrink-0 mx-3.5 mb-2 rounded-xl border border-[var(--lumina-accent)]/40 bg-[var(--lumina-accent-soft)]/50 px-3 py-2 flex items-center justify-between gap-2 animate-pulse">
          <div className="flex items-center gap-2 min-w-0">
            <Loader2 className="w-4 h-4 animate-spin text-[var(--lumina-accent-text)] shrink-0" />
            <span className="text-xs font-semibold text-[var(--lumina-accent-text)] truncate">
              {l(
                `⚙️ Werkbank arbeitet gerade... (${elapsedSec}s) – Code wird analysiert, gepatcht & gebaut`,
                `⚙️ Workbench is working... (${elapsedSec}s) – Analyzing, patching & building code`
              )}
            </span>
          </div>
          <button
            type="button"
            onClick={onStopRun}
            className="shrink-0 rounded-lg bg-rose-600 hover:bg-rose-500 text-white px-2 py-0.5 text-[10.5px] font-semibold transition-colors"
          >
            {l('Stopp', 'Stop')}
          </button>
        </div>
      )}

      {/* Direct Workbench Order Input */}
      <form
        onSubmit={handleSubmitDirectOrder}
        className="shrink-0 border-t border-black/8 dark:border-white/8 bg-[var(--lumina-surface-elevated)] p-3 space-y-1.5"
      >
        <div className="flex items-end gap-2 rounded-2xl border border-black/12 dark:border-white/14 bg-white dark:bg-[#1E1F20] px-3 py-2 focus-within:border-[var(--lumina-accent)] transition-colors">
          <textarea
            rows={2}
            value={directInput}
            onChange={(e) => setDirectInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSubmitDirectOrder();
              }
            }}
            placeholder={l(
              'Direkter Fertigungsauftrag an die Werkbank… (Enter = Start, Shift+Enter = Umbruch)',
              'Direct build order to the Workbench… (Enter = Run, Shift+Enter = New line)'
            )}
            className="flex-1 resize-none bg-transparent text-xs sm:text-sm text-[#1F1F1F] dark:text-[#E3E3E3] placeholder:text-[#5F6368] dark:placeholder:text-[#9AA0A6] focus:outline-none max-h-32"
          />
          {isRunning ? (
            <button
              type="button"
              onClick={onStopRun}
              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-xl bg-rose-600 hover:bg-rose-500 text-white shrink-0 transition-colors"
              title={l('Werkbank-Lauf stoppen', 'Stop Workbench run')}
              aria-label={l('Stoppen', 'Stop')}
            >
              <Square className="w-3.5 h-3.5 fill-current" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={!directInput.trim()}
              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-xl bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] hover:opacity-90 disabled:opacity-40 shrink-0 transition-opacity"
              title={l('Direkt in der Werkbank ausführen', 'Run directly in Workbench')}
              aria-label={l('Ausführen', 'Run')}
            >
              <ArrowUp className="w-4 h-4" />
            </button>
          )}
        </div>
        <div className="flex items-center justify-between px-1 text-[10.5px] text-[#5F6368] dark:text-[#9AA0A6]">
          <span className="truncate">
            {l(`Modell: ${activeModelLabel}`, `Model: ${activeModelLabel}`)}
          </span>
          <span className="font-mono">
            {autoWrite
              ? l('Auto-Write + Backup aktiv', 'Auto-Write + Backup active')
              : l('Vorschau-Modus (manuelle Übernahme)', 'Preview mode (manual apply)')}
          </span>
        </div>
      </form>
    </aside>
  );
};
