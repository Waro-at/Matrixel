import React, { useRef } from 'react';
import {
  ArrowLeft,
  ArrowUpDown,
  FilePlus2,
  FolderPlus,
  Home,
  Lock,
  Trash2,
  Upload,
} from 'lucide-react';
import type { DirectoryListingResponse } from './fileManagerClient';
import type { DateiSortierModus } from './DateiKontextMenue';

export interface HeimatOrdnerKopfLeisteProps {
  currentDir: string;
  parentDir: string;
  isTrashDir: boolean;
  listing: DirectoryListingResponse | null;
  sortModus: DateiSortierModus;
  createKind: 'folder' | 'note' | null;
  draftName: string;
  confirmEmptyTrash: boolean;
  onLoadDir: (dir: string) => void;
  onCycleSort: () => void;
  onToggleZeroTrust: () => void;
  onSetCreateKind: (kind: 'folder' | 'note' | null) => void;
  onSetDraftName: (val: string) => void;
  onCreateSubmit: () => void;
  onUploadFile: (file: File) => void;
  onSetConfirmEmptyTrash: (val: boolean) => void;
  onEmptyTrash: () => void;
}

export const HeimatOrdnerKopfLeiste: React.FC<HeimatOrdnerKopfLeisteProps> = ({
  currentDir,
  parentDir,
  isTrashDir,
  listing,
  sortModus,
  createKind,
  draftName,
  confirmEmptyTrash,
  onLoadDir,
  onCycleSort,
  onToggleZeroTrust,
  onSetCreateKind,
  onSetDraftName,
  onCreateSubmit,
  onUploadFile,
  onSetConfirmEmptyTrash,
  onEmptyTrash,
}) => {
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <div className="rounded-2xl border border-black/8 dark:border-white/10 bg-black/[0.025] dark:bg-white/[0.03] p-2.5 space-y-2 shrink-0">
      <div className="flex items-center justify-between gap-1.5">
        <button
          type="button"
          onClick={() => onLoadDir('')}
          title={listing?.resolvedHomePath || '~/Matrixel-Heimat'}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1F1F1F] dark:text-[#F1F5F9] hover:text-[var(--lumina-accent)] truncate"
        >
          <Home className="w-3.5 h-3.5 text-[var(--lumina-accent)] shrink-0" />
          <span className="font-mono truncate">
            {listing?.homePathInput || '~/Matrixel-Heimat'}
          </span>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onCycleSort}
            title="Sortierung wechseln (Name → Datum → Größe)"
            className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold border border-black/10 dark:border-white/15 text-[#64748B] dark:text-[#94A3B8] hover:border-[var(--lumina-accent)]"
          >
            <ArrowUpDown className="w-2.5 h-2.5" />
            <span>
              {sortModus === 'name' ? 'A–Z' : sortModus === 'datum' ? 'Datum' : 'Größe'}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleZeroTrust}
            title="1-Klick-Hauptschloss: Alle Ordner sofort mit 🔒 sperren oder öffnen"
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold border transition-all ${
              listing?.defaultPolicy === 'zero-trust'
                ? 'bg-amber-500/25 border-amber-500/60 text-amber-800 dark:text-amber-300 shadow-[0_0_10px_rgba(245,158,11,0.28)]'
                : 'border-black/10 dark:border-white/15 text-[#64748B] dark:text-[#94A3B8] hover:border-amber-500/45'
            }`}
          >
            <Lock className="w-2.5 h-2.5" />
            <span>{listing?.defaultPolicy === 'zero-trust' ? 'Alle 🔒' : 'Garten'}</span>
          </button>

          <button
            type="button"
            onClick={() => onLoadDir('Papierkorb')}
            title="Papierkorb öffnen"
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold border transition-colors ${
              isTrashDir
                ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-text,var(--lumina-accent))]'
                : 'border-black/10 dark:border-white/15 text-[#64748B] dark:text-[#94A3B8]'
            }`}
          >
            <Trash2 className="w-2.5 h-2.5" />
            <span>{listing?.trashCount ?? 0}</span>
          </button>
        </div>
      </div>

      {currentDir && (
        <div className="flex items-center gap-1.5 pt-0.5">
          <button
            type="button"
            onClick={() => onLoadDir(parentDir)}
            className="inline-flex items-center gap-1 rounded-lg bg-black/[0.05] dark:bg-white/[0.08] px-2 py-1 text-[11px] font-semibold text-[#1F1F1F] dark:text-white hover:opacity-85 shrink-0"
          >
            <ArrowLeft className="w-3 h-3" />
            <span>Zurück</span>
          </button>
          <span className="text-[11px] font-mono text-[#64748B] dark:text-[#94A3B8] truncate">
            /{currentDir}
          </span>
        </div>
      )}

      {!isTrashDir ? (
        <div className="grid grid-cols-3 gap-1.5 pt-0.5">
          <button
            type="button"
            onClick={() => {
              onSetCreateKind(createKind === 'folder' ? null : 'folder');
              onSetDraftName('');
            }}
            className="inline-flex items-center justify-center gap-1 rounded-xl border border-black/10 dark:border-white/12 bg-white/70 dark:bg-white/[0.05] py-1.5 text-[11px] font-semibold text-[#1F1F1F] dark:text-[#E2E8F0] hover:border-[var(--lumina-accent)]"
          >
            <FolderPlus className="w-3.5 h-3.5 text-[var(--lumina-accent)]" />
            <span>Ordner</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onSetCreateKind(createKind === 'note' ? null : 'note');
              onSetDraftName('');
            }}
            className="inline-flex items-center justify-center gap-1 rounded-xl border border-black/10 dark:border-white/12 bg-white/70 dark:bg-white/[0.05] py-1.5 text-[11px] font-semibold text-[#1F1F1F] dark:text-[#E2E8F0] hover:border-[var(--lumina-accent)]"
          >
            <FilePlus2 className="w-3.5 h-3.5 text-[var(--lumina-accent)]" />
            <span>Notiz</span>
          </button>
          <button
            type="button"
            onClick={() => uploadInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-1 rounded-xl border border-black/10 dark:border-white/12 bg-white/70 dark:bg-white/[0.05] py-1.5 text-[11px] font-semibold text-[#1F1F1F] dark:text-[#E2E8F0] hover:border-[var(--lumina-accent)]"
          >
            <Upload className="w-3.5 h-3.5 text-[var(--lumina-accent)]" />
            <span>Datei</span>
          </button>
          <input
            ref={uploadInputRef}
            type="file"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.currentTarget.value = '';
              if (f) onUploadFile(f);
            }}
          />
        </div>
      ) : (
        (listing?.entries.length ?? 0) > 0 && (
          <div className="pt-0.5">
            {!confirmEmptyTrash ? (
              <button
                type="button"
                onClick={() => onSetConfirmEmptyTrash(true)}
                className="w-full rounded-xl border border-rose-500/35 bg-rose-500/12 py-1.5 text-[11px] font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-500/20"
              >
                🗑️ Papierkorb endgültig leeren…
              </button>
            ) : (
              <div className="flex items-center justify-between gap-1.5 rounded-xl border border-rose-500/50 bg-rose-500/15 px-2.5 py-1.5 text-[11px]">
                <span className="font-semibold text-rose-800 dark:text-rose-200">
                  Endgültig löschen?
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={onEmptyTrash}
                    className="rounded-lg bg-rose-600 px-2 py-0.5 text-white font-bold"
                  >
                    Ja
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetConfirmEmptyTrash(false)}
                    className="rounded-lg bg-black/10 dark:bg-white/15 px-2 py-0.5"
                  >
                    Nein
                  </button>
                </div>
              </div>
            )}
          </div>
        )
      )}

      {createKind && (
        <div className="flex items-center gap-1.5 pt-1">
          <input
            type="text"
            autoFocus
            value={draftName}
            onChange={(e) => onSetDraftName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onCreateSubmit();
              if (e.key === 'Escape') onSetCreateKind(null);
            }}
            placeholder={createKind === 'folder' ? 'Neuer Ordnername…' : 'Notizname.md…'}
            className="flex-1 min-w-0 rounded-xl border border-black/15 dark:border-white/15 bg-white dark:bg-black/40 px-2.5 py-1.5 text-xs text-[#1F1F1F] dark:text-white outline-none focus:border-[var(--lumina-accent)]"
          />
          <button
            type="button"
            onClick={onCreateSubmit}
            className="rounded-xl bg-[var(--lumina-accent)] px-3 py-1.5 text-xs font-semibold text-white"
          >
            OK
          </button>
        </div>
      )}
    </div>
  );
};
