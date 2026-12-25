import React, { useMemo, useState } from 'react';
import { Palette, X } from 'lucide-react';
import { mappenVerwaltung } from '../../modules/skizzenatelier/MappenVerwaltung';
import { leinwandZeichenEngine } from '../../modules/skizzenatelier/LeinwandZeichenEngine';
import type { SkizzenBlatt } from '../../modules/skizzenatelier/SkizzenModelle';

export interface TodoSkizzenBlattPickerModalProps {
  onSelectSketchFile: (file: File) => void;
  onClose: () => void;
}

export const TodoSkizzenBlattPickerModal: React.FC<TodoSkizzenBlattPickerModalProps> = ({
  onSelectSketchFile,
  onClose,
}) => {
  const store = useMemo(() => mappenVerwaltung.laden(), []);
  const [selectedFolderId, setSelectedFolderId] = useState<string>(() => store.activeFolderId || store.folders[0]?.id || '');
  const [busyId, setBusyId] = useState<string | null>(null);

  const pagesInFolder = useMemo(
    () =>
      store.pages
        .filter((p) => !selectedFolderId || p.folderId === selectedFolderId)
        .slice()
        .sort((a, b) => b.updatedAt - a.updatedAt),
    [store.pages, selectedFolderId]
  );

  const exportiereBlattAlsDatei = (blatt: SkizzenBlatt) => {
    setBusyId(blatt.id);
    const renderFertig = (bgImg: HTMLImageElement | null) => {
      const exp = leinwandZeichenEngine.erstelleVollbildExportLeinwand({
        baseWidth: 1100,
        baseHeight: 720,
        elements: blatt.elements || [],
        bgImage: bgImg,
        bgLayout: blatt.bgLayout || null,
        paperMood: blatt.paperMood || 'ivory',
      });
      if (!exp) {
        setBusyId(null);
        return;
      }
      exp.toBlob(
        (blob) => {
          setBusyId(null);
          if (!blob) return;
          const cleanTitle = (blatt.title || 'Skizze').replace(/[^a-z0-9äöüß_-]+/gi, '_');
          const file = new File([blob], `${cleanTitle}.webp`, { type: 'image/webp' });
          onSelectSketchFile(file);
          onClose();
        },
        'image/webp',
        0.86
      );
    };

    if (blatt.bgDataUrl) {
      const img = new Image();
      img.onload = () => renderFertig(img);
      img.onerror = () => renderFertig(null);
      img.src = blatt.bgDataUrl;
    } else {
      renderFertig(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="mx-card w-full max-w-2xl max-h-[82vh] flex flex-col rounded-3xl bg-[var(--lumina-surface)] border border-[var(--lumina-border)] shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--lumina-border)]">
          <div className="flex items-center gap-2">
            <Palette className="w-4 h-4 text-[var(--lumina-accent)]" />
            <h3 className="text-sm font-bold text-[var(--lumina-text)]">
              Zeichnung aus dem Skizzenbrett anhängen
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="mx-ui-btn w-7 h-7 rounded-full flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 px-5 py-2.5 border-b border-[var(--lumina-border)]/60 bg-[var(--lumina-bg)]/40">
          {store.folders.map((fld) => {
            const active = fld.id === selectedFolderId;
            return (
              <button
                key={fld.id}
                type="button"
                onClick={() => setSelectedFolderId(fld.id)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                  active
                    ? 'bg-[var(--lumina-accent)] text-white'
                    : 'bg-[var(--lumina-surface)] text-[var(--lumina-text-muted)] hover:text-[var(--lumina-text)]'
                }`}
              >
                {fld.name}
              </button>
            );
          })}
        </div>

        <div className="p-4 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-3">
          {pagesInFolder.length === 0 ? (
            <p className="col-span-full text-center text-xs text-[var(--lumina-text-muted)] py-8">
              In dieser Mappe liegt noch kein Blatt.
            </p>
          ) : (
            pagesInFolder.map((pg) => (
              <button
                key={pg.id}
                type="button"
                disabled={busyId === pg.id}
                onClick={() => exportiereBlattAlsDatei(pg)}
                className="group flex flex-col rounded-2xl border border-[var(--lumina-border)] bg-[var(--lumina-bg)] overflow-hidden text-left hover:border-[var(--lumina-accent)] transition cursor-pointer"
              >
                <div className="h-28 w-full bg-black/5 flex items-center justify-center overflow-hidden">
                  {pg.previewDataUrl ? (
                    <img src={pg.previewDataUrl} alt={pg.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                  ) : (
                    <span className="text-xs text-[var(--lumina-text-muted)]">🎨 {pg.elements.length} Elemente</span>
                  )}
                </div>
                <div className="px-3 py-2">
                  <div className="text-xs font-bold text-[var(--lumina-text)] truncate">{pg.title}</div>
                  <div className="text-[10px] text-[var(--lumina-text-muted)]">
                    {new Date(pg.updatedAt).toLocaleDateString('de-AT')}
                  </div>
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

import { MATRIXEL_FILE_DND_MIME } from '../../apps/universalVorschau/UniversalVorschauDockApp';
import { defaultFileManagerClient } from '../../modules/fileManager/fileManagerClient';
import { NotesBoardActionReceiptBus } from '../../services/notes/NotesBoardActionReceiptBus';

export function hatTodoBildDropDaten(dt: DataTransfer): boolean {
  return dt.types.includes('Files') || dt.types.includes(MATRIXEL_FILE_DND_MIME);
}

export function verarbeiteTodoBildDrop(dt: DataTransfer, onFile: (f: File) => void): boolean {
  if (dt.types.includes(MATRIXEL_FILE_DND_MIME)) {
    try {
      const parsed = JSON.parse(dt.getData(MATRIXEL_FILE_DND_MIME)) as { relPath?: string };
      if (parsed?.relPath) {
        void defaultFileManagerClient.readAsBrowserFile(parsed.relPath, false).then((r) => {
          if (r.ok && r.file && NotesBoardActionReceiptBus.isLikelyImageFile(r.file)) onFile(r.file);
        });
        return true;
      }
    } catch {}
  }
  const imgFiles = Array.from(dt.files ?? []).filter((f) => NotesBoardActionReceiptBus.isLikelyImageFile(f));
  if (imgFiles.length > 0) {
    imgFiles.forEach(onFile);
    return true;
  }
  return false;
}
