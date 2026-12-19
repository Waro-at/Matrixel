import React, { useCallback, useEffect, useState } from 'react';
import { ArrowDownToLine, Check, File as FileIcon, Folder, RefreshCw } from 'lucide-react';
import {
  defaultFileManagerClient,
  formatHumanBytes,
} from './fileManagerClient';

export interface LinuxDownloadsBrueckePanelProps {
  targetHomeDir: string;
  pickerMode?: 'openFile' | 'saveFile' | 'pickFolder' | null;
  onImportedToHome: (importedRelPath: string, destDir: string) => void;
  onNotice: (msg: string) => void;
}

export const LinuxDownloadsBrueckePanel: React.FC<LinuxDownloadsBrueckePanelProps> = ({
  targetHomeDir,
  pickerMode,
  onImportedToHome,
  onNotice,
}) => {
  const [entries, setEntries] = useState<
    Array<{ name: string; isDir: boolean; sizeBytes: number; mtimeMs: number; ext: string }>
  >([]);
  const [loading, setLoading] = useState(false);
  const [busyName, setBusyName] = useState<string | null>(null);

  const zielZimmer =
    targetHomeDir && targetHomeDir !== 'Papierkorb' ? targetHomeDir : 'Dokumente';

  const lade = useCallback(async () => {
    setLoading(true);
    try {
      const r = await defaultFileManagerClient.listLinuxDownloads();
      if (r.ok) setEntries(r.entries || []);
      else onNotice(r.error || '~/Downloads konnte nicht gelesen werden.');
    } catch {
      onNotice('~/Downloads ist aktuell nicht erreichbar.');
    } finally {
      setLoading(false);
    }
  }, [onNotice]);

  useEffect(() => {
    void lade();
  }, [lade]);

  const importiere = async (name: string) => {
    setBusyName(name);
    try {
      const r = await defaultFileManagerClient.importLinuxDownload(name, zielZimmer);
      if (r.ok && r.importedRelPath) {
        onNotice(`📥 „${name}“ sicher nach ~/Matrixel-Heimat/${r.importedRelPath} geholt!`);
        onImportedToHome(r.importedRelPath, zielZimmer);
      } else {
        onNotice(r.error || 'Import aus ~/Downloads fehlgeschlagen.');
      }
    } finally {
      setBusyName(null);
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col mt-2">
      <div className="mx-ui-subcard px-3 py-2 mb-2 flex items-center justify-between gap-2 text-xs">
        <div className="min-w-0">
          <div className="font-bold truncate">📥 Linux-Downloads (~/Downloads)</div>
          <div className="text-[10px] mx-ui-muted truncate">
            Sichere Einbahn-Brücke · Klick holt die Datei nach{' '}
            <span className="font-mono">~/Matrixel-Heimat/{zielZimmer}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void lade()}
          className="mx-ui-btn p-1.5 rounded-lg shrink-0 cursor-pointer"
          title="Neu laden"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto space-y-1 pr-0.5">
        {entries.length === 0 && !loading ? (
          <div className="py-8 text-center text-xs mx-ui-muted">
            Keine Dateien in ~/Downloads gefunden.
          </div>
        ) : (
          entries.map((item) => (
            <div
              key={item.name}
              className="mx-ui-card px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs"
            >
              <div className="min-w-0 flex items-center gap-2">
                {item.isDir ? (
                  <Folder className="w-4 h-4 text-[var(--lumina-accent)] shrink-0" />
                ) : (
                  <FileIcon className="w-4 h-4 mx-ui-muted shrink-0" />
                )}
                <div className="min-w-0">
                  <div className="font-semibold truncate">{item.name}</div>
                  <div className="text-[10px] mx-ui-muted">
                    {item.isDir ? 'Ordner' : formatHumanBytes(item.sizeBytes)}
                  </div>
                </div>
              </div>

              <button
                type="button"
                disabled={busyName === item.name}
                onClick={() => void importiere(item.name)}
                className="mx-ui-btn-primary inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold shrink-0 cursor-pointer disabled:opacity-50"
              >
                {pickerMode === 'openFile' && !item.isDir ? (
                  <>
                    <Check className="w-3 h-3" />
                    <span>Übernehmen & Öffnen</span>
                  </>
                ) : (
                  <>
                    <ArrowDownToLine className="w-3 h-3" />
                    <span>Nach {zielZimmer.split('/').pop()}</span>
                  </>
                )}
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
