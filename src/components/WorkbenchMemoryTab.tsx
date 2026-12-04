import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Trash2,
  Check,
  Clock,
  Code2,
  Copy,
  Database,
  Download,
  FileCode2,
  FolderOpen,
  History,
  Loader2,
  RotateCcw,
  Search,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import {
  getSourceById,
  getVersionsForPath,
  getWorkbenchDbStats,
  loadWorkbenchDb,
  saveWorkbenchDb,
  importWorkbenchDbFromJson,
  restoreSourceVersionToProject,
  subscribeWorkbenchDbChange,
  type WorkbenchDatabase,
  type WorkbenchSourceRecord,
  type WorkbenchStenoBlock,
} from '../modules/workbench/workbenchDb';
import {
  ingestUploadedFileList,
  scanProjectFromServer,
  type WorkbenchIngestProgress,
} from '../modules/workbench/codeIngestor';
import { exportFileCrossPlatform } from '../utils/exportFile';
import { useTranslation } from '../i18n/LanguageContext';

interface WorkbenchMemoryTabProps {
  isActive: boolean;
}

const WORKBENCH_MEMORY_WINDOW_KEY = 'matrixel_wb_window_v2';
const WORKBENCH_CHUNK_SIZE_KEY = 'matrixel_wb_chunk_v2';
const LEGACY_WORKBENCH_MEMORY_WINDOW_KEY = 'matrixel_workbench_memory_window';
const LEGACY_WORKBENCH_CHUNK_SIZE_KEY = 'matrixel_workbench_chunk_size';
const DEFAULT_WB_WINDOW = 5;
const DEFAULT_WB_CHUNK = 1;
const WORDS_PER_BOOK_PAGE = 300;
const TOKENS_PER_WORD = 1.35;

function countWordsInText(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

function loadStoredInt(key: string, fallback: number, min: number, max: number): number {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = Number.parseInt(raw, 10);
    if (Number.isNaN(parsed)) return fallback;
    return Math.max(min, Math.min(max, parsed));
  } catch {
    return fallback;
  }
}

function renderHighlightedSummaryLine(line: string, lineIdx: number): React.ReactNode {
  const parts = line.split(/(\[Z\.\d+\])/g);
  return (
    <div key={lineIdx} className="leading-relaxed">
      {parts.map((part, idx) =>
        /^\[Z\.\d+\]$/.test(part) ? (
          <span
            key={idx}
            className="inline-block rounded bg-[var(--lumina-accent-soft)]/70 px-1 py-0.2 font-mono text-[11px] font-semibold text-[var(--lumina-accent-text)] mx-0.5"
          >
            {part}
          </span>
        ) : (
          <React.Fragment key={idx}>{part}</React.Fragment>
        )
      )}
    </div>
  );
}

export const WorkbenchMemoryTab: React.FC<WorkbenchMemoryTabProps> = ({ isActive }) => {
  const { t, language, locale } = useTranslation();

  const [db, setDb] = useState<WorkbenchDatabase | null>(null);
  const [isLoadingDb, setIsLoadingDb] = useState(true);
  const [isScanning, setIsScanning] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const [progress, setProgress] = useState<WorkbenchIngestProgress | null>(null);
  const [statusMessage, setStatusMessage] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [openViewer, setOpenViewer] = useState<{
    blockId: number;
    sourceId: string;
    highlightLine?: number;
  } | null>(null);
  const [copiedSourceId, setCopiedSourceId] = useState<string | null>(null);
  const [confirmRestoreSourceId, setConfirmRestoreSourceId] = useState<string | null>(null);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);

  const [wbWindowDraft, setWbWindowDraft] = useState<string>(() =>
    String(loadStoredInt(WORKBENCH_MEMORY_WINDOW_KEY, DEFAULT_WB_WINDOW, 1, 50))
  );
  const [wbChunkDraft, setWbChunkDraft] = useState<string>(() =>
    String(loadStoredInt(WORKBENCH_CHUNK_SIZE_KEY, DEFAULT_WB_CHUNK, 1, 25))
  );

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const dbImportInputRef = useRef<HTMLInputElement | null>(null);
  const codeContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (folderInputRef.current) {
      folderInputRef.current.setAttribute('webkitdirectory', '');
      folderInputRef.current.setAttribute('directory', '');
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.removeItem(LEGACY_WORKBENCH_MEMORY_WINDOW_KEY);
      localStorage.removeItem(LEGACY_WORKBENCH_CHUNK_SIZE_KEY);
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    const refresh = async () => {
      try {
        const loaded = await loadWorkbenchDb();
        if (mounted) {
          setDb(loaded);
          setIsLoadingDb(false);
        }
      } catch {
        if (mounted) setIsLoadingDb(false);
      }
    };
    void refresh();
    const unsub = subscribeWorkbenchDbChange((updated) => {
      if (mounted) {
        setDb(updated);
        setIsLoadingDb(false);
      }
    });
    return () => {
      mounted = false;
      unsub();
    };
  }, [isActive]);

  const stats = useMemo(() => getWorkbenchDbStats(db), [db]);

  const efficiencyMetrics = useMemo(() => {
    const sources = db?.sources ?? [];
    const latestSources = sources.filter((s) => s.isLatest);
    const stenoBlocks = db?.stenoBlocks ?? [];

    const totalLines = latestSources.reduce((sum, s) => sum + (s.lineCount || 0), 0);
    const totalWords = latestSources.reduce((sum, s) => sum + countWordsInText(s.rawCode || ''), 0);
    const bookPages = Math.max(1, Math.round(totalWords / WORDS_PER_BOOK_PAGE));
    const rawTokens = Math.max(1, Math.round(totalWords * TOKENS_PER_WORD));

    const stenoWords = stenoBlocks.reduce(
      (sum, b) => sum + countWordsInText(`${b.title} ${b.summary}`),
      0
    );
    const stenoTokens = Math.max(1, Math.round(stenoWords * TOKENS_PER_WORD));

    const savedTokens = Math.max(0, rawTokens - stenoTokens);
    const savingsPercent =
      rawTokens > 0 && stenoBlocks.length > 0
        ? Math.min(99.9, Math.max(0, ((rawTokens - stenoTokens) / rawTokens) * 100))
        : 0;

    const latestCount = latestSources.length;
    const totalVersions = sources.length;
    const olderVersions = Math.max(0, totalVersions - latestCount);
    const totalSymbols = latestSources.reduce(
      (sum, s) => sum + (Array.isArray(s.symbols) ? s.symbols.length : 0),
      0
    );
    const stenoCount = stenoBlocks.length;
    const workLogCount = stenoBlocks.filter((b) => b.blockType === 'WORK_LOG').length;
    const srcBlockCount = Math.max(0, stenoCount - workLogCount);

    return {
      totalLines,
      totalWords,
      bookPages,
      rawTokens,
      stenoTokens,
      savedTokens,
      savingsPercent,
      latestCount,
      totalVersions,
      olderVersions,
      totalSymbols,
      stenoCount,
      workLogCount,
      srcBlockCount,
    };
  }, [db]);

  const handleWbWindowChange = (val: string) => {
    setWbWindowDraft(val);
    const parsed = Number.parseInt(val, 10);
    if (!Number.isNaN(parsed) && parsed >= 1 && parsed <= 50) {
      try {
        localStorage.setItem(WORKBENCH_MEMORY_WINDOW_KEY, String(parsed));
      } catch {
        // ignore
      }
    }
  };

  const handleWbWindowBlur = () => {
    const parsed = Number.parseInt(wbWindowDraft, 10);
    const clamped = Number.isNaN(parsed)
      ? DEFAULT_WB_WINDOW
      : Math.max(1, Math.min(50, parsed));
    setWbWindowDraft(String(clamped));
    try {
      localStorage.setItem(WORKBENCH_MEMORY_WINDOW_KEY, String(clamped));
    } catch {
      // ignore
    }
  };

  const handleWbChunkChange = (val: string) => {
    setWbChunkDraft(val);
    const parsed = Number.parseInt(val, 10);
    if (!Number.isNaN(parsed) && parsed >= 1 && parsed <= 25) {
      try {
        localStorage.setItem(WORKBENCH_CHUNK_SIZE_KEY, String(parsed));
      } catch {
        // ignore
      }
    }
  };

  const handleWbChunkBlur = () => {
    const parsed = Number.parseInt(wbChunkDraft, 10);
    const clamped = Number.isNaN(parsed)
      ? DEFAULT_WB_CHUNK
      : Math.max(1, Math.min(25, parsed));
    setWbChunkDraft(String(clamped));
    try {
      localStorage.setItem(WORKBENCH_CHUNK_SIZE_KEY, String(clamped));
    } catch {
      // ignore
    }
  };

  const handleResetWbCompressionDefaults = () => {
    setWbWindowDraft(String(DEFAULT_WB_WINDOW));
    setWbChunkDraft(String(DEFAULT_WB_CHUNK));
    try {
      localStorage.setItem(WORKBENCH_MEMORY_WINDOW_KEY, String(DEFAULT_WB_WINDOW));
      localStorage.setItem(WORKBENCH_CHUNK_SIZE_KEY, String(DEFAULT_WB_CHUNK));
    } catch {
      // ignore
    }
  };

  const sortedBlocksAsc = useMemo(
    () => [...(db?.stenoBlocks ?? [])].sort((a, b) => a.blockId - b.blockId),
    [db]
  );
  const minWbBlockId = sortedBlocksAsc[0]?.blockId ?? 1;
  const maxWbBlockId = sortedBlocksAsc[sortedBlocksAsc.length - 1]?.blockId ?? 1;
  const [wbRangeFromDraft, setWbRangeFromDraft] = useState<string>('1');
  const [wbRangeToDraft, setWbRangeToDraft] = useState<string>('1');
  const [showWbDeleteModal, setShowWbDeleteModal] = useState(false);
  const [wbDeleteConfirmInput, setWbDeleteConfirmInput] = useState('');
  const [wbDeleteBackupBusy, setWbDeleteBackupBusy] = useState(false);
  const [wbDeleteBackupFeedback, setWbDeleteBackupFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [wbDeletingBusy, setWbDeletingBusy] = useState(false);

  useEffect(() => {
    if (sortedBlocksAsc.length > 0) {
      setWbRangeFromDraft(String(minWbBlockId));
      setWbRangeToDraft(String(maxWbBlockId));
    }
  }, [minWbBlockId, maxWbBlockId, sortedBlocksAsc.length]);

  const parsedWbFrom = Number.parseInt(wbRangeFromDraft, 10);
  const parsedWbTo = Number.parseInt(wbRangeToDraft, 10);
  const clampedWbFrom = sortedBlocksAsc.length > 0
    ? Math.max(minWbBlockId, Math.min(maxWbBlockId, Number.isNaN(parsedWbFrom) ? minWbBlockId : parsedWbFrom))
    : 1;
  const clampedWbTo = sortedBlocksAsc.length > 0
    ? Math.max(clampedWbFrom, Math.min(maxWbBlockId, Number.isNaN(parsedWbTo) ? maxWbBlockId : parsedWbTo))
    : 1;
  const selectedWbBlocks = useMemo(
    () => sortedBlocksAsc.filter((b) => b.blockId >= clampedWbFrom && b.blockId <= clampedWbTo),
    [sortedBlocksAsc, clampedWbFrom, clampedWbTo]
  );
  const untouchedWbBlocksCount = Math.max(0, sortedBlocksAsc.length - selectedWbBlocks.length);
  const wbDeleteConfirmWord = t('memoryInspector.deleteConfirmWord');
  const isWbDeleteConfirmed = wbDeleteConfirmInput.trim().toUpperCase() === wbDeleteConfirmWord;

  const openWbDeleteModalForRange = (fromId: number, toId: number) => {
    setWbRangeFromDraft(String(fromId));
    setWbRangeToDraft(String(toId));
    setWbDeleteConfirmInput('');
    setWbDeleteBackupFeedback(null);
    setShowWbDeleteModal(true);
  };

  const handleBackupWbBeforeDelete = async () => {
    if (!db || wbDeleteBackupBusy) return;
    setWbDeleteBackupBusy(true);
    setWbDeleteBackupFeedback(null);
    try {
      const filename = `matrixel-workbench-db-${new Date().toISOString().slice(0, 10)}.json`;
      const res = await exportFileCrossPlatform(filename, JSON.stringify(db, null, 2), 'application/json');
      if (res.cancelled) return;
      setWbDeleteBackupFeedback({ ok: true, message: t('memoryInspector.ui.backupHasBeenCreated', { v1: filename }) });
    } catch {
      setWbDeleteBackupFeedback({ ok: false, message: t('memoryInspector.ui.failedToExportMemory') });
    } finally {
      setWbDeleteBackupBusy(false);
    }
  };

  const handleConfirmDeleteWbRange = async () => {
    if (!db || selectedWbBlocks.length === 0 || !isWbDeleteConfirmed || wbDeletingBusy) return;
    setWbDeletingBusy(true);
    try {
      const delIds = new Set(selectedWbBlocks.map((b) => b.blockId));
      const remainingBlocks = db.stenoBlocks.filter((b) => !delIds.has(b.blockId));
      const usedSourceIds = new Set(remainingBlocks.flatMap((b) => b.linkedSourceIds));
      const remainingSources = remainingBlocks.length === 0 ? [] : db.sources.filter((s) => s.isLatest || usedSourceIds.has(s.sourceId));
      const nextDb: WorkbenchDatabase = {
        ...db,
        updatedAt: Date.now(),
        stenoBlocks: remainingBlocks,
        sources: remainingSources,
        nextBlockId: remainingBlocks.length === 0 ? 1 : db.nextBlockId,
        workLogMessages: remainingBlocks.length === 0 ? [] : db.workLogMessages,
      };
      await saveWorkbenchDb(nextDb, { allowClear: true });
      setDb(nextDb);
      setShowWbDeleteModal(false);
      setWbDeleteConfirmInput('');
      setWbDeleteBackupFeedback(null);
    } finally {
      setWbDeletingBusy(false);
    }
  };

  const filteredAndSortedBlocks = useMemo(() => {
    if (!db) return [];
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? db.stenoBlocks.filter((b) => {
          if (b.title.toLowerCase().includes(q)) return true;
          if (b.summary.toLowerCase().includes(q)) return true;
          if (`#${b.blockId}`.includes(q)) return true;
          return b.linkedSourceIds.some((id) => id.toLowerCase().includes(q));
        })
      : db.stenoBlocks;

    return [...filtered].sort((a, b) => b.blockId - a.blockId);
  }, [db, searchQuery]);

  const handleScanProject = async () => {
    if (isScanning) return;
    setIsScanning(true);
    setStatusMessage(null);
    try {
      const result = await scanProjectFromServer((p) => setProgress(p));
      setDb(result.db);
      const alreadyExistsUnchanged =
        result.addedFiles === 0 && result.updatedFiles === 0 && result.unchangedFiles > 0 && result.newBlocksCreated === 0;
      setStatusMessage({
        ok: true,
        text: alreadyExistsUnchanged
          ? (language === 'de'
              ? `Hinweis: Projekt „${result.db.projectName || 'Matrixel'}“ ist bereits aktiv und vollständig eingelesen (${result.unchangedFiles} Dateien unverändert).`
              : `Note: Project "${result.db.projectName || 'Matrixel'}" is already active and up to date (${result.unchangedFiles} files unchanged).`)
          : t('wbTab.ui.projectScannedNewUpdated', { v1: result.addedFiles, v2: result.updatedFiles, v3: result.unchangedFiles }),
      });
    } catch (err) {
      setStatusMessage({
        ok: false,
        text:
          err instanceof Error
            ? err.message
            : t('wbTab.ui.projectScanFailed'),
      });
    } finally {
      setIsScanning(false);
      setProgress(null);
    }
  };

  const handleIngestFiles = async (files: FileList | File[] | null) => {
    if (!files || files.length === 0 || isScanning) return;
    setIsScanning(true);
    setStatusMessage(null);
    try {
      const result = await ingestUploadedFileList(files, (p) => setProgress(p));
      setDb(result.db);
      if (result.scannedCount === 0) {
        setStatusMessage({
          ok: false,
          text: t('wbTab.ui.noMatchingSourceFiles'),
        });
      } else {
        setStatusMessage({
          ok: true,
          text: t('wbTab.ui.importCompleteNewUpdated', { v1: result.addedFiles, v2: result.updatedFiles, v3: result.unchangedFiles }),
        });
      }
    } catch (err) {
      setStatusMessage({
        ok: false,
        text:
          err instanceof Error
            ? err.message
            : t('wbTab.ui.failedToImportFiles'),
      });
    } finally {
      setIsScanning(false);
      setProgress(null);
    }
  };

  const handleImportWorkbenchDbFile = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    try {
      const rawText = await file.text();
      const imported = await importWorkbenchDbFromJson(rawText);
      setDb(imported);
      const importedStats = getWorkbenchDbStats(imported);
      setStatusMessage({
        ok: true,
        text: t('wbTab.ui.workbenchDatabaseImported', {
          v1: importedStats.fileCount,
          v2: importedStats.blockCount,
        }),
      });
    } catch {
      setStatusMessage({
        ok: false,
        text: t('wbTab.ui.failedToImportWorkbench'),
      });
    }
  };

  useEffect(() => {
    const onDemoOpenBlock = () => {
      if (!db || !db.stenoBlocks?.length) return;
      const sorted = [...db.stenoBlocks].sort((a, b) => b.blockId - a.blockId);
      const allSources = db.sources || [];
      let chosenBlockId: number | null = null;
      let chosenSourceId: string | null = null;
      for (const blk of sorted) {
        const linked = (blk.linkedSourceIds || [])
          .map((id: string) => allSources.find((s) => s.sourceId === id))
          .filter((s): s is (typeof allSources)[number] => Boolean(s));
        if (!linked.length) continue;
        const firstSrc = linked[0]!;
        if (chosenBlockId === null) { chosenBlockId = blk.blockId; chosenSourceId = firstSrc.sourceId; }
        if (allSources.some((s) => s.filePath === firstSrc.filePath && s.sourceId !== firstSrc.sourceId)) {
          chosenBlockId = blk.blockId; chosenSourceId = firstSrc.sourceId; break;
        }
      }
      if (chosenBlockId !== null && chosenSourceId !== null) {
        setConfirmRestoreSourceId(null);
        setOpenViewer((prev) => (prev && prev.blockId === chosenBlockId ? prev : { blockId: chosenBlockId, sourceId: chosenSourceId }));
      }
    };
    window.addEventListener('matrixel:hebamme-open-wb-block', onDemoOpenBlock);
    return () => window.removeEventListener('matrixel:hebamme-open-wb-block', onDemoOpenBlock);
  }, [db]);

  const handleExportWorkbenchDb = async () => {
    if (!db) return;
    try {
      const filename = `matrixel-workbench-db-${new Date().toISOString().slice(0, 10)}.json`;
      const result = await exportFileCrossPlatform(
        filename,
        JSON.stringify(db, null, 2),
        'application/json'
      );
      if (result.cancelled) return;
      setStatusMessage({
        ok: true,
        text: t('wbTab.ui.workbenchDatabaseExported', { v1: filename }),
      });
    } catch {
      setStatusMessage({
        ok: false,
        text: t('wbTab.ui.failedToExportWorkbench'),
      });
    }
  };

  const handleCopySourceCode = async (source: WorkbenchSourceRecord) => {
    try {
      await navigator.clipboard.writeText(source.rawCode);
      setCopiedSourceId(source.sourceId);
      window.setTimeout(() => {
        setCopiedSourceId((prev) => (prev === source.sourceId ? null : prev));
      }, 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleRestoreVersion = async (source: WorkbenchSourceRecord) => {
    if (!db || isRestoring) return;
    setIsRestoring(true);
    setStatusMessage(null);
    try {
      const res = await restoreSourceVersionToProject(db, source.sourceId);
      if (!res.ok) {
        setStatusMessage({
          ok: false,
          text:
            res.error ||
            t('wbTab.ui.failedToRestoreVersion'),
        });
        return;
      }
      setDb(res.db);
      setConfirmRestoreSourceId(null);
      setStatusMessage({
        ok: true,
        text: t('wbTab.ui.timeMachineRestoredV', { v1: source.sourceId, v2: source.version, v3: source.filePath, v4: res.createdBlockId ?? '' }),
      });
    } finally {
      setIsRestoring(false);
    }
  };

  const scrollToCodeLine = (lineNumber: number) => {
    setOpenViewer((prev) => (prev ? { ...prev, highlightLine: lineNumber } : prev));
    window.requestAnimationFrame(() => {
      const container = codeContainerRef.current;
      if (!container) return;
      const targetRow = container.querySelector<HTMLElement>(
        `[data-code-line="${lineNumber}"]`
      );
      if (targetRow) {
        targetRow.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
  };

  const renderSourceViewer = (block: WorkbenchStenoBlock, source: WorkbenchSourceRecord) => {
    const codeLines = source.rawCode.split(/\r?\n/);
    const isConfirmingRestore = confirmRestoreSourceId === source.sourceId;

    return (
      <div className="mt-3 rounded-2xl border border-[var(--lumina-accent)]/35 bg-[#121316] text-[#E6E8EC] overflow-hidden shadow-inner">
        {/* Viewer Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-[#1B1D22] border-b border-white/10">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <FileCode2 className="w-4 h-4 text-[var(--lumina-accent)] shrink-0" />
            <span className="font-mono text-xs font-semibold text-white truncate">
              {source.sourceId}
            </span>
            <span className="font-mono text-xs text-white/80 truncate">
              {source.filePath}
            </span>
            <span
              className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                source.isLatest
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                  : 'bg-amber-500/20 text-amber-300 border border-amber-500/35'
              }`}
            >
              v{source.version} • {source.isLatest ? t('wbTab.ui.latest') : t('wbTab.ui.backup')}
            </span>
            <span className="text-[11px] font-mono tabular-nums text-white/55">
              {source.lineCount.toLocaleString(locale)} {t('wbTab.ui.lines')}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleCopySourceCode(source)}
              className="min-h-[30px] inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/6 hover:bg-white/12 px-2.5 py-1 text-[11px] font-medium text-white/90 transition-colors"
            >
              {copiedSourceId === source.sourceId ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{t('common.copied')}</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>{t('common.copy')}</span>
                </>
              )}
            </button>

            {isConfirmingRestore ? (
              <div className="inline-flex items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-500/15 px-2 py-0.5">
                <span className="text-[11px] text-amber-200">
                  {t('wbTab.ui.writeToProject')}
                </span>
                <button
                  type="button"
                  disabled={isRestoring}
                  onClick={() => void handleRestoreVersion(source)}
                  className="rounded bg-amber-500 hover:bg-amber-400 text-[#111] px-2 py-0.5 text-[11px] font-semibold disabled:opacity-50"
                >
                  {isRestoring ? t('wbTab.ui.writing') : t('wbTab.ui.yes')}
                </button>
                <button
                  type="button"
                  disabled={isRestoring}
                  onClick={() => setConfirmRestoreSourceId(null)}
                  className="rounded bg-white/10 hover:bg-white/20 text-white px-1.5 py-0.5 text-[11px]"
                >
                  {t('wbTab.ui.no')}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmRestoreSourceId(source.sourceId)}
                className="min-h-[30px] inline-flex items-center gap-1 rounded-lg border border-amber-400/35 bg-amber-500/15 hover:bg-amber-500/25 px-2.5 py-1 text-[11px] font-medium text-amber-200 transition-colors"
                title={t('wbTab.ui.writesThisArchivedVersion')}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>
                  {t('wbTab.ui.restoreThisVersionV', { v1: source.version })}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setConfirmRestoreSourceId(null);
                setOpenViewer(null);
              }}
              className="min-h-[30px] min-w-[30px] inline-flex items-center justify-center rounded-lg hover:bg-white/12 text-white/70 hover:text-white"
              aria-label={t('wbTab.ui.closeCodeViewer')}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Symbol Quick-Jump Strip */}
        {source.symbols.length > 0 && (
          <div className="flex items-center gap-1.5 px-3.5 py-2 bg-[#16181D] border-b border-white/8 overflow-x-auto">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-white/45 shrink-0 mr-1">
              {t('wbTab.ui.symbols')}
            </span>
            {source.symbols.slice(0, 20).map((sym, idx) => (
              <button
                key={`${sym.name}-${sym.line}-${idx}`}
                type="button"
                onClick={() => scrollToCodeLine(sym.line)}
                className="shrink-0 rounded-md border border-white/10 bg-white/5 hover:bg-white/12 px-2 py-0.5 font-mono text-[10px] text-white/85 transition-colors"
              >
                {sym.name}{' '}
                <span className="text-[var(--lumina-accent)]">[Z.{sym.line}]</span>
              </button>
            ))}
          </div>
        )}

        {/* Line-Numbered Monospace Code Body */}
        <div
          ref={openViewer?.blockId === block.blockId ? codeContainerRef : undefined}
          className="max-h-[420px] overflow-auto font-mono text-[11.5px] leading-5"
        >
          <table className="w-full border-collapse">
            <tbody>
              {codeLines.map((lineText, idx) => {
                const lineNum = idx + 1;
                const isHighlighted = openViewer?.highlightLine === lineNum;
                return (
                  <tr
                    key={lineNum}
                    data-code-line={lineNum}
                    className={
                      isHighlighted
                        ? 'bg-[var(--lumina-accent)]/25'
                        : 'hover:bg-white/4'
                    }
                  >
                    <td className="select-none text-right pr-3 pl-3 py-0 text-white/35 border-r border-white/8 align-top w-12 tabular-nums">
                      {lineNum}
                    </td>
                    <td className="pl-3 pr-4 py-0 whitespace-pre text-[#E6E8EC]">
                      {lineText || ' '}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  const formatCompactTokens = (tokens: number) =>
    tokens >= 1000
      ? `${(tokens / 1000).toLocaleString(locale, {
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        })}k`
      : tokens.toLocaleString(locale);

  return (
    <div
      className={`space-y-4 transition-colors ${
        isDraggingFiles ? 'ring-2 ring-[var(--lumina-accent)] rounded-2xl p-1' : ''
      }`}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingFiles(true);
      }}
      onDragLeave={() => setIsDraggingFiles(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDraggingFiles(false);
        if (e.dataTransfer?.files?.length) {
          void handleIngestFiles(e.dataTransfer.files);
        }
      }}
    >
      {/* Hidden File & Folder Inputs */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".ts,.tsx,.cjs,.mjs,.json,.sh,.css,.html,.zip"
        className="hidden"
        onChange={(e) => {
          void handleIngestFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          void handleIngestFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={dbImportInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => {
          void handleImportWorkbenchDbFile(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Action Bar & Symmetric Workbench Overview Card */}
      <div className="rounded-2xl border border-[var(--lumina-accent)]/30 bg-[#F8F9FA] dark:bg-[#131314] p-4 space-y-3.5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-[var(--lumina-accent-soft)]/75 flex items-center justify-center shrink-0 mt-0.5">
              <Wrench className="w-4 h-4 text-[var(--lumina-accent-text)]" />
            </div>
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                  {t('wbTab.headerTitle')}
                </h3>
                <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                  {stats.storageBackend === 'disk+idb' ? t('wbTab.vaultDiskIdb') : t('wbTab.idbActive')}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-[#5F6368] dark:text-[#9AA0A6]">
                {t('wbTab.headerDesc')}
              </p>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div data-hebamme-spot="wb-ingest" className="flex flex-wrap items-center gap-2 rounded-xl p-1 -m-1">
          <button
            type="button"
            disabled={isScanning}
            onClick={() => void handleScanProject()}
            className="min-h-[40px] inline-flex items-center gap-2 rounded-xl bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] px-3.5 py-2 text-xs font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
          >
            {isScanning ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : (
              <Download className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{isScanning ? t('wbTab.scanningBtn') : t('wbTab.scanBtn')}</span>
          </button>

          <button
            type="button"
            disabled={isScanning}
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#1E1F20] px-3 py-2 text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] hover:border-[var(--lumina-accent)] transition-colors disabled:opacity-50"
            title={t('wbTab.dropFilesBtn')}
          >
            <Upload className="w-3.5 h-3.5 shrink-0" />
            <span>{t('wbTab.dropFilesBtn')}</span>
          </button>

          <button
            type="button"
            disabled={isScanning}
            onClick={() => folderInputRef.current?.click()}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#1E1F20] px-3 py-2 text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] hover:border-[var(--lumina-accent)] transition-colors disabled:opacity-50"
            title={t('wbTab.pickFolderBtn')}
          >
            <FolderOpen className="w-3.5 h-3.5 shrink-0" />
            <span>{t('wbTab.pickFolderBtn')}</span>
          </button>

          <div className="flex flex-wrap items-center gap-2 ml-auto">
            <button
              type="button"
              disabled={isScanning}
              onClick={() => dbImportInputRef.current?.click()}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#1E1F20] px-3 py-2 text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] hover:border-[var(--lumina-accent)] transition-colors disabled:opacity-40"
              title={t('wbTab.importDbBtn')}
            >
              <Upload className="w-3.5 h-3.5 shrink-0" />
              <span>{t('wbTab.importDbBtn')}</span>
            </button>

            <button
              type="button"
              disabled={!db || !stats.isPopulated}
              onClick={() => void handleExportWorkbenchDb()}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#1E1F20] px-3 py-2 text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] hover:border-[var(--lumina-accent)] transition-colors disabled:opacity-40"
            >
              <Database className="w-3.5 h-3.5 shrink-0" />
              <span>{t('wbTab.exportDbBtn')}</span>
            </button>
          </div>
        </div>

        {/* Live Progress Indicator */}
        {progress && (
          <div className="flex items-center gap-2.5 rounded-xl border border-[var(--lumina-accent)]/30 bg-[var(--lumina-accent-soft)]/30 px-3 py-2 text-xs text-[#1F1F1F] dark:text-[#E3E3E3]">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--lumina-accent-text)] shrink-0" />
            <span className="truncate">
              {progress.phase === 'scanning'
                ? t('wbTab.ui.scanningProjectDirectory')
                : progress.phase === 'saving'
                  ? t('wbTab.ui.savingWorkbenchDatabase')
                  : t('wbTab.ui.indexing', { v1: progress.processed, v2: progress.total, v3: progress.currentFile ?? '' })}
            </span>
          </div>
        )}

        {/* Status Feedback Banner */}
        {statusMessage && (
          <div
            className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
              statusMessage.ok
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                : 'border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {statusMessage.ok ? (
                <Check className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="leading-snug">{statusMessage.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setStatusMessage(null)}
              className="p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
              aria-label={t('conf.barDismissNotice')}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* 1. Symmetric Top 2-Column Input Controls (Sliding-Window & Chunk Size) */}
        <div data-hebamme-spot="wb-sizing" className="space-y-2 pt-1 rounded-xl p-1 -m-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                {t('wbTab.slidingWindowLabel')}
              </span>
              <input
                type="number"
                min={1}
                max={50}
                value={wbWindowDraft}
                onChange={(e) => handleWbWindowChange(e.target.value)}
                onBlur={handleWbWindowBlur}
                className="w-full min-h-[38px] rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#1E1F20] px-3 py-1.5 text-xs font-mono tabular-nums text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                {t('wbTab.chunkSizeLabel')}
              </span>
              <input
                type="number"
                min={1}
                max={25}
                value={wbChunkDraft}
                onChange={(e) => handleWbChunkChange(e.target.value)}
                onBlur={handleWbChunkBlur}
                className="w-full min-h-[38px] rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#1E1F20] px-3 py-1.5 text-xs font-mono tabular-nums text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
              {t('wbTab.recommendation')}
            </span>
            {(wbWindowDraft !== String(DEFAULT_WB_WINDOW) ||
              wbChunkDraft !== String(DEFAULT_WB_CHUNK)) && (
              <button
                type="button"
                onClick={handleResetWbCompressionDefaults}
                className="inline-flex items-center gap-1 rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-[#1E1F20] px-2.5 py-1 text-[11px] font-medium text-[var(--lumina-accent-text)] hover:border-[var(--lumina-accent)] transition-colors"
              >
                <RotateCcw className="w-3 h-3" />
                <span>{t('wbTab.defaultBtn')}</span>
              </button>
            )}
          </div>
        </div>

        {/* 2. 5 Key Metric Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-0.5">
          <div className="rounded-xl bg-white dark:bg-[#1E1F20] border border-black/8 dark:border-white/8 px-3 py-2">
            <div className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
              {t('wbTab.stenoBlocks')}
            </div>
            <div className="text-xs sm:text-sm font-semibold tabular-nums">
              {stats.blockCount.toLocaleString(locale)}
            </div>
          </div>

          <div className="rounded-xl bg-white dark:bg-[#1E1F20] border border-black/8 dark:border-white/8 px-3 py-2">
            <div className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
              {t('wbTab.indexedFiles')}
            </div>
            <div className="text-xs sm:text-sm font-semibold tabular-nums">
              {stats.fileCount.toLocaleString(locale)}
            </div>
          </div>

          <div className="rounded-xl bg-white dark:bg-[#1E1F20] border border-black/8 dark:border-white/8 px-3 py-2">
            <div className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
              {t('wbTab.codeVersions')}
            </div>
            <div className="text-xs sm:text-sm font-semibold tabular-nums">
              {stats.versionCount.toLocaleString(locale)}
            </div>
          </div>

          <div className="rounded-xl bg-white dark:bg-[#1E1F20] border border-black/8 dark:border-white/8 px-3 py-2">
            <div className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
              {t('wbTab.symbolsFunc')}
            </div>
            <div className="text-xs sm:text-sm font-semibold tabular-nums">
              {stats.symbolCount.toLocaleString(locale)}
            </div>
          </div>

          <div className="rounded-xl bg-white dark:bg-[#1E1F20] border border-black/8 dark:border-white/8 px-3 py-2 col-span-2 sm:col-span-1">
            <div className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
              {t('wbTab.linesOfCode')}
            </div>
            <div className="text-xs sm:text-sm font-semibold tabular-nums">
              {stats.totalLines.toLocaleString(locale)}
            </div>
          </div>
        </div>

        {/* 3. Symmetric Statistics & Efficiency Balance Box with Green Visual Progress Bar */}
        <div data-hebamme-spot="wb-stats" className="rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#1E1F20] p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
              {t('wbTab.statsTitle')}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 border border-emerald-500/30 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
              -{efficiencyMetrics.savingsPercent.toFixed(1).replace('.', ',')} %{' '}
              {t('wbTab.tokensPerCall')}
            </span>
          </div>

          {/* Green Efficiency Progress Bar Box (Identical to Conversation Memory) */}
          <div className="rounded-xl bg-[#F8F9FA] dark:bg-[#131314] border border-black/6 dark:border-white/6 px-3 py-2.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-medium text-[#1F1F1F] dark:text-[#E3E3E3]">
                {t('wbTab.efficiencyTitle')}
              </span>
              <span className="font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                -{efficiencyMetrics.savingsPercent.toFixed(1).replace('.', ',')} %
              </span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-black/8 dark:bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                style={{
                  width: `${Math.min(100, Math.max(4, efficiencyMetrics.savingsPercent))}%`,
                }}
              />
            </div>
            <div className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] tabular-nums">
              {`~${formatCompactTokens(efficiencyMetrics.stenoTokens)} Verdichter-Tokens / ~${formatCompactTokens(efficiencyMetrics.rawTokens)} Raw • -~${formatCompactTokens(efficiencyMetrics.savedTokens)} ${t('wbTab.tokensPerCall')}`}
            </div>
          </div>

          {/* 3 Symmetric Sub-Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="rounded-xl bg-[#F8F9FA] dark:bg-[#131314] border border-black/6 dark:border-white/6 px-3 py-2.5 space-y-0.5">
              <div className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
                {t('wbTab.codeVolumeTitle')}
              </div>
              <div className="text-xs sm:text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] tabular-nums">
                {efficiencyMetrics.totalLines.toLocaleString(locale)} {t('wbTab.lines')} • ≈{' '}
                {efficiencyMetrics.bookPages.toLocaleString(locale)} {t('wbTab.bookPages')}
              </div>
              <div className="text-[10.5px] text-[#5F6368] dark:text-[#9AA0A6] tabular-nums">
                {efficiencyMetrics.totalWords.toLocaleString(locale)} {t('wbTab.wordsRawVolume')} ~
                {efficiencyMetrics.rawTokens.toLocaleString(locale)} Tokens
              </div>
            </div>

            <div className="rounded-xl bg-[#F8F9FA] dark:bg-[#131314] border border-black/6 dark:border-white/6 px-3 py-2.5 space-y-0.5">
              <div className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
                {t('wbTab.archiveTitle')}
              </div>
              <div className="text-xs sm:text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] tabular-nums">
                {efficiencyMetrics.latestCount.toLocaleString(locale)} {t('wbTab.activeFiles')} (
                {efficiencyMetrics.totalVersions.toLocaleString(locale)} {t('wbTab.versions')})
              </div>
              <div className="text-[10.5px] text-[#5F6368] dark:text-[#9AA0A6] tabular-nums">
                {efficiencyMetrics.olderVersions.toLocaleString(locale)} {t('wbTab.olderVersionsVault')}
              </div>
            </div>

            <div className="rounded-xl bg-[#F8F9FA] dark:bg-[#131314] border border-black/6 dark:border-white/6 px-3 py-2.5 space-y-0.5">
              <div className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
                {t('wbTab.symbolIndexTitle')}
              </div>
              <div className="text-xs sm:text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] tabular-nums">
                {efficiencyMetrics.totalSymbols.toLocaleString(locale)} {t('wbTab.indexedSymbols')}
              </div>
              <div className="text-[10.5px] text-[#5F6368] dark:text-[#9AA0A6] tabular-nums">
                {efficiencyMetrics.stenoCount.toLocaleString(locale)} {t('wbTab.stenoBlocks')} (
                {efficiencyMetrics.srcBlockCount} SRC • {efficiencyMetrics.workLogCount} WORK_LOG)
              </div>
            </div>
          </div>
        </div>
      </div>

      {sortedBlocksAsc.length > 0 && (
        <div data-hebamme-spot="wb-delete" className="rounded-2xl border border-black/10 dark:border-white/10 bg-[#F8F9FA] dark:bg-[#131314] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
              {t('wbTab.deleteRangeBoxTitle')}
            </div>
            <span className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
              {t('wbTab.deleteRangeTotalBadge', { count: sortedBlocksAsc.length, min: minWbBlockId, max: maxWbBlockId })}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <label className="space-y-1">
              <span className="block text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                {t('wbTab.deleteRangeFromLabel')}
              </span>
              <input
                type="number"
                min={minWbBlockId}
                max={maxWbBlockId}
                value={wbRangeFromDraft}
                onChange={(e) => setWbRangeFromDraft(e.target.value)}
                className="w-full min-h-[36px] rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#1E1F20] px-3 text-xs font-mono text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                {t('wbTab.deleteRangeToLabel')}
              </span>
              <input
                type="number"
                min={minWbBlockId}
                max={maxWbBlockId}
                value={wbRangeToDraft}
                onChange={(e) => setWbRangeToDraft(e.target.value)}
                className="w-full min-h-[36px] rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#1E1F20] px-3 text-xs font-mono text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <span className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
              {t('wbTab.deleteRangeSummary', {
                count: selectedWbBlocks.length,
                from: clampedWbFrom,
                to: clampedWbTo,
                untouched: untouchedWbBlocksCount,
              })}
            </span>
            <button
              type="button"
              disabled={selectedWbBlocks.length === 0 || wbDeletingBusy}
              onClick={() => openWbDeleteModalForRange(clampedWbFrom, clampedWbTo)}
              className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/18 px-3.5 py-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300 transition-colors disabled:opacity-45"
            >
              <span>{t('memoryInspector.ui.deleteRange')}</span>
            </button>
          </div>
        </div>
      )}

      {/* Full-Width Search Input (Always Sorted Newest First) */}
      <div data-hebamme-spot="wb-search" className="relative w-full rounded-xl">
        <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#5F6368] dark:text-[#9AA0A6]" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={t('wbTab.searchPlaceholder')}
          className="w-full min-h-[38px] rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#1E1F20] pl-8 pr-3 text-xs text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
        />
      </div>

      {/* Steno Blocks List */}
      {isLoadingDb ? (
        <div className="flex items-center justify-center gap-2 py-12 text-xs text-[#5F6368] dark:text-[#9AA0A6]">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>{t('wbTab.ui.loadingWorkbenchDatabase')}</span>
        </div>
      ) : filteredAndSortedBlocks.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-black/15 dark:border-white/15 bg-[#F8F9FA]/60 dark:bg-[#131314]/60 px-6 py-10 text-center space-y-2.5">
          <Code2 className="w-8 h-8 mx-auto text-[var(--lumina-accent-text)] opacity-75" />
          <div className="text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
            {stats.isPopulated
              ? t('wbTab.ui.noMatchingStenoBlocks')
              : t('wbTab.ui.workbenchMemoryIsStill')}
          </div>
          <p className="text-xs text-[#5F6368] dark:text-[#9AA0A6] max-w-md mx-auto leading-relaxed">
            {stats.isPopulated
              ? t('wbTab.ui.adjustYourSearchFilter')
              : t('wbTab.ui.clickScanUpdateProject')}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredAndSortedBlocks.map((block) => {
            const linkedRecords: WorkbenchSourceRecord[] = [];
            const seenRecordIds = new Set<string>();
            const primaryFilePaths = new Set<string>();

            for (const sid of block.linkedSourceIds) {
              const rec = db ? getSourceById(db, sid) : undefined;
              if (rec && !seenRecordIds.has(rec.sourceId)) {
                seenRecordIds.add(rec.sourceId);
                linkedRecords.push(rec);
                primaryFilePaths.add(rec.filePath);
              }
            }

            // Collect sibling archived versions of the same file(s) for instant version navigation
            const siblingVersions: WorkbenchSourceRecord[] = [];
            if (db) {
              for (const fp of primaryFilePaths) {
                for (const v of getVersionsForPath(db, fp)) {
                  if (!seenRecordIds.has(v.sourceId)) {
                    seenRecordIds.add(v.sourceId);
                    siblingVersions.push(v);
                  }
                }
              }
            }

            const activeViewerSource =
              openViewer && openViewer.blockId === block.blockId && db
                ? getSourceById(db, openViewer.sourceId)
                : undefined;

            return (
              <div
                key={block.blockId}
                data-hebamme-spot={openViewer?.blockId === block.blockId ? 'wb-open-block' : undefined}
                className="rounded-2xl border border-black/10 dark:border-white/10 bg-[#F8F9FA] dark:bg-[#131314] p-4 space-y-2.5"
              >
                {/* Block Header */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="rounded-lg bg-black/6 dark:bg-white/10 px-2 py-0.5 font-mono text-[11px] font-bold text-[#1F1F1F] dark:text-[#E3E3E3] tabular-nums">
                      #{block.blockId}
                    </span>
                    <span className="font-mono text-xs sm:text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] truncate">
                      {block.title}
                    </span>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[10px] font-semibold tracking-wide ${
                        block.blockType === 'WORK_LOG'
                          ? 'border border-amber-500/35 bg-amber-500/12 text-amber-800 dark:text-amber-300'
                          : 'border border-[var(--lumina-accent)]/30 bg-[var(--lumina-accent-soft)]/50 text-[var(--lumina-accent-text)]'
                      }`}
                    >
                      {block.blockType}
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] text-[#5F6368] dark:text-[#9AA0A6] tabular-nums">
                    <Clock className="w-3 h-3" />
                    {new Date(block.createdAt).toLocaleString(locale, {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })}
                  </span>
                
                    <button type="button" onClick={() => openWbDeleteModalForRange(block.blockId, block.blockId)} className="ml-1 p-1 rounded-lg text-[#5F6368] dark:text-[#9AA0A6] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 transition-colors" title={t('memoryInspector.ui.deleteRange')}><Trash2 className="w-3.5 h-3.5" /></button></div>

                {/* Stenogram Summary */}
                <div className="rounded-xl bg-white dark:bg-[#1E1F20] border border-black/8 dark:border-white/8 px-3.5 py-2.5 text-xs text-[#2E3136] dark:text-[#D5D7DA] space-y-1">
                  {block.summary
                    .split(/\r?\n/)
                    .map((ln, idx) => renderHighlightedSummaryLine(ln, idx))}
                </div>

                {/* Clickable Source-Index Badges + Sibling Version Backups */}
                {(linkedRecords.length > 0 || siblingVersions.length > 0) && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    {linkedRecords.map((src) => {
                      const isSelected =
                        openViewer?.blockId === block.blockId &&
                        openViewer?.sourceId === src.sourceId;
                      return (
                        <button
                          key={src.sourceId}
                          type="button"
                          onClick={() => {
                            setConfirmRestoreSourceId(null);
                            setOpenViewer(
                              isSelected
                                ? null
                                : { blockId: block.blockId, sourceId: src.sourceId }
                            );
                          }}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-mono transition-colors ${
                            isSelected
                              ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] shadow-xs'
                              : 'border-black/12 dark:border-white/14 bg-white dark:bg-[#1E1F20] text-[#1F1F1F] dark:text-[#E3E3E3] hover:border-[var(--lumina-accent)]'
                          }`}
                        >
                          <span>
                            📄 {src.sourceId}: {src.filePath} [v{src.version} •{' '}
                            {src.isLatest ? t('wbTab.ui.latest') : t('wbTab.ui.backup')}]
                          </span>
                        </button>
                      );
                    })}

                    {siblingVersions.map((ver) => {
                      const isSelected =
                        openViewer?.blockId === block.blockId &&
                        openViewer?.sourceId === ver.sourceId;
                      return (
                        <button
                          key={ver.sourceId}
                          type="button"
                          onClick={() => {
                            setConfirmRestoreSourceId(null);
                            setOpenViewer(
                              isSelected
                                ? null
                                : { blockId: block.blockId, sourceId: ver.sourceId }
                            );
                          }}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-mono transition-colors ${
                            isSelected
                              ? 'border-amber-500 bg-amber-500 text-[#111]'
                              : 'border-amber-500/30 bg-amber-500/8 text-amber-800 dark:text-amber-300 hover:bg-amber-500/18'
                          }`}
                          title={t('wbTab.ui.openArchivedVersion', { v1: ver.sourceId })}
                        >
                          <History className="w-3 h-3 shrink-0" />
                          <span>
                            🕒 v{ver.version} ({ver.isLatest ? t('wbTab.ui.latest') : t('wbTab.ui.backup')})
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Expanded Inline Code Viewer */}
                {activeViewerSource && (
                  <div data-hebamme-spot="wb-timemachine" className="rounded-2xl">
                    {renderSourceViewer(block, activeViewerSource)}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      {showWbDeleteModal && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
          onClick={() => setShowWbDeleteModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="max-w-md w-full rounded-3xl bg-white dark:bg-[#1E1F20] p-6 shadow-2xl border border-black/10 dark:border-white/10 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-10 h-10 rounded-full bg-rose-500/12 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <h3 className="font-display text-base font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] leading-snug pt-0.5">
                  {selectedWbBlocks.length === 1
                    ? t('wbTab.confirmDeleteTitleOne')
                    : t('wbTab.confirmDeleteTitleMany', { count: selectedWbBlocks.length })}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowWbDeleteModal(false)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-full hover:bg-black/6 dark:hover:bg-white/8 text-[#444746] dark:text-[#C4C7C5] shrink-0"
                aria-label={t('common.close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs leading-relaxed text-[#5F6368] dark:text-[#9AA0A6]">
              {t('wbTab.confirmDeleteBody', {
                from: clampedWbFrom,
                to: clampedWbTo,
                count: selectedWbBlocks.length,
                untouched: untouchedWbBlocksCount,
              })}
            </p>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3]">
                {t('memoryInspector.ui.pleaseTypeDeleteTo')}
              </label>
              <input
                type="text"
                autoFocus
                value={wbDeleteConfirmInput}
                onChange={(e) => setWbDeleteConfirmInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && isWbDeleteConfirmed) void handleConfirmDeleteWbRange();
                  else if (e.key === 'Escape') setShowWbDeleteModal(false);
                }}
                placeholder={wbDeleteConfirmWord}
                className="w-full min-h-[42px] rounded-xl border-2 border-rose-500/45 bg-white dark:bg-[#131314] px-3 py-2 text-sm font-mono text-[#1F1F1F] dark:text-[#E3E3E3] placeholder:text-[#5F6368]/60 dark:placeholder:text-[#9AA0A6]/60 focus:outline-none focus:border-rose-500"
              />
            </div>
            <div className="space-y-2">
              <button
                type="button"
                disabled={wbDeleteBackupBusy}
                onClick={() => void handleBackupWbBeforeDelete()}
                className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#282A2C] hover:bg-black/5 dark:hover:bg-white/8 px-3.5 py-2 text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] transition-colors disabled:opacity-50"
              >
                {wbDeleteBackupBusy ? <Loader2 className="w-4 h-4 animate-spin shrink-0" /> : <Download className="w-4 h-4 shrink-0" />}
                <span>{t('wbTab.backupDbBeforeDelete')}</span>
              </button>
              {wbDeleteBackupFeedback && (
                <div className={`rounded-xl px-3 py-2 text-[11px] leading-relaxed ${wbDeleteBackupFeedback.ok ? 'bg-emerald-500/12 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300' : 'bg-rose-500/12 border border-rose-500/20 text-rose-700 dark:text-rose-300'}`}>
                  {wbDeleteBackupFeedback.message}
                </div>
              )}
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowWbDeleteModal(false)}
                className="min-h-[40px] rounded-xl px-4 py-2 text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/6 transition-colors"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                disabled={!isWbDeleteConfirmed || wbDeletingBusy}
                onClick={() => void handleConfirmDeleteWbRange()}
                className="min-h-[40px] rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-4 py-2 text-xs font-semibold transition-colors disabled:bg-rose-300 dark:disabled:bg-rose-900/50 disabled:text-white/85 disabled:cursor-not-allowed"
              >
                {selectedWbBlocks.length === 1
                  ? t('memoryInspector.confirmDeleteRangeBtnOne')
                  : t('memoryInspector.confirmDeleteRangeBtnMany', { count: selectedWbBlocks.length })}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};