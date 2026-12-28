import React from 'react';
import {
  Download,
  FileArchive,
  FileAudio,
  FileText,
  FileVideo,
  ImageDown,
  Loader2,
  Lock,
} from 'lucide-react';
import type { Attachment, ChatAttachment } from '../../types/chat';
import { ct, type TranslationKey } from '../../i18n/translations';
import { ChatImageCardFooter } from '../chat/ChatImageCardFooter';
import type { LightboxImageState } from './ChatMediaModals';
import {
  canDownloadAttachment,
  formatAttachmentBytes,
  getAttachmentImageUrl,
  getAttachmentMediaOrBlobUrl,
  isArchiveAttachment,
} from './ChatAttachmentMediaHelper';

interface ChatAttachmentItemProps {
  att: Attachment;
  role: 'user' | 'assistant';
  msgId?: string;
  language: string;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
  handleDownloadAttachment: (att: ChatAttachment) => Promise<void>;
  setLightboxError: (val: boolean) => void;
  setLightboxImage: (img: LightboxImageState | null) => void;
  handleSendImageToWhiteboard: (srcUrl: string, name?: string) => Promise<void>;
  onFetchMissingAttachment?: (msgId: string, attId: string) => Promise<boolean>;
  fetchingAttIds: Record<string, boolean>;
  setFetchingAttIds: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  missingAttUnavailable: Record<string, boolean>;
  setMissingAttUnavailable: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  consumeLongPress: () => boolean;
}

export const ChatAttachmentItem: React.FC<ChatAttachmentItemProps> = ({
  att,
  role,
  msgId,
  language,
  t,
  handleDownloadAttachment,
  setLightboxError,
  setLightboxImage,
  handleSendImageToWhiteboard,
  onFetchMissingAttachment,
  fetchingAttIds,
  setFetchingAttIds,
  missingAttUnavailable,
  setMissingAttUnavailable,
  consumeLongPress,
}) => {
  const renderAttachmentRightsControl = (att: ChatAttachment) => {
    if (att.viewOnly === true) {
      return (
        <span className="inline-flex items-center gap-1 rounded-lg border border-black/8 dark:border-white/10 bg-[var(--lumina-surface-elevated)] px-2 py-0.5 text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6] select-none shrink-0">
          {ct(language, 'attViewOnly')}
        </span>
      );
    }

    if (!canDownloadAttachment(att)) {
      return null;
    }

    return (
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          void handleDownloadAttachment(att);
        }}
        className="mx-btn inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] hover:bg-[var(--lumina-surface-hover)] transition-colors cursor-pointer shrink-0"
        title={ct(language, 'confSaveFileBtn')}
      >
        <Download className="w-3.5 h-3.5 shrink-0 text-[var(--lumina-accent-text)]" />
        <span>{ct(language, 'attDownloadBtn').replace(/^⬇️\s*/, '')}</span>
      </button>
    );
  };

  const triggerAttachmentSave = async (att: Attachment, msgId?: string) => {
    if (att.viewOnly === true) return;
    let rawUrl = getAttachmentMediaOrBlobUrl(att) || '';
    if (!rawUrl && onFetchMissingAttachment && msgId) {
      setFetchingAttIds((p) => ({ ...p, [att.id]: true }));
      try {
        await onFetchMissingAttachment(msgId, att.id);
      } finally {
        setFetchingAttIds((p) => ({ ...p, [att.id]: false }));
      }
      return;
    }
    try {
      let downloadHref = '';
      let revokeLater = false;
      if (rawUrl.startsWith('data:')) {
        const commaIdx = rawUrl.indexOf(',');
        const meta = commaIdx >= 0 ? rawUrl.slice(0, commaIdx) : '';
        const payload = commaIdx >= 0 ? rawUrl.slice(commaIdx + 1) : '';
        const isBase64 = meta.includes(';base64');
        const bytes = isBase64
          ? Uint8Array.from(atob(payload), (c) => c.charCodeAt(0))
          : new TextEncoder().encode(decodeURIComponent(payload));
        const blob = new Blob([bytes], { type: att.mimeType || 'application/octet-stream' });
        downloadHref = URL.createObjectURL(blob);
        revokeLater = true;
      } else if (rawUrl) {
        downloadHref = rawUrl;
      } else if (typeof att.textContent === 'string' && att.textContent.length > 0) {
        const blob = new Blob([att.textContent], { type: att.mimeType || 'text/plain;charset=utf-8' });
        downloadHref = URL.createObjectURL(blob);
        revokeLater = true;
      }
      if (!downloadHref) return;
      const a = document.createElement('a');
      a.href = downloadHref;
      a.download = att.name || 'dokument';
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      a.remove();
      if (revokeLater) {
        window.setTimeout(() => URL.revokeObjectURL(downloadHref), 30000);
      }
    } catch (err) {
      console.error('[Matrixel] Attachment save failed:', err);
    }
  };

  const renderMessageAttachment = (att: Attachment, role: 'user' | 'assistant', msgId?: string) => {
    const isViewOnly = att.viewOnly === true;
    const imgUrl = getAttachmentImageUrl(att);
    const mediaUrl = getAttachmentMediaOrBlobUrl(att);
    const sizeLabel = formatAttachmentBytes(att.sizeBytes);
    const isAudio = (att.mimeType ?? '').startsWith('audio/');
    const isVideo = (att.mimeType ?? '').startsWith('video/');
    const isArchive = isArchiveAttachment(att);

    const viewOnlyEvents = isViewOnly
      ? {
          onContextMenu: (e: React.MouseEvent) => {
            e.preventDefault();
            e.stopPropagation();
          },
          onDragStart: (e: React.DragEvent) => {
            e.preventDefault();
          },
        }
      : {};

    if (imgUrl) {
      return (
        <div
          key={att.id}
          {...viewOnlyEvents}
          className={`mx-card inline-flex flex-col overflow-hidden rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--lumina-surface)] ${
            isViewOnly ? 'select-none' : ''
          }`}
        >
          <img
            src={imgUrl}
            alt={att.name}
            draggable={!isViewOnly}
            onContextMenu={
              isViewOnly
                ? (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                  }
                : undefined
            }
            onDragStart={isViewOnly ? (e) => e.preventDefault() : undefined}
            onClick={() => {
              if (consumeLongPress()) return;
              setLightboxImage({ src: imgUrl, alt: att.name, viewOnly: isViewOnly, att });
            }}
            className={`${
              role === 'user'
                ? 'max-h-56 object-cover'
                : 'max-h-96 object-contain bg-[#F8F9FA] dark:bg-[#1E1F20]'
            } cursor-zoom-in ${isViewOnly ? 'select-none' : ''}`}
          />
          <ChatImageCardFooter
            fileName={att.name}
            isViewOnly={isViewOnly}
            viewOnlyLabel={ct(language, 'attViewOnly')}
            canDownload={canDownloadAttachment(att)}
            whiteboardLabel={t('messageList.sendToWhiteboard')}
            whiteboardTitle={t('messageList.sendToWhiteboardTitle')}
            easelLabel={t('messageList.sendToEasel')}
            easelTitle={t('messageList.sendToEaselTitle')}
            saveLabel={ct(language, 'attDownloadBtn')}
            saveTitle={ct(language, 'confSaveFileBtn')}
            onSendToWhiteboard={async (ev) => {
              ev.stopPropagation();
              try {
                let blob: Blob | null = null;
                if (imgUrl.startsWith('data:')) {
                  const comma = imgUrl.indexOf(',');
                  const bstr = atob(imgUrl.slice(comma + 1));
                  const u8 = new Uint8Array(bstr.length);
                  for (let i = 0; i < bstr.length; i++) u8[i] = bstr.charCodeAt(i);
                  blob = new Blob([u8], { type: att.mimeType || 'image/png' });
                } else {
                  const r = await fetch(imgUrl);
                  if (r.ok) blob = await r.blob();
                }
                if (!blob) return;
                const file = new File([blob], att.name || 'chat-bild.png', { type: blob.type || 'image/png' });
                window.dispatchEvent(
                  new CustomEvent('matrixel:open-backdrop-stage', {
                    detail: { stage: 'whiteboard', forceOpen: true },
                  })
                );
                window.setTimeout(() => {
                  window.dispatchEvent(
                    new CustomEvent('matrixel:whiteboard-load-file', { detail: { file } })
                  );
                }, 90);
              } catch {}
            }}
            onSendToEasel={(ev) => {
              ev.stopPropagation();
              window.dispatchEvent(
                new CustomEvent('matrixel:send-to-easel', {
                  detail: {
                    title: att.name || 'Chat-Bild',
                    mediaId: att.mediaId,
                    dataUrl: imgUrl,
                    mimeType: att.mimeType || 'image/png',
                  },
                })
              );
            }}
            onSave={(ev) => {
              ev.preventDefault();
              ev.stopPropagation();
              void handleDownloadAttachment(att);
            }}
          />
        </div>
      );
    }

    if ((att.mimeType || '').startsWith('image/') && !imgUrl && !(att as ChatAttachment & { e2eeLocked?: boolean }).e2eeLocked && onFetchMissingAttachment && msgId) {
      const busy = Boolean(fetchingAttIds[att.id]);
      const unavail = Boolean(missingAttUnavailable[att.id]);
      return (
        <div key={att.id} className="mx-card inline-flex flex-col gap-2 rounded-2xl border border-black/10 dark:border-white/12 bg-[var(--lumina-surface)] p-3 max-w-xs">
          <div className="flex items-center gap-2 min-w-0">
            <ImageDown className="w-4 h-4 text-[var(--lumina-accent-text)] shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] truncate">{att.name}</div>
              <div className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">{t('messageList.imageNotOnDeviceHint')}</div>
            </div>
          </div>
          {unavail ? (
            <div className="text-[11px] text-amber-700 dark:text-amber-300 leading-snug">{t('messageList.fetchImageUnavailable')}</div>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setFetchingAttIds((p) => ({ ...p, [att.id]: true }));
                try {
                  const ok = await onFetchMissingAttachment(msgId, att.id);
                  if (!ok) setMissingAttUnavailable((p) => ({ ...p, [att.id]: true }));
                } finally {
                  setFetchingAttIds((p) => ({ ...p, [att.id]: false }));
                }
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--lumina-accent-soft)] hover:bg-[var(--lumina-accent-soft-hover)] text-[var(--lumina-accent-soft-fg)] px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-60"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <Download className="w-3.5 h-3.5 shrink-0" />}
              <span>{busy ? t('messageList.fetchingImageBtn') : t('messageList.fetchImageBtn')}</span>
            </button>
          )}
        </div>
      );
    }

    if (isVideo && mediaUrl) {
      return (
        <div
          key={att.id}
          {...viewOnlyEvents}
          className={`mx-card inline-flex flex-col overflow-hidden rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--lumina-surface)] max-w-[320px] ${
            isViewOnly ? 'select-none' : ''
          }`}
        >
          <video
            controls
            controlsList={isViewOnly ? 'nodownload' : undefined}
            disablePictureInPicture={isViewOnly}
            onContextMenu={
              isViewOnly
                ? (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                  }
                : undefined
            }
            onDragStart={isViewOnly ? (e) => e.preventDefault() : undefined}
            src={mediaUrl}
            preload="metadata"
            className="max-h-56 w-full bg-black/90 object-contain"
          />
          <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-t border-black/6 dark:border-white/8 bg-[var(--lumina-surface)]">
            <span className="text-xs text-[#1F1F1F] dark:text-[#E3E3E3] truncate max-w-[170px]">
              {att.name}
            </span>
            {renderAttachmentRightsControl(att)}
          </div>
        </div>
      );
    }

    if (isAudio && mediaUrl) {
      return (
        <div
          key={att.id}
          {...viewOnlyEvents}
          className={`mx-card rounded-2xl bg-[var(--lumina-surface)] border border-black/8 dark:border-white/10 px-3 py-2 space-y-2 min-w-[240px] max-w-[320px] ${
            isViewOnly ? 'select-none' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <FileAudio className="w-4 h-4 text-[var(--lumina-accent-text)] shrink-0" />
              <span className="text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] truncate max-w-[150px]">
                {att.name}
              </span>
              {sizeLabel && (
                <span className="text-[10px] text-[#5F6368] dark:text-[#9AA0A6] tabular-nums shrink-0">
                  {sizeLabel}
                </span>
              )}
            </div>
            {renderAttachmentRightsControl(att)}
          </div>
          <audio
            controls
            controlsList={isViewOnly ? 'nodownload' : undefined}
            onContextMenu={
              isViewOnly
                ? (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                  }
                : undefined
            }
            src={mediaUrl}
            preload="metadata"
            className="w-full h-8"
          />
        </div>
      );
    }

    const fileBusy = Boolean(fetchingAttIds[att.id]);
    const hasDirectPayload = Boolean(mediaUrl || (typeof att.textContent === 'string' && att.textContent.length > 0));
    const canSaveOrFetchFile = !isViewOnly && (hasDirectPayload || Boolean(onFetchMissingAttachment && msgId));
    return (
      <div
        key={att.id}
        {...viewOnlyEvents}
        className={`mx-card inline-flex items-center gap-2.5 rounded-2xl bg-[var(--lumina-surface)] border border-black/8 dark:border-white/10 px-3 py-2 text-xs text-[#1F1F1F] dark:text-[#E3E3E3] ${
          isViewOnly ? 'select-none' : ''
        }`}
      >
        <button
          type="button"
          disabled={!canSaveOrFetchFile || fileBusy}
          onClick={(e) => {
            e.stopPropagation();
            void triggerAttachmentSave(att, msgId);
          }}
          title={isViewOnly ? att.name : `${att.name} speichern`}
          className={`inline-flex items-center gap-2 min-w-0 text-left ${
            canSaveOrFetchFile ? 'hover:text-[var(--lumina-accent-text)] cursor-pointer' : 'cursor-default'
          }`}
        >
          {isArchive ? (
            <FileArchive className="w-4 h-4 text-[var(--lumina-accent-text)] shrink-0" />
          ) : isAudio ? (
            <FileAudio className="w-4 h-4 text-[var(--lumina-accent-text)] shrink-0" />
          ) : isVideo ? (
            <FileVideo className="w-4 h-4 text-[var(--lumina-accent-text)] shrink-0" />
          ) : (
            <FileText className="w-4 h-4 text-[var(--lumina-accent-text)] shrink-0" />
          )}
          <span className="truncate max-w-[170px] font-medium underline-offset-2 hover:underline">{att.name}</span>
          {sizeLabel && (
            <span className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] tabular-nums shrink-0">
              {sizeLabel}
            </span>
          )}
          {canSaveOrFetchFile && (
            <span className="inline-flex items-center justify-center rounded-lg bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-soft-fg)] p-1 shrink-0">
              {fileBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            </span>
          )}
        </button>
        {renderAttachmentRightsControl(att)}
      </div>
    );
  };


  return renderMessageAttachment(att, role, msgId);
};
