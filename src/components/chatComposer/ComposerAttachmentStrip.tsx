import type { ComposerTranslateFn } from './ChatComposerTypes';
import React from 'react';
import { FileArchive, FileAudio, FileCode, FileSpreadsheet, FileText, FileVideo, X } from 'lucide-react';
import type { Attachment } from '../../types/chat';
import {
  type ImageCompressionMode,
  setImageCompressionMode,
} from '../../utils/imageCompressor';
import { formatCompactFileSize, isArchiveFile } from './ChatComposerAttachmentHelper';

export interface ComposerAttachmentStripProps {
  attachments: Attachment[];
  setAttachments: React.Dispatch<React.SetStateAction<Attachment[]>>;
  imgCompMode: ImageCompressionMode;
  setImgCompMode: React.Dispatch<React.SetStateAction<ImageCompressionMode>>;
  lastImgStats: string | null;
  setLastImgStats: React.Dispatch<React.SetStateAction<string | null>>;
  t: ComposerTranslateFn;
}

export const ComposerAttachmentStrip: React.FC<ComposerAttachmentStripProps> = ({
  attachments,
  setAttachments,
  imgCompMode,
  setImgCompMode,
  lastImgStats,
  setLastImgStats,
  t,
}) => {
  if (attachments.length === 0) return null;
  return (
    <>
        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-2 px-4 pt-3.5">
            {attachments.map((att) => {
              const effectiveBytes = !att.sendOriginalQuality && att.compactSizeBytes ? att.compactSizeBytes : att.sizeBytes;
              const sizeStr = formatCompactFileSize(effectiveBytes);
              const isAudio = (att.mimeType ?? '').startsWith('audio/');
              const isVideo = (att.mimeType ?? '').startsWith('video/');
              const isArchive = isArchiveFile(att.name, att.mimeType);

              return (
                <div
                  key={att.id}
                  className="mx-card relative group flex items-center gap-2 rounded-xl bg-[var(--lumina-surface-elevated)] border border-black/8 dark:border-white/10 p-1.5 pr-2 max-w-[260px] sm:max-w-[280px]"
                >
                  {att.previewUrl ? (
                    <img
                      src={att.previewUrl}
                      alt={att.name}
                      className="w-10 h-10 rounded-lg object-cover shrink-0"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-lg bg-[var(--lumina-accent-soft)] flex items-center justify-center shrink-0">
                      {isAudio ? (
                        <FileAudio className="w-4 h-4 text-[var(--lumina-accent-soft-fg)]" />
                      ) : isVideo ? (
                        <FileVideo className="w-4 h-4 text-[var(--lumina-accent-soft-fg)]" />
                      ) : isArchive ? (
                        <FileArchive className="w-4 h-4 text-[var(--lumina-accent-soft-fg)]" />
                      ) : (
                        <FileText className="w-4 h-4 text-[var(--lumina-accent-soft-fg)]" />
                      )}
                    </div>
                  )}

                  <div className="min-w-0 flex-1 flex flex-col gap-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-xs font-medium truncate text-[#1F1F1F] dark:text-[#E3E3E3]">
                        {att.name}
                      </span>
                      {sizeStr && (
                        <span className="text-[10px] text-[#5F6368] dark:text-[#9AA0A6] tabular-nums shrink-0">
                          {sizeStr}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          setAttachments((prev) =>
                            prev.map((item) =>
                              item.id === att.id
                                ? { ...item, viewOnly: !item.viewOnly }
                                : item
                            )
                          )
                        }
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] leading-tight font-medium transition-colors ${
                          att.viewOnly
                            ? 'border-[var(--lumina-accent)]/35 bg-[var(--lumina-accent-soft)]/75 text-[var(--lumina-accent-soft-fg)] hover:bg-[var(--lumina-accent-soft)]'
                            : 'border-black/10 dark:border-white/12 bg-[var(--lumina-surface)] hover:bg-[var(--lumina-surface-hover)] text-[#444746] dark:text-[#C4C7C5]'
                        }`}
                        title={
                          att.viewOnly
                            ? t('composer.ui.downloadRightClickLocked')
                            : t('composer.ui.downloadSavingAllowedFor')
                        }
                      >
                        <span>
                          {att.viewOnly
                            ? t('conf.attViewOnly')
                            : t('composer.ui.free')}
                        </span>
                      </button>
                      {typeof att.compactSizeBytes === 'number' && att.compactSizeBytes > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setAttachments((prev) =>
                              prev.map((item) =>
                                item.id === att.id
                                  ? { ...item, sendOriginalQuality: !item.sendOriginalQuality }
                                  : item
                              )
                            )
                          }
                          className={`inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 text-[11px] leading-tight font-medium transition-colors ${
                            att.sendOriginalQuality
                              ? 'border-amber-500/40 bg-amber-500/12 text-amber-800 dark:text-amber-200'
                              : 'border-black/10 dark:border-white/12 bg-[var(--lumina-surface)] hover:bg-[var(--lumina-surface-hover)] text-[#444746] dark:text-[#C4C7C5]'
                          }`}
                          title={t('composer.photoQualityHint')}
                        >
                          <span>
                            {att.sendOriginalQuality ? `💎 ${t('composer.photoOriginal')}` : `⚡ ${t('composer.photoCompact')}`}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setAttachments((prev) => prev.filter((item) => item.id !== att.id))
                    }
                    className="ml-0.5 rounded-full p-1 hover:bg-black/10 dark:hover:bg-white/10 text-[#444746] dark:text-[#C4C7C5] shrink-0"
                    aria-label={t('composer.removeAttachmentNamed', { name: att.name })}
                    title={t('composer.removeAttachmentNamed', { name: att.name })}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

    </>
  );
};
