import React from 'react';
import {
  ArrowLeft,
  ClipboardPaste,
  Columns2,
  Download,
  FilePlus2,
  FolderPlus,
  LayoutGrid,
  List,
  Lock,
  Rows3,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext';
import type { DateiSortierModus } from './DateiKontextMenue';
import type { DateiClipboardEintrag } from './DateiZwischenablage';
import type { DirectoryListingResponse } from './fileManagerClient';

export type DateiAnsichtModus = 'liste' | 'kacheln' | 'kompakt';

export interface HeimatOrdnerKopfLeisteProps {
  currentDir: string;
  parentDir: string;
  isTrashDir: boolean;
  showingLinuxDownloads?: boolean;
  listing: DirectoryListingResponse | null;
  ansichtModus: DateiAnsichtModus;
  sortModus: DateiSortierModus;
  suchFilter?: string;
  onSetSuchFilter?: (val: string) => void;
  splitAktiv?: boolean;
  onToggleSplit?: () => void;
  clipboardItem?: DateiClipboardEintrag | null;
  onPasteClipboard?: () => void;
  onClearClipboard?: () => void;
  isPinnedCurrentDir?: boolean;
  onTogglePinCurrentDir?: () => void;
  createKind: 'folder' | 'note' | null;
  draftName: string;
  confirmEmptyTrash: boolean;
  onLoadDir: (dir: string) => void;
  onOpenLinuxDownloads?: () => void;
  onCycleAnsicht: () => void;
  onCycleSort: () => void;
  onToggleZeroTrust: () => void;
  onSetCreateKind: (kind: 'folder' | 'note' | null) => void;
  onSetDraftName: (val: string) => void;
  onCreateSubmit: () => void;
  onSetConfirmEmptyTrash: (val: boolean) => void;
  onEmptyTrash: () => void;
}

export const HeimatOrdnerKopfLeiste: React.FC<HeimatOrdnerKopfLeisteProps> = ({
  currentDir,
  parentDir,
  isTrashDir,
  showingLinuxDownloads = false,
  listing,
  ansichtModus,
  sortModus,
  suchFilter = '',
  onSetSuchFilter,
  splitAktiv = false,
  onToggleSplit,
  clipboardItem = null,
  onPasteClipboard,
  onClearClipboard,
  isPinnedCurrentDir = false,
  onTogglePinCurrentDir,
  createKind,
  draftName,
  confirmEmptyTrash,
  onLoadDir,
  onOpenLinuxDownloads,
  onCycleAnsicht,
  onCycleSort,
  onToggleZeroTrust,
  onSetCreateKind,
  onSetDraftName,
  onCreateSubmit,
  onSetConfirmEmptyTrash,
  onEmptyTrash,
}) => {
  const { t } = useTranslation();

  const ansichtIcon =
    ansichtModus === 'kacheln' ? (
      <LayoutGrid className="w-3.5 h-3.5" />
    ) : ansichtModus === 'kompakt' ? (
      <Rows3 className="w-3.5 h-3.5" />
    ) : (
      <List className="w-3.5 h-3.5" />
    );

  const brotkrumen = currentDir ? currentDir.split('/').filter(Boolean) : [];

  return (
    <div className="space-y-1.5 pt-1 shrink-0">
      {/* Obere Steuerzeile: Klickbare Brotkrumen + Ansicht + Sortierung + Split-View + Master-Schloss */}
      <div className="flex items-center justify-between gap-1.5 flex-wrap">
        <div className="flex items-center gap-1 min-w-0 flex-1 overflow-x-auto no-scrollbar">
          {(currentDir || showingLinuxDownloads) && (
            <button
              type="button"
              onClick={() => onLoadDir(showingLinuxDownloads ? currentDir : parentDir)}
              title={t('os.fm.back')}
              className="mx-ui-btn p-1 rounded-lg shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => onLoadDir('')}
            className={`text-[11px] font-bold px-1.5 py-0.5 rounded-md transition-colors shrink-0 cursor-pointer ${
              !currentDir && !showingLinuxDownloads
                ? 'text-[var(--lumina-accent-text,var(--lumina-accent))] bg-[var(--lumina-accent-soft)]/50'
                : 'mx-ui-muted hover:text-[var(--mx-card-fg)]'
            }`}
          >
            🏠 Heimat
          </button>
          {showingLinuxDownloads ? (
            <span className="text-[11px] font-bold text-[var(--lumina-accent-text,var(--lumina-accent))] truncate">
              / 📥 Linux-Downloads
            </span>
          ) : (
            brotkrumen.map((seg, idx) => {
              const teilPfad = brotkrumen.slice(0, idx + 1).join('/');
              const istLetzter = idx === brotkrumen.length - 1;
              return (
                <React.Fragment key={teilPfad}>
                  <span className="text-[10px] mx-ui-muted">/</span>
                  <button
                    type="button"
                    onClick={() => onLoadDir(teilPfad)}
                    className={`text-[11px] px-1 py-0.5 rounded-md truncate max-w-[130px] cursor-pointer ${
                      istLetzter
                        ? 'font-bold text-[var(--lumina-accent-text,var(--lumina-accent))]'
                        : 'mx-ui-muted hover:underline'
                    }`}
                  >
                    {seg}
                  </button>
                </React.Fragment>
              );
            })
          )}
          {currentDir && !isTrashDir && !showingLinuxDownloads && onTogglePinCurrentDir && (
            <button
              type="button"
              onClick={onTogglePinCurrentDir}
              title={isPinnedCurrentDir ? 'Aus Schnell-Orten lösen' : 'Diesen Ordner links anpinnen'}
              className={`p-1 rounded-full transition-colors shrink-0 cursor-pointer ${
                isPinnedCurrentDir ? 'text-amber-500' : 'mx-ui-muted hover:text-amber-500'
              }`}
            >
              <Star className="w-3 h-3" fill={isPinnedCurrentDir ? 'currentColor' : 'none'} />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onCycleAnsicht}
            title={t('os.fm.cycleViewTooltip')}
            className="mx-ui-btn p-1 rounded-lg cursor-pointer"
          >
            {ansichtIcon}
          </button>

          <button
            type="button"
            onClick={onCycleSort}
            title={t('os.fm.sortTooltip')}
            className="mx-ui-btn px-1.5 py-0.5 rounded-lg text-[10px] font-bold uppercase cursor-pointer"
          >
            {sortModus === 'name' ? 'A-Z' : sortModus === 'datum' ? '🕒' : '⚖️'}
          </button>

          {onToggleSplit && (
            <button
              type="button"
              onClick={onToggleSplit}
              title="2-Ordner-Ansicht / Split-View umschalten (F3) – Dateien direkt von links nach rechts ziehen!"
              className={`p-1 rounded-lg transition-colors cursor-pointer ${
                splitAktiv ? 'mx-ui-btn-primary' : 'mx-ui-btn'
              }`}
            >
              <Columns2 className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={onToggleZeroTrust}
            title={t('os.fm.masterLockTooltip')}
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold border transition-all cursor-pointer ${
              listing?.defaultPolicy === 'zero-trust'
                ? 'bg-amber-500/25 border-amber-500/60 text-amber-800 dark:text-amber-300 shadow-[0_0_10px_rgba(245,158,11,0.28)]'
                : 'border-black/10 dark:border-white/15 mx-ui-muted hover:border-amber-500/45'
            }`}
          >
            <Lock className="w-2.5 h-2.5" />
            <span>
              {listing?.defaultPolicy === 'zero-trust'
                ? t('os.fm.masterLocked')
                : t('os.fm.masterGarden')}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onLoadDir('Papierkorb')}
            title={t('os.fm.openTrashTooltip')}
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold border transition-colors cursor-pointer ${
              isTrashDir && !showingLinuxDownloads
                ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-text,var(--lumina-accent))]'
                : 'border-black/10 dark:border-white/15 mx-ui-muted'
            }`}
          >
            <Trash2 className="w-2.5 h-2.5" />
            <span>{listing?.trashCount ?? 0}</span>
          </button>
        </div>
      </div>

      {/* Schnellsuche + Zwischenablage-Einfügen-Pille */}
      {!showingLinuxDownloads && (
        <div className="flex items-center gap-1.5">
          {onSetSuchFilter && (
            <div className="relative flex-1 min-w-0">
              <Search className="w-3 h-3 mx-ui-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={suchFilter}
                onChange={(e) => onSetSuchFilter(e.target.value)}
                placeholder="Ordner filtern… (Leertaste = QuickLook)"
                className="mx-ui-input w-full pl-7 pr-6 py-1 text-[11px] rounded-xl"
              />
              {suchFilter && (
                <button
                  type="button"
                  onClick={() => onSetSuchFilter('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 mx-ui-muted hover:text-[var(--mx-card-fg)] cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          )}

          {clipboardItem && !isTrashDir && onPasteClipboard && (
            <div className="inline-flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={onPasteClipboard}
                title={`„${clipboardItem.name}“ hier ${clipboardItem.mode === 'move' ? 'hin verschieben' : 'einfügen'} (Strg+V)`}
                className="mx-ui-btn-primary inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-[10px] font-bold cursor-pointer"
              >
                <ClipboardPaste className="w-3 h-3" />
                <span className="max-w-[95px] truncate">
                  {clipboardItem.mode === 'move' ? 'Verschieben:' : 'Einfügen:'} {clipboardItem.name}
                </span>
              </button>
              {onClearClipboard && (
                <button
                  type="button"
                  onClick={onClearClipboard}
                  title="Zwischenablage leeren"
                  className="mx-ui-btn p-1 rounded-lg cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Aktionszeile: Neuer Ordner / Neue Notiz / Aus Linux-Downloads holen (0 weiße GTK-Fenster!) */}
      {!showingLinuxDownloads && !isTrashDir && (
        <div className="grid grid-cols-3 gap-1.5 pt-0.5">
          <button
            type="button"
            onClick={() => {
              onSetCreateKind(createKind === 'folder' ? null : 'folder');
              onSetDraftName('');
            }}
            className="mx-ui-btn inline-flex items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-semibold cursor-pointer"
          >
            <FolderPlus className="w-3.5 h-3.5 text-[var(--lumina-accent)] shrink-0" />
            <span className="truncate">{t('os.fm.newFolderBtn')}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onSetCreateKind(createKind === 'note' ? null : 'note');
              onSetDraftName('');
            }}
            className="mx-ui-btn inline-flex items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-semibold cursor-pointer"
          >
            <FilePlus2 className="w-3.5 h-3.5 text-[var(--lumina-accent)] shrink-0" />
            <span className="truncate">{t('os.fm.newNoteBtn')}</span>
          </button>
          {onOpenLinuxDownloads && (
            <button
              type="button"
              onClick={onOpenLinuxDownloads}
              title="Dateien aus ~/Downloads ohne Systemdialog direkt hierher holen"
              className="mx-ui-btn inline-flex items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-semibold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[var(--lumina-accent)] shrink-0" />
              <span className="truncate">Downloads</span>
            </button>
          )}
        </div>
      )}

      {isTrashDir && !showingLinuxDownloads && (listing?.entries?.length ?? 0) > 0 && (
        <div className="flex items-center justify-end gap-1.5 pt-0.5">
          {!confirmEmptyTrash ? (
            <button
              type="button"
              onClick={() => onSetConfirmEmptyTrash(true)}
              className="mx-ui-btn inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-[11px] font-semibold text-rose-500 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              <span>{t('os.fm.emptyTrashBtn')}</span>
            </button>
          ) : (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onEmptyTrash}
                className="rounded-xl bg-rose-600 text-white px-2.5 py-1 text-[11px] font-bold cursor-pointer"
              >
                {t('os.fm.confirmEmptyTrashBtn')}
              </button>
              <button
                type="button"
                onClick={() => onSetConfirmEmptyTrash(false)}
                className="mx-ui-btn rounded-xl px-2 py-1 text-[11px] cursor-pointer"
              >
                {t('common.cancel')}
              </button>
            </div>
          )}
        </div>
      )}

      {createKind && !showingLinuxDownloads && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onCreateSubmit();
          }}
          className="flex items-center gap-1.5 pt-0.5"
        >
          <input
            type="text"
            autoFocus
            value={draftName}
            onChange={(e) => onSetDraftName(e.target.value)}
            placeholder={
              createKind === 'folder'
                ? t('os.fm.folderNamePlaceholder')
                : t('os.fm.noteNamePlaceholder')
            }
            className="mx-ui-input flex-1 min-w-0 rounded-xl px-2.5 py-1.5 text-xs"
          />
          <button
            type="submit"
            className="mx-ui-btn-primary rounded-xl px-3 py-1.5 text-xs font-bold shrink-0 cursor-pointer"
          >
            OK
          </button>
          <button
            type="button"
            onClick={() => onSetCreateKind(null)}
            className="mx-ui-btn rounded-xl p-1.5 shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </form>
      )}
    </div>
  );
};
