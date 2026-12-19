import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ExternalLink, FolderOpen, X } from 'lucide-react';
import { dispatchOpenOsDateimanager } from '../../apps/dateimanager/DateimanagerDockApp';
import {
  defaultOsSpeicherortSpeicher,
  type MatrixelSpeicherortTyp,
} from '../../core/os/storage/OsSpeicherortSpeicher';
import {
  defaultFileManagerClient,
  type MatrixelFileItem,
} from './fileManagerClient';
import { SidebarFileManagerPane } from './SidebarFileManagerPane';

export type MxDateiDialogModus = 'openFile' | 'saveFile' | 'pickFolder';

export interface MxOpenFileOptions {
  title?: string;
  initialDir?: string;
  acceptExtensions?: string[];
  forAi?: boolean;
  allowExternalImport?: boolean;
}

export interface MxOpenFileResult {
  file: File;
  relPath: string;
}

export interface MxSaveFileOptions {
  title?: string;
  initialDir?: string;
  defaultFileName: string;
}

export interface MxSaveFileResult {
  dir: string;
  fileName: string;
  relPath: string;
}

export interface MxPickFolderOptions {
  title?: string;
  initialDir?: string;
}

interface PendingDialogJob {
  mode: MxDateiDialogModus;
  title: string;
  initialDir: string;
  defaultFileName?: string;
  acceptExtensions?: string[];
  forAi?: boolean;
  resolve: (val: unknown) => void;
}

class MxDateiDialogService {
  private listener: ((job: PendingDialogJob | null) => void) | null = null;
  private activeJob: PendingDialogJob | null = null;

  public bindHost(fn: ((job: PendingDialogJob | null) => void) | null): void {
    this.listener = fn;
    if (fn && this.activeJob) fn(this.activeJob);
  }

  private enqueue<T>(job: Omit<PendingDialogJob, 'resolve'>): Promise<T | null> {
    if (this.activeJob) this.activeJob.resolve(null);
    return new Promise<T | null>((resolve) => {
      this.activeJob = { ...job, resolve: (val) => resolve((val as T) ?? null) };
      this.listener?.(this.activeJob);
    });
  }

  public closeCurrent(result: unknown = null): void {
    const job = this.activeJob;
    this.activeJob = null;
    this.listener?.(null);
    if (job) job.resolve(result);
  }

  public openFile(opts: MxOpenFileOptions = {}): Promise<MxOpenFileResult | null> {
    return this.enqueue<MxOpenFileResult>({
      mode: 'openFile',
      title: opts.title || 'Datei im Matrixel-Dateimanager öffnen',
      initialDir: opts.initialDir ?? '',
      acceptExtensions: opts.acceptExtensions,
      forAi: Boolean(opts.forAi),
    });
  }

  public saveFile(opts: MxSaveFileOptions): Promise<MxSaveFileResult | null> {
    return this.enqueue<MxSaveFileResult>({
      mode: 'saveFile',
      title: opts.title || 'In Matrixel-Heimat speichern unter…',
      initialDir: opts.initialDir ?? 'Dokumente',
      defaultFileName: opts.defaultFileName,
    });
  }

  public pickFolder(opts: MxPickFolderOptions = {}): Promise<string | null> {
    return this.enqueue<string>({
      mode: 'pickFolder',
      title: opts.title || 'Zielordner im Matrixel-Dateimanager wählen',
      initialDir: opts.initialDir ?? '',
    });
  }
}

export const defaultMxDateiDialog = new MxDateiDialogService();

export const MxDateiDialogHost: React.FC = () => {
  const [job, setJob] = useState<PendingDialogJob | null>(null);
  const [currentDir, setCurrentDir] = useState('');
  const [selectedItem, setSelectedItem] = useState<MatrixelFileItem | null>(null);
  const [fileNameDraft, setFileNameDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    defaultMxDateiDialog.bindHost((nextJob) => {
      setJob(nextJob);
      if (nextJob) {
        setCurrentDir(nextJob.initialDir || '');
        setSelectedItem(null);
        setFileNameDraft(nextJob.defaultFileName || '');
        setErrorMsg(null);
        setBusy(false);
      }
    });
    return () => defaultMxDateiDialog.bindHost(null);
  }, []);

  useEffect(() => {
    if (!job) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') defaultMxDateiDialog.closeCurrent(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [job]);

  const confirmOpenRelPath = useCallback(
    async (relPath: string) => {
      if (!job) return;
      setBusy(true);
      setErrorMsg(null);
      try {
        const res = await defaultFileManagerClient.readAsBrowserFile(relPath, Boolean(job.forAi));
        if (!res.ok || !res.file) {
          setErrorMsg(res.error || 'Datei konnte nicht geöffnet werden.');
          setBusy(false);
          return;
        }
        defaultMxDateiDialog.closeCurrent({
          file: res.file,
          relPath: res.relPath || relPath,
        } satisfies MxOpenFileResult);
      } catch {
        setErrorMsg('Datei konnte nicht gelesen werden.');
        setBusy(false);
      }
    },
    [job]
  );

  if (!job) return null;

  const handleConfirmPrimary = async () => {
    if (job.mode === 'pickFolder') {
      if (currentDir === 'Papierkorb') {
        setErrorMsg('Papierkorb kann nicht als Speicherort gewählt werden.');
        return;
      }
      defaultMxDateiDialog.closeCurrent(currentDir || 'Dokumente');
      return;
    }

    if (job.mode === 'saveFile') {
      const cleanName = fileNameDraft.trim().replace(/[\\/]+/g, '-');
      if (!cleanName) {
        setErrorMsg('Bitte einen Dateinamen eingeben.');
        return;
      }
      const targetDir = currentDir && currentDir !== 'Papierkorb' ? currentDir : 'Dokumente';
      const relPath = targetDir ? `${targetDir}/${cleanName}` : cleanName;
      defaultMxDateiDialog.closeCurrent({
        dir: targetDir,
        fileName: cleanName,
        relPath,
      } satisfies MxSaveFileResult);
      return;
    }

    if (selectedItem && !selectedItem.isDir) {
      await confirmOpenRelPath(selectedItem.relPath);
    }
  };

  return createPortal(
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) defaultMxDateiDialog.closeCurrent(null);
      }}
      className="fixed inset-0 z-[10040] flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-5"
    >
      <div className="mx-ui-modal w-full max-w-4xl h-[82vh] max-h-[760px] flex flex-col rounded-3xl shadow-2xl overflow-hidden">
        {/* Kopfzeile im Matrixel-Design + 1-Klick Ausdocken ins echte Dock-Fenster */}
        <div className="px-4 py-3 border-b border-[var(--mx-divider-color,rgba(128,128,128,0.2))] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-base">📁</span>
            <div className="min-w-0">
              <div className="text-sm font-extrabold truncate">{job.title}</div>
              <div className="text-[11px] mx-ui-muted truncate">
                Matrixel-Dateimanager · ~/Matrixel-Heimat/{currentDir}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                const dir = currentDir;
                defaultMxDateiDialog.closeCurrent(null);
                dispatchOpenOsDateimanager(dir, true);
              }}
              title="Diesen Ordner als eigenständiges, anheftbares Dock-Fenster öffnen"
              className="mx-ui-btn inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5 text-[var(--lumina-accent)]" />
              <span className="hidden sm:inline">Als Fenster öffnen</span>
            </button>

            <button
              type="button"
              onClick={() => defaultMxDateiDialog.closeCurrent(null)}
              className="mx-ui-btn w-8 h-8 rounded-full flex items-center justify-center cursor-pointer"
              title="Schließen (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Eingebetteter vollwertiger Matrixel-Dateimanager (Schnell-Orte, 3 Ansichten, Linux-Downloads, QuickLook, +Ordner) */}
        <div className="flex-1 min-h-0 flex flex-col pt-1 overflow-hidden">
          <SidebarFileManagerPane
            key={`${job.mode}::${job.initialDir}`}
            initialRelPath={job.initialDir}
            allowSplitView={false}
            pickerConfig={{
              mode: job.mode,
              acceptExtensions: job.acceptExtensions,
              forAi: job.forAi,
              onCurrentDirChange: (dir) => setCurrentDir(dir),
              onSelectFile: (item) => {
                setSelectedItem(item);
                if (item && !item.isDir && job.mode === 'saveFile') {
                  setFileNameDraft(item.name);
                }
              },
              onConfirmFile: (item) => {
                if (!item.isDir) void confirmOpenRelPath(item.relPath);
              },
              onConfirmImportedRelPath: (relPath) => {
                void confirmOpenRelPath(relPath);
              },
            }}
          />
        </div>

        {errorMsg && (
          <div className="px-4 py-2 text-xs font-semibold text-rose-500 bg-rose-500/10 border-t border-rose-500/25 shrink-0">
            {errorMsg}
          </div>
        )}

        {/* Fußleiste für Speichern / Öffnen / Ordner wählen */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-t border-[var(--mx-divider-color,rgba(128,128,128,0.2))] shrink-0">
          {job.mode === 'saveFile' ? (
            <div className="flex-1 min-w-[200px] flex items-center gap-2">
              <span className="text-xs font-semibold mx-ui-muted shrink-0">Dateiname:</span>
              <input
                type="text"
                value={fileNameDraft}
                onChange={(e) => setFileNameDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleConfirmPrimary();
                  }
                }}
                placeholder="Dateiname…"
                className="mx-ui-input flex-1 px-3 py-1.5 rounded-xl text-xs"
              />
            </div>
          ) : (
            <div className="text-xs mx-ui-muted truncate">
              {job.mode === 'openFile' && selectedItem
                ? `Ausgewählt: ~/Matrixel-Heimat/${selectedItem.relPath}`
                : `Ordner: ~/Matrixel-Heimat/${currentDir || ''}`}
            </div>
          )}

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => defaultMxDateiDialog.closeCurrent(null)}
              className="mx-ui-btn px-3.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer"
            >
              Abbrechen
            </button>
            <button
              type="button"
              disabled={busy || (job.mode === 'openFile' && !selectedItem)}
              onClick={() => void handleConfirmPrimary()}
              className="mx-ui-btn-primary px-4 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              <Check className="w-3.5 h-3.5" />
              <span>
                {job.mode === 'pickFolder'
                  ? 'Diesen Ordner wählen'
                  : job.mode === 'saveFile'
                  ? 'Hier speichern'
                  : 'Öffnen'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

export const MxSpeicherortPille: React.FC<{
  typ: MatrixelSpeicherortTyp;
  compact?: boolean;
  className?: string;
}> = ({ typ, compact = false, className = '' }) => {
  const [ordner, setOrdner] = useState(() => defaultOsSpeicherortSpeicher.gibOrdner(typ));

  useEffect(() => {
    setOrdner(defaultOsSpeicherortSpeicher.gibOrdner(typ));
    return defaultOsSpeicherortSpeicher.abonniere((st) => setOrdner(st[typ]));
  }, [typ]);

  const handlePick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const label =
      typ === 'atelier'
        ? 'Speicherort für Atelier-Bilder wählen'
        : typ === 'screenshots'
        ? 'Speicherort für Screenshots wählen'
        : 'Speicherort für Dokumente wählen';
    const picked = await defaultMxDateiDialog.pickFolder({ title: label, initialDir: ordner });
    if (picked) defaultOsSpeicherortSpeicher.setzeOrdner(typ, picked);
  };

  return (
    <button
      type="button"
      onClick={(e) => void handlePick(e)}
      title={`Aktueller Speicherort: ~/Matrixel-Heimat/${ordner} — Klicken zum Ändern`}
      className={`inline-flex items-center gap-1 rounded-lg border border-black/10 dark:border-white/15 px-2 py-0.5 text-[11px] font-medium hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer ${className}`}
    >
      <FolderOpen className="w-3 h-3 text-[var(--lumina-accent)] shrink-0" />
      <span className="truncate max-w-[140px]">{compact ? ordner : `📂 ${ordner}`}</span>
    </button>
  );
};
