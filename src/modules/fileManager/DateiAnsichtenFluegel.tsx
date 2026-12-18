import React, { useRef } from 'react';
import {
  Eye,
  Lock,
  MessageSquarePlus,
  MoreVertical,
  RotateCcw,
  Unlock,
} from 'lucide-react';
import {
  detectMediaKind,
  type MediaTrackItem,
} from '../../apps/mediaplayer/MediaplayerDockApp';
import { MATRIXEL_FILE_DND_MIME } from '../../apps/universalVorschau/UniversalVorschauDockApp';
import { useTranslation } from '../../i18n/LanguageContext';
import {
  MiniDateiBildVorschau,
  formatDateiDatumKurz,
  istBildDatei,
} from './DateiKontextMenue';
import { formatHumanBytes, type MatrixelFileItem } from './fileManagerClient';
import type { DateiAnsichtModus } from './HeimatOrdnerKopfLeiste';

export interface DateiAnsichtenFluegelProps {
  eintraege: readonly MatrixelFileItem[];
  alleEintraege: readonly MatrixelFileItem[];
  ansichtModus: DateiAnsichtModus;
  isRoot: boolean;
  isTrashDir: boolean;
  loading: boolean;
  hasListing: boolean;
  onOpenItem: (item: MatrixelFileItem) => void;
  onOpenContextMenu: (item: MatrixelFileItem, x: number, y: number) => void;
  onToggleLock: (item: MatrixelFileItem) => void;
  onSendToChat: (item: MatrixelFileItem) => void;
  onRestoreFromTrash: (item: MatrixelFileItem) => void;
}

export const DateiAnsichtenFluegel: React.FC<DateiAnsichtenFluegelProps> = ({
  eintraege,
  alleEintraege,
  ansichtModus,
  isRoot,
  isTrashDir,
  loading,
  hasListing,
  onOpenItem,
  onOpenContextMenu,
  onToggleLock,
  onSendToChat,
  onRestoreFromTrash,
}) => {
  const { t } = useTranslation();
  const longPressTimerRef = useRef<number | null>(null);

  if (loading && !hasListing) {
    return (
      <div className="flex-1 py-8 text-center text-xs text-[#64748B]">
        {t('os.fm.loading')}
      </div>
    );
  }

  if (eintraege.length === 0) {
    return (
      <div className="flex-1 py-8 px-3 text-center text-xs text-[#64748B] dark:text-[#94A3B8]">
        {isTrashDir ? t('os.fm.emptyTrashState') : t('os.fm.emptyFolderState')}
      </div>
    );
  }

  const baueInteraktionsProps = (item: MatrixelFileItem) => ({
    draggable: !item.isDir,
    onDragStart: (e: React.DragEvent<HTMLDivElement>) => {
      if (item.isDir) return;
      const playlist: MediaTrackItem[] = alleEintraege
        .filter((en) => !en.isDir)
        .map((en) => {
          const k = detectMediaKind(en.name);
          return k ? { relPath: en.relPath, name: en.name, kind: k } : null;
        })
        .filter((x): x is MediaTrackItem => x !== null);
      e.dataTransfer.setData(
        MATRIXEL_FILE_DND_MIME,
        JSON.stringify({ relPath: item.relPath, name: item.name, playlist })
      );
      e.dataTransfer.effectAllowed = 'copy';
    },
    onClick: () => onOpenItem(item),
    onContextMenu: (e: React.MouseEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      onOpenContextMenu(item, e.clientX, e.clientY);
    },
    onTouchStart: (e: React.TouchEvent<HTMLDivElement>) => {
      const touch = e.touches[0];
      if (!touch) return;
      if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
      const tx = touch.clientX;
      const ty = touch.clientY;
      longPressTimerRef.current = window.setTimeout(() => {
        onOpenContextMenu(item, tx, ty);
      }, 460);
    },
    onTouchEnd: () => {
      if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
    },
    onTouchMove: () => {
      if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
    },
  });

  const gibSchlossTooltip = (item: MatrixelFileItem): string => {
    if (item.fixedLock) return t('os.fm.lockFixedTooltip');
    if (item.aiAccess === 'locked') return t('os.fm.lockLockedTooltip');
    if (item.aiAccess === 'read-only') return t('os.fm.lockReadOnlyTooltip');
    return t('os.fm.lockOpenTooltip');
  };

  // ANSICHT 1: KACHEL-RASTER (Große Vorschaubilder & Symbole)
  if (ansichtModus === 'kacheln') {
    return (
      <div className="flex-1 overflow-y-auto mt-2 pr-0.5">
        <div className="grid grid-cols-2 gap-2">
          {eintraege.map((item) => {
            const isLocked = item.aiAccess === 'locked';
            const isReadOnly = item.aiAccess === 'read-only';
            const hatGrossesBild = istBildDatei(item);
            return (
              <div
                key={item.relPath}
                {...baueInteraktionsProps(item)}
                className={`group relative flex flex-col justify-between rounded-2xl p-2 cursor-pointer border transition-all ${
                  isLocked
                    ? 'border-amber-500/35 bg-amber-500/[0.07] hover:bg-amber-500/[0.13]'
                    : 'border-black/8 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.03] hover:border-[var(--lumina-accent)]/50'
                }`}
              >
                <div className="relative flex items-center justify-center h-20 rounded-xl bg-black/[0.03] dark:bg-white/[0.04] overflow-hidden">
                  {hatGrossesBild ? (
                    <MiniDateiBildVorschau item={item} isRoot={isRoot} largeTile />
                  ) : (
                    <div className="scale-150">
                      <MiniDateiBildVorschau item={item} isRoot={isRoot} />
                    </div>
                  )}

                  {!isTrashDir && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleLock(item);
                      }}
                      title={gibSchlossTooltip(item)}
                      className={`absolute top-1.5 left-1.5 rounded-full p-1 border backdrop-blur-sm ${
                        isLocked
                          ? 'bg-amber-500/85 border-amber-400 text-slate-950'
                          : isReadOnly
                            ? 'bg-sky-500/75 border-sky-300 text-white'
                            : 'bg-black/40 border-white/20 text-white/80 opacity-0 group-hover:opacity-100'
                      }`}
                    >
                      {isLocked ? (
                        <Lock className="w-2.5 h-2.5" />
                      ) : isReadOnly ? (
                        <Eye className="w-2.5 h-2.5" />
                      ) : (
                        <Unlock className="w-2.5 h-2.5" />
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      const rect = e.currentTarget.getBoundingClientRect();
                      onOpenContextMenu(item, rect.left - 160, rect.bottom + 4);
                    }}
                    title={t('os.fm.contextMenuTooltip')}
                    className="absolute top-1.5 right-1.5 rounded-full p-1 bg-black/40 text-white/90 hover:bg-black/65"
                  >
                    <MoreVertical className="w-2.5 h-2.5" />
                  </button>
                </div>

                <div className="mt-1.5 min-w-0">
                  <div className="text-[11px] font-semibold text-[#1F1F1F] dark:text-[#F1F5F9] truncate">
                    {item.name}
                  </div>
                  <div className="text-[10px] text-[#64748B] dark:text-[#94A3B8] truncate">
                    {item.isDir ? t('os.fm.folderLabel') : formatHumanBytes(item.sizeBytes)}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // ANSICHT 2: KOMPAKT-SPALTEN (Mehrspaltige Dichtansicht)
  if (ansichtModus === 'kompakt') {
    return (
      <div className="flex-1 overflow-y-auto mt-2 pr-0.5">
        <div className="grid grid-cols-2 gap-1">
          {eintraege.map((item) => {
            const isLocked = item.aiAccess === 'locked';
            return (
              <div
                key={item.relPath}
                {...baueInteraktionsProps(item)}
                className={`group flex items-center justify-between gap-1 rounded-lg px-2 py-1.5 cursor-pointer border text-[11px] transition-colors ${
                  isLocked
                    ? 'border-amber-500/35 bg-amber-500/[0.07]'
                    : 'border-black/6 dark:border-white/8 hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
                }`}
              >
                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                  <MiniDateiBildVorschau item={item} isRoot={isRoot} />
                  <span className="font-medium text-[#1F1F1F] dark:text-[#F1F5F9] truncate">
                    {item.name}
                  </span>
                </div>
                {isLocked && <Lock className="w-2.5 h-2.5 text-amber-500 shrink-0" />}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // ANSICHT 3: DETAIL-LISTE (Standard)
  return (
    <div className="flex-1 overflow-y-auto mt-2 space-y-1 pr-0.5">
      {eintraege.map((item) => {
        const isLocked = item.aiAccess === 'locked';
        const isReadOnly = item.aiAccess === 'read-only';
        const datumKurz = formatDateiDatumKurz(item.mtimeMs);

        return (
          <div
            key={item.relPath}
            {...baueInteraktionsProps(item)}
            className={`group flex items-center justify-between gap-1.5 rounded-xl px-2.5 py-2 cursor-pointer border transition-all ${
              isLocked
                ? 'border-amber-500/30 bg-amber-500/[0.06] hover:bg-amber-500/[0.11]'
                : 'border-transparent hover:border-black/8 dark:hover:border-white/10 hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <MiniDateiBildVorschau item={item} isRoot={isRoot} />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-[#1F1F1F] dark:text-[#F1F5F9] truncate">
                  {item.name}
                </div>
                <div className="text-[10px] text-[#64748B] dark:text-[#94A3B8] truncate">
                  {item.trashOrigin
                    ? t('os.fm.fromOrigin', { origin: item.trashOrigin })
                    : item.isDir
                      ? `${isLocked ? t('os.fm.folderAiSafe') : t('os.fm.folderLabel')}${datumKurz ? ` · ${datumKurz}` : ''}`
                      : `${formatHumanBytes(item.sizeBytes)}${datumKurz ? ` · ${datumKurz}` : ''}`}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-0.5 shrink-0">
              {isTrashDir ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRestoreFromTrash(item);
                  }}
                  title={t('os.fm.restoreTooltip')}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/18 border border-emerald-500/40 px-2 py-1 text-[10px] font-bold text-emerald-800 dark:text-emerald-300"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>{t('os.fm.restoreBtn')}</span>
                </button>
              ) : (
                <>
                  {!item.isDir && !isLocked && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSendToChat(item);
                      }}
                      title={t('os.fm.sendToChatTooltip')}
                      className="opacity-80 lg:opacity-0 lg:group-hover:opacity-100 p-1 rounded-lg hover:bg-black/8 dark:hover:bg-white/10 text-[var(--lumina-accent)] transition-opacity"
                    >
                      <MessageSquarePlus className="w-3.5 h-3.5" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleLock(item);
                    }}
                    title={gibSchlossTooltip(item)}
                    className={`inline-flex items-center justify-center gap-1 rounded-full px-2 py-1 text-[10px] font-bold border transition-all active:scale-95 ${
                      isLocked
                        ? 'bg-amber-500/25 border-amber-500/70 text-amber-900 dark:text-amber-300 shadow-[0_0_12px_rgba(245,158,11,0.32)]'
                        : isReadOnly
                          ? 'bg-sky-500/18 border-sky-500/45 text-sky-800 dark:text-sky-300'
                          : 'border-black/10 dark:border-white/12 bg-black/[0.03] dark:bg-white/[0.04] text-[#64748B] dark:text-[#94A3B8] hover:border-amber-500/50 hover:text-amber-600'
                    }`}
                  >
                    {isLocked ? (
                      <>
                        <Lock className="w-3 h-3 shrink-0" />
                        <span>🔒</span>
                      </>
                    ) : isReadOnly ? (
                      <Eye className="w-3 h-3 shrink-0" />
                    ) : (
                      <Unlock className="w-3 h-3 shrink-0 opacity-65" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      const rect = e.currentTarget.getBoundingClientRect();
                      onOpenContextMenu(item, rect.left - 180, rect.bottom + 4);
                    }}
                    title={t('os.fm.contextMenuTooltip')}
                    className="p-1 rounded-lg text-[#64748B] dark:text-[#94A3B8] hover:bg-black/8 dark:hover:bg-white/10"
                  >
                    <MoreVertical className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};
